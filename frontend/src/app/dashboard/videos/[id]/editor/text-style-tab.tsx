"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronRight } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { CAPTION_FONT_FAMILIES, type CaptionStyle } from "@/lib/caption-style";

function Section({
  title,
  defaultOpen,
  children,
}: {
  title: string;
  defaultOpen: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-border py-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
      >
        {title}
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
      </button>
      {open && <div className="mt-3 space-y-3">{children}</div>}
    </div>
  );
}

function SegmentedButton<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1">
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          onClick={() => onChange(opt.value)}
          className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${
            value === opt.value
              ? "border-foreground bg-foreground text-background"
              : "border-border text-muted-foreground hover:bg-muted"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function TextStyleTab({
  videoId,
  style,
  savedStyle,
  onChange,
}: {
  videoId: string;
  style: CaptionStyle;
  savedStyle: CaptionStyle;
  onChange: (style: CaptionStyle) => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const router = useRouter();
  const supabase = createClient();

  const isDirty = JSON.stringify(style) !== JSON.stringify(savedStyle);

  function update<K extends keyof CaptionStyle>(key: K, value: CaptionStyle[K]) {
    onChange({ ...style, [key]: value });
  }

  async function handleSave() {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const { error } = await supabase
        .from("captions")
        .update({ style_settings: style })
        .eq("video_id", videoId);
      if (error) throw new Error(error.message);
      router.refresh();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Could not save the style.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div>
      <Section title="Fonts" defaultOpen>
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="text-muted-foreground">Font family</span>
          <select
            value={style.fontFamily}
            onChange={(e) => update("fontFamily", e.target.value as CaptionStyle["fontFamily"])}
            className="rounded-md border border-border bg-background px-2 py-1.5 text-xs"
          >
            {CAPTION_FONT_FAMILIES.map((font) => (
              <option key={font} value={font}>
                {font}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="text-muted-foreground">Size</span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={12}
              max={72}
              value={style.fontSize}
              onChange={(e) => update("fontSize", Number(e.target.value))}
              className="flex-1"
            />
            <span className="w-10 shrink-0 text-right text-muted-foreground">
              {style.fontSize}px
            </span>
          </div>
        </label>
      </Section>

      <Section title="Format" defaultOpen>
        <div>
          <span className="mb-1.5 block text-xs text-muted-foreground">Style</span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => update("bold", !style.bold)}
              className={`flex-1 rounded-md border py-1.5 text-sm font-bold transition-colors ${
                style.bold
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              B
            </button>
            <button
              type="button"
              onClick={() => update("italic", !style.italic)}
              className={`flex-1 rounded-md border py-1.5 text-sm italic transition-colors ${
                style.italic
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              I
            </button>
            <button
              type="button"
              onClick={() => update("underline", !style.underline)}
              className={`flex-1 rounded-md border py-1.5 text-sm underline transition-colors ${
                style.underline
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:bg-muted"
              }`}
            >
              U
            </button>
          </div>
        </div>
        <div>
          <span className="mb-1.5 block text-xs text-muted-foreground">Text alignment</span>
          <SegmentedButton
            value={style.textAlign}
            onChange={(v) => update("textAlign", v)}
            options={[
              { value: "left", label: "Left" },
              { value: "center", label: "Center" },
              { value: "right", label: "Right" },
            ]}
          />
        </div>
      </Section>

      <Section title="Position" defaultOpen>
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="text-muted-foreground">Horizontal (X)</span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={100}
              value={style.positionX}
              onChange={(e) => update("positionX", Number(e.target.value))}
              className="flex-1"
            />
            <span className="w-10 shrink-0 text-right text-muted-foreground">
              {style.positionX}%
            </span>
          </div>
        </label>
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="text-muted-foreground">Vertical (Y)</span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={100}
              value={style.positionY}
              onChange={(e) => update("positionY", Number(e.target.value))}
              className="flex-1"
            />
            <span className="w-10 shrink-0 text-right text-muted-foreground">
              {style.positionY}%
            </span>
          </div>
        </label>
        <p className="text-[10px] text-muted-foreground">
          Fully continuous in the preview; the exported video snaps to the nearest of 9 fixed
          anchor points (ffmpeg's subtitle renderer only supports discrete positions).
        </p>
      </Section>

      <Section title="Color" defaultOpen>
        <SegmentedButton
          value={style.colorMode}
          onChange={(v) => update("colorMode", v)}
          options={[
            { value: "solid", label: "Solid" },
            { value: "gradient", label: "Gradient" },
          ]}
        />
        {style.colorMode === "solid" ? (
          <label className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Text color</span>
            <input
              type="color"
              value={style.fontColor}
              onChange={(e) => update("fontColor", e.target.value)}
              className="h-8 w-16 cursor-pointer rounded border border-border bg-transparent"
            />
          </label>
        ) : (
          <div className="flex items-center justify-between gap-2 text-xs">
            <label className="flex flex-1 items-center justify-between">
              <span className="text-muted-foreground">From</span>
              <input
                type="color"
                value={style.gradientFrom}
                onChange={(e) => update("gradientFrom", e.target.value)}
                className="h-8 w-14 cursor-pointer rounded border border-border bg-transparent"
              />
            </label>
            <label className="flex flex-1 items-center justify-between">
              <span className="text-muted-foreground">To</span>
              <input
                type="color"
                value={style.gradientTo}
                onChange={(e) => update("gradientTo", e.target.value)}
                className="h-8 w-14 cursor-pointer rounded border border-border bg-transparent"
              />
            </label>
          </div>
        )}
        <label className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">Background color</span>
          <input
            type="color"
            value={style.backgroundColor}
            onChange={(e) => update("backgroundColor", e.target.value)}
            className="h-8 w-16 cursor-pointer rounded border border-border bg-transparent"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="text-muted-foreground">Background opacity</span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={100}
              value={style.backgroundOpacity}
              onChange={(e) => update("backgroundOpacity", Number(e.target.value))}
              className="flex-1"
            />
            <span className="w-10 shrink-0 text-right text-muted-foreground">
              {style.backgroundOpacity}%
            </span>
          </div>
        </label>
      </Section>

      <Section title="Effects" defaultOpen={false}>
        <label className="flex cursor-pointer items-center justify-between text-xs">
          <span className="text-muted-foreground">Text shadow</span>
          <input
            type="checkbox"
            checked={style.textShadow}
            onChange={(e) => update("textShadow", e.target.checked)}
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between text-xs">
          <span className="text-muted-foreground">Outline</span>
          <input
            type="checkbox"
            checked={style.outline}
            onChange={(e) => update("outline", e.target.checked)}
          />
        </label>
      </Section>

      <Section title="Spacing" defaultOpen={false}>
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="text-muted-foreground">Letter spacing</span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={-2}
              max={10}
              value={style.letterSpacing}
              onChange={(e) => update("letterSpacing", Number(e.target.value))}
              className="flex-1"
            />
            <span className="w-10 shrink-0 text-right text-muted-foreground">
              {style.letterSpacing}px
            </span>
          </div>
        </label>
        <label className="flex flex-col gap-1.5 text-xs">
          <span className="text-muted-foreground">Line height</span>
          <div className="flex items-center gap-2">
            <input
              type="range"
              min={1}
              max={2}
              step={0.1}
              value={style.lineHeight}
              onChange={(e) => update("lineHeight", Number(e.target.value))}
              className="flex-1"
            />
            <span className="w-10 shrink-0 text-right text-muted-foreground">
              {style.lineHeight.toFixed(1)}
            </span>
          </div>
        </label>
        <p className="text-[10px] text-muted-foreground">
          Letter spacing, line height, italic, underline, and text alignment preview here but
          approximate on the exported video (ffmpeg's subtitle renderer doesn't support all of
          them per-style).
        </p>
      </Section>

      <div className="sticky bottom-0 mt-2 flex items-center gap-3 bg-background pt-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || !isDirty}
          className="rounded-md bg-foreground px-3 py-1.5 text-xs font-medium text-background disabled:opacity-50"
        >
          {isSaving ? "Saving..." : "Save style"}
        </button>
        {isDirty && !isSaving && (
          <span className="text-xs text-amber-500">Unsaved changes</span>
        )}
      </div>
      {errorMessage && <p className="mt-2 text-xs text-red-500">{errorMessage}</p>}
    </div>
  );
}
