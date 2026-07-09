import type { CaptionLine } from "@/app/dashboard/videos/[id]/caption-line-editor";

export interface CaptionBlock {
  start: number | null;
  end: number | null;
  text: string;
}

interface WordTiming {
  word: string;
  start: number | null;
  end: number | null;
}

/** How a transcript is broken into individual caption lines before any
 * multi-line grouping is applied. "chars" caps each line at a character
 * count (never cutting a word); "words" forces a fixed word count per
 * line regardless of length. Mutually exclusive in the editor UI. */
export type CaptionSplitMode = "chars" | "words";

export interface CaptionGenerationOptions {
  splitMode: CaptionSplitMode;
  characterLimit: number; // 10-200 -- used when splitMode === "chars"
  wordsPerCaption: number; // 1-20 -- used when splitMode === "words"
  linesPerCaption: number; // 1-5 -- groups that many split lines into one caption entry
}

function displayText(line: CaptionLine): string {
  return (line.edited_text ?? line.cleaned_text).trim();
}

/**
 * Breaks one caption_lines entry into per-word timings.
 *
 * In "word" transcript mode each entry is already a single word with
 * a real Whisper timestamp, so we use it as-is. In "line" mode an
 * entry covers a whole segment (several words) with only a start/end
 * for the segment as a whole -- we don't have true per-word timing on
 * the cleaned/edited text, so we interpolate evenly across the
 * segment's duration. It's an approximation, but it's monotonic and
 * keeps captions roughly in sync.
 */
function lineToWordTimings(
  line: CaptionLine,
  transcriptMode: "line" | "word"
): WordTiming[] {
  const text = displayText(line);
  if (!text) return [];

  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  if (transcriptMode === "word" || words.length === 1) {
    return [{ word: words.join(" "), start: line.start, end: line.end }];
  }

  const start = line.start ?? 0;
  const end = line.end ?? start;
  const duration = Math.max(0, end - start);

  return words.map((word, i) => ({
    word,
    start: start + (duration * i) / words.length,
    end: start + (duration * (i + 1)) / words.length,
  }));
}

/**
 * Splits a flat word list into lines of at most `characterLimit`
 * characters each, never cutting a word in half. A single word longer
 * than the limit still becomes its own line (word integrity wins over
 * the character limit).
 */
function splitByChars(allWords: WordTiming[], characterLimit: number): CaptionBlock[] {
  const blocks: CaptionBlock[] = [];
  let current: WordTiming[] = [];

  const currentText = (words: WordTiming[]) => words.map((w) => w.word).join(" ");

  for (const word of allWords) {
    const candidate =
      current.length === 0 ? word.word : `${currentText(current)} ${word.word}`;

    if (candidate.length > characterLimit && current.length > 0) {
      blocks.push({
        start: current[0].start,
        end: current[current.length - 1].end,
        text: currentText(current),
      });
      current = [word];
    } else {
      current.push(word);
    }
  }

  if (current.length > 0) {
    blocks.push({
      start: current[0].start,
      end: current[current.length - 1].end,
      text: currentText(current),
    });
  }

  return blocks;
}

/**
 * Splits a flat word list into lines of exactly `wordsPerCaption`
 * words each (the final line may have fewer). Unlike splitByChars,
 * line length in characters is unbounded -- this mode trades line-length
 * consistency for a predictable reading rhythm (VEED-style "N words at
 * a time" captions).
 */
function splitByWords(allWords: WordTiming[], wordsPerCaption: number): CaptionBlock[] {
  const blocks: CaptionBlock[] = [];
  const n = Math.max(1, wordsPerCaption);

  for (let i = 0; i < allWords.length; i += n) {
    const chunk = allWords.slice(i, i + n);
    if (chunk.length === 0) continue;
    blocks.push({
      start: chunk[0].start,
      end: chunk[chunk.length - 1].end,
      text: chunk.map((w) => w.word).join(" "),
    });
  }

  return blocks;
}

/**
 * Groups consecutive single-line caption blocks into multi-line
 * caption entries -- e.g. linesPerCaption=2 joins every 2 lines with a
 * newline under one shared start/end timestamp, like typical
 * multi-line subtitle styling. linesPerCaption=1 is a no-op.
 */
function groupIntoCaptions(lineBlocks: CaptionBlock[], linesPerCaption: number): CaptionBlock[] {
  const n = Math.max(1, linesPerCaption);
  if (n <= 1) return lineBlocks;

  const grouped: CaptionBlock[] = [];
  for (let i = 0; i < lineBlocks.length; i += n) {
    const group = lineBlocks.slice(i, i + n);
    if (group.length === 0) continue;
    grouped.push({
      start: group[0].start,
      end: group[group.length - 1].end,
      text: group.map((b) => b.text).join("\n"),
    });
  }

  return grouped;
}

/**
 * Turns the current transcript into caption blocks per `options`:
 * first splits into single lines (by character limit or fixed word
 * count), then optionally groups multiple lines into each caption
 * entry.
 */
export function generateCaptionBlocks(
  lines: CaptionLine[],
  transcriptMode: "line" | "word",
  options: CaptionGenerationOptions
): CaptionBlock[] {
  const allWords = lines.flatMap((line) => lineToWordTimings(line, transcriptMode));

  const lineBlocks =
    options.splitMode === "words"
      ? splitByWords(allWords, options.wordsPerCaption)
      : splitByChars(allWords, options.characterLimit);

  return groupIntoCaptions(lineBlocks, options.linesPerCaption);
}
