"use client";

import { downloadSrtFile } from "@/lib/srt";
import type { CaptionBlock } from "@/lib/captions";

/**
 * Milestone 15: re-download a project's .srt straight from the
 * dashboard list, without opening the video detail page. Reuses the
 * same builder as Milestone 12's export button.
 */
export function DownloadSrtButton({
  fileBaseName,
  captionBlocks,
}: {
  fileBaseName: string;
  captionBlocks: CaptionBlock[] | null;
}) {
  const blocks = captionBlocks ?? [];
  if (blocks.length === 0) return null;

  return (
    <button
      type="button"
      onClick={() => downloadSrtFile(fileBaseName, blocks)}
      className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted"
    >
      .srt
    </button>
  );
}
