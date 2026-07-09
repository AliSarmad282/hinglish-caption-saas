import logging
import os
import tempfile
from pathlib import Path

from app.db.supabase_client import get_supabase
from app.services.ffmpeg import (
    FFmpegExecutionError,
    FFmpegNotFoundError,
    extract_audio,
)
from app.services.cleanup import CleanupError, clean_segments, clean_transcript
from app.services.transcription import TranscriptionError, transcribe_audio

logger = logging.getLogger("hinglish_caption.video_processing")


def _chunk_words(words: list[dict], size: int) -> list[dict]:
    """
    Groups Whisper's raw per-word timestamps into fixed-size chunks of
    `size` consecutive words, each with a start/end taken from its
    first and last word. Used for both word mode (size=1) and custom
    words-per-line mode (size=2..40), so grouping is always exact
    (never estimated/interpolated) since it's built straight from
    Whisper's real word timings.
    """
    chunks = []
    for i in range(0, len(words), size):
        group = [w for w in words[i : i + size] if w.get("word")]
        if not group:
            continue
        chunks.append(
            {
                "start": group[0].get("start"),
                "end": group[-1].get("end"),
                "text": " ".join(w["word"].strip() for w in group),
            }
        )
    return chunks


def _chunk_words_by_chars(words: list[dict], limit: int) -> list[dict]:
    """
    Greedily packs Whisper's raw per-word timestamps into lines of at
    most `limit` characters each, without ever cutting a word in half
    -- a single word longer than the limit still becomes its own line.
    Mirrors the frontend's generateCaptionBlocks() algorithm (used for
    final caption export), but runs here against real per-word
    timestamps instead of interpolated ones.
    """
    chunks: list[dict] = []
    current: list[dict] = []

    def text_of(group: list[dict]) -> str:
        return " ".join(w["word"].strip() for w in group)

    for w in words:
        if not w.get("word"):
            continue
        candidate = w["word"].strip() if not current else f"{text_of(current)} {w['word'].strip()}"
        if len(candidate) > limit and current:
            chunks.append(
                {
                    "start": current[0].get("start"),
                    "end": current[-1].get("end"),
                    "text": text_of(current),
                }
            )
            current = [w]
        else:
            current.append(w)

    if current:
        chunks.append(
            {
                "start": current[0].get("start"),
                "end": current[-1].get("end"),
                "text": text_of(current),
            }
        )

    return chunks


def _group_lines_into_captions(lines: list[dict], group_size: int) -> list[dict]:
    """
    Merges every `group_size` consecutive caption_lines entries into
    one, joining their text with a newline and spanning the whole
    group's start/end. Used for the "lines per caption" setting --
    e.g. group_size=2 shows two lines of text together under a single
    timestamp, like typical multi-line subtitle styling.
    """
    if group_size <= 1:
        return lines

    grouped: list[dict] = []
    for i in range(0, len(lines), group_size):
        group = lines[i : i + group_size]
        texts = [g["cleaned_text"] for g in group if g.get("cleaned_text")]
        grouped.append(
            {
                "start": group[0].get("start"),
                "end": group[-1].get("end"),
                "cleaned_text": "\n".join(texts),
                "edited_text": None,
            }
        )
    return grouped


def process_video_audio_extraction(video_id: str) -> None:
    """
    Runs in a FastAPI BackgroundTask. Downloads the uploaded video from
    Supabase Storage, extracts its audio track with ffmpeg, uploads the
    result to the `audio` bucket (Milestone 4), transcribes that audio
    with OpenAI Whisper and saves a `transcripts` row (Milestone 5),
    then runs the Roman Urdu / Hinglish AI cleanup pass and stores the
    result too (Milestone 6).

    Never raises -- every failure path records status='failed' plus an
    error_message on the row itself, since there's no caller left to
    hand an exception to by the time this runs.
    """
    logger.info("[%s] starting audio extraction", video_id)
    supabase = get_supabase()
    if supabase is None:
        logger.error("[%s] no supabase client configured, aborting", video_id)
        return

    try:
        row_resp = (
            supabase.table("videos")
            .select(
                "id, user_id, original_video_url, transcript_mode, "
                "words_per_line, characters_per_line, lines_per_caption"
            )
            .eq("id", video_id)
            .single()
            .execute()
        )
        video = row_resp.data
        if not video or not video.get("original_video_url"):
            _mark_failed(supabase, video_id, "Video record or file path is missing.")
            return

        video_path = video["original_video_url"]
        # Chosen once at upload time (defaults to "line" for older rows
        # that predate this column). Only this granularity gets cleaned
        # -- we don't spend tokens generating both.
        transcript_mode = video.get("transcript_mode") or "line"
        # words_per_line is legacy (kept for rows created before
        # characters_per_line became the only upload UI option).
        # Only used in "line" mode.
        words_per_line = video.get("words_per_line")
        characters_per_line = video.get("characters_per_line")
        # How many physical lines to group into one caption entry.
        # Only meaningful alongside characters_per_line.
        lines_per_caption = video.get("lines_per_caption")

        with tempfile.TemporaryDirectory() as tmp_dir:
            input_path = os.path.join(tmp_dir, "input.mp4")
            output_path = os.path.join(tmp_dir, "audio.mp3")

            logger.info("[%s] downloading %s from storage", video_id, video_path)
            video_bytes = supabase.storage.from_("videos").download(video_path)
            Path(input_path).write_bytes(video_bytes)
            logger.info("[%s] downloaded %d bytes", video_id, len(video_bytes))

            logger.info("[%s] running ffmpeg", video_id)
            extract_audio(input_path, output_path)
            logger.info("[%s] ffmpeg finished", video_id)

            audio_bytes = Path(output_path).read_bytes()
            audio_object_path = f"{video['user_id']}/{video_id}.mp3"
            logger.info(
                "[%s] uploading %d bytes of audio to %s",
                video_id,
                len(audio_bytes),
                audio_object_path,
            )
            supabase.storage.from_("audio").upload(
                audio_object_path,
                audio_bytes,
                {"content-type": "audio/mpeg", "upsert": "true"},
            )

            supabase.table("videos").update(
                {
                    "audio_url": audio_object_path,
                    "status": "transcribing",
                    "error_message": None,
                }
            ).eq("id", video_id).execute()
            logger.info("[%s] audio extraction done, status=transcribing", video_id)

            # Milestone 5: transcribe the audio we just extracted, while
            # it's still sitting on local disk in this tempdir (no need
            # to re-download it from storage).
            logger.info("[%s] starting transcription", video_id)
            result = transcribe_audio(output_path)
            logger.info(
                "[%s] transcription finished (%d chars)",
                video_id,
                len(result.raw_transcript),
            )

        supabase.table("transcripts").insert(
            {
                "video_id": video_id,
                "raw_transcript": result.raw_transcript,
                "word_level_data": result.word_level_data,
            }
        ).execute()

        supabase.table("videos").update(
            {"status": "cleaning_transcript", "error_message": None}
        ).eq("id", video_id).execute()
        logger.info("[%s] transcription saved, status=cleaning_transcript", video_id)

        # Milestone 6 + 8: clean the raw transcript into readable Roman
        # Urdu/Hinglish at whichever granularity was chosen at upload
        # time, so each resulting caption line (or word) keeps an
        # accurate timestamp. This also normalizes any native-script
        # output Whisper may have produced (see transcription.py) back
        # into Roman script -- meaning and tone preserved, never
        # translated. Only ONE granularity is ever cleaned per video.
        segments = (result.word_level_data or {}).get("segments") or []
        words = (result.word_level_data or {}).get("words") or []

        # word mode always chunks 1 word at a time; custom line mode
        # chunks either a fixed word count or a fixed character count
        # -- all grouped straight from Whisper's real per-word
        # timestamps (exact, not estimated). Default line mode
        # (chunks=None) instead uses Whisper's own natural
        # sentence/phrase segments below.
        chunks = None
        chunk_label = None
        used_chars_mode = False
        if transcript_mode == "word" and words:
            chunks = _chunk_words(words, 1)
            chunk_label = "1 word/line"
        elif transcript_mode == "line" and characters_per_line and words:
            chunks = _chunk_words_by_chars(words, characters_per_line)
            chunk_label = f"{characters_per_line} chars/line"
            used_chars_mode = True
        elif transcript_mode == "line" and words_per_line and words:
            chunks = _chunk_words(words, words_per_line)
            chunk_label = f"{words_per_line} words/line"

        if chunks:
            logger.info(
                "[%s] starting AI cleanup (%d lines, %s)",
                video_id,
                len(chunks),
                chunk_label,
            )
            cleaned_texts = clean_segments([c["text"] for c in chunks])
            caption_lines = [
                {
                    "start": c.get("start"),
                    "end": c.get("end"),
                    "cleaned_text": cleaned_text,
                    "edited_text": None,
                }
                for c, cleaned_text in zip(chunks, cleaned_texts)
            ]

            # Group N physical lines into one caption entry (e.g. a
            # 2-line caption block) before storing -- only relevant to
            # the characters-per-line path, since that's the only
            # upload UI flow that exposes this setting.
            if used_chars_mode and lines_per_caption and lines_per_caption > 1:
                caption_lines = _group_lines_into_captions(caption_lines, lines_per_caption)
                logger.info(
                    "[%s] grouped into %d captions (%d lines each)",
                    video_id,
                    len(caption_lines),
                    lines_per_caption,
                )

            cleaned = " ".join(t for t in cleaned_texts if t).strip()
        elif segments:
            logger.info("[%s] starting AI cleanup (%d lines)", video_id, len(segments))
            cleaned_texts = clean_segments([seg["text"] for seg in segments])
            caption_lines = [
                {
                    "start": seg.get("start"),
                    "end": seg.get("end"),
                    "cleaned_text": cleaned_text,
                    "edited_text": None,
                }
                for seg, cleaned_text in zip(segments, cleaned_texts)
            ]
            cleaned = " ".join(t for t in cleaned_texts if t).strip()
        else:
            # No segment/word timestamps came back (unusual) -- fall
            # back to cleaning the whole transcript as one line so the
            # pipeline still completes with something the user can see
            # and edit.
            logger.info("[%s] no timestamps returned, cleaning as flat text", video_id)
            cleaned = clean_transcript(result.raw_transcript)
            caption_lines = [
                {"start": 0, "end": None, "cleaned_text": cleaned, "edited_text": None}
            ]

        logger.info(
            "[%s] AI cleanup finished (%d chars, %d lines, mode=%s)",
            video_id,
            len(cleaned),
            len(caption_lines),
            transcript_mode,
        )

        supabase.table("transcripts").update(
            {"cleaned_transcript": cleaned, "caption_lines": caption_lines}
        ).eq("video_id", video_id).execute()

        supabase.table("videos").update(
            {"status": "ready_for_editing", "error_message": None}
        ).eq("id", video_id).execute()
        logger.info("[%s] done, status=ready_for_editing", video_id)

    except (FFmpegNotFoundError, FFmpegExecutionError) as exc:
        logger.exception("[%s] ffmpeg error", video_id)
        _mark_failed(supabase, video_id, str(exc))
    except TranscriptionError as exc:
        logger.exception("[%s] transcription error", video_id)
        _mark_failed(supabase, video_id, str(exc))
    except CleanupError as exc:
        logger.exception("[%s] cleanup error", video_id)
        _mark_failed(supabase, video_id, str(exc))
    except Exception as exc:  # noqa: BLE001 -- background task, nowhere else for this to go
        logger.exception("[%s] unexpected error", video_id)
        _mark_failed(supabase, video_id, f"Unexpected error: {exc}")


def _mark_failed(supabase, video_id: str, message: str) -> None:
    supabase.table("videos").update(
        {"status": "failed", "error_message": message[:2000]}
    ).eq("id", video_id).execute()
