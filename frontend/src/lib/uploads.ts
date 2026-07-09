// Milestone 3 supports MP4 only, per CLAUDE.md ("MP4 support first").
export const ALLOWED_VIDEO_MIME_TYPES = ["video/mp4"];
export const ALLOWED_VIDEO_EXTENSIONS = [".mp4"];

// Keep in sync with the bucket's file_size_limit in supabase/schema.sql.
export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024; // 500 MB

export interface FileValidationResult {
  valid: boolean;
  error?: string;
}

export function validateVideoFile(file: File): FileValidationResult {
  const hasAllowedExtension = ALLOWED_VIDEO_EXTENSIONS.some((ext) =>
    file.name.toLowerCase().endsWith(ext)
  );
  const hasAllowedType =
    ALLOWED_VIDEO_MIME_TYPES.includes(file.type) || file.type === "";

  if (!hasAllowedExtension || !hasAllowedType) {
    return {
      valid: false,
      error: "Only MP4 video files are supported right now.",
    };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      valid: false,
      error: `File is too large. Max size is ${formatBytes(MAX_UPLOAD_BYTES)}.`,
    };
  }

  if (file.size === 0) {
    return { valid: false, error: "File appears to be empty." };
  }

  return { valid: true };
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const value = bytes / Math.pow(1024, exponent);
  return `${value.toFixed(exponent === 0 ? 0 : 1)} ${units[exponent]}`;
}

/**
 * Turns an arbitrary filename into a safe storage object key segment:
 * lowercase, alphanumeric plus dot/dash/underscore only.
 */
export function sanitizeFilename(filename: string): string {
  const cleaned = filename
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.\-_]+/g, "-")
    .replace(/-+/g, "-");
  return cleaned || "video.mp4";
}

/**
 * Uploads a file to a Supabase Storage signed upload URL via XHR so we
 * get real byte-level progress events (the supabase-js client itself
 * doesn't expose upload progress).
 */
export function uploadFileWithProgress(
  signedUrl: string,
  file: File,
  onProgress: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl);
    xhr.setRequestHeader("Content-Type", file.type || "video/mp4");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Upload failed with status ${xhr.status}`));
      }
    };

    xhr.onerror = () => reject(new Error("Upload failed due to a network error."));
    xhr.onabort = () => reject(new Error("Upload was cancelled."));

    xhr.send(file);
  });
}
