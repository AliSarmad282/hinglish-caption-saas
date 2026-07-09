/**
 * Captures a single frame from a local video File as a JPEG Blob, by
 * loading it into an off-screen <video> element and drawing the
 * current frame onto a <canvas>. Runs entirely in the browser -- no
 * backend/ffmpeg involved. Real server-side processing (ffmpeg) comes
 * in Milestone 4 for audio extraction; this is just a lightweight
 * preview image for the dashboard list.
 */
export function captureVideoThumbnail(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    const cleanup = () => {
      URL.revokeObjectURL(objectUrl);
      video.removeAttribute("src");
      video.load();
    };

    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error("Timed out generating thumbnail."));
    }, 15000);

    video.addEventListener("loadedmetadata", () => {
      // Seek a little into the video so we don't capture a black
      // first frame; clamp in case the video is very short.
      const seekTo = Math.min(1, Math.max(0, video.duration / 2 || 0));
      video.currentTime = seekTo;
    });

    video.addEventListener("seeked", () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth || 320;
        canvas.height = video.videoHeight || 180;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Canvas is not supported in this browser.");
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            clearTimeout(timeout);
            cleanup();
            if (blob) {
              resolve(blob);
            } else {
              reject(new Error("Could not encode thumbnail image."));
            }
          },
          "image/jpeg",
          0.8
        );
      } catch (err) {
        clearTimeout(timeout);
        cleanup();
        reject(err instanceof Error ? err : new Error("Thumbnail capture failed."));
      }
    });

    video.addEventListener("error", () => {
      clearTimeout(timeout);
      cleanup();
      reject(new Error("Could not load video for thumbnail capture."));
    });
  });
}
