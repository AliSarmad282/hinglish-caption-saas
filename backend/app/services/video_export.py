import logging
import os
import tempfile
from pathlib import Path

from app.db.supabase_client import get_supabase
from app.services.ffmpeg import (
    FFmpegExecutionError,
    FFmpegNotFoundError,
    burn_captions,
)
from app.services.srt import build_srt

logger = logging.getLogger("hinglish_caption.video_export")


def process_video_export(video_id: str) -> None:
    """
    Runs in a FastAPI BackgroundTask (Milestone 13). Downloads the
    original video, burns the final generated captions
    (captions.caption_data, Milestone 10 -- always built from each
    line's edited_text where present) into it with FFmpeg, and uploads
    the result back into the same private 'videos' storage bucket the
    source video lives in (path: '{user_id}/{video_id}-captioned.mp4').

    Never raises -- every failure path records status='failed' plus an
    error_message on the row itself, same pattern as
    process_video_audio_extraction.
    """
    logger.info("[%s] starting video export", video_id)
    supabase = get_supabase()
    if supabase is None:
        logger.error("[%s] no supabase client configured, aborting", video_id)
        return

    try:
        row_resp = (
            supabase.table("videos")
            .select("id, user_id, original_video_url")
            .eq("id", video_id)
            .single()
            .execute()
        )
        video = row_resp.data
        if not video or not video.get("original_video_url"):
            _mark_failed(supabase, video_id, "Video record or file path is missing.")
            return

        caption_resp = (
            supabase.table("captions")
            .select("caption_data, style_settings")
            .eq("video_id", video_id)
            .maybe_single()
            .execute()
        )
        caption_row = caption_resp.data if caption_resp else None
        blocks = (caption_row or {}).get("caption_data") or []
        # Milestone 14: whatever style was last saved in the preview
        # editor. None falls back to caption_style.DEFAULT_CAPTION_STYLE
        # inside burn_captions(), so unstyled videos still export fine.
        style_settings = (caption_row or {}).get("style_settings")
        if not blocks:
            _mark_failed(
                supabase,
                video_id,
                "No generated captions to burn in yet -- generate captions first.",
            )
            return

        video_path = video["original_video_url"]

        with tempfile.TemporaryDirectory() as tmp_dir:
            input_path = os.path.join(tmp_dir, "input.mp4")
            srt_path = os.path.join(tmp_dir, "captions.srt")
            output_path = os.path.join(tmp_dir, "output.mp4")

            logger.info("[%s] downloading %s from storage", video_id, video_path)
            video_bytes = supabase.storage.from_("videos").download(video_path)
            Path(input_path).write_bytes(video_bytes)
            logger.info("[%s] downloaded %d bytes", video_id, len(video_bytes))

            srt_content = build_srt(blocks)
            Path(srt_path).write_text(srt_content, encoding="utf-8")
            logger.info(
                "[%s] wrote srt (%d bytes, %d blocks)",
                video_id,
                len(srt_content),
                len(blocks),
            )

            logger.info("[%s] running ffmpeg burn-in", video_id)
            burn_captions(input_path, srt_path, output_path, style=style_settings)
            logger.info("[%s] ffmpeg burn-in finished", video_id)

            output_bytes = Path(output_path).read_bytes()

        export_object_path = f"{video['user_id']}/{video_id}-captioned.mp4"
        logger.info(
            "[%s] uploading %d bytes of captioned video to %s",
            video_id,
            len(output_bytes),
            export_object_path,
        )
        supabase.storage.from_("videos").upload(
            export_object_path,
            output_bytes,
            {"content-type": "video/mp4", "upsert": "true"},
        )

        supabase.table("videos").update(
            {
                "exported_video_url": export_object_path,
                "status": "completed",
                "error_message": None,
            }
        ).eq("id", video_id).execute()
        logger.info("[%s] done, status=completed", video_id)

    except (FFmpegNotFoundError, FFmpegExecutionError) as exc:
        logger.exception("[%s] ffmpeg error during export", video_id)
        _mark_failed(supabase, video_id, str(exc))
    except Exception as exc:  # noqa: BLE001 -- background task, nowhere else for this to go
        logger.exception("[%s] unexpected error during export", video_id)
        _mark_failed(supabase, video_id, f"Unexpected error: {exc}")


def _mark_failed(supabase, video_id: str, message: str) -> None:
    supabase.table("videos").update(
        {"status": "failed", "error_message": message[:2000]}
    ).eq("id", video_id).execute()
