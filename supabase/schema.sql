-- Hinglish Caption SaaS -- schema (Milestone 1 + Milestone 2 auth + Milestone 3 upload)
-- Run this in the Supabase SQL editor for your project.

create extension if not exists "uuid-ossp";

-- ---------------------------------------------------------------------
-- users
-- Mirrors auth.users (Supabase Auth). Row id must match the auth user's
-- id so RLS policies can compare against auth.uid().
-- ---------------------------------------------------------------------
create table if not exists users (
  id uuid primary key references auth.users(id) on delete cascade,
  name text,
  email text unique not null,
  created_at timestamptz not null default now()
);

create table if not exists videos (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid not null references users(id) on delete cascade,
  original_video_url text,
  audio_url text,
  exported_video_url text,
  thumbnail_url text,
  status text not null default 'uploaded',
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Safe to re-run on a table created before this column existed.
alter table videos add column if not exists thumbnail_url text;

-- Milestone 8 (word-by-word view): chosen once at upload time so the
-- backend only runs AI cleanup at the granularity the user actually
-- wants -- 'line' (default, groups a few words per caption line) or
-- 'word' (cleans and timestamps every single word individually, more
-- AI tokens spent since there are many more items to clean).
alter table videos add column if not exists transcript_mode text not null default 'line';
alter table videos drop constraint if exists videos_transcript_mode_check;
alter table videos add constraint videos_transcript_mode_check
  check (transcript_mode in ('line', 'word'));

-- Only meaningful when transcript_mode = 'line'. Null means "default"
-- -- group by Whisper's own natural segments (sentence/phrase-based).
-- A number forces exactly that many words per caption line instead,
-- grouped from Whisper's raw word timestamps.
alter table videos add column if not exists words_per_line int;
alter table videos drop constraint if exists videos_words_per_line_check;
alter table videos add constraint videos_words_per_line_check
  check (words_per_line is null or (words_per_line between 2 and 40));

-- The upload UI's line-length control for 'line' mode -- caps each
-- line at this many characters, never cutting a word in half.
-- words_per_line above is kept for backward compatibility with rows
-- created before this became the only option, but the upload UI no
-- longer offers it.
alter table videos add column if not exists characters_per_line int;
alter table videos drop constraint if exists videos_characters_per_line_check;
alter table videos add constraint videos_characters_per_line_check
  check (characters_per_line is null or (characters_per_line between 10 and 50));

-- How many physical lines are grouped into one caption entry (shown
-- together under a single timestamp, joined by newline) -- e.g. 2
-- means every caption shows 2 lines of text at once, like typical
-- multi-line subtitle styling. Only meaningful alongside
-- characters_per_line.
alter table videos add column if not exists lines_per_caption int;
alter table videos drop constraint if exists videos_lines_per_caption_check;
alter table videos add constraint videos_lines_per_caption_check
  check (lines_per_caption is null or (lines_per_caption between 1 and 5));

create table if not exists transcripts (
  id uuid primary key default uuid_generate_v4(),
  video_id uuid not null references videos(id) on delete cascade,
  raw_transcript text,
  cleaned_transcript text,
  edited_transcript text,
  word_level_data jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Milestone 7 (line-by-line editor): each caption line with its
-- timestamps, the AI-cleaned text, and the user's edited text (null
-- until the user changes that line). Shape:
-- [{ "start": 0.0, "end": 3.2, "cleaned_text": "...", "edited_text": null }, ...]
-- Safe to re-run on a table created before this column existed.
alter table transcripts add column if not exists caption_lines jsonb;

create table if not exists captions (
  id uuid primary key default uuid_generate_v4(),
  video_id uuid not null references videos(id) on delete cascade,
  caption_data jsonb,
  character_limit int,
  style_settings jsonb,
  srt_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Milestone 9 (caption length selector): one captions row per video --
-- "Generate Captions" upserts on video_id so re-generating with a new
-- character limit replaces the previous result instead of piling up
-- duplicate rows.
create unique index if not exists idx_captions_video_id_unique on captions(video_id);

-- Editor redesign (Caption Tools panel): remembers how the currently
-- generated caption_data was split, so re-opening the editor shows the
-- same Words/Max Chars/Lines selection rather than resetting to
-- defaults. split_mode picks which of character_limit /
-- words_per_caption is authoritative -- the unused one is still kept
-- around so switching back doesn't lose the previous value.
alter table captions add column if not exists split_mode text not null default 'chars';
alter table captions drop constraint if exists captions_split_mode_check;
alter table captions add constraint captions_split_mode_check
  check (split_mode in ('chars', 'words'));

alter table captions add column if not exists words_per_caption int;
alter table captions drop constraint if exists captions_words_per_caption_check;
alter table captions add constraint captions_words_per_caption_check
  check (words_per_caption is null or (words_per_caption between 1 and 20));

-- How many split lines are joined (with a newline) into one caption
-- entry under a shared timestamp -- e.g. 2 means every caption shows 2
-- lines of text at once. Distinct from videos.lines_per_caption (an
-- upload-time-only default); this column is the editor's live,
-- regenerable version.
alter table captions add column if not exists lines_per_caption int not null default 1;
alter table captions drop constraint if exists captions_lines_per_caption_check;
alter table captions add constraint captions_lines_per_caption_check
  check (lines_per_caption between 1 and 5);

create index if not exists idx_videos_user_id on videos(user_id);
create index if not exists idx_transcripts_video_id on transcripts(video_id);
create index if not exists idx_captions_video_id on captions(video_id);

-- ---------------------------------------------------------------------
-- Auto-create a public.users profile row whenever someone signs up
-- through Supabase Auth (email/password, OAuth, etc.).
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.users (id, email, name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'name', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Backfill: any account created before this trigger existed (e.g.
-- during earlier testing) has no matching public.users row yet, which
-- breaks the videos.user_id foreign key on upload. Safe to re-run --
-- existing rows are skipped.
insert into public.users (id, email, name)
select
  au.id,
  au.email,
  coalesce(au.raw_user_meta_data->>'name', '')
from auth.users au
left join public.users pu on pu.id = au.id
where pu.id is null;

-- ---------------------------------------------------------------------
-- Row Level Security -- every user can only see/modify their own data.
-- The frontend queries Supabase directly with the user's session, so
-- this is the real security boundary (not just the FastAPI layer).
-- ---------------------------------------------------------------------
alter table users enable row level security;
alter table videos enable row level security;
alter table transcripts enable row level security;
alter table captions enable row level security;

drop policy if exists "Users can view own profile" on users;
create policy "Users can view own profile"
  on users for select
  using (auth.uid() = id);

drop policy if exists "Users can update own profile" on users;
create policy "Users can update own profile"
  on users for update
  using (auth.uid() = id);

drop policy if exists "Users can manage own videos" on videos;
create policy "Users can manage own videos"
  on videos for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can manage own transcripts" on transcripts;
create policy "Users can manage own transcripts"
  on transcripts for all
  using (exists (
    select 1 from videos
    where videos.id = transcripts.video_id
    and videos.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from videos
    where videos.id = transcripts.video_id
    and videos.user_id = auth.uid()
  ));

drop policy if exists "Users can manage own captions" on captions;
create policy "Users can manage own captions"
  on captions for all
  using (exists (
    select 1 from videos
    where videos.id = captions.video_id
    and videos.user_id = auth.uid()
  ))
  with check (exists (
    select 1 from videos
    where videos.id = captions.video_id
    and videos.user_id = auth.uid()
  ));

-- ---------------------------------------------------------------------
-- Storage -- private bucket for uploaded videos (Milestone 3).
-- Objects are stored under `{user_id}/{filename}` so folder-based RLS
-- can scope every user to their own files. MP4-only and size-limited
-- at the bucket level as a second layer of defense behind the
-- client-side validation in the upload UI.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', false, 524288000, array['video/mp4'])
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can upload to own video folder" on storage.objects;
create policy "Users can upload to own video folder"
  on storage.objects for insert
  with check (
    bucket_id = 'videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can view own videos in storage" on storage.objects;
create policy "Users can view own videos in storage"
  on storage.objects for select
  using (
    bucket_id = 'videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Users can delete own videos in storage" on storage.objects;
create policy "Users can delete own videos in storage"
  on storage.objects for delete
  using (
    bucket_id = 'videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------
-- Thumbnails -- separate PUBLIC bucket. Thumbnails are generated
-- client-side (captured from a video frame) and rendered directly via
-- <img src="...">, so a public URL avoids having to mint a fresh
-- signed URL on every dashboard render. Only JPEG/PNG, small size cap.
-- Uploads/deletes are still restricted to each user's own folder --
-- "public" here only means read access doesn't require a signed URL.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('thumbnails', 'thumbnails', true, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can upload to own thumbnail folder" on storage.objects;
create policy "Users can upload to own thumbnail folder"
  on storage.objects for insert
  with check (
    bucket_id = 'thumbnails'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Anyone can view thumbnails" on storage.objects;
create policy "Anyone can view thumbnails"
  on storage.objects for select
  using (bucket_id = 'thumbnails');

drop policy if exists "Users can delete own thumbnails" on storage.objects;
create policy "Users can delete own thumbnails"
  on storage.objects for delete
  using (
    bucket_id = 'thumbnails'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------
-- Audio -- private bucket for FFmpeg-extracted audio (Milestone 4).
-- The backend writes here using the service role key (bypasses RLS),
-- so these policies only matter if a client ever reads/writes directly.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('audio', 'audio', false, 104857600, array['audio/mpeg', 'audio/mp3', 'audio/wav'])
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can view own audio in storage" on storage.objects;
create policy "Users can view own audio in storage"
  on storage.objects for select
  using (
    bucket_id = 'audio'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Milestone 15: lets DeleteVideoButton (running as the signed-in user,
-- not the backend's service role) clean up the extracted audio file
-- when a project is deleted, instead of leaving it orphaned in storage.
drop policy if exists "Users can delete own audio in storage" on storage.objects;
create policy "Users can delete own audio in storage"
  on storage.objects for delete
  using (
    bucket_id = 'audio'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------
-- Realtime -- lets the dashboard subscribe to status changes on the
-- videos table (e.g. uploaded -> extracting_audio -> transcribing)
-- without polling. RLS still applies: each client only receives
-- change events for rows they're allowed to select.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
    and schemaname = 'public'
    and tablename = 'videos'
  ) then
    alter publication supabase_realtime add table public.videos;
  end if;
end $$;
