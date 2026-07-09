"use client";

import { downloadSrtFile } from "@/lib/srt";
import type { CaptionBlock } from "@/lib/captions";

/**
 * Milestone 12: downloads the currently generated caption set
 * (Milestone 10's output, which is always built from each line's
 * edited_text where present) as a valid .srt file. Purely client-side
 * -- no backend round trip needed, the caption blocks are already on
 * the page.
 */
export function SrtExport({
  fileBaseName,
  captionBlocks,
}: {
  fileBaseName: string;
  captionBlocks: CaptionBlock[] | null;
}) {
  const blocks = captionBlocks ?? [];
  const hasBlocks = blocks.length > 0;

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold">Export subtitles</h2>
      <div className="rounded-lg border border-border p-5">
        <p className="text-xs text-muted-foreground">
          Downloads the final generated captions above as a standard
          .srt file, using your saved edits.
        </p>
        <button
          type="button"
          onClick={() => downloadSrtFile(fileBaseName, blocks)}
          disabled={!hasBlocks}
          className="mt-3 rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-50"
        >
          Download .srt
        </button>
        {!hasBlocks && (
          <p className="mt-2 text-xs text-muted-foreground">
            Generate captions above first.
          </p>
        )}
      </div>
    </section>
  );
}
