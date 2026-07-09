/**
 * SRT-style timestamp: HH:MM:SS,mmm (comma before milliseconds, per
 * the .srt subtitle format). Used anywhere a caption timestamp is
 * shown, so what the user sees matches what Milestone 12's .srt
 * export will eventually produce.
 */
export function formatSrtTimestamp(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) {
    return "--:--:--,---";
  }
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}:${s
    .toString()
    .padStart(2, "0")},${ms.toString().padStart(3, "0")}`;
}

export function formatSrtTimestampRange(
  start: number | null | undefined,
  end: number | null | undefined
): string {
  return `${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}`;
}

interface SrtBlock {
  start: number | null;
  end: number | null;
  text: string;
}

/**
 * Builds a valid .srt file body from final caption blocks (Milestone
 * 12). Unlike the display-only formatSrtTimestamp above, this always
 * resolves to real numeric timestamps -- a missing start falls back to
 * 0 and a missing end falls back to start + 2s, since ".srt" has no
 * concept of "unknown time" the way the UI's "--:--:--,---" does.
 * Blocks with empty/whitespace-only text are skipped and the index
 * numbering stays sequential across whatever's left.
 */
export function buildSrtContent(blocks: SrtBlock[]): string {
  let index = 1;
  const entries: string[] = [];

  for (const block of blocks) {
    const text = block.text.trim();
    if (!text) continue;

    const start = block.start ?? 0;
    const end = block.end ?? start + 2;

    entries.push(
      `${index}\n${formatSrtTimestamp(start)} --> ${formatSrtTimestamp(end)}\n${text}\n`
    );
    index += 1;
  }

  return entries.join("\n");
}

/**
 * Browser-only: builds and triggers a download of an .srt file from
 * caption blocks. Shared by the video detail page's export button
 * (Milestone 12) and the dashboard list's per-project re-download
 * button (Milestone 15) so both produce byte-identical output.
 */
export function downloadSrtFile(fileBaseName: string, blocks: SrtBlock[]): void {
  const srtContent = buildSrtContent(blocks);
  const blob = new Blob([srtContent], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = `${fileBaseName || "captions"}.srt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
