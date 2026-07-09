"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  formatBytes,
  MAX_UPLOAD_BYTES,
  sanitizeFilename,
  uploadFileWithProgress,
  validateVideoFile,
} from "@/lib/uploads";
import { captureVideoThumbnail } from "@/lib/thumbnails";
import { startAudioExtraction } from "@/lib/api";
import { Button } from "@/components/ui/button";

type UploadState =
  | { status: "idle" }
  | { status: "selected" }
  | { status: "uploading"; percent: number }
  | { status: "processing" }
  | { status: "error"; message: string }
  | { status: "done" };

type TranscriptMode = "line" | "word";

const MIN_CHARS_PER_LINE = 10;
const MAX_CHARS_PER_LINE = 50;
const DEFAULT_CHARS_PER_LINE = 25;

const MIN_LINES_PER_CAPTION = 1;
const MAX_LINES_PER_CAPTION = 5;
const DEFAULT_LINES_PER_CAPTION = 1;

export function UploadVideo() {
  const [state, setState] = useState<UploadState>({ status: "idle" });
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  // Nothing is pre-selected -- the user has to pick explicitly.
  const [transcriptMode, setTranscriptMode] = useState<TranscriptMode | null>(null);
  const [charsPerLine, setCharsPerLine] = useState(DEFAULT_CHARS_PER_LINE);
  const [linesPerCaption, setLinesPerCaption] = useState(DEFAULT_LINES_PER_CAPTION);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const supabase = createClient();

  // Avoid leaking object URLs if the component unmounts mid-preview.
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleFileSelected(selectedFile: File) {
    const validation = validateVideoFile(selectedFile);
    if (!validation.valid) {
      setState({ status: "error", message: validation.error! });
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(selectedFile);
    setPreviewUrl(URL.createObjectURL(selectedFile));
    setTranscriptMode(null);
    setCharsPerLine(DEFAULT_CHARS_PER_LINE);
    setLinesPerCaption(DEFAULT_LINES_PER_CAPTION);
    setState({ status: "selected" });
  }

  function resetSelection() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(null);
    setPreviewUrl(null);
    setTranscriptMode(null);
    setCharsPerLine(DEFAULT_CHARS_PER_LINE);
    setLinesPerCaption(DEFAULT_LINES_PER_CAPTION);
    setState({ status: "idle" });
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  // Once a transcript style is picked, everything else (chars/lines
  // sliders) already has a valid default value -- nothing further to
  // choose for the upload to be considered ready.
  const isSelectionValid = transcriptMode !== null;

  async function confirmUpload() {
    if (!file || !transcriptMode || !isSelectionValid) return;

    setState({ status: "uploading", percent: 0 });

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setState({
          status: "error",
          message: "You must be logged in to upload a video.",
        });
        return;
      }

      const objectPath = `${user.id}/${Date.now()}-${sanitizeFilename(file.name)}`;

      const { data: signedUpload, error: signError } = await supabase.storage
        .from("videos")
        .createSignedUploadUrl(objectPath);

      if (signError || !signedUpload) {
        throw new Error(signError?.message ?? "Could not prepare upload.");
      }

      await uploadFileWithProgress(signedUpload.signedUrl, file, (percent) => {
        setState({ status: "uploading", percent });
      });

      setState({ status: "processing" });

      // Best-effort: a failed thumbnail should never block the upload
      // itself from being saved.
      let thumbnailUrl: string | null = null;
      try {
        const thumbBlob = await captureVideoThumbnail(file);
        const thumbPath = `${user.id}/${Date.now()}-thumb.jpg`;
        const { error: thumbUploadError } = await supabase.storage
          .from("thumbnails")
          .upload(thumbPath, thumbBlob, {
            contentType: "image/jpeg",
            upsert: false,
          });

        if (!thumbUploadError) {
          const { data: publicUrl } = supabase.storage
            .from("thumbnails")
            .getPublicUrl(thumbPath);
          thumbnailUrl = publicUrl.publicUrl;
        }
      } catch {
        // Thumbnail generation can fail for lots of harmless reasons
        // (codec quirks, very short clips, browser support). Ignore.
      }

      const { data: insertedVideo, error: insertError } = await supabase
        .from("videos")
        .insert({
          user_id: user.id,
          // Storage object path (not a public URL, since the bucket is
          // private). Resolved to a signed URL when needed for playback.
          original_video_url: objectPath,
          thumbnail_url: thumbnailUrl,
          status: "uploaded",
          // Decided once, up front -- the backend only runs AI cleanup
          // at this granularity so we're not paying to generate both.
          transcript_mode: transcriptMode,
          // Only meaningful for line mode -- characters-per-line is the
          // only length control now, plus how many of those lines get
          // grouped into one caption block.
          characters_per_line: transcriptMode === "line" ? charsPerLine : null,
          lines_per_caption: transcriptMode === "line" ? linesPerCaption : null,
        })
        .select("id")
        .single();

      if (insertError || !insertedVideo) {
        throw new Error(insertError?.message ?? "Could not save video record.");
      }

      // Kick off Milestone 4's audio extraction. Best-effort: if this
      // call fails (e.g. backend is down), the video is still saved
      // in "uploaded" status -- it just won't auto-progress yet.
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session) {
          await startAudioExtraction(insertedVideo.id, session.access_token);
        }
      } catch {
        // Swallow -- the upload itself succeeded, which is what matters here.
      }

      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setFile(null);
      setPreviewUrl(null);
      setState({ status: "done" });
      router.refresh();
    } catch (err) {
      setState({
        status: "error",
        message: err instanceof Error ? err.message : "Upload failed.",
      });
    }
  }

  const isBusy = state.status === "uploading" || state.status === "processing";
  const canRetry = state.status === "selected" || state.status === "error";
  const showPreview = canRetry || isBusy;

  return (
    <div className="rounded-lg border border-border p-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-medium">Upload a video</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            MP4 only, up to {formatBytes(MAX_UPLOAD_BYTES)}.
          </p>
        </div>
        {!file && !isBusy && (
          <Button size="sm" onClick={() => inputRef.current?.click()}>
            Choose file
          </Button>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,.mp4"
          className="hidden"
          onChange={(e) => {
            const selectedFile = e.target.files?.[0];
            if (selectedFile) handleFileSelected(selectedFile);
          }}
        />
      </div>

      {showPreview && previewUrl && (
        <div className="mt-4 space-y-4">
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video
            src={previewUrl}
            controls
            className="max-h-64 w-full rounded-lg border border-border bg-black"
          />

          <fieldset disabled={isBusy}>
            <legend className="text-xs font-medium">
              Transcript style <span className="text-red-600">*</span>
            </legend>
            <p className="mt-1 text-xs text-muted-foreground">
              Choose once -- this decides how AI cleanup runs, so pick
              the one you actually need.
            </p>
            <div className="mt-2 flex gap-4">
              <label className="flex cursor-pointer items-start gap-2 text-xs">
                <input
                  type="radio"
                  name="transcriptMode"
                  value="line"
                  checked={transcriptMode === "line"}
                  onChange={() => setTranscriptMode("line")}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium">Line by line</span>
                  <span className="block text-muted-foreground">
                    Grouped caption lines (cheaper, recommended)
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 text-xs">
                <input
                  type="radio"
                  name="transcriptMode"
                  value="word"
                  checked={transcriptMode === "word"}
                  onChange={() => setTranscriptMode("word")}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-medium">Word by word</span>
                  <span className="block text-muted-foreground">
                    Every word cleaned + timestamped (more AI tokens)
                  </span>
                </span>
              </label>
            </div>
          </fieldset>

          {transcriptMode === "line" && (
            <fieldset disabled={isBusy} className="border-t border-border pt-4">
              <legend className="text-xs font-medium">Line length</legend>

              <div className="mt-2 flex items-center gap-3">
                <span className="w-32 shrink-0 text-xs text-muted-foreground">
                  Characters per line
                </span>
                <input
                  type="range"
                  min={MIN_CHARS_PER_LINE}
                  max={MAX_CHARS_PER_LINE}
                  value={charsPerLine}
                  onChange={(e) => setCharsPerLine(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="w-20 shrink-0 text-right text-xs text-muted-foreground">
                  {charsPerLine} chars
                </span>
              </div>

              <div className="mt-3 flex items-center gap-3">
                <span className="w-32 shrink-0 text-xs text-muted-foreground">
                  Lines per caption
                </span>
                <input
                  type="range"
                  min={MIN_LINES_PER_CAPTION}
                  max={MAX_LINES_PER_CAPTION}
                  value={linesPerCaption}
                  onChange={(e) => setLinesPerCaption(Number(e.target.value))}
                  className="flex-1"
                />
                <span className="w-20 shrink-0 text-right text-xs text-muted-foreground">
                  {linesPerCaption} {linesPerCaption === 1 ? "line" : "lines"}
                </span>
              </div>

              <p className="mt-2 text-xs text-muted-foreground">
                A line never cuts a word in half.
              </p>
            </fieldset>
          )}

          {canRetry && (
            <div>
              <div className="flex gap-2">
                <Button size="sm" onClick={confirmUpload} disabled={!isSelectionValid}>
                  {state.status === "error" ? "Retry upload" : "Upload"}
                </Button>
                <Button size="sm" variant="outline" onClick={resetSelection}>
                  Cancel
                </Button>
              </div>
              {!isSelectionValid && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Choose a transcript style to continue.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {state.status === "uploading" && (
        <div className="mt-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="truncate">{file?.name}</span>
            <span>{state.percent}%</span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full rounded-full bg-primary transition-all"
              style={{ width: `${state.percent}%` }}
            />
          </div>
        </div>
      )}

      {state.status === "processing" && (
        <p className="mt-3 text-sm text-muted-foreground">
          Generating thumbnail for {file?.name}...
        </p>
      )}

      {state.status === "error" && (
        <p className="mt-3 text-sm text-red-600" role="alert">
          {state.message}
        </p>
      )}

      {state.status === "done" && (
        <p className="mt-3 text-sm text-emerald-600">Upload complete.</p>
      )}
    </div>
  );
}
