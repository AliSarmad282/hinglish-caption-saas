import { SrtExport } from "../srt-export";
import { VideoExport } from "../video-export";
import type { CaptionBlock } from "@/lib/captions";

export function ExportTab({
  videoId,
  status,
  fileBaseName,
  hasCaptions,
  captionBlocks,
  exportedVideoDownloadUrl,
}: {
  videoId: string;
  status: string;
  fileBaseName: string;
  hasCaptions: boolean;
  captionBlocks: CaptionBlock[];
  exportedVideoDownloadUrl: string | null;
}) {
  return (
    <div className="flex flex-col gap-4">
      <SrtExport fileBaseName={fileBaseName} captionBlocks={captionBlocks} />
      <VideoExport
        videoId={videoId}
        status={status}
        hasCaptions={hasCaptions}
        downloadUrl={exportedVideoDownloadUrl}
      />
    </div>
  );
}
