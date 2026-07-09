import shutil
import subprocess

from app.core.config import settings
from app.services.caption_style import build_force_style


class FFmpegNotFoundError(RuntimeError):
    """Raised when the ffmpeg binary can't be located."""


class FFmpegExecutionError(RuntimeError):
    """Raised when ffmpeg runs but exits with a non-zero status."""


def ensure_ffmpeg_available() -> None:
    if shutil.which(settings.ffmpeg_path) is None:
        raise FFmpegNotFoundError(
            f"FFmpeg was not found (looked for '{settings.ffmpeg_path}' on PATH). "
            "Install it and make sure it's available in the backend's environment."
        )


def extract_audio(input_path: str, output_path: str) -> None:
    """
    Extracts the audio track from a video file and writes it out as a
    mono, 16kHz MP3 -- a small, widely-compatible format that's a good
    default for speech-to-text APIs (Milestone 5).

    Raises FFmpegNotFoundError if ffmpeg isn't installed, or
    FFmpegExecutionError if it runs but fails (e.g. corrupt input,
    video has no audio track).
    """
    ensure_ffmpeg_available()

    command = [
        settings.ffmpeg_path,
        "-y",  # overwrite output if it exists
        "-i",
        input_path,
        "-vn",  # drop video stream
        "-ac",
        "1",  # mono
        "-ar",
        "16000",  # 16kHz sample rate
        "-b:a",
        "64k",
        output_path,
    ]

    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=60 * 30,  # generous cap for large uploads
    )

    if result.returncode != 0:
        raise FFmpegExecutionError(
            f"ffmpeg exited with code {result.returncode}: {result.stderr[-2000:]}"
        )


def ensure_subtitles_filter_available() -> None:
    """
    Milestone 13 needs ffmpeg's 'subtitles' filter (backed by libass) to
    burn captions into the exported video. Most full ffmpeg builds
    include it, but minimal/stripped builds sometimes don't -- fail
    early with an actionable message instead of a cryptic filtergraph
    error partway through a render.
    """
    ensure_ffmpeg_available()

    result = subprocess.run(
        [settings.ffmpeg_path, "-hide_banner", "-filters"],
        capture_output=True,
        text=True,
        timeout=30,
    )

    if "subtitles" not in result.stdout:
        raise FFmpegExecutionError(
            "This FFmpeg build doesn't support burning in captions (missing the "
            "'subtitles' filter / libass). Install a full FFmpeg build that "
            "includes libass -- e.g. the 'full' build from gyan.dev on Windows, "
            "or 'brew install ffmpeg' on macOS."
        )


def _escape_subtitles_path(path: str) -> str:
    """
    Escapes a filesystem path for embedding inside an ffmpeg filtergraph
    (subtitles=filename='...'). ':' is a filtergraph delimiter, which
    bites hardest on Windows paths like 'C:\\Users\\...\\captions.srt'.
    """
    return path.replace("\\", "/").replace(":", "\\:")


def burn_captions(
    input_path: str,
    srt_path: str,
    output_path: str,
    style: dict | None = None,
) -> None:
    """
    Burns an .srt file into a video's picture (hardcoded/"burned-in"
    captions, Milestone 13) using ffmpeg's subtitles filter. `style` is
    the caption style dict from captions.style_settings (Milestone 14,
    shape matches frontend/src/lib/caption-style.ts) -- font size/color,
    background color/opacity, position, shadow, bold. Falls back to
    caption_style.DEFAULT_CAPTION_STYLE when None, so exports still
    look reasonable before a user has ever touched the style controls.

    Re-encodes the video stream (unavoidable when burning captions into
    the picture) but copies the audio stream as-is to save time.
    """
    ensure_subtitles_filter_available()

    escaped_srt_path = _escape_subtitles_path(srt_path)
    force_style = build_force_style(style)
    subtitles_filter = f"subtitles=filename='{escaped_srt_path}':force_style='{force_style}'"

    command = [
        settings.ffmpeg_path,
        "-y",
        "-i",
        input_path,
        "-vf",
        subtitles_filter,
        "-c:a",
        "copy",
        output_path,
    ]

    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=60 * 60,  # burning captions re-encodes video -- slower than audio extraction
    )

    if result.returncode != 0:
        raise FFmpegExecutionError(
            f"ffmpeg exited with code {result.returncode}: {result.stderr[-2000:]}"
        )
