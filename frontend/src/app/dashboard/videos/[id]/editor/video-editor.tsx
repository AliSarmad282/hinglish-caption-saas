"use client";

import { useMemo, useState } from "react";
import { Captions, FileText } from "lucide-react";
import type { CaptionBlock } from "@/lib/captions";
import type { CaptionLine } from "../caption-line-editor";
import {
  DEFAULT_CAPTION_STYLE,
  type CaptionStyle,
} from "@/lib/caption-style";
import {
  DEFAULT_CLEANUP_OPTIONS,
  applyCleanupOptions,
  type CleanupOptions,
} from "@/lib/caption-cleanup";
import { EditorCenter } from "./editor-center";
import { CaptionsToolPanel } from "./captions-tool-panel";
import { TranscriptToolPanel } from "./transcript-tool-panel";
import { TextStyleTab } from "./text-style-tab";
import { TemplatesTab } from "./templates-tab";
import { ExportTab } from "./export-tab";
import { ComingSoonTab } from "./coming-soon-tab";

type LeftTool = "captions" | "transcript" | null;
type RightTab = "text" | "templates" | "export" | "transitions" | "ai-audio";

const RIGHT_TABS: { id: RightTab; label: string }[] = [
  { id: "text", label: "Text" },
  { id: "templates", label: "Templates" },
  { id: "export", label: "Export" },
  { id: "transitions", label: "Transitions" },
  { id: "ai-audio", label: "AI Audio" },
];

export function VideoEditor({
  videoId,
  filename,
  status,
  errorMessage,
  videoUrl,
  exportedVideoDownloadUrl,
  transcriptMode,
  captionLines,
  initialCaptionData,
  initialCharacterLimit,
  initialStyle,
  initialSplitMode,
  initialWordsPerCaption,
  initialLinesPerCaption,
}: {
  videoId: string;
  filename: string;
  status: string;
  errorMessage: string | null;
  videoUrl: string | null;
  exportedVideoDownloadUrl: string | null;
  transcriptMode: "line" | "word";
  captionLines: CaptionLine[] | null;
  initialCaptionData: CaptionBlock[] | null;
  initialCharacterLimit: number | null;
  initialStyle: CaptionStyle | null;
  initialSplitMode: "chars" | "words";
  initialWordsPerCaption: number | null;
  initialLinesPerCaption: number | null;
}) {
  const [leftTool, setLeftTool] = useState<LeftTool>("captions");
  const [rightTab, setRightTab] = useState<RightTab>("text");

  const savedStyle = initialStyle ?? DEFAULT_CAPTION_STYLE;
  const [style, setStyle] = useState<CaptionStyle>(savedStyle);

  const [baseBlocks, setBaseBlocks] = useState<CaptionBlock[]>(
    initialCaptionData ?? []
  );
  const [cleanupOptions, setCleanupOptions] = useState<CleanupOptions>(
    DEFAULT_CLEANUP_OPTIONS
  );

  const displayedBlocks = useMemo(
    () => applyCleanupOptions(baseBlocks, cleanupOptions),
    [baseBlocks, cleanupOptions]
  );

  const hasCaptions = baseBlocks.length > 0;

  return (
    <div className="dark flex h-screen w-full flex-col overflow-hidden bg-background text-foreground">
      <div className="flex min-h-0 flex-1">
        {/* Left icon rail + tool panel */}
        <div className="flex shrink-0 border-r border-border">
          <nav className="flex w-16 flex-col items-center gap-1 border-r border-border py-4">
            <button
              type="button"
              onClick={() => setLeftTool(leftTool === "captions" ? null : "captions")}
              className={`flex w-12 flex-col items-center gap-1 rounded-md py-2 text-[10px] font-medium transition-colors ${
                leftTool === "captions"
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/60"
              }`}
            >
              <Captions size={18} />
              Captions
            </button>
            <button
              type="button"
              onClick={() => setLeftTool(leftTool === "transcript" ? null : "transcript")}
              className={`flex w-12 flex-col items-center gap-1 rounded-md py-2 text-[10px] font-medium transition-colors ${
                leftTool === "transcript"
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent/60"
              }`}
            >
              <FileText size={18} />
              Transcript
            </button>
          </nav>

          {leftTool && (
            <div className="w-[340px] overflow-y-auto">
              {leftTool === "captions" && (
                <CaptionsToolPanel
                  videoId={videoId}
                  transcriptMode={transcriptMode}
                  captionLines={captionLines}
                  initialCharacterLimit={initialCharacterLimit}
                  initialSplitMode={initialSplitMode}
                  initialWordsPerCaption={initialWordsPerCaption}
                  initialLinesPerCaption={initialLinesPerCaption}
                  baseBlocks={baseBlocks}
                  onBlocksChange={setBaseBlocks}
                  cleanupOptions={cleanupOptions}
                  onCleanupOptionsChange={setCleanupOptions}
                />
              )}
              {leftTool === "transcript" && (
                <TranscriptToolPanel videoId={videoId} captionLines={captionLines} />
              )}
            </div>
          )}
        </div>

        {/* Center: video + timeline */}
        <div className="min-w-0 flex-1">
          <EditorCenter
            filename={filename}
            status={status}
            errorMessage={errorMessage}
            videoUrl={videoUrl}
            blocks={displayedBlocks}
            style={style}
          />
        </div>

        {/* Right: style/tools panel */}
        <div className="flex w-[360px] shrink-0 flex-col border-l border-border">
          <div className="flex items-center gap-1 overflow-x-auto border-b border-border px-2 py-2">
            {RIGHT_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRightTab(tab.id)}
                className={`shrink-0 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  rightTab === tab.id
                    ? "bg-accent text-foreground"
                    : "text-muted-foreground hover:bg-accent/60"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {rightTab === "text" && (
              <TextStyleTab
                videoId={videoId}
                style={style}
                savedStyle={savedStyle}
                onChange={setStyle}
              />
            )}
            {rightTab === "templates" && (
              <TemplatesTab onApplyPreset={(preset) => setStyle((s) => ({ ...s, ...preset }))} />
            )}
            {rightTab === "export" && (
              <ExportTab
                videoId={videoId}
                status={status}
                fileBaseName={filename}
                hasCaptions={hasCaptions}
                captionBlocks={displayedBlocks}
                exportedVideoDownloadUrl={exportedVideoDownloadUrl}
              />
            )}
            {rightTab === "transitions" && <ComingSoonTab label="Transitions" />}
            {rightTab === "ai-audio" && <ComingSoonTab label="AI Audio" />}
          </div>
        </div>
      </div>
    </div>
  );
}
