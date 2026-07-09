import { CaptionLineEditor, type CaptionLine } from "../caption-line-editor";

export function TranscriptToolPanel({
  videoId,
  captionLines,
}: {
  videoId: string;
  captionLines: CaptionLine[] | null;
}) {
  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <div>
        <h2 className="text-sm font-semibold">Transcript</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Click any line to edit its text. Regenerate captions from the Captions tool
          afterwards to pick up your edits.
        </p>
      </div>

      {captionLines && captionLines.length > 0 ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <CaptionLineEditor videoId={videoId} initialLines={captionLines} />
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          No transcript available yet -- this fills in automatically once processing
          finishes.
        </p>
      )}
    </div>
  );
}
