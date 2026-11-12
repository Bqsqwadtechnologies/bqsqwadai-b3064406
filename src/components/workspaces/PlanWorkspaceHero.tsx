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

type WorkspaceTheme = {
  eyebrow: string;
  title: string;
  description: string;
  icon: typeof Sparkles;
  surface: string;
  border: string;
  iconSurface: string;
  glow: string;
  capabilities: string[];
};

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
    capabilities: ["AI assistants", "Knowledge base", "Conversations", "Leads & CRM", "Inbox", "Connected channels", "Playbooks", "Analytics", "Team access", "Tool connections"],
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
    capabilities: ["Organization profile", "Departments & members", "Roles & permissions", "Shared knowledge", "Projects", "Channels", "Production sources", "Scenes", "Schedules", "Audit-aware controls"],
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
    capabilities: ["Subject plans", "Guided lessons", "AI tutor", "Homework support", "Revision", "Practice quizzes", "Learning sessions", "Progress tracking"],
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
    capabilities: ["Claim review", "Verdicts & confidence", "Cited evidence", "Source reliability", "Bias signals", "Deep evidence sweep on eligible plans", "Article claim breakdown", "Verification history", "Export-ready summaries on eligible plans"],
  },
  studio: {
    eyebrow: "AI STUDIO",
    title: "Creative Production Workspace",
    description: "Move from a brief to organized creative assets and production work in one focused space.",
    icon: Clapperboard,
    surface: "from-slate-950 via-blue-950 to-black",
    border: "border-blue-400/25",
    iconSurface: "bg-blue-400/15 text-blue-200",
    glow: "bg-blue-400/10",
    capabilities: ["Creative briefs", "Asset organization", "Production planning", "Document workflows", "Media workspace", "Downloadable outputs where supported"],
  },
  organizationStudio: {
    eyebrow: "ORGANIZATION AI STUDIO",
    title: "Live Production Control Room",
    description: "Prepare services, connect supported destinations, manage production sources and scenes, and coordinate production activity.",
    icon: Clapperboard,
    surface: "from-blue-950 via-slate-950 to-black",
    border: "border-blue-400/25",
    iconSurface: "bg-blue-400/15 text-blue-100",
    glow: "bg-blue-400/10",
    capabilities: ["Production sources", "Scenes", "YouTube Live setup", "X post-event publishing", "AI Director assistance", "Scheduled tasks", "Stream health & events", "Reconnect policy controls"],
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
    capabilities: ["Research mode", "Experiments", "Prototypes", "Sourced briefs", "Market maps", "Feasibility reviews", "Research sources", "Practical next steps"],
  },
  companion: {
    eyebrow: "AI COMPANION PLAN",
    title: "Personal Companion Workspace",
    description: "Keep conversations, check-ins, preferences and meaningful reflections together in a private, calm space.",
    icon: HeartHandshake,
    surface: "from-blue-950 via-slate-950 to-black",
    border: "border-cyan-400/25",
    iconSurface: "bg-cyan-400/15 text-cyan-100",
    glow: "bg-cyan-400/10",
    capabilities: ["Persona selection", "Private conversations", "Check-ins", "Personal preferences", "Memory controls", "Conversation continuity"],
  },
  lifematters: {
    eyebrow: "LIFE MATTERS PLAN",
    title: "Life Planning Workspace",
    description: "Organize personal goals, decisions, routines and next steps in a thoughtful, focused environment.",
    icon: Compass,
    surface: "from-sky-950 via-blue-950 to-black",
    border: "border-sky-400/25",
    iconSurface: "bg-sky-400/15 text-sky-100",
    glow: "bg-sky-400/10",
    capabilities: ["Personal planning", "Goals", "Routines", "Tasks", "Decision support", "Practical next steps"],
  },
} satisfies Record<Workspace, WorkspaceTheme>;

export function PlanWorkspaceHero({
  workspace,
  planName,
  planFeatures,
  planStatus,
}: {
  workspace: Workspace;
  planName?: string;
  planFeatures?: string[];
  planStatus?: string;
}) {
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
      <div className="relative mt-6 border-t border-white/10 pt-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-slate-100/90">Workspace capabilities</h3>
          <span className="text-[11px] text-slate-300/70">Availability follows your verified plan and connected services</span>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {theme.capabilities.map((feature) => (
            <li key={feature} className="flex min-h-9 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.045] px-3 py-2 text-xs leading-snug text-slate-100/90">
              <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-sky-300" />
              {feature}
            </li>
          ))}
        </ul>
        {planFeatures && (
          <div className="mt-4 rounded-2xl border border-sky-300/15 bg-sky-300/[0.06] p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-white">
                {planName ? `${planName} · included features` : "Included in your verified plan"}
              </p>
              {planStatus && <span className="rounded-full border border-sky-200/20 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-sky-100">{planStatus}</span>}
            </div>
            {planFeatures.length > 0 ? (
              <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {planFeatures.map((feature) => (
                  <li key={feature} className="flex items-start gap-2 text-xs text-slate-100/90">
                    <span aria-hidden="true" className="mt-1 size-1.5 shrink-0 rounded-full bg-cyan-300" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-xs text-slate-200/70">The server has not supplied an included-feature list for this plan yet.</p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
