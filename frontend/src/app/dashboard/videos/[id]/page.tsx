import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { VideoStatusListener } from "../../video-status-listener";
import type { CaptionLine } from "./caption-line-editor";
import { VideoEditor } from "./editor/video-editor";
import type { CaptionBlock } from "@/lib/captions";
import type { CaptionStyle } from "@/lib/caption-style";

function filenameFromPath(path: string | null): string {
  if (!path) return "Untitled video";
  const segment = path.split("/").pop() ?? path;
  return segment.replace(/^\d+-/, "");
}

export default async function VideoDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: video } = await supabase
    .from("videos")
    .select(
      "id, original_video_url, exported_video_url, thumbnail_url, status, error_message, created_at, transcript_mode"
    )
    .eq("id", params.id)
    .single();

  // RLS already scopes this to the caller's own rows -- a missing row
  // here means it doesn't exist or isn't theirs, either way a 404.
  if (!video) {
    notFound();
  }

  const { data: transcript } = await supabase
    .from("transcripts")
    .select("caption_lines, created_at")
    .eq("video_id", video.id)
    .maybeSingle();

  const captionLines = (transcript?.caption_lines as CaptionLine[] | null) ?? null;
  const transcriptMode: "line" | "word" =
    video.transcript_mode === "word" ? "word" : "line";

  const { data: captionRow } = await supabase
    .from("captions")
    .select(
      "character_limit, caption_data, style_settings, split_mode, words_per_caption, lines_per_caption"
    )
    .eq("video_id", video.id)
    .maybeSingle();

  // Milestone 11: a short-lived signed URL so the private "videos"
  // bucket object can be played back in a <video> tag. Re-created on
  // every page load/refresh (the Realtime listener below triggers a
  // refresh on status changes), so it never has to be long-lived.
  let videoPlaybackUrl: string | null = null;
  if (video.original_video_url) {
    const { data: signedData } = await supabase.storage
      .from("videos")
      .createSignedUrl(video.original_video_url, 3600);
    videoPlaybackUrl = signedData?.signedUrl ?? null;
  }

  // Milestone 13: a signed URL for the burned-in export, if one
  // exists yet. Forces a download disposition (rather than inline
  // playback like the preview URL above) with a friendlier filename.
  let exportedVideoDownloadUrl: string | null = null;
  if (video.exported_video_url) {
    const { data: signedExportData } = await supabase.storage
      .from("videos")
      .createSignedUrl(video.exported_video_url, 3600, {
        download: `${filenameFromPath(video.original_video_url).replace(/\.[^/.]+$/, "")}-captioned.mp4`,
      });
    exportedVideoDownloadUrl = signedExportData?.signedUrl ?? null;
  }

  return (
    <>
      <VideoStatusListener userId={user.id} />
      <VideoEditor
        videoId={video.id}
        filename={filenameFromPath(video.original_video_url)}
        status={video.status}
        errorMessage={video.error_message}
        videoUrl={videoPlaybackUrl}
        exportedVideoDownloadUrl={exportedVideoDownloadUrl}
        transcriptMode={transcriptMode}
        captionLines={captionLines}
        initialCaptionData={(captionRow?.caption_data as CaptionBlock[] | null) ?? null}
        initialCharacterLimit={captionRow?.character_limit ?? null}
        initialStyle={(captionRow?.style_settings as CaptionStyle | null) ?? null}
        initialSplitMode={captionRow?.split_mode === "words" ? "words" : "chars"}
        initialWordsPerCaption={captionRow?.words_per_caption ?? null}
        initialLinesPerCaption={captionRow?.lines_per_caption ?? null}
      />
    </>
  );
}
