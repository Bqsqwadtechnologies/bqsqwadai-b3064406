/**
 * Large selector cards used to pick between the premium modules — Business,
 * BQ Sqwad Learning and Loneliness AI — before any plans are shown.
 */
import { Briefcase, Check, GraduationCap, Heart } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ModuleId } from "@/components/premium/usePremiumCatalog";

const MODULES: Array<{
  id: ModuleId;
  title: string;
  tagline: string;
  points: string[];
  icon: typeof Briefcase;
}> = [
  {
    id: "business",
    title: "Business",
    tagline: "AI assistants trained on your company knowledge.",
    points: ["Website, WhatsApp & social channels", "Trained on your own documents"],
    icon: Briefcase,
  },
  {
    id: "education",
    title: "BQ Sqwad Learning",
    tagline: "Live AI teachers for any curriculum.",
    points: ["Lessons, quizzes & streaks", "Certificates & child-safe mode"],
    icon: GraduationCap,
  },
  {
    id: "companion",
    title: "Loneliness AI",
    tagline: "A warm companion, any hour of the day.",
    points: ["Free tier — upgrade only if you want more", "Voice, avatar & memory you control"],
    icon: Heart,
  },
];

export function ModuleSelector({
  active,
  onSelect,
  activeModules,
}: {
  active: ModuleId;
  onSelect: (module: ModuleId) => void;
  activeModules: Set<string>;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {MODULES.map((mod) => {
        const isActive = active === mod.id;
        const subscribed = activeModules.has(mod.id);
        return (
          <button
            key={mod.id}
            type="button"
            onClick={() => onSelect(mod.id)}
            aria-pressed={isActive}
            className={`panel group relative flex flex-col items-start gap-3 p-5 text-left transition-all duration-200 sm:p-6 ${
              isActive
                ? "ring-2 ring-neon/70 shadow-[0_0_0_1px_rgba(0,0,0,0)]"
                : "opacity-80 hover:opacity-100"
            }`}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span
                className={`flex size-10 items-center justify-center rounded-xl border transition-colors ${
                  isActive
                    ? "border-neon/60 bg-neon/15 text-neon"
                    : "border-border/60 bg-card/60 text-muted-foreground"
                }`}
              >
                <mod.icon className="size-5" />
              </span>
              {subscribed ? <Badge variant="secondary">Active</Badge> : null}
            </div>
            <h3 className="font-display text-xl font-bold sm:text-2xl">{mod.title}</h3>
            <p className="text-sm text-muted-foreground">{mod.tagline}</p>
            <ul className="mt-1 space-y-1.5 text-xs text-muted-foreground">
              {mod.points.map((p) => (
                <li key={p} className="flex gap-2">
                  <Check className="mt-0.5 size-3.5 shrink-0 text-neon" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
            <span
              className={`mt-2 text-xs font-semibold transition-colors ${
                isActive ? "text-neon" : "text-muted-foreground group-hover:text-foreground"
              }`}
            >
              {isActive ? "Viewing plans ↓" : "View plans →"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
