def _format_timestamp(seconds: float | int | None) -> str:
    """
    SRT-style timestamp: HH:MM:SS,mmm (comma before milliseconds).
    Mirrors frontend/src/lib/srt.ts's formatSrtTimestamp exactly, so a
    caption burned into the video and the standalone .srt download
    always agree on timing.
    """
    if seconds is None:
        seconds = 0
    total_ms = max(0, round(seconds * 1000))
    ms = total_ms % 1000
    total_sec = total_ms // 1000
    s = total_sec % 60
    total_min = total_sec // 60
    m = total_min % 60
    h = total_min // 60
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def build_srt(blocks: list[dict]) -> str:
    """
    Converts final caption blocks ([{"start", "end", "text"}, ...] --
    the same shape stored in captions.caption_data, Milestone 10) into
    a valid .srt file body for burning into the exported video
    (Milestone 13).

    Blocks with empty/whitespace-only text are skipped (index numbering
    stays sequential across whatever's left). A missing end falls back
    to start + 2s so nothing renders as a zero-length cue.
    """
    lines: list[str] = []
    index = 1

    for block in blocks:
        text = (block.get("text") or "").strip()
        if not text:
            continue

        start = block.get("start") or 0
        end = block.get("end")
        if end is None:
            end = start + 2

        lines.append(str(index))
        lines.append(f"{_format_timestamp(start)} --> {_format_timestamp(end)}")
        lines.append(text)
        lines.append("")
        index += 1

    return "\n".join(lines).strip() + "\n"
