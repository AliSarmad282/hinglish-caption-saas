/**
 * Caption styling (Milestone 14, extended for the VEED-style editor
 * redesign). Shape matches backend/app/services/caption_style.py's
 * DEFAULT_CAPTION_STYLE so the same style_settings JSON drives both
 * the browser preview overlay (this file) and the ffmpeg-burned
 * export (Python) -- though a few fields here (gradient, letter
 * spacing, underline) are preview-only approximations on export, since
 * libass's force_style can't express everything CSS can. Each field's
 * doc comment below says whether export honors it exactly or
 * approximates it.
 */

import type { CSSProperties } from "react";

export const CAPTION_FONT_FAMILIES = [
  "Arial",
  "Inter",
  "Poppins",
  "Montserrat",
  "Roboto",
  "Noto Sans",
] as const;

export type CaptionFontFamily = (typeof CAPTION_FONT_FAMILIES)[number];

export interface CaptionStyle {
  // Fonts
  fontFamily: CaptionFontFamily; // exact on export (falls back to Arial if unavailable to ffmpeg)
  fontSize: number; // px, 12-72 -- exact on export
  bold: boolean; // exact on export
  // Format
  italic: boolean; // preview-only (ASS supports \i tags per-run, not force_style)
  underline: boolean; // preview-only, same reason
  textAlign: "left" | "center" | "right"; // preview-only (multi-line text wrap alignment)
  // Position -- continuous X/Y sliders (0-100, percent from left/top).
  // The preview places the caption's center at exactly (positionX,
  // positionY) and is fully continuous. Export is approximated: ASS's
  // force_style only supports 9 fixed anchor points (see
  // caption_style.py), so the burned-in video snaps to whichever of
  // those 9 zones (positionX, positionY) falls into.
  positionX: number; // 0-100, percent from the left edge -- approximated on export
  positionY: number; // 0-100, percent from the top edge -- approximated on export
  // Color
  colorMode: "solid" | "gradient";
  fontColor: string; // "#RRGGBB" -- exact on export when colorMode="solid"
  gradientFrom: string; // "#RRGGBB" -- preview-only; export uses this as a solid fallback
  gradientTo: string; // "#RRGGBB" -- preview-only
  backgroundColor: string; // "#RRGGBB" -- exact on export
  backgroundOpacity: number; // 0-100 -- exact on export
  // Effects
  textShadow: boolean; // exact on export (ASS Shadow)
  outline: boolean; // exact on export (ASS Outline)
  // Spacing
  letterSpacing: number; // px, -2 to 10 -- preview-only (ASS \fsp is per-run, not force_style)
  lineHeight: number; // 1.0 - 2.0 multiplier -- preview-only
}

export const DEFAULT_CAPTION_STYLE: CaptionStyle = {
  fontFamily: "Inter",
  fontSize: 24,
  bold: false,
  italic: false,
  underline: false,
  textAlign: "center",
  positionX: 50,
  positionY: 90,
  colorMode: "solid",
  fontColor: "#FFFFFF",
  gradientFrom: "#22D3A8",
  gradientTo: "#4F7CFF",
  backgroundColor: "#000000",
  backgroundOpacity: 60,
  textShadow: true,
  outline: false,
  letterSpacing: 0,
  lineHeight: 1.3,
};

export const CAPTION_STYLE_PRESETS: { name: string; style: Partial<CaptionStyle> }[] = [
  {
    name: "Classic",
    style: {
      fontFamily: "Inter",
      fontColor: "#FFFFFF",
      backgroundColor: "#000000",
      backgroundOpacity: 60,
      bold: false,
      colorMode: "solid",
    },
  },
  {
    name: "Bold Yellow",
    style: {
      fontFamily: "Montserrat",
      fontColor: "#FFD400",
      backgroundColor: "#000000",
      backgroundOpacity: 0,
      bold: true,
      colorMode: "solid",
      textShadow: true,
    },
  },
  {
    name: "Minimal",
    style: {
      fontFamily: "Inter",
      fontColor: "#FFFFFF",
      backgroundColor: "#000000",
      backgroundOpacity: 0,
      bold: false,
      textShadow: true,
      colorMode: "solid",
    },
  },
  {
    name: "Gradient Pop",
    style: {
      fontFamily: "Poppins",
      colorMode: "gradient",
      gradientFrom: "#FF5F6D",
      gradientTo: "#FFC371",
      backgroundColor: "#000000",
      backgroundOpacity: 45,
      bold: true,
    },
  },
  {
    name: "Boxed",
    style: {
      fontFamily: "Roboto",
      fontColor: "#111111",
      backgroundColor: "#FFFFFF",
      backgroundOpacity: 95,
      bold: true,
      colorMode: "solid",
    },
  },
];

/**
 * "#RRGGBB" + opacity percent -> "rgba(r, g, b, a)" for the preview
 * overlay's CSS background-color.
 */
export function hexToRgba(hex: string, opacityPercent: number): string {
  const clean = (hex || "#000000").replace("#", "");
  const r = parseInt(clean.substring(0, 2), 16) || 0;
  const g = parseInt(clean.substring(2, 4), 16) || 0;
  const b = parseInt(clean.substring(4, 6), 16) || 0;
  const a = Math.max(0, Math.min(100, opacityPercent)) / 100;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

/**
 * Inline CSS for the preview overlay's continuous X/Y position:
 * anchors the caption box's own center at (positionX%, positionY%) of
 * the video frame, clamped a few percent in from each edge so the box
 * never gets clipped by the frame boundary.
 */
export function positionStyle(style: CaptionStyle): CSSProperties {
  const x = Math.max(4, Math.min(96, style.positionX));
  const y = Math.max(4, Math.min(96, style.positionY));
  return {
    left: `${x}%`,
    top: `${y}%`,
    transform: "translate(-50%, -50%)",
  };
}
