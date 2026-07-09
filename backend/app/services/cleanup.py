import json

from openai import OpenAI

from app.core.config import settings

# Chat model used for the Milestone 6 cleanup pass. Cheap and more
# than capable for a normalization/spelling-fix task like this.
CLEANUP_MODEL = "gpt-4o-mini"

# Shared rule set, verbatim from CLAUDE.md's "AI Cleanup Prompt"
# section plus the minimal-edit tightening added after real-world
# testing showed the model over-editing (expanding "chal chal" into
# "chalo chalo", adding punctuation that wasn't spoken, etc). Do not
# drift from the CLAUDE.md rules without updating CLAUDE.md too.
CLEANUP_RULES = """You are a Roman Urdu / Hinglish caption cleaner.

Convert messy Roman Urdu / Hinglish transcript into clean, readable Roman Urdu / Hinglish captions.

Rules:

- Do not translate to English.
- Do not translate to Urdu script.
- Do not translate English words into Urdu.
- Keep the same meaning.
- Keep the same tone.
- Use natural Pakistani Roman Urdu.
- Fix spelling and grammar.
- Keep common English words as English.
- Make captions short and readable.
- Do not make the text overly formal.
- Do not add new meaning.

Make the MINIMUM edit necessary. This is a light cleanup pass, not a
rewrite:

- Only fix clear phonetic misspellings (like "mjy" -> "Mujhe", "bht" ->
  "bohat", "ha" -> "hai", "ya" -> "ye"). Do not replace a correctly
  spelled word with a different word or a "more proper" synonym, even
  if it sounds more formal or textbook-correct.
- Preserve repeated/doubled words exactly as spoken for emphasis (e.g.
  "chal chal" must stay "chal chal" -- do not expand it into the more
  formal "chalo chalo").
- Do not change one valid spelling variant into another when both are
  already readable and correct (e.g. leave "ke" as "ke", do not swap
  it for "ki"; leave "ghante" as "ghante", do not swap it for
  "ghanta"; leave "jaunga" as "jaunga", do not swap it for
  "jaoonga"). Only touch a word if it is genuinely misspelled or
  ambiguous as written.
- Do not add punctuation the speaker didn't imply. In particular,
  don't insert question marks unless it's unmistakably a question, and
  don't insert commas to break up a sentence that was spoken as one
  continuous thought. A single period at the end of a clear sentence
  is usually enough.
- Do not capitalize words mid-sentence unless they're proper nouns.
- If the input is already reasonably clean and readable, make as few
  changes as possible -- when in doubt, leave it as-is.

The input may sometimes arrive in native Urdu or Devanagari script (a
speech-to-text quirk), or already in messy Roman Urdu. Either way,
your output must always be Roman Urdu / Hinglish -- transliterate if
needed, but never translate the meaning and never leave any native
script in the output.

Examples:

Input:
mjy lgta ha ya bht acha tool ha

Output:
Mujhe lagta hai ye bohat acha tool hai.

Input:
agr ap content creator ho to ya app ap k liye ha

Output:
Agar aap content creator ho to ye app aap ke liye hai.

Input:
ya to bht interesting ha guys

Output:
Ye to bohat interesting hai guys.

Input:
license aa gaya na bro chal chal round mar ke aate hain haan chal chal main mummy ko bata deta hoon ke do ghante mein aa jaunga haan bata de

Output:
License aa gaya na bro. Chal chal round mar ke aate hain. Haan chal chal main mummy ko bata deta hoon ke do ghante mein aa jaunga. Haan bata de."""

# Used when we only have a flat transcript with no per-segment
# timestamps (fallback path -- normal pipeline always has segments).
SYSTEM_PROMPT_TEXT = (
    CLEANUP_RULES
    + "\n\nRespond with ONLY the cleaned caption text. No preamble, no quotes, no explanation."
)

# Used for the normal pipeline: cleans every Whisper segment in one
# call so lines keep enough surrounding context to clean well, while
# staying mapped 1:1 to their original timestamps.
SYSTEM_PROMPT_LINES = (
    CLEANUP_RULES
    + """

You will receive a JSON array of transcript line objects, ordered by
time: [{"i": 0, "text": "..."}, {"i": 1, "text": "..."}, ...]. Clean
each line's text according to the rules above. Use neighboring lines
only as context for meaning -- never merge two lines into one, never
split one line into two, never reorder, never add or drop lines.

Respond with ONLY a JSON object of this exact shape:
{"lines": ["cleaned text for line 0", "cleaned text for line 1", ...]}

The "lines" array must have exactly the same number of items as the
input array, in the same order. No other keys, no preamble, no
explanation."""
)


class CleanupError(RuntimeError):
    pass


def _get_client() -> OpenAI:
    if not settings.openai_api_key:
        raise CleanupError("Server is missing OPENAI_API_KEY configuration.")
    return OpenAI(api_key=settings.openai_api_key)


def clean_transcript(raw_transcript: str) -> str:
    """Cleans a flat transcript with no segment/timestamp info."""
    if not raw_transcript or not raw_transcript.strip():
        raise CleanupError("Cannot clean an empty transcript.")

    client = _get_client()

    try:
        response = client.chat.completions.create(
            model=CLEANUP_MODEL,
            temperature=0.2,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT_TEXT},
                {"role": "user", "content": raw_transcript},
            ],
        )
    except Exception as exc:  # noqa: BLE001 -- surface any API failure uniformly
        raise CleanupError(f"Cleanup request failed: {exc}") from exc

    cleaned = (response.choices[0].message.content or "").strip()
    if not cleaned:
        raise CleanupError("Cleanup returned no text.")

    return cleaned


def clean_segments(segment_texts: list[str]) -> list[str]:
    """
    Cleans a list of raw timestamped items (Whisper's segments OR its
    individual words, in order -- caller decides the granularity) and
    returns the cleaned text for each, preserving count and order 1:1
    so timestamps stay valid.
    """
    if not segment_texts:
        raise CleanupError("Cannot clean an empty list of segments.")

    client = _get_client()

    payload = json.dumps(
        [{"i": i, "text": text} for i, text in enumerate(segment_texts)],
        ensure_ascii=False,
    )

    try:
        response = client.chat.completions.create(
            model=CLEANUP_MODEL,
            temperature=0.2,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT_LINES},
                {"role": "user", "content": payload},
            ],
        )
    except Exception as exc:  # noqa: BLE001 -- surface any API failure uniformly
        raise CleanupError(f"Cleanup request failed: {exc}") from exc

    raw_content = (response.choices[0].message.content or "").strip()
    if not raw_content:
        raise CleanupError("Cleanup returned no text.")

    try:
        parsed = json.loads(raw_content)
        cleaned_lines = parsed["lines"]
    except (json.JSONDecodeError, KeyError, TypeError) as exc:
        raise CleanupError(
            f"Cleanup returned an unexpected response format: {exc}"
        ) from exc

    if not isinstance(cleaned_lines, list) or len(cleaned_lines) != len(segment_texts):
        raise CleanupError(
            "Cleanup returned a different number of lines than expected "
            f"({len(cleaned_lines) if isinstance(cleaned_lines, list) else '?'} "
            f"vs {len(segment_texts)}) -- refusing to save mismatched timestamps."
        )

    return [str(line).strip() for line in cleaned_lines]
