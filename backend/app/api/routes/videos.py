from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status

from app.api.deps import CurrentUser, get_current_user
from app.db.supabase_client import get_supabase
from app.services.video_export import process_video_export
from app.services.video_processing import process_video_audio_extraction

router = APIRouter()

# Statuses it's safe to (re)start extraction from. Blocks double-firing
# while a run is already in progress.
RETRIGGERABLE_STATUSES = {"uploaded", "failed"}

# Statuses it's safe to (re)start a captioned-video export from --
# export only makes sense once captions exist, and re-export/retry is
# allowed from a previous success or failure.
RETRIGGERABLE_EXPORT_STATUSES = {"ready_for_preview", "completed", "failed"}


@router.post("/videos/{video_id}/extract-audio", status_code=status.HTTP_202_ACCEPTED)
def start_audio_extraction(
    video_id: str,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(get_current_user),
):
    """
    Kicks off Milestone 4's audio extraction for a video the caller
    owns. Returns immediately (202) and does the actual ffmpeg work in
    a background task, since large videos can take a while to process.
    """
    supabase = get_supabase()
    if supabase is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Server is missing Supabase configuration",
        )

    row_resp = (
        supabase.table("videos")
        .select("id, user_id, status")
        .eq("id", video_id)
        .single()
        .execute()
    )
    video = row_resp.data

    if not video:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    if video["user_id"] != current_user.id:
        # 404 rather than 403 so we don't confirm the id exists to a
        # non-owner probing around.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    if video["status"] not in RETRIGGERABLE_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Video is already in status '{video['status']}'",
        )

    supabase.table("videos").update(
        {"status": "extracting_audio", "error_message": None}
    ).eq("id", video_id).execute()

    background_tasks.add_task(process_video_audio_extraction, video_id)

    return {"status": "extracting_audio"}


@router.post("/videos/{video_id}/export-video", status_code=status.HTTP_202_ACCEPTED)
def start_video_export(
    video_id: str,
    background_tasks: BackgroundTasks,
    current_user: CurrentUser = Depends(get_current_user),
):
    """
    Kicks off Milestone 13's captioned-video export for a video the
    caller owns -- burns the final generated captions (Milestone 10)
    into the source video with FFmpeg. Returns immediately (202); the
    actual render happens in a background task since it can take a
    while for longer videos.
    """
    supabase = get_supabase()
    if supabase is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Server is missing Supabase configuration",
        )

    row_resp = (
        supabase.table("videos")
        .select("id, user_id, status")
        .eq("id", video_id)
        .single()
        .execute()
    )
    video = row_resp.data

    if not video:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    if video["user_id"] != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Video not found")

    if video["status"] not in RETRIGGERABLE_EXPORT_STATUSES:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Video is already in status '{video['status']}'",
        )

    caption_resp = (
        supabase.table("captions")
        .select("caption_data")
        .eq("video_id", video_id)
        .maybe_single()
        .execute()
    )
    caption_row = caption_resp.data if caption_resp else None
    if not (caption_row or {}).get("caption_data"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Generate captions before exporting a captioned video.",
        )

    supabase.table("videos").update(
        {"status": "exporting_video", "error_message": None}
    ).eq("id", video_id).execute()

    background_tasks.add_task(process_video_export, video_id)

    return {"status": "exporting_video"}
