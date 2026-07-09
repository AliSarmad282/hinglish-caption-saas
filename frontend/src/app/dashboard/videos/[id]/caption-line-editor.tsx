"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatSrtTimestampRange } from "@/lib/srt";

export interface CaptionLine {
  start: number | null;
  end: number | null;
  cleaned_text: string;
  edited_text: string | null;
}

function displayText(line: CaptionLine): string {
  return line.edited_text ?? line.cleaned_text;
}

function joinedTranscript(lines: CaptionLine[]): string {
  return lines
    .map(displayText)
    .filter((t) => t.trim().length > 0)
    .join(" ");
}

export function CaptionLineEditor({
  videoId,
  initialLines,
}: {
  videoId: string;
  initialLines: CaptionLine[];
}) {
  const [lines, setLines] = useState<CaptionLine[]>(initialLines);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [draftText, setDraftText] = useState("");
  const [busyIndex, setBusyIndex] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const supabase = createClient();

  async function persist(nextLines: CaptionLine[]) {
    const { error } = await supabase
      .from("transcripts")
      .update({
        caption_lines: nextLines,
        edited_transcript: joinedTranscript(nextLines),
      })
      .eq("video_id", videoId);

    if (error) {
      throw new Error(error.message);
    }
  }

  function startEditing(index: number) {
    setErrorMessage(null);
    setEditingIndex(index);
    setDraftText(displayText(lines[index]));
  }

  function cancelEditing() {
    setEditingIndex(null);
    setDraftText("");
  }

  async function saveLine(index: number) {
    const line = lines[index];
    const trimmed = draftText.trim();
    const nextEditedText = trimmed === line.cleaned_text.trim() ? null : trimmed;

    const nextLines = lines.map((l, i) =>
      i === index ? { ...l, edited_text: nextEditedText } : l
    );

    setBusyIndex(index);
    setErrorMessage(null);
    try {
      await persist(nextLines);
      setLines(nextLines);
      setEditingIndex(null);
      setDraftText("");
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not save this line."
      );
    } finally {
      setBusyIndex(null);
    }
  }

  async function resetLine(index: number) {
    const nextLines = lines.map((l, i) =>
      i === index ? { ...l, edited_text: null } : l
    );

    setBusyIndex(index);
    setErrorMessage(null);
    try {
      await persist(nextLines);
      setLines(nextLines);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not reset this line."
      );
    } finally {
      setBusyIndex(null);
    }
  }

  return (
    <div className="divide-y divide-border rounded-lg border border-border">
      {errorMessage && (
        <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
          {errorMessage}
        </p>
      )}
      {lines.map((line, index) => {
        const isEditing = editingIndex === index;
        const isEdited = line.edited_text !== null;
        const isBusy = busyIndex === index;

        return (
          <div key={index} className="flex gap-3 px-4 py-3">
            <span className="mt-0.5 w-[168px] shrink-0 whitespace-nowrap rounded bg-muted px-1.5 py-0.5 text-[10px] font-mono leading-relaxed text-muted-foreground">
              {formatSrtTimestampRange(line.start, line.end)}
            </span>

            <div className="min-w-0 flex-1">
              {isEditing ? (
                <div className="flex flex-col gap-2">
                  <textarea
                    autoFocus
                    value={draftText}
                    onChange={(e) => setDraftText(e.target.value)}
                    rows={2}
                    className="w-full resize-y rounded-md border border-border bg-background p-2 text-sm leading-relaxed focus:outline-none focus:ring-1 focus:ring-ring"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => saveLine(index)}
                      disabled={isBusy}
                      className="rounded-md bg-foreground px-3 py-1 text-xs font-medium text-background disabled:opacity-50"
                    >
                      {isBusy ? "Saving..." : "Save"}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditing}
                      disabled={isBusy}
                      className="rounded-md px-3 py-1 text-xs font-medium text-muted-foreground hover:bg-muted disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onClick={() => startEditing(index)}
                  className="cursor-text rounded-md text-sm leading-relaxed hover:bg-muted/50"
                >
                  {displayText(line) || (
                    <span className="text-muted-foreground">(empty line)</span>
                  )}
                </div>
              )}

              {!isEditing && isEdited && (
                <div className="mt-1 flex items-center gap-2">
                  <span className="text-[10px] font-medium uppercase tracking-wide text-amber-600">
                    Edited
                  </span>
                  <button
                    type="button"
                    onClick={() => resetLine(index)}
                    disabled={isBusy}
                    className="text-[11px] text-muted-foreground underline decoration-dotted hover:text-foreground disabled:opacity-50"
                  >
                    {isBusy ? "Resetting..." : "Reset to AI version"}
                  </button>
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
