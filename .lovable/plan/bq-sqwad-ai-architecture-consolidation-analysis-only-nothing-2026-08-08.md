# BQ Sqwad AI — Architecture Consolidation (analysis only, nothing built yet)

No pricing changes are proposed here, and nothing existing is renamed or deleted.

## What already exists in the app (audited)

- General AI (credits + 7 subscription tiers): Starter, Basic, Standard, Professional, Business, Enterprise, Ultimate — daily/weekly/monthly/yearly (+2-year on Enterprise/Ultimate), plus credit packs and per-feature credit prices (live camera 0.5/s, image, video tiers, music, docs...).
- Business (separate product): Business Starter, Business Professional, Business Premium, Business Super Premium, Enterprise (Contact Sales) + feature add-ons (extra messages, custom voice, compliance mode, A/B testing, human handoff, proactive outreach, audit trail...).
- Learning (separate product): Explorer, Scholar, Family Academy, School & Tutor + Premium Upgrades add-ons; curricula and subjects catalog.
- Standalone workspaces already live: Chat, Voice, Camera, Studio, Translator, TruthGuard, Dashboard, Profile, Settings, Credits, Admin.
- Shared core already built: Firebase auth/profiles, entitlement + capability checks server-side, Paystack multi-currency billing + trials + renewals, AI gateway routing, storage, audit logs, admin RBAC/MFA.

## Proposed product map (five divisions + shared core)

1. GENERAL AI — chat, voice, live camera, studio, translator, TruthGuard, memory. Stays on the existing credit/subscription tiers. No business/education/companion features move in here; the tiles open dedicated workspaces.
2. BUSINESS (existing Business Plan area becomes the whole business ecosystem) — sub-sections: Business AI, Business Plan, Knowledge Vault, FAQ, CRM, Intelligence, Agents, Automation, Research, Enterprise. No second "Business AI" product.
3. LEARNING (existing Learning area) — Learning AI, AI Teacher, Classroom, Adaptive Learning, Assessments, Curriculum, Parent Center, Teacher Center, School, Education Enterprise.
4. LONELINESS AI (new, separate) — Companion chat, voice, avatar/likeness with consent, personality, user-controlled memory, companion settings, safety boundaries.
5. FRONTIER LAB — recommendation: NOT a new subscription. Ship it as one workspace with tiered depth: light research on General Professional+, market/competitor depth inside Business Professional+, org-wide research and custom research agents in Business Enterprise/Ultimate, curriculum research in Learning Pro+.
6. SHARED CORE (build once, reused) — auth, profiles, entitlement engine, subscription + payments, model routing, storage, security/audit, settings, notifications, admin, API infrastructure.

## Business capability ladder (mapped onto existing Business plans)

- Business Starter: business AI chat, Knowledge Vault (small), FAQ, business-plan generation, widget deployment, 1 workspace.
- Business Professional: larger knowledge, CRM + leads/inbox, business intelligence + analytics, first specialized agents (marketing, sales, support), single-step automation, competitor snapshots.
- Business Premium: full agent roster (research, strategy, operations, finance), multi-step automation, team seats + collaboration, forecasting, brand voice.
- Business Super Premium: multi-agent orchestration, custom AI business employees, advanced automation with approvals, executive dashboard, deeper research.
- Business Enterprise: organization + multiple workspaces, roles/permissions, AI governance and agent approval policies, retention controls, enterprise CRM/analytics/reporting, audit exports, API + integration framework, SSO-grade admin.
- General ULTIMATE stays distinct from Business Enterprise: Ultimate = maximum individual capacity (usage, agents, memory, best models, advanced research); Enterprise = organizations, teams, governance, administration.

## Learning capability ladder (mapped onto existing Learning plans)

- Explorer (Starter): learning AI chat, core subjects, lesson basics, progress.
- Scholar (Plus): all subjects/curricula, personalized paths, quizzes, homework help, certificates.
- Family Academy (Pro): AI Teacher (subject-locked), adaptive learning, voice/camera tutor add-ons, multiple learner profiles, parent controls.
- School & Tutor (School): teacher center, classes, assignments, class analytics, student administration.
- Education Enterprise: multiple schools/orgs, curriculum management, custom educational agents, org-wide reporting, permissions, audit, integrations, custom knowledge bases.

## Duplication findings to consolidate (no deletions)

- Business AI vs Business Plan: one product, one nav entry, sub-sections inside.
- Enterprise: only the existing Business Enterprise level; no second enterprise product.
- Learning AI vs AI Teacher vs Education: one Learning ecosystem.
- Memory: one memory service, scoped per product (general / business / learning / companion) instead of separate systems.
- Agents + automation: one execution framework, entitlements decide which agents each product exposes.
- Subscribe/pricing surfaces: keep `/pricing` for General credits and `/subscribe` for the product modules; add Companion as a third module card there rather than a new page.

## Missing capabilities to add before advanced features work

- Real workflow/automation execution engine with run history (no simulated runs).
- Agent execution framework with tool permissions and per-run audit.
- Knowledge retrieval (chunking + embeddings) for Knowledge Vault and curriculum.
- Organization/workspace model with roles, invites and data isolation for Business Enterprise.
- Usage metering per product entitlement (messages, agent runs, workflow runs).
- Companion product entitlements, likeness consent records and safety filters.
- Learning parent-consent records tied to school/enterprise seats.

## Implementation order

1. Shared core gaps: entitlement additions, org model, usage metering, audit.
2. General AI: full-screen chat rework and three-dot menu (see below).
3. Business: unified workspace shell + sub-sections onto existing plans.
4. Learning: unified workspace shell + sub-sections onto existing plans.
5. Loneliness AI product.
6. Agents framework, then Automation engine.
7. Frontier Lab tiered workspace.
8. Business/Education Enterprise administration and governance.

## Technical notes

- Chat UI: `src/components/chat/ChatWindow.tsx` moves to a full-height flex shell (top bar / scrolling transcript / wide bottom composer) using the installed AI Elements primitives; module tiles and secondary content move out of the chat area into the three-dot menu. Menu items (settings, model, memory, personalization, voice, export, share, delete, clear, privacy, data controls, help) all wire to real handlers.
- New nav: one `/companion` route and one `/frontier` route; Business and Learning keep their existing routes and gain internal section tabs instead of new routes per feature.
- Entitlements stay server-enforced (`hasCapability`-style checks); client locks remain pointers to the upgrade section.
- Favicon/site identity: reuse the existing logo asset on solid dark, wired through manifest + head metadata. No branding redesign.

## What I need from you

Approve this structure (or correct any placement) before I build. Pricing stays untouched until you ask for  do this first I will send you e the price with the rest prompt 