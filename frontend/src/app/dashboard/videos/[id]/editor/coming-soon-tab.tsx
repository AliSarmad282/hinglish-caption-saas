import { Sparkles } from "lucide-react";

export function ComingSoonTab({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border p-8 text-center">
      <Sparkles className="text-muted-foreground" size={22} />
      <p className="text-sm font-medium">{label} coming soon</p>
      <p className="text-xs text-muted-foreground">
        Not part of this Roman Urdu / Hinglish captioning tool's current scope -- see
        CLAUDE.md's roadmap for what's planned after the MVP.
      </p>
    </div>
  );
}
