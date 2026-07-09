"""
Caption style (Milestone 14, extended for the VEED-style editor
redesign). Converts a caption style dict (shape matches
frontend/src/lib/caption-style.ts's CaptionStyle, stored as
captions.style_settings) into an ffmpeg subtitles filter's
`force_style` argument.

libass's force_style can't express everything the browser preview can
-- italic/underline/text-align/letter-spacing/line-height are per-run
ASS override tags, not global style properties, and true CSS gradients
have no ASS equivalent at all. position (positionX/positionY) is also
approximated: force_style only supports 9 fixed anchor points, not
arbitrary continuous coordinates, so the export snaps to whichever of
those 9 zones the browser preview's position falls into. Those fields
are accepted here (so saving the full style dict never errors) but
only approximated or ignored on export; each is called out below.
Font, size, bold, colors, background, and shadow/outline all map
exactly.
"""

DEFAULT_CAPTION_STYLE = {
    "fontFamily": "Inter",
    "fontSize": 24,
    "bold": False,
    "italic": False,
    "underline": False,
    "textAlign": "center",
    "positionX": 50,
    "positionY": 90,
    "colorMode": "solid",
    "fontColor": "#FFFFFF",
    "gradientFrom": "#22D3A8",
    "gradientTo": "#4F7CFF",
    "backgroundColor": "#000000",
    "backgroundOpacity": 60,
    "textShadow": True,
    "outline": False,
    "letterSpacing": 0,
    "lineHeight": 1.3,
}

# libass numpad-style alignment: 1-3 bottom, 4-6 middle, 7-9 top,
# 1/4/7 left, 2/5/8 center, 3/6/9 right.
_ALIGNMENT_GRID = {
    ("bottom", "left"): 1,
    ("bottom", "center"): 2,
    ("bottom", "right"): 3,
    ("middle", "left"): 4,
    ("middle", "center"): 5,
    ("middle", "right"): 6,
    ("top", "left"): 7,
    ("top", "center"): 8,
    ("top", "right"): 9,
}

# Fonts we ask ffmpeg/fontconfig for by name -- if the system doesn't
# have the exact family, libass falls back to its default rather than
# failing the render, so this list doesn't need to be exhaustive or
# guaranteed-installed.
_KNOWN_FONTS = {"Arial", "Inter", "Poppins", "Montserrat", "Roboto", "Noto Sans"}


def _clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def _hex_to_bgr(hex_color: str) -> str:
    """'#RRGGBB' -> 'BBGGRR' -- ASS/libass colours are little-endian BGR."""
    h = (hex_color or "#FFFFFF").lstrip("#")
    if len(h) != 6:
        h = "FFFFFF"
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"{b}{g}{r}".upper()


def _opacity_to_alpha_hex(opacity_percent: float) -> str:
    """
    ASS alpha is inverted: 00 = fully opaque, FF = fully transparent.
    `opacity_percent` is 0 (invisible) - 100 (solid), so invert it.
    """
    opacity_percent = _clamp(opacity_percent, 0, 100)
    alpha = round((100 - opacity_percent) / 100 * 255)
    return f"{alpha:02X}"


def _snap_to_zone(percent: float, low_label: str, mid_label: str, high_label: str) -> str:
    """Quantizes a 0-100 continuous position into one of 3 equal thirds."""
    percent = _clamp(percent, 0, 100)
    if percent < 100 / 3:
        return low_label
    if percent < 200 / 3:
        return mid_label
    return high_label


def build_force_style(style: dict | None) -> str:
    """
    Merges `style` over DEFAULT_CAPTION_STYLE and renders it as an ASS
    style override string suitable for
    `subtitles=filename='...':force_style='<this>'`. Always renders an
    opaque(-ish) box behind the text (BorderStyle=3) so
    "background color" is meaningful; setting backgroundOpacity to 0
    makes that box fully transparent instead of removing it.
    """
    merged = {**DEFAULT_CAPTION_STYLE, **(style or {})}

    font_size = int(_clamp(int(merged.get("fontSize") or 24), 12, 72))
    font_name = merged.get("fontFamily") if merged.get("fontFamily") in _KNOWN_FONTS else "Arial"

    # Gradient text has no ASS equivalent -- fall back to the gradient's
    # starting color so the export still looks intentional rather than
    # silently reverting to plain white.
    color_mode = merged.get("colorMode")
    font_hex = merged.get("gradientFrom") if color_mode == "gradient" else merged.get("fontColor")
    font_bgr = _hex_to_bgr(font_hex)

    bg_bgr = _hex_to_bgr(merged.get("backgroundColor"))
    bg_alpha = _opacity_to_alpha_hex(merged.get("backgroundOpacity"))

    # Continuous positionX/positionY (0-100) snap to the nearest of the
    # 9 zones a fixed ASS Alignment can express -- e.g. positionY=90
    # (near the bottom edge) lands in the "bottom" third.
    vertical = _snap_to_zone(merged.get("positionY", 90), "top", "middle", "bottom")
    horizontal = _snap_to_zone(merged.get("positionX", 50), "left", "center", "right")
    alignment = _ALIGNMENT_GRID.get((vertical, horizontal), 2)

    bold = -1 if merged.get("bold") else 0
    shadow = 2 if merged.get("textShadow") else 0
    outline_width = 3 if merged.get("outline") else 0
    # BorderStyle=3's "Outline" value doubles as the box's padding, so
    # keep a minimum even with the outline effect off -- otherwise the
    # background box hugs the text with no breathing room.
    box_padding = max(outline_width, 6)
    margin_v = 20 if vertical == "middle" else 40

    parts = [
        f"FontName={font_name}",
        f"FontSize={font_size}",
        f"PrimaryColour=&H00{font_bgr}&",
        f"BackColour=&H{bg_alpha}{bg_bgr}&",
        "BorderStyle=3",
        f"Outline={box_padding}",
        f"Shadow={shadow}",
        f"Bold={bold}",
        f"Alignment={alignment}",
        f"MarginV={margin_v}",
    ]
    return ",".join(parts)
