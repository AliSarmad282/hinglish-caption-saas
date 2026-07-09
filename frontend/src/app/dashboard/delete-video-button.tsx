"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

interface DeleteVideoButtonProps {
  videoId: string;
  userId: string;
  videoPath: string | null;
  exportedVideoPath: string | null;
  thumbnailUrl: string | null;
}

function thumbnailPathFromUrl(url: string | null): string | null {
  if (!url) return null;
  // Public thumbnail URLs look like
  // ".../storage/v1/object/public/thumbnails/{user_id}/{file}"
  const marker = "/thumbnails/";
  const index = url.indexOf(marker);
  if (index === -1) return null;
  return url.slice(index + marker.length);
}

export function DeleteVideoButton({
  videoId,
  userId,
  videoPath,
  exportedVideoPath,
  thumbnailUrl,
}: DeleteVideoButtonProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const router = useRouter();
  const supabase = createClient();

  async function handleDelete() {
    const confirmed = window.confirm(
      "Delete this video? This can't be undone."
    );
    if (!confirmed) return;

    setIsDeleting(true);
    try {
      if (videoPath) {
        await supabase.storage.from("videos").remove([videoPath]);
      }

      // Milestone 15: also clean up files that don't have their own
      // "delete" affordance elsewhere -- the burned-in export (if one
      // was ever generated) and the extracted audio, whose path is
      // deterministic ('{user_id}/{video_id}.mp3', set in
      // video_processing.py) even though it isn't stored on the row.
      // Best-effort: a failure here shouldn't block deleting the
      // actual project.
      const cleanupPaths: Promise<unknown>[] = [];
      if (exportedVideoPath) {
        cleanupPaths.push(supabase.storage.from("videos").remove([exportedVideoPath]));
      }
      cleanupPaths.push(
        supabase.storage.from("audio").remove([`${userId}/${videoId}.mp3`])
      );
      await Promise.allSettled(cleanupPaths);

      const thumbPath = thumbnailPathFromUrl(thumbnailUrl);
      if (thumbPath) {
        await supabase.storage.from("thumbnails").remove([thumbPath]);
      }

      // transcripts and captions rows cascade-delete via their FK to
      // videos(id) -- no need to delete them explicitly here.
      const { error } = await supabase.from("videos").delete().eq("id", videoId);
      if (error) {
        window.alert(`Could not delete video: ${error.message}`);
        return;
      }

      router.refresh();
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={isDeleting}
      className="shrink-0 rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
    >
      {isDeleting ? "Deleting..." : "Delete"}
    </button>
  );
}
