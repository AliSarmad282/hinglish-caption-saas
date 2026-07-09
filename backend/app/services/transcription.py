import os
from dataclasses import dataclass

from openai import OpenAI

from app.core.config import settings

# OpenAI's /audio/transcriptions endpoint caps uploads at 25MB
# regardless of model. Our audio is mono/16kHz/64kbps, which works out
# to roughly ~28.8MB/hour -- comfortably fine for typical short-form
# content, but long videos could exceed it. Flagging clearly rather
# than sending an oversized file and getting a cryptic API error.
MAX_AUDIO_BYTES = 25 * 1024 * 1024

# NOTE: We intentionally do NOT pass language="en" here, even though
# the audio is Hindi/Urdu speech. That was tried as a trick to get
# Whisper to phonetically transliterate into Roman script -- but in
# practice it's unreliable and often makes Whisper actually TRANSLATE
# the meaning into English instead of transliterating the sound, which
# silently breaks this product's core "never translate" rule.
#
# Instead we let Whisper auto-detect the language and transcribe
# accurately (which may come back in native Urdu/Devanagari or
# Hindi/Devanagari script). Getting the words right here matters more
# than the script -- converting that into clean Roman Urdu/Hinglish is
# handled as a dedicated step by the AI cleanup service
# (app/services/cleanup.py, Milestone 6), which can transliterate and
# normalize in one pass without ever changing the meaning.


class TranscriptionError(RuntimeError):
    pass


@dataclass
class TranscriptionResult:
    raw_transcript: str
    word_level_data: dict


def transcribe_audio(audio_path: str) -> TranscriptionResult:
    if not settings.openai_api_key:
        raise TranscriptionError(
            "Server is missing OPENAI_API_KEY configuration."
        )

    file_size = os.path.getsize(audio_path)
    if file_size > MAX_AUDIO_BYTES:
        raise TranscriptionError(
            f"Extracted audio is {file_size / (1024 * 1024):.1f}MB, which exceeds "
            f"the {MAX_AUDIO_BYTES / (1024 * 1024):.0f}MB limit for transcription. "
            "This video is too long to transcribe right now -- support for longer "
            "videos (chunked transcription) isn't built yet."
        )

    client = OpenAI(api_key=settings.openai_api_key)

    try:
        with open(audio_path, "rb") as audio_file:
            response = client.audio.transcriptions.create(
                model="whisper-1",
                file=audio_file,
                response_format="verbose_json",
                timestamp_granularities=["segment", "word"],
            )
    except Exception as exc:  # noqa: BLE001 -- surface any API failure uniformly
        raise TranscriptionError(f"Transcription request failed: {exc}") from exc

    raw_transcript = (response.text or "").strip()
    if not raw_transcript:
        raise TranscriptionError("Transcription returned no text.")

    segments = [
        {"start": s.start, "end": s.end, "text": s.text}
        for s in (response.segments or [])
    ]
    words = [
        {"start": w.start, "end": w.end, "word": w.word}
        for w in (response.words or [])
    ]

    return TranscriptionResult(
        raw_transcript=raw_transcript,
        word_level_data={"segments": segments, "words": words},
    )
