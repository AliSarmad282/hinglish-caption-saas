"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { startVideoExport } from "@/lib/api";

/**
 * Milestone 13: burns the final generated captions into the source
 * video with FFmpeg (backend) and offers a download once it's done.
 * Progress is intentionally simple (elapsed time + an indeterminate
 * bar, not a byte-accurate percentage) -- what matters is the
 * processing state is always visible, per CLAUDE.md's "each state
 * should be visible to the user" rule. The video detail page's
 * Realtime listener refreshes this component's props automatically as
 * `status` moves exporting_video -> completed/failed.
 */
export function VideoExport({
  videoId,
  status,
  hasCaptions,
  downloadUrl,
}: {
  videoId: string;
  status: string;
  hasCaptions: boolean;
  downloadUrl: string | null;
}) {
  const [isStarting, setIsStarting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const router = useRouter();
  const supabase = createClient();

  const isExporting = status === "exporting_video";
  const isCompleted = status === "completed" && Boolean(downloadUrl);

  useEffect(() => {
    if (!isExporting) {
      setElapsedSeconds(0);
      return;
    }
    const interval = setInterval(() => setElapsedSeconds((s) => s + 1), 1000);
    return () => clearInterval(interval);
  }, [isExporting]);

  async function handleExport() {
    setErrorMessage(null);
    setIsStarting(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        throw new Error("You must be logged in to export a video.");
      }
      await startVideoExport(videoId, session.access_token);
      router.refresh();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not start the export."
      );
    } finally {
      setIsStarting(false);
    }
  }

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold">Export captioned video</h2>
      <div className="rounded-lg border border-border p-5">
        <p className="text-xs text-muted-foreground">
          Burns the final generated captions into the video itself
          (basic styling -- full customization comes later) and saves
          an MP4 you can download.
        </p>

        {!hasCaptions && (
          <p className="mt-2 text-xs text-muted-foreground">
            Generate captions above first.
          </p>
        )}

        <button
          type="button"
          onClick={handleExport}
          disabled={!hasCaptions || isStarting || isExporting}
          className="mt-3 rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-50"
        >
          {isExporting
            ? "Rendering..."
            : isStarting
              ? "Starting..."
              : isCompleted
                ? "Re-export"
                : "Export captioned video"}
        </button>

        {isExporting && (
          <div className="mt-3">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full w-1/3 animate-pulse rounded-full bg-foreground" />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              Rendering... {elapsedSeconds}s elapsed. This can take a
              few minutes for longer videos.
            </p>
          </div>
        )}

        {errorMessage && (
          <p className="mt-3 text-xs text-red-600">{errorMessage}</p>
        )}

        {isCompleted && downloadUrl && (
          <a
            href={downloadUrl}
            className="mt-3 inline-block rounded-md border border-border px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            Download captioned MP4
          </a>
        )}
      </div>
    </section>
  );
}
