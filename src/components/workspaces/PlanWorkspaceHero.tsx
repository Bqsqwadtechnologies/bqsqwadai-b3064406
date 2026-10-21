import {
  BriefcaseBusiness,
  Building2,
  Clapperboard,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  HeartHandshake,
  Compass,
} from "lucide-react";

type Workspace = "business" | "organization" | "learning" | "truthguard" | "studio" | "organizationStudio" | "frontier" | "companion" | "lifematters";

const THEMES = {
  business: {
    eyebrow: "BUSINESS PLAN",
    title: "Business AI Workspace",
    description: "Build assistants, train knowledge, manage conversations, connect channels and automate everyday work.",
    icon: BriefcaseBusiness,
    surface: "from-blue-950 via-slate-950 to-black",
    border: "border-blue-400/25",
    iconSurface: "bg-blue-400/15 text-blue-200",
    glow: "bg-blue-400/10",
  },
  organization: {
    eyebrow: "ORGANIZATION PLAN",
    title: "Organization Control Center",
    description: "Bring departments, teams, workspaces, projects and permission-aware knowledge into one secure workspace.",
    icon: Building2,
    surface: "from-indigo-950 via-slate-950 to-black",
    border: "border-indigo-400/25",
    iconSurface: "bg-indigo-400/15 text-indigo-200",
    glow: "bg-indigo-400/10",
  },
  learning: {
    eyebrow: "LEARNING STUDIO",
    title: "Your Learning Workspace",
    description: "Organize subjects, lessons, practice and progress in a calm, focused learning environment.",
    icon: GraduationCap,
    surface: "from-sky-950 via-blue-950 to-black",
    border: "border-sky-400/25",
    iconSurface: "bg-sky-400/15 text-sky-200",
    glow: "bg-sky-400/10",
  },
  truthguard: {
    eyebrow: "TRUTHGUARD AI",
    title: "Verification Workspace",
    description: "Review claims carefully, compare evidence and keep your fact-check history organized.",
    icon: ShieldCheck,
    surface: "from-blue-950 via-indigo-950 to-black",
    border: "border-blue-300/25",
    iconSurface: "bg-blue-300/15 text-blue-100",
    glow: "bg-blue-300/10",
  },
  studio: {
    eyebrow: "AI STUDIO",
    title: "Creative Production Workspace",
    description: "Move from brief to image, video, document and finished downloadable assets in one production space.",
    icon: Clapperboard,
    surface: "from-slate-950 via-blue-950 to-black",
    border: "border-blue-400/25",
    iconSurface: "bg-blue-400/15 text-blue-200",
    glow: "bg-blue-400/10",
  },
  organizationStudio: {
    eyebrow: "ORGANIZATION AI STUDIO",
    title: "Live Production Control Room",
    description: "Prepare services, connect your YouTube channel, manage on-screen verses and lower thirds, and coordinate camera and media cues from one production desk.",
    icon: Clapperboard,
    surface: "from-blue-950 via-slate-950 to-black",
    border: "border-blue-400/25",
    iconSurface: "bg-blue-400/15 text-blue-100",
    glow: "bg-blue-400/10",
  },
  frontier: {
    eyebrow: "FRONTIER LAB",
    title: "Research & Innovation Workspace",
    description: "Turn open questions into sourced research briefs, market maps, feasibility reviews and practical next steps.",
    icon: Compass,
    surface: "from-blue-950 via-slate-950 to-black",
    border: "border-cyan-400/25",
    iconSurface: "bg-cyan-400/15 text-cyan-100",
    glow: "bg-cyan-400/10",
  },
  companion: {
    eyebrow: "AI COMPANION PLAN",
    title: "Personal Companion Workspace",
    description: "Keep conversations, check-ins, personal preferences and meaningful reflections together in a private, calm space.",
    icon: HeartHandshake,
    surface: "from-blue-950 via-slate-950 to-black",
    border: "border-cyan-400/25",
    iconSurface: "bg-cyan-400/15 text-cyan-100",
    glow: "bg-cyan-400/10",
  },
  lifematters: {
    eyebrow: "LIFE MATHIS PLAN",
    title: "Life Planning Workspace",
    description: "Organize personal goals, decisions, routines and next steps in a thoughtful, focused environment.",
    icon: Compass,
    surface: "from-sky-950 via-blue-950 to-black",
    border: "border-sky-400/25",
    iconSurface: "bg-sky-400/15 text-sky-100",
    glow: "bg-sky-400/10",
  },
} satisfies Record<Workspace, {
  eyebrow: string;
  title: string;
  description: string;
  icon: typeof Sparkles;
  surface: string;
  border: string;
  iconSurface: string;
  glow: string;
}>;

export function PlanWorkspaceHero({ workspace }: { workspace: Workspace }) {
  const theme = THEMES[workspace];
  const Icon = theme.icon;
  return (
    <section className={`relative isolate mb-6 overflow-hidden rounded-3xl border bg-gradient-to-br p-5 shadow-sm sm:p-7 ${theme.surface} ${theme.border}`}>
      <div aria-hidden="true" className={`pointer-events-none absolute -right-10 -top-14 size-48 rounded-full blur-3xl ${theme.glow}`} />
      <div className="relative flex items-start gap-4">
        <div className={`flex size-12 shrink-0 items-center justify-center rounded-2xl border border-white/10 ${theme.iconSurface}`}>
          <Icon className="size-6" />
        </div>
        <div className="min-w-0">
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-blue-200/80">{theme.eyebrow}</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">{theme.title}</h2>
          <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-200/75">{theme.description}</p>
        </div>
      </div>
    </section>
  );
}
