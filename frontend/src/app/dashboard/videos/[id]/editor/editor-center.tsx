"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Maximize, Pause, Play, Volume2, VolumeX } from "lucide-react";
import type { CaptionBlock } from "@/lib/captions";
import { hexToRgba, positionStyle, type CaptionStyle } from "@/lib/caption-style";
import { ThemeToggle } from "@/components/theme-toggle";

const STATUS_STYLES: Record<string, string> = {
  uploaded: "bg-blue-500/15 text-blue-400",
  extracting_audio: "bg-amber-500/15 text-amber-400",
  transcribing: "bg-amber-500/15 text-amber-400",
  cleaning_transcript: "bg-amber-500/15 text-amber-400",
  ready_for_editing: "bg-emerald-500/15 text-emerald-400",
  generating_captions: "bg-amber-500/15 text-amber-400",
  ready_for_preview: "bg-emerald-500/15 text-emerald-400",
  exporting_video: "bg-amber-500/15 text-amber-400",
  completed: "bg-emerald-500/15 text-emerald-400",
  failed: "bg-red-500/15 text-red-400",
};

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function EditorCenter({
  filename,
  status,
  errorMessage,
  videoUrl,
  blocks,
  style,
}: {
  filename: string;
  status: string;
  errorMessage: string | null;
  videoUrl: string | null;
  blocks: CaptionBlock[];
  style: CaptionStyle;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [activeText, setActiveText] = useState("");
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) return;

    function handleTimeUpdate() {
      const t = videoEl!.currentTime;
      setCurrentTime(t);
      const active = blocks.find(
        (b) => b.start !== null && b.end !== null && t >= b.start && t < b.end
      );
      setActiveText(active?.text ?? "");
    }
    function handleLoadedMetadata() {
      setDuration(videoEl!.duration || 0);
    }
    function handlePlay() {
      setIsPlaying(true);
    }
    function handlePause() {
      setIsPlaying(false);
    }

    videoEl.addEventListener("timeupdate", handleTimeUpdate);
    videoEl.addEventListener("seeked", handleTimeUpdate);
    videoEl.addEventListener("loadedmetadata", handleLoadedMetadata);
    videoEl.addEventListener("play", handlePlay);
    videoEl.addEventListener("pause", handlePause);
    return () => {
      videoEl.removeEventListener("timeupdate", handleTimeUpdate);
      videoEl.removeEventListener("seeked", handleTimeUpdate);
      videoEl.removeEventListener("loadedmetadata", handleLoadedMetadata);
      videoEl.removeEventListener("play", handlePlay);
      videoEl.removeEventListener("pause", handlePause);
    };
  }, [blocks]);

  function togglePlay() {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    if (videoEl.paused) videoEl.play();
    else videoEl.pause();
  }

  function toggleMute() {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    videoEl.muted = !videoEl.muted;
    setIsMuted(videoEl.muted);
  }

  function requestFullscreen() {
    videoRef.current?.requestFullscreen?.();
  }

  function seekTo(time: number) {
    const videoEl = videoRef.current;
    if (!videoEl) return;
    videoEl.currentTime = time;
    setCurrentTime(time);
  }

  const textColorStyle =
    style.colorMode === "gradient"
      ? {
          backgroundImage: `linear-gradient(90deg, ${style.gradientFrom}, ${style.gradientTo})`,
          WebkitBackgroundClip: "text" as const,
          backgroundClip: "text" as const,
          color: "transparent",
        }
      : { color: style.fontColor };

  return (
    <div className="flex h-full flex-col bg-background">
      {/* Top bar */}
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/dashboard"
            className="shrink-0 text-xs text-muted-foreground hover:text-foreground hover:underline"
          >
            &larr; Dashboard
          </Link>
          <span className="truncate text-sm font-medium">{filename}</span>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`rounded-full px-2.5 py-1 text-xs font-medium ${
              STATUS_STYLES[status] ?? "bg-muted text-muted-foreground"
            }`}
          >
            {status.replace(/_/g, " ")}
          </span>
          <ThemeToggle />
        </div>
      </div>

      {errorMessage && status === "failed" && (
        <div className="border-b border-red-900/40 bg-red-950/40 px-4 py-2 text-xs text-red-300">
          {errorMessage}
        </div>
      )}

      {/* Video */}
      <div className="flex flex-1 items-center justify-center overflow-hidden bg-black/40 p-6">
        {videoUrl ? (
          <div className="relative max-h-full max-w-full overflow-hidden rounded-lg bg-black shadow-2xl">
            {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
            <video
              ref={videoRef}
              src={videoUrl}
              className="max-h-[70vh] w-auto"
              onClick={togglePlay}
            />
            {activeText && (
              <div
                className="pointer-events-none absolute max-w-[90%] whitespace-pre-line rounded px-3 py-1.5 text-center"
                style={{
                  ...positionStyle(style),
                  fontFamily: `${style.fontFamily}, sans-serif`,
                  fontSize: `${style.fontSize}px`,
                  fontWeight: style.bold ? 700 : 500,
                  fontStyle: style.italic ? "italic" : "normal",
                  textDecoration: style.underline ? "underline" : "none",
                  textAlign: style.textAlign,
                  letterSpacing: `${style.letterSpacing}px`,
                  lineHeight: style.lineHeight,
                  backgroundColor: hexToRgba(style.backgroundColor, style.backgroundOpacity),
                  WebkitTextStroke: style.outline ? "1px rgba(0,0,0,0.85)" : undefined,
                  textShadow: style.textShadow
                    ? "0 1px 3px rgba(0,0,0,0.9), 0 0 2px rgba(0,0,0,0.9)"
                    : "none",
                  ...textColorStyle,
                }}
              >
                {activeText}
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            Video preview isn&apos;t available right now.
          </p>
        )}
      </div>

      {/* Timeline strip */}
      {videoUrl && (
        <div className="border-t border-border px-4 py-3">
          <div
            className="relative h-7 w-full cursor-pointer rounded-md bg-muted"
            onClick={(e) => {
              if (!duration) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = (e.clientX - rect.left) / rect.width;
              seekTo(ratio * duration);
            }}
          >
            {duration > 0 &&
              blocks.map((block, i) => {
                if (block.start === null || block.end === null) return null;
                const left = (block.start / duration) * 100;
                const width = ((block.end - block.start) / duration) * 100;
                return (
                  <div
                    key={i}
                    title={block.text}
                    onClick={(e) => {
                      e.stopPropagation();
                      seekTo(block.start!);
                    }}
                    className="absolute top-1 h-5 rounded-sm bg-primary/40 hover:bg-primary/70"
                    style={{ left: `${left}%`, width: `${Math.max(width, 0.3)}%` }}
                  />
                );
              })}
            {duration > 0 && (
              <div
                className="pointer-events-none absolute top-0 h-full w-0.5 bg-foreground"
                style={{ left: `${(currentTime / duration) * 100}%` }}
              />
            )}
          </div>

          {/* Transport controls */}
          <div className="mt-2.5 flex items-center gap-3">
            <button
              type="button"
              onClick={togglePlay}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground text-background"
            >
              {isPlaying ? <Pause size={14} /> : <Play size={14} className="ml-0.5" />}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
            >
              {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </button>
            <span className="font-mono text-xs text-muted-foreground">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>
            <div className="flex-1" />
            <button
              type="button"
              onClick={requestFullscreen}
              className="flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted"
            >
              <Maximize size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
