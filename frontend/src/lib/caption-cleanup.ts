import type { CaptionBlock } from "./captions";

/**
 * Editor redesign: the "Actions" toggles in the Captions tool panel
 * (Remove Punctuation / Remove Emphasis / Remove Gaps in Captions /
 * Remove Emojis). These are pure text/timing transforms applied to
 * the currently generated caption blocks -- they don't touch the
 * underlying transcript, so "Reset to AI version" in the transcript
 * editor is always still available as an undo path.
 */
export interface CleanupOptions {
  removePunctuation: boolean;
  removeEmphasis: boolean;
  removeGaps: boolean;
  removeEmojis: boolean;
}

export const DEFAULT_CLEANUP_OPTIONS: CleanupOptions = {
  removePunctuation: false,
  removeEmphasis: false,
  removeGaps: false,
  removeEmojis: false,
};

// Common sentence/clause punctuation. Deliberately keeps apostrophes
// out of contractions readable ("aap ka" stays fine either way since
// Roman Urdu rarely uses apostrophes) -- straightforward strip of the
// standard set VEED-style tools remove.
const PUNCTUATION_RE = /[.,!?;:"'()\[\]{}<>\-–—_/\\|~`^*+=]/g;

// Covers the common emoji unicode blocks (emoticons, symbols &
// pictographs, transport, supplemental symbols, dingbats, and
// variation selectors/ZWJ used to combine them) without pulling in an
// external dependency.
const EMOJI_RE =
  /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}️‍]/gu;

// Markdown-style emphasis markers (*bold*, _italic_) -- our AI cleanup
// never adds these, but transcripts can contain arbitrary text (manual
// edits, future features), so this is a real no-op-safe transform
// rather than dead code.
const EMPHASIS_MARKERS_RE = /[*_]{1,3}/g;

function collapseSpaces(text: string): string {
  return text.replace(/\s{2,}/g, " ").trim();
}

export function stripPunctuation(text: string): string {
  return collapseSpaces(text.replace(PUNCTUATION_RE, ""));
}

export function stripEmojis(text: string): string {
  return collapseSpaces(text.replace(EMOJI_RE, ""));
}

export function stripEmphasisMarkers(text: string): string {
  return collapseSpaces(text.replace(EMPHASIS_MARKERS_RE, ""));
}

/**
 * Extends each block's end time to the next block's start, closing
 * dead air between consecutive captions so text stays on screen
 * continuously. Never overlaps into the next block's own start.
 */
export function removeGapsFromBlocks(blocks: CaptionBlock[]): CaptionBlock[] {
  return blocks.map((block, i) => {
    const next = blocks[i + 1];
    if (!next || block.end === null || next.start === null) return block;
    if (next.start <= block.end) return block;
    return { ...block, end: next.start };
  });
}

/**
 * Applies whichever cleanup toggles are on, in a fixed order so the
 * result is deterministic regardless of which order the user flipped
 * switches in.
 */
export function applyCleanupOptions(
  blocks: CaptionBlock[],
  options: CleanupOptions
): CaptionBlock[] {
  let result = blocks;

  if (options.removePunctuation || options.removeEmphasis || options.removeEmojis) {
    result = result.map((block) => {
      let text = block.text;
      if (options.removeEmphasis) text = stripEmphasisMarkers(text);
      if (options.removePunctuation) text = stripPunctuation(text);
      if (options.removeEmojis) text = stripEmojis(text);
      return { ...block, text };
    });
  }

  if (options.removeGaps) {
    result = removeGapsFromBlocks(result);
  }

  return result;
}
