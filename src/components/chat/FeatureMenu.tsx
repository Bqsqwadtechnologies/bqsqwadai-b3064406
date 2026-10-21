import {
  Sparkles,
  Mic,
  Camera,
  Briefcase,
  Wand2,
  Clapperboard,
  Film,
  FileText,
  FileSearch,
  MessageSquarePlus,
  Pencil,
  Video,
  GraduationCap,
  Compass,
  Building2,
  type LucideIcon,
} from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { AiMode } from "@/lib/modes";

type FeatureItem = {
  key: string;
  label: string;
  description: string;
  icon: LucideIcon;
  /** In-place chat mode (no navigation, no reload). */
  mode?: AiMode;
  /** Existing route for heavier, standalone features. */
  to?: string;
};

/** Only features that genuinely exist in this application. */
export const AI_FEATURES: (FeatureItem & { category: string })[] = [
  // CHAT
  { key: "general", label: "General AI", description: "Return to the main chat assistant", icon: Sparkles, mode: "general", category: "CHAT" },

  // LIVE
  { key: "live-voice", label: "AI Live Voice", description: "Real-time multimodal speech", icon: Mic, mode: "live-voice", category: "LIVE" },
  { key: "live-camera", label: "AI Live Camera", description: "Real-time vision assistant", icon: Camera, mode: "live-camera", category: "LIVE" },

  // SPECIALIZED
  { key: "business", label: "AI Business", description: "Strategic enterprise intelligence", icon: Briefcase, to: "/business", category: "SPECIALIZED" },
  { key: "organization", label: "Organization AI", description: "Live church and organization studio: streaming, verses on screen, multi-camera.", icon: Building2, to: "/organization", category: "SPECIALIZED" },
  { key: "math", label: "AI Life Mathis", description: "Strategic life intelligence engine", icon: Compass, to: "/lifematters", category: "SPECIALIZED" },
  { key: "learning", label: "AI Learning", description: "Subject intelligence engine", icon: GraduationCap, to: "/learning", category: "SPECIALIZED" },
  { key: "companions", label: "AI Companions", description: "Relatable persona assistants", icon: MessageSquarePlus, to: "/companion", category: "SPECIALIZED" },
  { key: "truthguard", label: "TruthGuard AI", description: "Verify claims and detect false information", icon: FileSearch, to: "/truthguard", category: "SPECIALIZED" },


  // STUDIO
  { key: "org-studio", label: "Organization AI Studio", description: "Live church studio: YouTube streaming, verses on screen", icon: Video, to: "/organization/studio", category: "STUDIO" },
  { key: "studio", label: "Video & Creative Studio", description: "Generate videos, edit clips, animate and create visual effects", icon: Clapperboard, to: "/studio", category: "STUDIO" },
];

export function FeatureMenu({
  open,
  onOpenChange,
  activeMode,
  onSelectMode,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeMode: AiMode;
  onSelectMode: (mode: AiMode) => void;
}) {
  const navigate = useNavigate();

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="flex w-[88%] flex-col gap-0 border-l border-white/10 bg-black p-0 sm:max-w-sm"
      >
        <SheetHeader className="border-b border-white/10 px-5 py-4 text-left">
          <SheetTitle className="text-xs font-black uppercase tracking-[0.25em] text-white/90">
            AI Features
          </SheetTitle>
        </SheetHeader>
        <nav
          className="flex-1 overflow-y-auto px-3 py-3"
          style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
          aria-label="AI features"
        >
          <ul className="flex flex-col gap-1">
            {Array.from(new Set(AI_FEATURES.map((f) => f.category))).map((cat) => (
              <div key={cat} className="mb-4">
                <h4 className="px-3 mb-2 text-[11px] font-black uppercase tracking-[0.25em] text-white/50">
                  {cat}
                </h4>
                <ul className="flex flex-col gap-1">
                  {AI_FEATURES.filter((f) => f.category === cat).map((f) => {
                    const Icon = f.icon;
                    const isActive = Boolean(f.mode) && f.mode === activeMode;
                    return (
                      <li key={f.key}>
                        <button
                          type="button"
                          aria-current={isActive ? "true" : undefined}
                          onClick={() => {
                            onOpenChange(false);
                            if (f.mode) onSelectMode(f.mode);
                            else if (f.to) void navigate({ to: f.to });
                          }}
                          className={cn(
                            "flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors",
                            "min-h-12 active:scale-[0.99]",
                            isActive
                              ? "border border-neon/40 bg-neon/10 text-foreground"
                              : "border border-transparent text-foreground hover:bg-white/5",
                          )}
                        >
                          <span
                            className={cn(
                              "grid size-9 shrink-0 place-items-center rounded-lg",
                              isActive ? "bg-neon/20 text-neon" : "bg-white/5 text-silver",
                            )}
                          >
                            <Icon className="size-5" />
                          </span>
                          <span className="min-w-0">
                            <span className="block truncate text-base font-bold">{f.label}</span>
                            <span className="block truncate text-sm text-muted-foreground font-medium">
                              {f.description}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}