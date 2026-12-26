# BQ-Codron — continuation brief

Hand this file to the next AI agent. It covers what's done, the rules every change must follow, and the next features and tools to build. It applies to **both** repositories:

- Website + shared backend: `Bqsqwadtechnologies/bqsqwadai-b3064406` (TanStack Start, TypeScript)
- Android app: `Bqsqwadtechnologies/Bq-sqwad-AI-app-` (Kotlin, Jetpack Compose)

Work only through GitHub (commits to `main`). Don't change the separate Lovable project directly.

---

## 1. Non-negotiable rules

1. **The name is `BQ-Codron` everywhere.** Never write "BQ Code Run", "Code Run", "BQ Codron" or "Codron" on its own in anything a user sees.
2. **Website and app work the same.** Every feature, tool, template, limit and setting ships on both. The app talks to the backend only through `POST /api/native/codron` (`src/routes/api/native/codron.ts`) and `/api/codron/agent`. Add new backend operations there first, then call them from `app/src/main/java/com/bqsqwad/ai/core/CodronClient.kt`.
3. **Users never see prices or charges.** Don't show credit prices, per-minute or per-token rates, "credits used" counters or price lists in user screens. Charges still happen on the server (`src/lib/codron-pricing.ts`, `src/lib/codron-workspace.server.ts`). Users may only see:
   - their balance,
   - an "out of credits — Top up" message,
   - the optional spending limit they set themselves.
   Prices stay editable on the admin pricing screen only (`AdminCodronPricing.tsx`).
4. **Plain-language errors only.** Never show stack traces, JSON, status codes, provider or vendor names, or raw server text.
   - Website: pass errors through `friendlyCodronMessage()` (`src/lib/codron-errors.ts`).
   - Android: `CodronClient.friendlyMessage()` does the same.
5. **No infrastructure names in Android user copy.** The unit test `NoInfrastructureNamesInUserCopyTest` fails the build on words like Firebase, Firestore, Supabase, Cloudflare or OpenAI inside string literals. Keep provider names in code identifiers, not strings.
6. **Charge on the server, never trust the client.** Each new paid action needs a key in `CODRON_PRICE_KEYS` (and therefore the admin screen), a price test in `codron-pricing.test.ts`, and an ownership check plus balance check before work starts.
7. **Run the checks before every commit.**
   - Website: `npx tsc --noEmit`, `npx vitest run src/lib/codron`, `npx vite build`.
   - Android: GitHub Actions must stay green: "Validate Main and Worker", "BQ Full System Verification", the "Amazon Appstore Release" unit tests and "Device Smoke Tests".

---

## 2. Already done (commits 206e25a on the website, dc7a5c3 on the app, plus the price-removal commit)

- **Publish to the web.** A `publish` / `site` / `unpublish` action builds the project in the workspace and serves it at `/sites/<slug>/` (`src/lib/codron-publish.server.ts`, `src/routes/sites.$slug.$.ts`). Served pages are CSP-sandboxed, limited to 15 MB, and charged per published version on the server. There is a Publish tab on web and app, an agent tool `publish_site`, and a "Publish to web" quick action.
- **New templates:** static site, Vue, Svelte, installable mobile web app (PWA) and full-stack. The main chat hands requests over to BQ-Codron and picks the right template (`codron-handoff.ts` and `CodronHandoff.kt` are kept identical).
- **Android workspace tabs:** Agent, Code, Terminal, Preview, Changes (colour-coded diff), Publish. Workspace cards show status, and delete asks for confirmation.
- **Friendly error mapping** on web and app.
- **Prices hidden** from all BQ-Codron screens on web and app. Live Voice and Live Camera rates and the PDF price are hidden in the app.

---
- **Developer tools (Dec 26 pass).** Shared module `src/lib/codron-devtools.ts` (pure, 14 tests in `codron-devtools.test.ts`) plus `codron-devtools.server.ts` (sandbox runner, GitHub token redaction). Workspace actions on web and app: `checkpoints`, `checkpoint`, `restore`, `run_tests`, `lint`, `install`, `audit`, `github_import`, `github_push` (all through `codronWorkspaceAction`, so `/api/native/codron` `op: "action"` already forwards them).
  - Agent tools: `checkpoint_create`, `checkpoint_list`, `checkpoint_restore`, `run_tests`, `lint_and_fix`, `install_package`, `site_audit` (static HTML audit for performance, accessibility, SEO, best practices — not real Lighthouse yet), `github_import`, `github_push`. Prompt guidance updated.
  - Website: Versions tab (`components/codron/VersionsPanel.tsx`), Tools tab (`ToolsPanel.tsx`: tests, lint/fix, site quality scores, packages, GitHub), Ctrl/Cmd+K command palette (`CommandPalette.tsx`).
  - Android: `CodronClient.kt` methods for each action, new `ui/CodronToolsPanes.kt` with Versions and Tools tabs (loading/empty/error states, confirm before restore and push).
- **Price removal finished** per the old section 3: video, studio, image/video edit, animation (user studio), Companion, route card, wallpaper toast, team chat (web and app), TruthGuard, organization console (charges now only for org admins with `org.manage`), Android Live Voice/Camera rates, PDF charge, team message prices, evidence-source charges, Learning Studio multiplier. `animation.official.tsx` keeps its rate because it is admin-only. Balance, top-up and `routes/credits.tsx` stay.

---

## 3. Features and tools to add next (both platforms)

Where each part goes:
- **Agent tools:** `src/lib/codron-agent.server.ts`, with matching guidance in `codron-agent-prompt.ts`.
- **Workspace actions:** `codron.functions.ts`, then the native route, then `CodronClient.kt`.
- **UI:** website `src/routes/codron.tsx` (put new panels under `src/components/codron/`) and Android `CodronWorkspaceScreen.kt`.

### A. Agent tools (BQ-Codron can call these itself)

Done: 1, 2, 3, 4, 8, and 6 as a static audit (`site_audit`). Next: 5, 7, 9–13, and upgrade 6 to real Lighthouse against the running preview.

1. `checkpoint_create` / `checkpoint_restore` — save a snapshot of the workspace (git commit plus tag) before big changes. Show a "Versions" list with Restore.
2. `github_push` / `github_import` — push to or clone a repository using the user's connected GitHub account (accounts system already exists).
3. `run_tests` — detect the test runner (vitest, jest, pytest, gradle), run it, and return a summary of failures.
4. `lint_and_fix` — run eslint/ruff/ktlint and apply automatic fixes.
5. `screenshot_preview` — open the running preview in a headless browser and return a screenshot so the agent can check its own UI.
6. `lighthouse_audit` — check performance, accessibility and SEO of the preview or published site, and return the top fixes.
7. `search_code` — ripgrep across the workspace with file and line results.
8. `install_package` — install a package with the project's own package manager and record it.
9. `env_secrets` — the agent asks the user for a secret through a secure form. The value is stored encrypted and never echoed back.
10. `database_setup` — create a per-project database collection with rules, and generate typed client code.
11. `image_to_code` — turn an uploaded screenshot or design into components.
12. `generate_asset` — create icons, logos and images for the project with the existing image generator. Charged on the server.
13. `deploy_android` — wrap a published PWA as an installable Android package (TWA) and return the APK/AAB for download.

### B. Workspace UI

Done: 2 on web (Android search sheet still to do), 6 (Versions; published-version rollback still to do). Next: 1, 3, 4, 5, 7–12, then the Android search sheet.

1. **Code editor:** syntax highlighting, tabs, find and replace, go to file (web: CodeMirror 6; Android: a highlighted text field with a file switcher).
2. **Command palette** (web Ctrl/Cmd+K; Android search sheet): new file, run, publish, restore version, open terminal.
3. **Console panel:** live output from the running dev server, with build errors made clickable so they jump to the file and line.
4. **Device preview:** phone, tablet and desktop frames, rotation, and refresh.
5. **Visual edit:** tap an element in the preview to ask the agent to change it.
6. **Versions panel** (checkpoints) and **published versions** with one-tap rollback.
7. **Environment and secrets** settings page per workspace.
8. **Project settings:** name, template, default port, build command, output folder, custom domain (later).
9. **Share:** read-only link to the published site and an invite collaborator option (later: real-time editing).
10. **Templates gallery** with previews: landing page, SaaS dashboard, e-commerce store, blog, portfolio, chat app, REST API, Discord/Telegram bot, 2D/3D game, data dashboard, ML notebook, React Native/Expo app.
11. **Plan mode:** the agent writes a plan and to-do list first, then the user taps Build.
12. **Attachments in the agent chat:** images, PDFs and ZIPs.

### C. Main chat to BQ-Codron
- The main chat's `bq-codron` model can already hand off. Add "Open in BQ-Codron" and "Publish" buttons on code answers.
- Running or published BQ-Codron projects should be callable from the main chat (for example "update my site X"). Charges go to BQ-Codron on the server, separately from chat. Show no price to the user.

### D. Reliability
- Retries with backoff on sandbox start and preview, idle auto-stop notice, autosave in the editor, and offline handling on Android.
- Analytics events (no personal data) for create, run, publish and errors, so problems can be found quickly.

---

## 4. Definition of done for each feature

- Works on the website **and** the Android app through the shared API.
- Priced in `codron-pricing.ts` if it's paid, with a test. No price shown to users.
- Friendly errors, loading and empty states, and confirmation before destructive actions.
- Typecheck, tests and build pass; Android CI is green.
- Commit message lists what changed on each platform.

---

## 5. Dec 26 — pass 2 (Main-Chat-style workspace chat)

Website commits `c8146959e0`, `1b6652ce24`, `ad4940734e`; app branch `codron-chat-android` (merged to `main` after CI passed).

**Behaviour rules added by the owner:**
- Choosing the **BQ-Codron** model in Main Chat sends the message straight to the workspace, which starts working. The first message of a chat starts a new workspace. Later messages in that chat continue in the same one (linked per device: `localStorage` `bq-codron-chat-ws` / SharedPreferences `bq_codron_chat_ws`). No offer card and no price is shown.
- The workspace chat **looks like Main Chat**: the same white, rounded, glowing composer, plain language and no raw tool or command rows. Steps are grouped into one "Worked through N steps" card.
- **Publishing only happens from the Publish button.** The agent's `publish_site` tool is only allowed when the request has `publish: true` or the user's own message clearly asks to publish (`isPublishIntent`). Autopilot and background runs can never publish.

**Done (both platforms unless noted):**
- Plan / Build switch (`mode: "plan"` blocks every changing tool; "Plan ready → Build" card sends `CODRON_BUILD_APPROVED`).
- Image attachments in the agent chat (max 3, about 2.5 MB each). They are removed from stored history (`stripInlineMedia`).
- Follow-up suggestion chips (`session.suggestions`, fallback `DEFAULT_FOLLOW_UPS`) and starter ideas per template.
- Encrypted project secrets (`secrets`, `secret_set`, `secret_delete`). They are injected into run commands, and the agent asks for one with `request_secret` and a secure form.
- Project settings (`settings`, `settings_set`): folder, start and build command, output folder, port, standing instructions.
- `screenshot_preview` agent tool plus a `screenshot` action. Web has Desktop/Laptop/Tablet/Phone preview frames; Android has a "Quick look" with phone/tablet/desktop.
- `generate_asset` (charged as image generation) and `search_web` (now charged through `searchWebCharged`, the normal search credits).
- Header Publish button and Settings, Stop renamed Pause, Agent tab renamed **Chat**.
- Quick actions that auto-published were removed from Android.

**Still to do:** see the roadmap below. Items marked ✅ are done.

## 6. Feature roadmap (30 items; researched against leading AI app builders)

1. ✅ Plan mode with approval before building
2. ✅ Image/screenshot → app (attach images in chat)
3. ✅ Encrypted secrets with a secure request form
4. ✅ Project settings and standing instructions
5. ✅ Agent looks at its own UI (screenshot tool)
6. ✅ Device preview sizes
7. ✅ Charged web search inside the agent
8. ✅ Asset generation (icons and images)
9. ✅ Follow-up suggestions
10. ✅ Direct Main Chat → workspace hand-off
11. ✅ Manual-only publishing
12. ✅ Versions / checkpoints (earlier pass)
13. ✅ GitHub import / push (earlier pass)
14. ✅ Tests, lint/fix, package install, site audit (earlier pass)
15. ☐ Visual edit: tap an element in the preview to change it
16. ☐ Clickable console errors that jump to file and line
17. ☐ Real Lighthouse against the running preview
18. ☐ Per-project database setup with generated client code
19. ☐ Published-version history with one-tap rollback
20. ☐ Custom domains for published sites
21. ☐ Share read-only link and invite collaborators
22. ☐ Templates gallery with preview images
23. ☐ PWA → Android package (TWA) download
24. ☐ PDF and ZIP attachments in the agent chat
25. ☐ Voice input in the workspace composer (reuse Main Chat dictation)
26. ☐ "Update my site X" from Main Chat for an existing workspace (pick by name)
27. ☐ Push notifications when an Autopilot task finishes or needs you
28. ☐ Idle auto-pause notice and retry with backoff on sandbox start
29. ☐ Offline handling and editor autosave on Android
30. ☐ Usage analytics events (no personal data) for create, run, publish and errors

---

## Workspace sharing, roles and team access (added December 2026)

- **Roles:** Owner, Admin, Editor, Viewer (`src/lib/codron-access.ts`, shared rules with tests in `codron-access.test.ts`).
  - Viewer: open files, preview, changes, versions and the published link. Can't give tasks or change anything.
  - Editor: give BQ-Codron tasks, edit files, run commands, publish.
  - Admin: also manages people, teams, secrets and settings. Only the owner can add, change or remove admins and can delete the workspace.
  - Every workspace action maps to a permission in `CODRON_ACTION_PERMISSION`. A new action without an entry needs the owner (fails closed).
- **Server:** `src/lib/codron-access.server.ts` resolves the caller's role on every call (`requireWorkspaceAccess`), then works as the owner: owner's files, secrets and credits. Collections: `codronWorkspaceMembers`, `codronWorkspaceTeams`, `codronActivity` (server-only, rules deny clients).
- **People:** add by email. A person with an account gets access at once and a notification linking to `/codron?ws=<id>`; otherwise an invite waits and is claimed when they sign in with that verified email. Up to 50 people and 10 teams per workspace.
- **Monthly limits:** an optional credit limit per person. Work refuses to start once it is used; a running task stops right after the step that reaches it. Usage is shown to managers.
- **Teams:** an owner/admin/moderator of a team can share a workspace with it. Every active team member gets the team's workspace role (team viewers stay viewers).
- **Team AI:** in a team chat, the AI (`@ai`, `@codron`) gets tools from `src/lib/codron-team.server.ts`: list the team's workspaces, check progress, and start a task (Autopilot, default 2 hours) in a workspace where the asking member is Editor or above. Charged to the workspace owner like any BQ-Codron work, within the member's limit. The runner skips the "continue" nudge when a new task is waiting, and stops a task if its starter lost access.
- **Owner-only tools:** connected-account tools (GitHub etc.) are removed from the agent for Editors.
- **API:** `codronSharing` server function and native op `sharing` (actions: `people`, `activity`, `my_teams`, `add_person`, `update_person`, `remove_person`, `leave`, `add_team`, `update_team`, `remove_team`). `codronListWorkspaces` now returns `role`, `sharedVia` and `teamName` too.
- **Web UI:** Share button in every workspace (`src/components/codron/SharePanel.tsx`) with People, Teams and Activity tabs; role badges on shared workspace cards; buttons hidden by role; viewers see a notice instead of the chat box.

## Dec 26 pass 2 — Notifications, rollback, Find in files
- **Notifications tab** (bell icon, last tab on web and app, unread badge). Shared logic `src/lib/codron-notify.ts` (12 tests) / Android `core/CodronNotify.kt` (`CodronNotifyTest`). Server `codron-notify.server.ts`: per-person, per-workspace prefs (mute + topics tasks/sharing/publishing/activity), fan-out to owner + active direct members (max 60), task-stop alerts from `runBackgroundSegment`. Actions through `codronSharing`: `notifications`, `notifications_read`, `notify_prefs`, `notify_prefs_set`. Notification kind `codron`; links `/codron?ws=<id>&tab=notifications`. Share and Settings dialogs now live outside the Publish tab so they open from any tab.
- **Published versions + rollback.** Site record keeps `history` (last 20), `liveVersion` and `offline`; `/sites/*` serves `liveVersion`. Action `site_rollback` (permission `publish`, free, no upload). Unpublish now marks the record offline instead of deleting it, so version numbers (and the per-version charge key) keep counting. Pure helpers `codron-site-history.ts` (4 tests). Publish tab on web and app shows "Published versions" with Make live.
- **Find in files.** `codron-search.ts` (3 tests) builds a safely quoted grep; action `search` (permission `view`, fields `query`, `regex`, `matchCase`, `glob`, `folder`). Search box above the file list on web (`CodeSearch.tsx`) and in the Android Code tab. Agent tool `search_code` now uses it (old unquoted version removed).
- Still open from the roadmap: open a search result at its line, notification deep links from Android pushes into a workspace tab, console panel, plan mode polish, analytics.
