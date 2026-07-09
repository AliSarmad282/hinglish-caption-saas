import { CAPTION_STYLE_PRESETS, type CaptionStyle } from "@/lib/caption-style";

export function TemplatesTab({
  onApplyPreset,
}: {
  onApplyPreset: (preset: Partial<CaptionStyle>) => void;
}) {
  return (
    <div>
      <p className="mb-3 text-xs text-muted-foreground">
        One-click starting points -- pick one, then fine-tune in the Text tab. Remember to
        save from there once you're happy with it.
      </p>
      <div className="grid grid-cols-2 gap-2">
        {CAPTION_STYLE_PRESETS.map((preset) => (
          <button
            key={preset.name}
            type="button"
            onClick={() => onApplyPreset(preset.style)}
            className="flex flex-col items-center gap-2 rounded-lg border border-border p-3 text-xs font-medium transition-colors hover:border-foreground"
          >
            <span
              className="flex h-12 w-full items-center justify-center rounded-md bg-black text-[11px]"
              style={{
                color:
                  preset.style.colorMode === "gradient"
                    ? preset.style.gradientFrom
                    : preset.style.fontColor,
                fontWeight: preset.style.bold ? 700 : 400,
              }}
            >
              Caption
            </span>
            {preset.name}
          </button>
        ))}
      </div>
    </div>
  );
}
