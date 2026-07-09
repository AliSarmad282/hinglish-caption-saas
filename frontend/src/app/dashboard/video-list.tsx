import Link from "next/link";
import { DeleteVideoButton } from "./delete-video-button";
import { DownloadSrtButton } from "./download-srt-button";
import { DownloadVideoButton } from "./download-video-button";
import type { CaptionBlock } from "@/lib/captions";

export interface VideoRow {
  id: string;
  original_video_url: string | null;
  exported_video_url: string | null;
  thumbnail_url: string | null;
  status: string;
  error_message: string | null;
  created_at: string;
  // Embedded via the videos<->captions foreign key (Milestone 15) --
  // an array because that's how PostgREST returns embeds, even though
  // there's a unique index keeping it effectively one row per video.
  captions: { caption_data: CaptionBlock[] | null }[] | null;
}

const STATUS_STYLES: Record<string, string> = {
  uploaded: "bg-blue-100 text-blue-700",
  extracting_audio: "bg-amber-100 text-amber-700",
  transcribing: "bg-amber-100 text-amber-700",
  cleaning_transcript: "bg-amber-100 text-amber-700",
  ready_for_editing: "bg-emerald-100 text-emerald-700",
  generating_captions: "bg-amber-100 text-amber-700",
  ready_for_preview: "bg-emerald-100 text-emerald-700",
  exporting_video: "bg-amber-100 text-amber-700",
  completed: "bg-emerald-100 text-emerald-700",
  failed: "bg-red-100 text-red-700",
};

function filenameFromPath(path: string | null): string {
  if (!path) return "Untitled video";
  const segment = path.split("/").pop() ?? path;
  return segment.replace(/^\d+-/, "");
}

export function VideoList({ videos, userId }: { videos: VideoRow[]; userId: string }) {
  if (videos.length === 0) {
    return (
      <section className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">
        <p className="text-sm">
          No projects yet. Upload a video to get started.
        </p>
      </section>
    );
  }

  return (
    <section className="divide-y divide-border rounded-lg border border-border">
      {videos.map((video) => {
        const fileBaseName = filenameFromPath(video.original_video_url).replace(
          /\.[^/.]+$/,
          ""
        );
        const captionBlocks = video.captions?.[0]?.caption_data ?? null;

        return (
          <div
            key={video.id}
            className="flex items-center justify-between gap-4 px-5 py-3"
          >
            <Link
              href={`/dashboard/videos/${video.id}`}
              className="flex min-w-0 items-center gap-3"
            >
              {video.thumbnail_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={video.thumbnail_url}
                  alt=""
                  className="h-12 w-20 shrink-0 rounded-md border border-border object-cover"
                />
              ) : (
                <div className="flex h-12 w-20 shrink-0 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground">
                  <span className="text-[10px]">No preview</span>
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate text-sm font-medium hover:underline">
                  {filenameFromPath(video.original_video_url)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {new Date(video.created_at).toLocaleString()}
                </p>
                {video.status === "failed" && video.error_message && (
                  <p className="mt-0.5 truncate text-xs text-red-600" title={video.error_message}>
                    {video.error_message}
                  </p>
                )}
              </div>
            </Link>

            <div className="flex shrink-0 items-center gap-1">
              <span
                className={`mr-2 rounded-full px-2.5 py-1 text-xs font-medium ${
                  STATUS_STYLES[video.status] ?? "bg-muted text-muted-foreground"
                }`}
              >
                {video.status.replace(/_/g, " ")}
              </span>
              <DownloadSrtButton fileBaseName={fileBaseName} captionBlocks={captionBlocks} />
              {video.status === "completed" && video.exported_video_url && (
                <DownloadVideoButton
                  exportedVideoPath={video.exported_video_url}
                  fileBaseName={fileBaseName}
                />
              )}
              <DeleteVideoButton
                videoId={video.id}
                userId={userId}
                videoPath={video.original_video_url}
                exportedVideoPath={video.exported_video_url}
                thumbnailUrl={video.thumbnail_url}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}
