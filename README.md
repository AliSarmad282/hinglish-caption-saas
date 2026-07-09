# Hinglish Caption Studio

Roman Urdu / Hinglish Video Caption SaaS. Upload a video, transcribe the
speech, clean messy Roman Urdu / Hinglish into readable captions, edit and
style them, then export a captioned MP4 or `.srt` file.

This is **not a translation tool** -- it cleans Roman Urdu / Hinglish while
keeping the original language, meaning, and tone (no conversion to English
or Urdu script).

## Project Structure

```
hinglish-caption-saas/
  frontend/    Next.js + TypeScript + Tailwind CSS app
  backend/     FastAPI service
  supabase/    Database schema (SQL)
```

## Prerequisites

- Node.js 18+
- Python 3.10+
- A Supabase project (free tier is fine) for Postgres + auth + storage
- **FFmpeg**, installed and on your PATH (used for audio extraction --
  Milestone 4). On Windows: `winget install ffmpeg` (or download from
  ffmpeg.org and add its `bin` folder to PATH). Verify with
  `ffmpeg -version` in a fresh terminal. If it's installed somewhere
  the backend can't find automatically, set `FFMPEG_PATH` in
  `backend/.env` to the full path to `ffmpeg.exe`.
- An **OpenAI API key** with access to the Whisper API (used for
  Milestone 5 transcription). Create one at
  https://platform.openai.com/api-keys and set it as `OPENAI_API_KEY`
  in `backend/.env`.

## 1. Database Setup (Supabase)

1. Create a project at https://supabase.com.
2. Open the SQL editor and run `supabase/schema.sql`. This creates the
   `users`, `videos`, `transcripts`, and `captions` tables, a trigger
   that auto-creates a `users` profile row whenever someone signs up,
   Row Level Security policies so each user can only see their own
   data, and a private `videos` storage bucket (MP4-only, 500 MB limit)
   with RLS policies scoping uploads to each user's own folder. Safe
   to re-run any time -- it's idempotent.
3. Grab your project URL, anon key, and service role key from
   Project Settings -> API.
4. Under Authentication -> Providers, make sure **Email** is enabled.
5. Under Authentication -> URL Configuration, set:
   - Site URL: `http://localhost:3000`
   - Redirect URLs: `http://localhost:3000/auth/callback`
   (Update both to your real domain when you deploy.)
6. Under Storage, confirm `videos`, `thumbnails`, and `audio` buckets
   all exist (created by the schema script above).

## 2. Backend Setup (FastAPI)

```bash
cd backend
python3 -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env          # fill in SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
uvicorn app.main:app --reload --port 8000
```

Backend runs at http://localhost:8000.

- `GET /api/health` -- public health check
- `GET /api/dashboard/summary` -- requires `Authorization: Bearer <supabase_access_token>`

## 3. Frontend Setup (Next.js)

```bash
cd frontend
npm install
cp .env.local.example .env.local   # fill in Supabase + API URL values
npm run dev
```

Frontend runs at http://localhost:3000.

- `/` -- landing page
- `/signup` -- create an account (Supabase sends a confirmation email)
- `/login` -- log in
- `/dashboard` -- protected; redirects to `/login` if not authenticated;
  upload an MP4 (up to 500 MB) and see it appear in your project list

## Environment Variables

Never commit real secrets. Copy the `.env.example` / `.env.local.example`
files and fill in real values locally (or in your hosting platform's
environment variable settings).

- `backend/.env.example` -- Supabase service role key, frontend origin (CORS), OpenAI API key
- `frontend/.env.local.example` -- Supabase URL/anon key, backend API URL, site URL

## Milestone 1 Status: Project Setup

- [x] Frontend scaffolded (Next.js, TypeScript, Tailwind CSS)
- [x] Backend scaffolded (FastAPI)
- [x] Database schema defined (Supabase/Postgres)
- [x] Environment variable templates added
- [x] Dashboard route created, calls backend health check
- [x] Repo structure + README

## Milestone 2 Status: Authentication

- [x] Signup (`/signup`, Supabase Auth email/password + confirmation email)
- [x] Login (`/login`)
- [x] Logout (dashboard header button)
- [x] Protected dashboard (`middleware.ts` redirects unauthenticated users)
- [x] User profile stored in database (`public.users`, auto-synced via DB trigger)
- [x] Backend verifies Supabase access tokens on protected API routes

## Milestone 3 Status: Video Upload

- [x] Upload UI on the dashboard
- [x] Local video preview (before uploading -- picking a file shows it
      in a `<video>` player right away, no upload needed to preview)
- [x] MP4 support (type validated client-side and enforced by the storage bucket)
- [x] File size validation (500 MB limit, client-side and bucket-level)
- [x] Upload progress bar (byte-level, via XHR against a signed upload URL)
- [x] Video stored in Supabase Storage (`videos` bucket, private, per-user folder)
- [x] Video record saved in the `videos` table and listed on the dashboard
- [x] Thumbnail preview (captured client-side from the video frame, stored in a public `thumbnails` bucket)
- [x] Delete a video (removes the storage object, thumbnail, and database row)

## Milestone 4 Status: Audio Extraction

- [x] Uses FFmpeg (backend shells out to it via subprocess)
- [x] Converts video audio to a supported format (mono, 16kHz MP3 -- small and speech-to-text friendly)
- [x] Extracted audio saved to Supabase Storage (private `audio` bucket)
- [x] Processing status updates (`uploaded` -> `extracting_audio` -> `transcribing`, or `failed`)
- [x] Extraction errors are caught and recorded on the video row (`error_message`)

Extraction kicks off automatically right after a video finishes
uploading -- no button to click. The backend runs it as a background
task and the dashboard updates live via Supabase Realtime, no manual
refresh needed. If ffmpeg isn't installed or isn't on PATH, the video
will land in `failed` status with a clear error message.

## Milestone 5 Status: Transcription

- [x] Speech-to-text via the OpenAI Whisper API (`whisper-1`), language
      auto-detected for accuracy (Whisper may return native
      Urdu/Devanagari script here -- that's expected and gets
      normalized into Roman Urdu/Hinglish by Milestone 6's cleanup
      step, never shown to users as-is)
- [x] Raw transcript + word/segment-level timestamps saved to the
      `transcripts` table
- [x] Processing status updates (`transcribing` -> `cleaning_transcript`, or `failed`)
- [x] Read-only transcript view (`/dashboard/videos/[id]`, click any
      video in the dashboard list)

Transcription runs automatically right after audio extraction
finishes, as part of the same background task -- still no button to
click. The video detail page updates live via the same Realtime
subscription used on the dashboard.

**Known limitation:** the Whisper API caps uploads at 25 MB. At this
project's audio encoding (mono, 16kHz, 64kbps) that's roughly **~52
minutes** of video. Longer videos will fail transcription with a clear
error message; chunked transcription for longer videos isn't built
yet.

## Milestone 6 Status: Roman Urdu / Hinglish Cleanup

- [x] AI cleanup function (`backend/app/services/cleanup.py`, GPT
      `gpt-4o-mini`) using the exact prompt/rules from `CLAUDE.md`,
      tightened to make minimal edits (won't reword, over-formalize,
      or add punctuation that wasn't spoken)
- [x] Never translates to English, never translates to Urdu script,
      keeps common English words as English
- [x] Fixes spelling/grammar, improves readability, preserves original
      meaning and tone
- [x] Cleans each Whisper segment individually (not one big blob) so
      every line keeps an accurate timestamp for Milestone 7's editor
- [x] Cleaned transcript stored (`transcripts.cleaned_transcript` and
      per-line in `transcripts.caption_lines`)
- [x] Processing status updates (`cleaning_transcript` -> `ready_for_editing`, or `failed`)

Cleanup runs automatically right after transcription finishes, in the
same background task -- no button to click. This step also doubles as
a safety net for Whisper's language auto-detection: if Whisper returns
native Urdu/Devanagari script for a segment, cleanup transliterates it
into Roman Urdu (never translating the meaning) so users only ever see
Roman script. The raw pre-cleanup transcript is stored but not shown
in the UI.

## Milestone 7 Status: Line-by-Line Editor

- [x] Transcript shown line by line with timestamps (`/dashboard/videos/[id]`)
- [x] Click any line to edit its text
- [x] Save changes per line
- [x] Reset a line back to its AI-cleaned version
- [x] Edited transcript stored (`transcripts.caption_lines[].edited_text`
      per line, plus a joined `transcripts.edited_transcript`)

Editing happens directly against Supabase from the browser (same RLS
policy used everywhere else -- each user can only edit their own
transcripts), no backend API route needed. Unedited lines keep showing
the AI-cleaned text; editing a line stores your version separately so
"Reset to AI version" can always bring back the original cleanup
output.

Line timestamps are shown in `.srt` format (`HH:MM:SS,mmm`, millisecond
precision) so what you see in the editor matches what Milestone 12's
export will eventually produce.

## Milestone 8 Status: Word-by-Word View

- [x] Transcript broken into individual words, each with its own
      cleaned Roman Urdu/Hinglish text and `.srt`-format timestamp
- [x] Word-level timestamps kept from Whisper (real per-word timing,
      not estimated)
- [x] Data structure ready for future karaoke-style caption
      highlighting during video preview (Milestone 11)
- [x] User chooses "Line by line" or "Word by word" once, at upload
      time (`videos.transcript_mode`) -- only that one granularity
      gets AI-cleaned, so you're not paying to generate both

Word mode runs the same AI cleanup pass as line mode, just on every
individual word instead of grouped segments -- so words show up
properly Romanized (not raw Devanagari/Hindi script) and with an
accurate timestamp each. It costs more in tokens than line mode since
there are many more items to clean (the upload form flags this), which
is exactly why it's an upfront choice instead of something generated
automatically alongside the line view.

Line mode has two length controls, both shown right after selecting a
file, alongside a local video preview, before the upload actually
starts:

- **Characters per line** -- a slider from 10-50 characters
  (`videos.characters_per_line`). Lines are packed from Whisper's real
  per-word timestamps and never cut a word in half.
- **Lines per caption** -- a slider from 1-5 (`videos.lines_per_caption`).
  Groups that many consecutive physical lines into one caption entry
  (joined by newline, spanning the group's start/end), like typical
  multi-line subtitle styling.

Both modes render through the same line-by-line editor on
`/dashboard/videos/[id]` (in word mode, each "line" is just one word)
-- click, edit, save, and reset-to-AI-version all work the same way.
Actual highlight-as-it-plays behavior needs a video player, which
comes in Milestone 11.

## Milestone 9 Status: Caption Character Length Selector

- [x] Length options: 20 / 30 / 40 / 50 characters, plus a custom
      length (10-200)
- [x] Captions are split without ever cutting a word in half (a
      single word longer than the limit still becomes its own block)
- [x] Timestamps stay accurate -- exact per-word timing in word mode,
      proportionally interpolated across each line's real start/end
      in line mode
- [x] Selected length is saved (`captions.character_limit`) and
      re-used the next time you open the video
- [x] "Generate captions" / "Regenerate captions" button on
      `/dashboard/videos/[id]`, always re-reads your latest saved
      edits before splitting

Generating captions is a manual step (unlike extraction/transcription/
cleanup, which all run automatically) since it only makes sense once
you're happy with the transcript. Changing the length and clicking
regenerate re-splits from scratch using an upsert, so there's always
just one captions result per video.

## Milestone 10 Status: Generate Captions

- [x] Always builds from the latest `edited_text` (falling back to
      `cleaned_text`), never a stale copy -- `generateCaptionBlocks()`
      re-fetches `caption_lines` right before splitting
- [x] Applies the selected character limit from Milestone 9
- [x] Caption blocks carry accurate timestamps
- [x] Final captions shown immediately after generating
- [x] "Regenerate captions" re-runs the same split from scratch
- [x] Processing state visible: `videos.status` moves to
      `generating_captions` while splitting runs, then
      `ready_for_preview` once captions are saved (or back to
      `ready_for_editing` if generation fails)

This milestone's actual splitting logic was built in Milestone 9's
"Generate captions" button -- this pass adds the missing status
visibility so the state transitions from `CLAUDE.md` actually show up
on the video's status badge instead of silently staying on whatever
state was set before.

## Milestone 11 Status: Caption Preview

- [x] Real video playback via a short-lived signed URL to the private
      `videos` storage bucket (regenerated on every page load)
- [x] Caption overlay rendered on top of the video, driven by
      `captions.caption_data`
- [x] Synced to actual playback time (`timeupdate` / `seeked` on the
      `<video>` element -- finds whichever block's start/end window
      contains the current time)
- [x] Play/pause via the browser's native video controls
- [x] Basic position control: top / middle / bottom toggle

Preview appears right below the caption length selector any time a
video file exists, and shows a "Generate captions above" hint until
the first caption batch has been generated. Full styling (font, color,
background, custom positioning) is Milestone 14 -- this milestone only
proves timing and placement work end to end.

## Milestone 12 Status: Export `.srt`

- [x] "Download .srt" button on `/dashboard/videos/[id]`, right below
      the preview
- [x] Converts the currently generated caption blocks (Milestone 10 --
      always built from `edited_text` where present) into a valid
      `.srt` file
- [x] Correct `HH:MM:SS,mmm` timestamp formatting, matching what's
      shown everywhere else in the app
- [x] Entries with empty text are skipped; a missing end timestamp
      falls back to start + 2s so nothing is zero-length

Entirely client-side -- the caption blocks are already on the page, so
there's no backend round trip needed to build and download the file.

## Milestone 13 Status: Export Captioned Video

- [x] Uses FFmpeg's `subtitles` filter to burn the final generated
      captions directly into the video's picture
- [x] Basic styling: white text, thin black outline, bottom-centered
      (full customization is Milestone 14)
- [x] Export progress is visible: `videos.status` moves
      `ready_for_preview` -> `exporting_video` -> `completed` (or
      `failed`), shown on the status badge plus an elapsed-time
      indicator on the export button itself
- [x] Exported video saved back to the private `videos` storage bucket
      (`{user_id}/{video_id}-captioned.mp4`) and linked from
      `videos.exported_video_url`
- [x] Download button once export finishes (forces a friendly
      filename via a signed URL's `download` option)
- [x] Render failures (ffmpeg missing, bad input, unsupported build)
      are caught and recorded on `videos.error_message`, shown at the
      top of the page

Export is a manual step, triggered from `/dashboard/videos/[id]` once
captions exist. The backend downloads the source video, writes an
`.srt` alongside it (same builder logic as Milestone 12, mirrored in
Python), and runs a single ffmpeg pass that re-encodes video (needed to
burn captions into the picture) while copying audio as-is.

**Known limitation:** progress is shown as elapsed time plus an
indeterminate bar, not a byte-accurate percentage -- true progress
would need ffmpeg's `-progress` stream parsed and written back
periodically, which isn't built yet. **Also:** burning captions
requires an FFmpeg build with `libass` (the `subtitles` filter);
most full builds (e.g. the "full" build from gyan.dev on Windows, or
Homebrew's on macOS) include it, and the backend checks for it upfront
with a clear error message if it's missing.

## Milestone 14 Status: Caption Styling

- [x] Font size (12-72px slider)
- [x] Font color (color picker)
- [x] Background color + opacity (color picker + 0-100% slider --
      opacity 0 makes the box fully transparent rather than removing
      it, so it's always valid to burn in)
- [x] Caption position: top / middle / bottom
- [x] Text shadow (on/off)
- [x] Bold (on/off)
- [x] Style settings saved (`captions.style_settings`, a column that
      already existed in the original schema)
- [x] Applied identically in the live browser preview and the burned-in
      export

The video detail page's Preview section now includes a style panel
right below the video. Adjusting a control updates the preview
instantly (no round trip), but only affects the *exported* video once
you click "Save style" -- an "unsaved changes" hint makes that
explicit. `backend/app/services/caption_style.py` converts the same
style JSON into an ffmpeg `force_style` string (hex colors -> ASS's
little-endian BGR, opacity -> ASS's inverted alpha channel, position ->
libass numpad alignment), so what you see in the browser is a close
match for what gets burned in.

## Milestone 15 Status: Dashboard History

- [x] Previous uploaded videos listed on `/dashboard` (built in
      Milestone 3)
- [x] Processing status shown per project (status badge, built in
      Milestone 3, extended with every new status since)
- [x] Reopen old projects (click through to `/dashboard/videos/[id]`,
      built in Milestone 3)
- [x] Re-download the captioned video directly from the list (once a
      project reaches `completed`) -- signed URL created on click, not
      at page load, so the dashboard stays fast regardless of project
      count
- [x] Re-download `.srt` directly from the list, whenever captions
      have been generated -- reuses Milestone 12's builder against
      caption data embedded in the same query (`videos` joined to
      `captions` via the existing foreign key)
- [x] Delete projects (built in Milestone 3), now also best-effort
      cleans up the extracted audio file and the burned-in export from
      storage, not just the original video and thumbnail (transcripts
      and captions rows already cascade-delete via their foreign key)

Re-download buttons are compact ("MP4" / ".srt") and only appear when
there's actually something to download for that project, keeping the
list uncluttered for projects still mid-pipeline.

## Editor Redesign: VEED-Style 3-Panel Editor

`/dashboard/videos/[id]` was rebuilt from a stacked single-column page
into a full-screen, 3-panel video editor (dark theme by default, but
toggleable):

- **App-wide dark/light theme toggle** -- `ThemeProvider` persists the
  choice in `localStorage` and defaults to the OS preference on first
  visit. Tailwind's class-based dark mode (`darkMode: "class"`), CSS
  variables for both palettes in `globals.css`.
- **Left rail**: "Captions" (Display Settings, Actions, and Timing --
  see "Caption Tools settings" below) and "Transcript" (the existing
  line-by-line editor, unchanged, just re-homed into this panel).
- **Center**: the video with a live-styled caption overlay, a clickable
  caption timeline strip (segments proportional to each caption's time
  range, click to seek), and transport controls (play/pause, mute,
  fullscreen, elapsed/duration).
- **Right panel**: tabbed -- **Text** (Fonts, Format, Position, Color,
  Effects, Spacing -- see below), **Templates** (one-click style
  presets), **Export** (the existing `.srt` and captioned-MP4 export,
  unchanged, just re-homed), **Transitions** and **AI Audio** (shown for
  parity with the reference design but marked "coming soon" -- both are
  outside this app's captioning-focused scope per `CLAUDE.md`'s "Do Not
  Build Yet" list).

### Extended caption styling

`captions.style_settings` grew new fields (font family, italic,
underline, text alignment, a 3x3 position grid, gradient text, letter
spacing, line height) alongside Milestone 14's original ones. Not every
field can be expressed by ffmpeg's `subtitles` filter on export --
`caption_style.py`'s doc comment spells out exactly what's exact
(position, font, size, bold, colors, background, shadow/outline) versus
preview-only/approximated (italic, underline, alignment, gradient falls
back to its start color, letter spacing, line height). The browser
preview always reflects every field exactly; only the burned-in export
has this gap, since libass's `force_style` is more limited than CSS.

### Cleanup toggles

`frontend/src/lib/caption-cleanup.ts` implements the four Action
toggles as pure functions over caption blocks (strip punctuation, strip
emoji, strip markdown-style emphasis markers, close gaps between
consecutive captions). Toggling one applies immediately to both the
live preview and `captions.caption_data` in the database (so `.srt` and
video export both pick it up right away) -- there's no separate "undo"
for these beyond regenerating from the transcript, same as the
existing "reset to AI version" pattern elsewhere in the app.

### Caption Tools settings

The Captions panel's "Caption Tools" header collapses/expands the whole
settings body. Display Settings offers two mutually exclusive ways to
split the transcript into lines, plus a multi-line grouping control:

- **Words** -- forces exactly N words per caption line (presets 3/5/8/12
  or a custom 1-20 value). "Default" hands splitting back to Max Chars.
- **Max Chars** -- caps each line at a character count (10-200), never
  cutting a word in half; a reset button restores it to 30. Disabled
  while Words is set to anything but Default.
- **Lines** -- groups that many split lines (1-5) into one caption
  entry under a shared timestamp, joined by newlines -- e.g. 2 shows two
  lines of text per caption, like typical multi-line subtitles.

Changing any of these is a draft until "Regenerate captions" is
clicked, same as before; the chosen split mode and values are saved to
`captions.split_mode` / `words_per_caption` / `character_limit` /
`lines_per_caption` so reopening the editor remembers them.

**Caption Delay Control** (under Timing) shifts every caption's
start/end earlier or later by up to 5 seconds with a slider, useful for
correcting audio/caption sync drift across a whole video at once. It's
baked in the same way the Action toggles are: releasing the slider
immediately writes the shifted timestamps to `captions.caption_data` as
the new baseline (clamped so no caption starts before 0s), and the
reset button undoes exactly the amount that's been applied. It resets
to "No delay" on every regenerate, since a fresh generation has no
drift yet.

### Known limitations / deferred to a later pass

- **Timeline is not yet a waveform editor.** The strip under the video
  shows caption blocks and lets you click to seek, but there's no audio
  waveform rendering and no drag-to-trim *per-caption* timing yet --
  the Caption Delay Control (above) shifts every caption together, but
  nudging one caption's timing independently still requires editing
  wording in the Transcript tool and regenerating.
- **Custom font upload** isn't built; the font family dropdown is
  limited to a fixed list of common fonts.
- **Transitions and AI Audio tabs are stubs.** They're outside this
  app's captioning-focused MVP scope (see `CLAUDE.md`).

See `CLAUDE.md` in the project root for the full milestone roadmap.
