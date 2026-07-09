"use client";

import { useMemo, useRef, useState } from "react";
import { Clock3, RotateCcw } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  generateCaptionBlocks,
  type CaptionBlock,
  type CaptionSplitMode,
} from "@/lib/captions";
import { applyCleanupOptions, type CleanupOptions } from "@/lib/caption-cleanup";
import type { CaptionLine } from "../caption-line-editor";

const MIN_CHAR_LIMIT = 10;
const MAX_CHAR_LIMIT = 200;
const DEFAULT_CHAR_LIMIT = 30;

const MIN_WORDS = 1;
const MAX_WORDS = 20;
const DEFAULT_WORDS = 5;

const MAX_DELAY = 5;

type Tab = "captions" | "tools";

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}m ${s}s`;
}

function formatDelay(seconds: number): string {
  if (Math.abs(seconds) < 0.05) return "No delay";
  const sign = seconds > 0 ? "+" : "";
  return `${sign}${seconds.toFixed(1)}s`;
}

function formatTimestamp(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "--:--";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-3 rounded-md border border-border p-3">
      <div className="min-w-0">
        <p className="text-xs font-medium">{label}</p>
        <p className="mt-0.5 text-[11px] text-muted-foreground">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
          checked ? "bg-primary" : "bg-muted"
        }`}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
            checked ? "translate-x-4" : "translate-x-0.5"
          }`}
        />
      </button>
    </div>
  );
}

/** A labeled range slider -- the "up/down" control used throughout the
 * Caption Tools tab in place of dropdowns/free-text inputs, so every
 * numeric setting here shares the same drag-to-adjust interaction. */
function SliderField({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  disabled,
  onChange,
  onReset,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  disabled?: boolean;
  onChange: (v: number) => void;
  onReset?: () => void;
}) {
  return (
    <label className={`flex flex-col gap-1.5 text-xs ${disabled ? "opacity-40" : ""}`}>
      <div className="flex items-center justify-between">
        <span className="text-muted-foreground">{label}</span>
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-[11px] text-foreground">
            {value}
            {unit}
          </span>
          {onReset && (
            <button
              type="button"
              title="Reset to default"
              onClick={onReset}
              disabled={disabled}
              className="rounded-md border border-border p-1 text-muted-foreground transition-colors hover:bg-accent disabled:pointer-events-none"
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full"
      />
    </label>
  );
}

export function CaptionsToolPanel({
  videoId,
  transcriptMode,
  captionLines,
  initialCharacterLimit,
  initialSplitMode,
  initialWordsPerCaption,
  initialLinesPerCaption,
  baseBlocks,
  onBlocksChange,
  cleanupOptions,
  onCleanupOptionsChange,
}: {
  videoId: string;
  transcriptMode: "line" | "word";
  captionLines: CaptionLine[] | null;
  initialCharacterLimit: number | null;
  initialSplitMode: CaptionSplitMode;
  initialWordsPerCaption: number | null;
  initialLinesPerCaption: number | null;
  baseBlocks: CaptionBlock[];
  onBlocksChange: (blocks: CaptionBlock[]) => void;
  cleanupOptions: CleanupOptions;
  onCleanupOptionsChange: (options: CleanupOptions) => void;
}) {
  const [activeTab, setActiveTab] = useState<Tab>("captions");

  // Words (fixed word count per line) and Max Chars (character limit
  // per line) are mutually exclusive split modes, toggled by the
  // "Split by word count" switch. Both sliders keep their own value at
  // all times so flipping the switch back and forth never loses what
  // you'd set on the other one.
  const [useWordSplit, setUseWordSplit] = useState(initialSplitMode === "words");
  const [wordsPerCaptionValue, setWordsPerCaptionValue] = useState(
    Math.min(MAX_WORDS, Math.max(MIN_WORDS, initialWordsPerCaption ?? DEFAULT_WORDS))
  );
  const [charLimit, setCharLimit] = useState(
    Math.min(MAX_CHAR_LIMIT, Math.max(MIN_CHAR_LIMIT, initialCharacterLimit ?? DEFAULT_CHAR_LIMIT))
  );
  const [linesPerCaption, setLinesPerCaption] = useState<number>(
    Math.min(5, Math.max(1, initialLinesPerCaption ?? 1))
  );

  const splitMode: CaptionSplitMode = useWordSplit ? "words" : "chars";

  const [isGenerating, setIsGenerating] = useState(false);
  const [isApplyingCleanup, setIsApplyingCleanup] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Caption Delay Control -- baked in immediately (like the Actions
  // toggles below): moving the slider shifts every block's start/end
  // and persists that as the new baseline. `committedDelay` tracks how
  // much of the visible slider value has actually been written so a
  // further drag only applies the incremental difference.
  const [delayValue, setDelayValue] = useState(0);
  const committedDelay = useRef(0);
  const [isApplyingDelay, setIsApplyingDelay] = useState(false);

  const supabase = createClient();

  async function handleRegenerate() {
    if (!captionLines || captionLines.length === 0) {
      setErrorMessage("No transcript available to generate captions from yet.");
      return;
    }

    setIsGenerating(true);
    setErrorMessage(null);
    try {
      await supabase.from("videos").update({ status: "generating_captions" }).eq("id", videoId);

      const { data: transcript, error: fetchError } = await supabase
        .from("transcripts")
        .select("caption_lines")
        .eq("video_id", videoId)
        .maybeSingle();
      if (fetchError) throw new Error(fetchError.message);

      const lines = (transcript?.caption_lines as CaptionLine[] | null) ?? captionLines;
      const newBlocks = generateCaptionBlocks(lines, transcriptMode, {
        splitMode,
        characterLimit: charLimit,
        wordsPerCaption: wordsPerCaptionValue,
        linesPerCaption,
      });

      const { error: upsertError } = await supabase.from("captions").upsert(
        {
          video_id: videoId,
          caption_data: newBlocks,
          character_limit: charLimit,
          split_mode: splitMode,
          words_per_caption: wordsPerCaptionValue,
          lines_per_caption: linesPerCaption,
        },
        { onConflict: "video_id" }
      );
      if (upsertError) throw new Error(upsertError.message);

      onBlocksChange(newBlocks);
      // A fresh generation has no delay applied yet.
      committedDelay.current = 0;
      setDelayValue(0);
      await supabase.from("videos").update({ status: "ready_for_preview" }).eq("id", videoId);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not generate captions.");
      await supabase.from("videos").update({ status: "ready_for_editing" }).eq("id", videoId);
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleCleanupToggle(next: CleanupOptions) {
    onCleanupOptionsChange(next);
    if (baseBlocks.length === 0) return;

    setIsApplyingCleanup(true);
    try {
      const cleaned = applyCleanupOptions(baseBlocks, next);
      const { error } = await supabase
        .from("captions")
        .update({ caption_data: cleaned })
        .eq("video_id", videoId);
      if (!error) {
        onBlocksChange(cleaned);
      }
    } finally {
      setIsApplyingCleanup(false);
    }
  }

  async function commitDelay(target: number) {
    const clamped = Math.max(-MAX_DELAY, Math.min(MAX_DELAY, target));
    setDelayValue(clamped);

    const delta = clamped - committedDelay.current;
    if (Math.abs(delta) < 0.01 || baseBlocks.length === 0) {
      committedDelay.current = clamped;
      return;
    }

    setIsApplyingDelay(true);
    const shifted = baseBlocks.map((block) => ({
      ...block,
      start: block.start !== null ? Math.max(0, block.start + delta) : block.start,
      end: block.end !== null ? Math.max(0, block.end + delta) : block.end,
    }));

    const { error } = await supabase
      .from("captions")
      .update({ caption_data: shifted })
      .eq("video_id", videoId);

    if (!error) {
      onBlocksChange(shifted);
      committedDelay.current = clamped;
    } else {
      // Roll the visible slider back if the write failed.
      setDelayValue(committedDelay.current);
    }
    setIsApplyingDelay(false);
  }

  // baseBlocks is the persisted baseline, but right after a fresh
  // regenerate it can briefly lag behind already-on cleanup toggles
  // (those bake into baseBlocks async) -- re-deriving the displayed
  // list the same way EditorCenter's preview does keeps this list
  // showing exactly what's on screen and in the export.
  const displayBlocks = useMemo(
    () => applyCleanupOptions(baseBlocks, cleanupOptions),
    [baseBlocks, cleanupOptions]
  );

  const totalDuration =
    baseBlocks.length > 0
      ? (baseBlocks[baseBlocks.length - 1].end ?? 0) - (baseBlocks[0].start ?? 0)
      : 0;
  const avgChars =
    baseBlocks.length > 0
      ? Math.round(baseBlocks.reduce((sum, b) => sum + b.text.length, 0) / baseBlocks.length)
      : 0;

  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <div>
        <h2 className="text-sm font-semibold">Captions</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {transcriptMode === "word" ? "Word by word" : "Line by line"} transcript
        </p>
      </div>

      <div className="flex gap-1 rounded-md border border-border p-1">
        <button
          type="button"
          onClick={() => setActiveTab("captions")}
          className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
            activeTab === "captions"
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:bg-accent/60"
          }`}
        >
          Captions ({displayBlocks.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("tools")}
          className={`flex-1 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
            activeTab === "tools"
              ? "bg-accent text-foreground"
              : "text-muted-foreground hover:bg-accent/60"
          }`}
        >
          Caption Tools
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {activeTab === "captions" &&
          (displayBlocks.length === 0 ? (
            <p className="rounded-md border border-dashed border-border p-3 text-[11px] text-muted-foreground">
              No captions yet -- open the Caption Tools tab and generate them from the transcript.
            </p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {displayBlocks.map((block, i) => (
                <div key={i} className="rounded-md border border-border p-2">
                  <p className="font-mono text-[10px] text-muted-foreground">
                    {formatTimestamp(block.start)} &ndash; {formatTimestamp(block.end)}
                  </p>
                  <p className="mt-1 whitespace-pre-line text-xs">{block.text}</p>
                </div>
              ))}
            </div>
          ))}

        {activeTab === "tools" && (
          <div className="flex flex-col gap-5">
            <section>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Display settings
              </h3>
              <p className="mb-3 text-[11px] text-muted-foreground">
                Captions are split without ever cutting a word in the middle.
              </p>

              <ToggleRow
                label="Split by word count"
                description="Force a fixed number of words per line instead of a character limit"
                checked={useWordSplit}
                onChange={setUseWordSplit}
              />

              <div className="mt-3 flex flex-col gap-3">
                <SliderField
                  label="Words per line"
                  value={wordsPerCaptionValue}
                  min={MIN_WORDS}
                  max={MAX_WORDS}
                  disabled={!useWordSplit}
                  onChange={setWordsPerCaptionValue}
                />
                <SliderField
                  label="Max characters per line"
                  value={charLimit}
                  min={MIN_CHAR_LIMIT}
                  max={MAX_CHAR_LIMIT}
                  disabled={useWordSplit}
                  onChange={setCharLimit}
                  onReset={() => setCharLimit(DEFAULT_CHAR_LIMIT)}
                />
                <SliderField
                  label="Lines per caption"
                  value={linesPerCaption}
                  min={1}
                  max={5}
                  onChange={setLinesPerCaption}
                />
              </div>

              <button
                type="button"
                onClick={handleRegenerate}
                disabled={isGenerating}
                className="mt-3 w-full rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-50"
              >
                {isGenerating ? "Generating..." : hasBlocksLabel(baseBlocks)}
              </button>
              {errorMessage && <p className="mt-2 text-[11px] text-red-500">{errorMessage}</p>}
            </section>

            <section>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Actions
                </h3>
                {isApplyingCleanup && (
                  <span className="text-[10px] text-muted-foreground">Applying...</span>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <ToggleRow
                  label="Remove Punctuation"
                  description="Strip all punctuation for a cleaner, minimal look"
                  checked={cleanupOptions.removePunctuation}
                  onChange={(v) => handleCleanupToggle({ ...cleanupOptions, removePunctuation: v })}
                />
                <ToggleRow
                  label="Remove Emphasis"
                  description="Remove emphasis markers for uniform appearance"
                  checked={cleanupOptions.removeEmphasis}
                  onChange={(v) => handleCleanupToggle({ ...cleanupOptions, removeEmphasis: v })}
                />
                <ToggleRow
                  label="Remove Gaps in Captions"
                  description="Eliminate gaps between captions for seamless flow"
                  checked={cleanupOptions.removeGaps}
                  onChange={(v) => handleCleanupToggle({ ...cleanupOptions, removeGaps: v })}
                />
                <ToggleRow
                  label="Remove Emojis"
                  description="Remove all emojis from captions"
                  checked={cleanupOptions.removeEmojis}
                  onChange={(v) => handleCleanupToggle({ ...cleanupOptions, removeEmojis: v })}
                />
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Timing
              </h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-md border border-border p-2">
                  <p className="text-sm font-semibold">{baseBlocks.length}</p>
                  <p className="text-[10px] text-muted-foreground">captions</p>
                </div>
                <div className="rounded-md border border-border p-2">
                  <p className="text-sm font-semibold">{formatDuration(totalDuration)}</p>
                  <p className="text-[10px] text-muted-foreground">span</p>
                </div>
                <div className="rounded-md border border-border p-2">
                  <p className="text-sm font-semibold">{avgChars}</p>
                  <p className="text-[10px] text-muted-foreground">avg chars</p>
                </div>
              </div>

              <div className="mt-3 rounded-md border border-border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <div className="mt-0.5 rounded-md bg-muted p-1.5 text-muted-foreground">
                      <Clock3 size={14} />
                    </div>
                    <div>
                      <p className="text-xs font-medium">Caption Delay Control</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Shift all captions earlier or later in time
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className={`text-[11px] font-medium ${
                        Math.abs(delayValue) < 0.05 ? "text-muted-foreground" : "text-primary"
                      }`}
                    >
                      {isApplyingDelay ? "Applying..." : formatDelay(delayValue)}
                    </span>
                    <button
                      type="button"
                      title="Reset delay"
                      onClick={() => commitDelay(0)}
                      className="rounded-md border border-border p-1 text-muted-foreground transition-colors hover:bg-accent"
                    >
                      <RotateCcw size={12} />
                    </button>
                  </div>
                </div>
                <input
                  type="range"
                  min={-MAX_DELAY}
                  max={MAX_DELAY}
                  step={0.1}
                  value={delayValue}
                  onChange={(e) => setDelayValue(Number(e.target.value))}
                  onMouseUp={(e) => commitDelay(Number((e.target as HTMLInputElement).value))}
                  onTouchEnd={(e) => commitDelay(Number((e.target as HTMLInputElement).value))}
                  onKeyUp={(e) => commitDelay(Number((e.target as HTMLInputElement).value))}
                  className="mt-3 w-full"
                />
                <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>-{MAX_DELAY}s</span>
                  <span>+{MAX_DELAY}s</span>
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function hasBlocksLabel(blocks: CaptionBlock[]): string {
  return blocks.length > 0 ? "Regenerate captions" : "Generate captions";
}
