/**
 * Business & Education entry tiles shown directly under the chat box.
 *
 * The unlocked state comes from `getModuleAccess`, which reads verified
 * subscription records on the server. There is no client-side unlock flag, and
 * no user can grant access to another account — only a payment verified by the
 * provider (or the admin account, for testing) unlocks a module.
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  Briefcase,
  Camera,
  Clapperboard,
  Compass,
  FlaskConical,
  GraduationCap,
  Heart,
  Languages,
  Lock,
  Mic,
  ShieldCheck,
  Wand2,
} from "lucide-react";
import { getFirebaseAuth } from "@/lib/firebase";
import { getModuleAccess } from "@/lib/access.functions";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/utils";

type Access = Awaited<ReturnType<typeof getModuleAccess>>;

export function ModuleTiles() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [access, setAccess] = useState<Access | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const current = getFirebaseAuth().currentUser;
      const idToken = current ? await current.getIdToken() : undefined;
      setAccess(await getModuleAccess({ data: idToken ? { idToken } : {} }));
    } catch {
      setAccess(null);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, user?.uid]);

  const tiles = [
    {
      key: "studio" as const,
      title: "AI Studio",
      blurb: "Professional creative tools, image editing and visual production. Image creation stays in Main Chat.",
      icon: Wand2,
      to: "/studio" as const,
      state: { unlocked: true, label: "Open" },
    },
    {
      key: "business" as const,
      title: "Business",
      blurb: "AI assistants trained on your company knowledge, deployed to your channels.",
      icon: Briefcase,
      to: "/business" as const,
      state: access?.business,
    },
    {
      key: "education" as const,
      title: "Education",
      blurb: "BQ Sqwad Learning — AI teachers, lessons, quizzes and certificates.",
      icon: GraduationCap,
      to: "/learning" as const,
      state: access?.education,
    },
    {
      key: "lifematters" as const,
      title: "AI Life Mathis",
      blurb:
        "Think through real decisions: relationships, career, money, purpose and hard questions.",
      icon: Compass,
      to: "/lifematters" as const,
      state: { unlocked: true, label: "Open" },
    },
    {
      key: "companion" as const,
      title: "Loneliness AI",
      blurb: "A warm companion to talk to by text or voice, any hour.",
      icon: Heart,
      to: "/companion" as const,
      state: { unlocked: true, label: "Open" },
    },
    {
      key: "frontier" as const,
      title: "Frontier Lab (Experimental)",
      blurb: "Sourced research briefs, innovation scans and unmet-problem discovery.",
      icon: FlaskConical,
      to: "/frontier" as const,
      state: { unlocked: true, label: "Open" },
    },
    {
      key: "truthguard" as const,
      title: "TruthGuard AI",
      blurb: "Check claims, headlines and messages against live evidence.",
      icon: ShieldCheck,
      to: "/truthguard" as const,
      state: { unlocked: true, label: "Open" },
    },
    {
      key: "voice" as const,
      title: "AI Live Voice",
      blurb: "Natural spoken conversation with interruptions and your chosen voice.",
      icon: Mic,
      to: "/voice" as const,
      state: { unlocked: true, label: "Open" },
    },
    {
      key: "camera" as const,
      title: "AI Live Camera",
      blurb: "Show the AI what you see and talk about it in real time.",
      icon: Camera,
      to: "/camera" as const,
      state: { unlocked: true, label: "Open" },
    },
    {
      key: "translator" as const,
      title: "Voice translator",
      blurb: "Speak or type in one language and hear it in another.",
      icon: Languages,
      to: "/translator" as const,
      state: { unlocked: true, label: "Open" },
    },
    {
      key: "animation" as const,
      title: "Animation Studio",
      blurb: "Storyboard and produce original cartoons in the Landly world.",
      icon: Clapperboard,
      to: "/animation" as const,
      state: access?.isAdmin ? { unlocked: true, label: "Admin" } : { unlocked: false, label: "Coming soon" },
    },
  ];

  return (
    <div className="mx-auto grid w-full max-w-7xl gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {tiles.map((tile) => {
        const unlocked = tile.state?.unlocked === true;
        const active = pressed === tile.key;
        return (
          <button
            key={tile.key}
            type="button"
            aria-label={`${tile.title} — ${unlocked ? "open" : "locked"}`}
            data-active={active ? "true" : undefined}
            onPointerDown={() => setPressed(tile.key)}
            onPointerUp={() => setPressed(null)}
            onPointerCancel={() => setPressed(null)}
            onPointerLeave={() => setPressed(null)}
            onClick={() => {
              setPressed(tile.key);
              void navigate({ to: unlocked ? tile.to : "/subscribe" });
            }}
            className={cn(
              "group relative isolate flex touch-manipulation items-center gap-3 overflow-hidden rounded-2xl border p-4 text-left",
              "transition-[transform,box-shadow,border-color,background-color] duration-150 will-change-transform select-none",
              "border-border/60 bg-card/50 hover:border-neon/50 hover:bg-neon/5",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_oklab,var(--neon)_60%,transparent)] focus-visible:ring-offset-0",
              "active:scale-[0.985] active:border-neon/70 active:bg-neon/10",
              active && "scale-[0.985] border-neon/70 bg-neon/10 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--neon)_45%,transparent)]",
            )}
            style={{ WebkitTapHighlightColor: "transparent" }}
          >
            {/* Glow stays inside the tile: clipped by overflow-hidden. */}
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute inset-0 -z-10 rounded-2xl opacity-0 transition-opacity duration-200",
                "bg-[radial-gradient(120%_120%_at_0%_0%,color-mix(in_oklab,var(--neon)_22%,transparent),transparent_65%)]",
                "group-hover:opacity-100 group-active:opacity-100",
                active && "opacity-100",
              )}
            />
            <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-neon/30 bg-neon/10 text-neon">
              <tile.icon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2 text-base font-bold text-foreground">
                {tile.title}
                {unlocked ? (
                  <span className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2 py-0.5 text-[10px] text-emerald-300">
                    {tile.state?.label ?? "Active"}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border/60 px-2 py-0.5 text-[10px] text-muted-foreground">
                    <Lock className="size-2.5" /> Locked
                  </span>
                )}
              </span>
              <span className="mt-1 block truncate text-sm text-muted-foreground opacity-90">
                {tile.blurb}
              </span>
            </span>
            <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-neon" />
          </button>
        );
      })}
    </div>
  );
}
