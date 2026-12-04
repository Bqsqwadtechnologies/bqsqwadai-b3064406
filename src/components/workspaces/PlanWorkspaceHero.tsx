import { Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Compass,
  GraduationCap,
  HeartHandshake,
  Layers3,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

type Workspace =
  | "business"
  | "organization"
  | "learning"
  | "truthguard"
  | "studio"
  | "organizationStudio"
  | "frontier"
  | "companion"
  | "lifematters"
  | "camera";

type WorkspaceTheme = {
  eyebrow: string;
  title: string;
  description: string;
  icon: LucideIcon;
  surface: string;
  border: string;
  iconSurface: string;
  glow: string;
  capabilities: string[];
  workflow: string[];
  actions: { label: string; href: string }[];
};

const THEMES: Record<Workspace, WorkspaceTheme> = {
  business: {
    eyebrow: "BUSINESS PLAN",
    title: "Business AI Workspace",
    description:
      "Your operating hub for customer conversations, trained assistants, knowledge, sales activity and connected business tools.",
    icon: BriefcaseBusiness,
    surface: "from-[#071b42] via-[#0b1732] to-[#080d1c]",
    border: "border-blue-400/25",
    iconSurface: "bg-blue-400/15 text-blue-200",
    glow: "bg-blue-400/15",
    capabilities: [
      "AI assistants",
      "Knowledge base",
      "Conversations",
      "Leads & CRM",
      "Shared inbox",
      "Connected channels",
      "Playbooks",
      "Analytics",
      "Team access",
      "Tool connections",
    ],
    workflow: ["Train", "Configure", "Connect", "Serve", "Measure"],
    actions: [
      { label: "Open Main Chat", href: "/chat" },
      { label: "Manage Business", href: "/business" },
      { label: "Connect tools", href: "/connectors" },
    ],
  },
  organization: {
    eyebrow: "ORGANIZATION PLAN",
    title: "Organization Control Center",
    description:
      "A permission-aware command center for departments, teams, workspaces, projects and shared organizational knowledge.",
    icon: Building2,
    surface: "from-[#111746] via-[#10162f] to-[#080d1c]",
    border: "border-indigo-400/25",
    iconSurface: "bg-indigo-400/15 text-indigo-200",
    glow: "bg-indigo-400/15",
    capabilities: [
      "Organization profile",
      "Departments & members",
      "Roles & permissions",
      "Shared knowledge",
      "Projects & tasks",
      "Workspaces",
      "Channels",
      "Audit-aware controls",
    ],
    workflow: ["Structure", "Assign", "Collaborate", "Review", "Govern"],
    actions: [
      { label: "Open organization", href: "/organization" },
      { label: "Open Live Studio", href: "/organization/studio" },
      { label: "Main Chat", href: "/chat" },
    ],
  },
  learning: {
    eyebrow: "LEARNING STUDIO",
    title: "Your Learning Workspace",
    description:
      "A focused learning environment for subjects, guided lessons, practice, revision and measurable progress.",
    icon: GraduationCap,
    surface: "from-[#06294a] via-[#0b1b3b] to-[#080d1c]",
    border: "border-sky-400/25",
    iconSurface: "bg-sky-400/15 text-sky-200",
    glow: "bg-sky-400/15",
    capabilities: [
      "Subject plans",
      "Guided lessons",
      "AI tutor",
      "Homework support",
      "Revision",
      "Practice quizzes",
      "Learning sessions",
      "Progress tracking",
    ],
    workflow: ["Choose subject", "Learn", "Practise", "Revise", "Track progress"],
    actions: [
      { label: "Open Learning", href: "/learning" },
      { label: "Main Chat", href: "/chat" },
      { label: "My tasks", href: "/tasks" },
    ],
  },
  truthguard: {
    eyebrow: "TRUTHGUARD AI",
    title: "Verification Workspace",
    description:
      "Review claims carefully, compare evidence and keep source-backed fact-checks organized.",
    icon: ShieldCheck,
    surface: "from-[#071b42] via-[#10183b] to-[#080d1c]",
    border: "border-blue-300/25",
    iconSurface: "bg-blue-300/15 text-blue-100",
    glow: "bg-blue-300/15",
    capabilities: [
      "Claim review",
      "Verdicts & confidence",
      "Cited evidence",
      "Source reliability",
      "Bias signals",
      "Deep evidence on eligible plans",
      "Article breakdown",
      "Verification history",
      "Export-ready summaries where included",
    ],
    workflow: ["Submit claim", "Gather evidence", "Compare sources", "Review verdict", "Save result"],
    actions: [
      { label: "Open TruthGuard", href: "/truthguard" },
      { label: "Main Chat", href: "/chat" },
      { label: "View plans", href: "/pricing" },
    ],
  },
  studio: {
    eyebrow: "AI STUDIO",
    title: "Creative Production Workspace",
    description:
      "A focused creative workspace for editing images, organizing assets and managing production files. Image creation stays in Main Chat.",
    icon: Layers3,
    surface: "from-[#101b36] via-[#0b1732] to-[#080d1c]",
    border: "border-blue-400/25",
    iconSurface: "bg-blue-400/15 text-blue-200",
    glow: "bg-blue-400/15",
    capabilities: [
      "Image editing",
      "Asset organization",
      "Document workflows",
      "Saved outputs",
      "Production planning",
      "Export history",
    ],
    workflow: ["Brief", "Prepare", "Edit", "Review", "Organize"],
    actions: [
      { label: "Open Main Chat", href: "/chat" },
      { label: "My tasks", href: "/tasks" },
    ],
  },
  organizationStudio: {
    eyebrow: "ORGANIZATION AI STUDIO",
    title: "Live Production Control Room",
    description:
      "Prepare services, connect supported destinations, manage production sources and scenes, and coordinate production activity.",
    icon: Layers3,
    surface: "from-[#071b42] via-[#0b1732] to-[#080d1c]",
    border: "border-blue-400/25",
    iconSurface: "bg-blue-400/15 text-blue-100",
    glow: "bg-blue-400/15",
    capabilities: [
      "Production sources",
      "Scenes",
      "YouTube Live setup",
      "X post-event publishing",
      "AI Director assistance",
      "Scheduled tasks",
      "Stream health & events",
      "Reconnect controls",
    ],
    workflow: ["Prepare", "Connect", "Preview", "Go live", "Review"],
    actions: [
      { label: "Open Live Studio", href: "/organization/studio" },
      { label: "Organization", href: "/organization" },
      { label: "Main Chat", href: "/chat" },
    ],
  },
  frontier: {
    eyebrow: "FRONTIER LAB",
    title: "Research & Innovation Workspace",
    description:
      "Turn open questions into sourced research briefs, market maps, feasibility reviews and practical next steps.",
    icon: Compass,
    surface: "from-[#062b3b] via-[#0b1b35] to-[#080d1c]",
    border: "border-cyan-400/25",
    iconSurface: "bg-cyan-400/15 text-cyan-100",
    glow: "bg-cyan-400/15",
    capabilities: [
      "Research mode",
      "Experiments",
      "Prototypes",
      "Sourced briefs",
      "Market maps",
      "Feasibility reviews",
      "Research sources",
      "Practical next steps",
    ],
    workflow: ["Question", "Research", "Evaluate", "Prototype", "Recommend"],
    actions: [
      { label: "Open Frontier Lab", href: "/frontier" },
      { label: "Main Chat", href: "/chat" },
      { label: "My tasks", href: "/tasks" },
    ],
  },
  companion: {
    eyebrow: "AI COMPANION · USES CREDITS",
    title: "Personal Companion Workspace",
    description:
      "A private, calm space for conversation, check-ins, preferences and continuity with clear memory controls.",
    icon: HeartHandshake,
    surface: "from-[#102449] via-[#101a35] to-[#080d1c]",
    border: "border-cyan-400/25",
    iconSurface: "bg-cyan-400/15 text-cyan-100",
    glow: "bg-cyan-400/15",
    capabilities: [
      "Persona selection",
      "Private conversations",
      "Check-ins",
      "Personal preferences",
      "Memory controls",
      "Conversation continuity",
    ],
    workflow: ["Talk", "Reflect", "Save preferences", "Review memory"],
    actions: [
      { label: "Open Companion", href: "/companion" },
      { label: "Live Voice", href: "/voice" },
      { label: "Memory settings", href: "/settings" },
    ],
  },
  camera: {
    eyebrow: "AI LIVE CAMERA",
    title: "Live Vision Control Room",
    description:
      "A focused live camera workspace for real-time visual questions, scene understanding, voice interaction and user-controlled camera sessions.",
    icon: ShieldCheck,
    surface: "from-[#061f3d] via-[#08182f] to-[#050b18]",
    border: "border-sky-400/30",
    iconSurface: "bg-sky-400/15 text-sky-100",
    glow: "bg-sky-400/20",
    capabilities: [
      "Live camera preview",
      "Front and rear camera",
      "Real-time visual questions",
      "Voice interaction",
      "Flashlight and camera settings",
      "Session and usage controls",
      "Screen sharing with consent",
      "Activity and connection status",
    ],
    workflow: ["Grant permission", "Preview", "Connect AI", "Ask", "Review"],
    actions: [
      { label: "Open camera", href: "/camera" },
      { label: "Live Voice", href: "/voice" },
      { label: "Privacy settings", href: "/settings" },
    ],
  },
  lifematters: {
    eyebrow: "LIFE MATHIS · USES CREDITS",
    title: "Life Planning Workspace",
    description:
      "Organize personal goals, decisions, routines and next steps in a thoughtful, focused environment.",
    icon: Compass,
    surface: "from-[#082849] via-[#0b1b3b] to-[#080d1c]",
    border: "border-sky-400/25",
    iconSurface: "bg-sky-400/15 text-sky-100",
    glow: "bg-sky-400/15",
    capabilities: [
      "Personal planning",
      "Goals",
      "Routines",
      "Tasks",
      "Decision support",
      "Practical next steps",
    ],
    workflow: ["Reflect", "Set a goal", "Plan steps", "Take action", "Review"],
    actions: [
      { label: "Open Life Mathis", href: "/lifematters" },
      { label: "My tasks", href: "/tasks" },
      { label: "Main Chat", href: "/chat" },
    ],
  },
};

type PlanVisual = { tier: string; border: string; glow: string; chip: string; dot: string };

function resolvePlanVisual(planName?: string): PlanVisual {
  const name = (planName || "").toLowerCase();
  // Each Business tier has its own visual identity while all surfaces use
  // theme-aware Tailwind tokens so light/dark and accent changes still apply.
  const profiles: Array<[string[], PlanVisual]> = [
    [["business starter"], { tier: "Starter", border: "border-sky-400/35", glow: "bg-sky-400/15", chip: "border-sky-300/25 bg-sky-400/10 text-sky-700 dark:text-sky-200", dot: "bg-sky-400" }],
    [["business basic"], { tier: "Basic", border: "border-blue-400/35", glow: "bg-blue-400/15", chip: "border-blue-300/25 bg-blue-400/10 text-blue-700 dark:text-blue-200", dot: "bg-blue-400" }],
    [["business standard"], { tier: "Standard", border: "border-indigo-400/35", glow: "bg-indigo-400/15", chip: "border-indigo-300/25 bg-indigo-400/10 text-indigo-700 dark:text-indigo-200", dot: "bg-indigo-400" }],
    [["business professional"], { tier: "Professional", border: "border-violet-400/35", glow: "bg-violet-400/15", chip: "border-violet-300/25 bg-violet-400/10 text-violet-700 dark:text-violet-200", dot: "bg-violet-400" }],
    [["business ultimate", "ultimate"], { tier: "Ultimate", border: "border-fuchsia-400/35", glow: "bg-fuchsia-400/15", chip: "border-fuchsia-300/25 bg-fuchsia-400/10 text-fuchsia-700 dark:text-fuchsia-200", dot: "bg-fuchsia-400" }],
    [["business premium", "business"], { tier: "Business", border: "border-cyan-400/35", glow: "bg-cyan-400/15", chip: "border-cyan-300/25 bg-cyan-400/10 text-cyan-700 dark:text-cyan-200", dot: "bg-cyan-400" }],
    [["business super premium", "business enterprise"], { tier: "Enterprise", border: "border-amber-400/35", glow: "bg-amber-400/15", chip: "border-amber-300/25 bg-amber-400/10 text-amber-700 dark:text-amber-200", dot: "bg-amber-400" }],
  ];
  const business = profiles.find(([names]) => names.some((part) => name.includes(part)));
  if (business) return business[1];

  if (name.includes("school & tutor")) return { tier: "School", border: "border-emerald-300/40", glow: "bg-emerald-400/20", chip: "border-emerald-200/25 bg-emerald-300/10 text-emerald-100", dot: "bg-emerald-300" };
  if (name.includes("truthguard free")) return { tier: "Free · 5 checks", border: "border-sky-300/40", glow: "bg-sky-400/20", chip: "border-sky-200/25 bg-sky-300/10 text-sky-100", dot: "bg-sky-300" };
  if (name.includes("truthguard plus")) return { tier: "Plus · 150 checks", border: "border-cyan-300/40", glow: "bg-cyan-400/20", chip: "border-cyan-200/25 bg-cyan-300/10 text-cyan-100", dot: "bg-cyan-300" };
  if (name.includes("organization core")) return { tier: "Core", border: "border-sky-300/35", glow: "bg-sky-400/20", chip: "border-sky-200/25 bg-sky-300/10 text-sky-100", dot: "bg-sky-300" };
  if (name.includes("organization production")) return { tier: "Production", border: "border-violet-300/35", glow: "bg-violet-400/20", chip: "border-violet-200/25 bg-violet-300/10 text-violet-100", dot: "bg-violet-300" };
  if (name.includes("organization broadcast")) return { tier: "Broadcast", border: "border-cyan-300/35", glow: "bg-cyan-400/20", chip: "border-cyan-200/25 bg-cyan-300/10 text-cyan-100", dot: "bg-cyan-300" };
  if (name.includes("organization enterprise")) return { tier: "Enterprise", border: "border-amber-300/35", glow: "bg-amber-400/20", chip: "border-amber-200/25 bg-amber-300/10 text-amber-100", dot: "bg-amber-300" };
  if (name.includes("companion free") || name.includes("truthguard free") || name.includes("frontier explorer") || name === "explorer" || name.includes("life mathis free")) return { tier: "Starter", border: "border-sky-300/35", glow: "bg-sky-400/20", chip: "border-sky-200/25 bg-sky-300/10 text-sky-100", dot: "bg-sky-300" };
  if (name.includes("companion basic")) return { tier: "Basic", border: "border-blue-300/35", glow: "bg-blue-400/20", chip: "border-blue-200/25 bg-blue-300/10 text-blue-100", dot: "bg-blue-300" };
  if (name.includes("business standard") || name.includes("scholar") || name.includes("life mathis standard") || name.includes("truthguard plus")) return { tier: "Standard / Plus", border: "border-indigo-300/35", glow: "bg-indigo-400/20", chip: "border-indigo-200/25 bg-indigo-300/10 text-indigo-100", dot: "bg-indigo-300" };
  if (name.includes("professional") || name.includes("truthguard pro") || name.includes("frontier pro")) return { tier: "Professional", border: "border-violet-300/35", glow: "bg-violet-400/20", chip: "border-violet-200/25 bg-violet-300/10 text-violet-100", dot: "bg-violet-300" };
  if (name.includes("companion plus") || name.includes("premium")) return { tier: "Premium", border: "border-cyan-300/35", glow: "bg-cyan-400/20", chip: "border-cyan-200/25 bg-cyan-300/10 text-cyan-100", dot: "bg-cyan-300" };
  if (name.includes("family academy") || name.includes("school & tutor") || name.includes("truthguard team")) return { tier: "Team", border: "border-emerald-300/35", glow: "bg-emerald-400/20", chip: "border-emerald-200/25 bg-emerald-300/10 text-emerald-100", dot: "bg-emerald-300" };
  if (name.includes("enterprise")) return { tier: "Enterprise", border: "border-amber-300/35", glow: "bg-amber-400/20", chip: "border-amber-200/25 bg-amber-300/10 text-amber-100", dot: "bg-amber-300" };
  return { tier: "Workspace", border: "border-white/15", glow: "bg-sky-400/10", chip: "border-white/15 bg-white/[0.06] text-slate-100", dot: "bg-sky-300" };
}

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
  const planVisual = resolvePlanVisual(planName);
  const hasVerifiedFeatures = Array.isArray(planFeatures);
  const active =
    planStatus?.toLowerCase() === "active" ||
    planStatus?.toLowerCase() === "trialing";

  return (
    <section
      aria-label={theme.title}
      className={
        "bq-premium-workspace relative isolate mb-6 overflow-hidden rounded-[28px] border bg-gradient-to-br p-5 " +
        "shadow-[0_24px_80px_-44px_rgba(37,99,235,0.7)] sm:p-7 " +
        theme.surface +
        " " +
        theme.border +
        (planName ? " " + planVisual.border : "")
      }
    >
      <div
        aria-hidden="true"
        className={
          "pointer-events-none absolute -right-12 -top-16 size-64 rounded-full blur-3xl " +
          (planName ? planVisual.glow : theme.glow)
        }
      />
      <div aria-hidden="true" className={"pointer-events-none absolute inset-x-0 top-0 h-1 " + (planName ? planVisual.dot : "bg-sky-300")} />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-20 left-1/3 size-56 rounded-full bg-cyan-400/[0.06] blur-3xl"
      />

      <div className="relative">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            <div
              className={
                "flex size-14 shrink-0 items-center justify-center rounded-2xl border " +
                "border-white/10 shadow-inner " +
                theme.iconSurface
              }
            >
              <Icon className="size-7" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.24em] text-sky-200/80">
                {theme.eyebrow}
              </p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">
                {theme.title}
              </h2>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-200/75">
                {theme.description}
              </p>
            </div>
          </div>

          {planStatus ? (
            <span
              className={
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 " +
                "text-[11px] font-semibold " +
                (active
                  ? "border-emerald-300/25 bg-emerald-300/10 text-emerald-100"
                  : "border-white/15 bg-white/[0.06] text-slate-200")
              }
            >
              {active ? (
                <CheckCircle2 className="size-3.5" />
              ) : (
                <LockKeyhole className="size-3.5" />
              )}
              {planStatus}
            </span>
          ) : null}
        </div>

        <div className="mt-6 grid gap-3 lg:grid-cols-[minmax(0,1fr)_240px]">
          <div className="rounded-2xl border border-white/10 bg-white/[0.045] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-300/75">
                Your workspace flow
              </p>
              {planName ? (
                <span className={"inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-bold " + planVisual.chip}>
                  <span className={"size-1.5 rounded-full " + planVisual.dot} />
                  {planName}
                </span>
              ) : null}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {theme.workflow.map((step, index) => (
                <div key={step} className="flex items-center gap-2">
                  <span className={"rounded-lg border px-3 py-2 text-xs font-medium text-slate-100 " + (planName ? planVisual.chip : "border-sky-200/15 bg-sky-200/[0.08]")}>
                    {step}
                  </span>
                  {index < theme.workflow.length - 1 ? (
                    <span aria-hidden="true" className="text-sky-200/45">
                      /
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 lg:content-start">
            {theme.actions.map((action) => (
              <Link
                key={action.href}
                to={action.href}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white/12 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-white transition hover:border-sky-200/40 hover:bg-sky-200/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                {action.label}
                <ArrowUpRight className="size-3.5" />
              </Link>
            ))}
          </div>
        </div>

        <div className="mt-5 border-t border-white/10 pt-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-100/90">
              Workspace areas
            </h3>
            <span className="text-[11px] text-slate-300/70">
              Your available actions are checked by the connected workspace services
            </span>
          </div>

          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {theme.capabilities.map((feature) => (
              <li
                key={feature}
                className="flex min-h-11 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2.5 text-xs leading-snug text-slate-100/90"
              >
                <CheckCircle2
                  aria-hidden="true"
                  className="size-3.5 shrink-0 text-sky-200/80"
                />
                {feature}
              </li>
            ))}
          </ul>

          {hasVerifiedFeatures ? (
            <div className="mt-4 rounded-2xl border border-sky-300/15 bg-sky-300/[0.06] p-3 sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-white">
                  {planName
                    ? planName + " · server-confirmed features"
                    : "Features returned by your plan service"}
                </p>
                {planStatus ? (
                  <span className="text-[10px] font-semibold uppercase tracking-wide text-sky-100">
                    {planStatus}
                  </span>
                ) : null}
              </div>

              {planFeatures.length > 0 ? (
                <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {planFeatures.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-2 text-xs text-slate-100/90"
                    >
                      <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-cyan-200" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-xs text-slate-200/70">
                  No feature list was returned by the plan service for this account.
                </p>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
