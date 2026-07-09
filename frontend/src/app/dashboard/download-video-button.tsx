"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Milestone 15: re-download a project's exported captioned video
 * straight from the dashboard list. The signed URL is created lazily
 * on click (rather than for every video at page-render time) so
 * loading the dashboard stays fast regardless of how many completed
 * projects exist.
 */
export function DownloadVideoButton({
  exportedVideoPath,
  fileBaseName,
}: {
  exportedVideoPath: string;
  fileBaseName: string;
}) {
  const [isLoading, setIsLoading] = useState(false);
  const supabase = createClient();

  async function handleDownload() {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.storage
        .from("videos")
        .createSignedUrl(exportedVideoPath, 60, {
          download: `${fileBaseName || "video"}-captioned.mp4`,
        });

      if (error || !data) {
        window.alert(`Could not prepare download: ${error?.message ?? "unknown error"}`);
        return;
      }

      window.location.href = data.signedUrl;
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={isLoading}
      className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted disabled:opacity-50"
    >
      {isLoading ? "..." : "MP4"}
    </button>
  );
}
