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
  { key: "general", label: "General AI", description: "Central intelligent assistant", icon: Sparkles, mode: "general", category: "CHAT" },
  
  // CREATE
  { key: "image-gen", label: "Generate Image", description: "Create images from text", icon: Wand2, mode: "general", category: "CREATE" },
  { key: "image-edit", label: "Image Editing", description: "Edit, enhance, remove background", icon: Pencil, mode: "general", category: "CREATE" },
  { key: "caption", label: "AI Captions", description: "Write social media captions", icon: MessageSquarePlus, mode: "general", category: "CREATE" },

  // DOCUMENTS
  { key: "doc-ai", label: "Document AI", description: "Analyze and summarize files", icon: FileText, mode: "general", category: "DOCUMENTS" },
  { key: "pdf-ai", label: "PDF AI", description: "Chat with and summarize PDFs", icon: FileSearch, mode: "general", category: "DOCUMENTS" },
  { key: "resume", label: "Resume AI", description: "Create and improve professional CVs", icon: Briefcase, mode: "general", category: "DOCUMENTS" },

  // LEARNING
  { key: "math", label: "AI Math", description: "Step-by-step math solver", icon: GraduationCap, mode: "general", category: "LEARNING" },
  { key: "learning", label: "Learning", description: "Subject intelligence engine", icon: GraduationCap, to: "/learning", category: "LEARNING" },

  // LIVE
  { key: "live-voice", label: "AI Live Voice", description: "Real-time multimodal speech", icon: Mic, mode: "live-voice", category: "LIVE" },
  { key: "live-camera", label: "AI Live Camera", description: "Real-time vision assistant", icon: Camera, mode: "live-camera", category: "LIVE" },

  // STUDIO
  { key: "video", label: "Video Generation", description: "Professional text-to-video", icon: Clapperboard, to: "/ai-video-generator", category: "STUDIO" },
  { key: "video-edit", label: "Video Editing", description: "Visual effects and production", icon: Video, to: "/studio", category: "STUDIO" },
  { key: "animation", label: "Animation", description: "Cartoon animation studio", icon: Film, to: "/animation", category: "STUDIO" },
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
          <SheetTitle className="text-xs font-bold uppercase tracking-[0.2em] text-white/70">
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
                <h4 className="px-3 mb-2 text-[10px] font-bold uppercase tracking-[0.2em] text-white/40">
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
                            <span className="block truncate text-sm font-semibold">{f.label}</span>
                            <span className="block truncate text-xs text-muted-foreground">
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