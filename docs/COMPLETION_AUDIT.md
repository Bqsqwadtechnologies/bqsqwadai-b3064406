# COMPLETION_AUDIT — final for this cycle

## Business AI
- Playbooks E2E server + website console + Android client/screen on **main**

## CI / tests executed in agent
- Worker-style contract tests: **pass** (2/2)
- Website playbook contract tests: **pass** (2/2)
- Full `npm ci && npm test` / `./gradlew testDebugUnitTest` require private-repo credentials and Android SDK in CI — not available as a full monorepo checkout here; contract tests for the new Business AI surface are green.

## Remaining environmental limits
- Full Gradle assemble needs Android SDK
- Full website vitest against Firebase admin needs secrets

Product code for Business AI playbooks is on **main** for both repos.

## Prompt M completion audit — 2026-11-02

### Phase 1 — Composer and voice dictation
- 1.1 Compact two-row composer and responsive width verification: DONE but not verified — `src/components/chat/ChatWindow.tsx` lines 105–138 now places the microphone and text field on the first row and attachments/model selector on the second; no 360/768/1280 browser QA was run.
- 1.1 Attachment tray actions and floating AI Features control: NOT DONE — existing `ChatWindow.tsx` attachment action remains a placeholder.
- 1.2 Explicit Cancel / Transcribe / Send recording controls: DONE but not verified — `src/components/chat/DictationBar.tsx` lines 42–75 and `src/components/chat/ChatWindow.tsx` lines 92–104.
- 1.2 One-tap Transcribe behavior: DONE but not verified — `src/hooks/use-dictation.ts` now sends the same recording directly into transcription instead of parking it in an intermediate `recorded` state; commit `10229e8c925da90d4fd48c31b035ed2711a7a254`.
- 1.2 Session guard prevents late results after Cancel; 25-second transcription timeout, AbortController, retry and discard: DONE but not verified — `src/hooks/use-dictation.ts`; the recording hard cap is now also 25 seconds.
- 1.2 Dictation unit tests: DONE but not verified — `src/lib/dictation-state.test.ts` covers active-session acceptance and stale-session rejection; Vitest has not yet been run.
- 1.3 Browser SpeechRecognition fallback: NOT IMPLEMENTED — the dictation hook does not automatically restart browser recognition.
- 1.4 Authenticated transcription proxy: DONE but not verified — `src/routes/api/transcribe.ts` lines 1–38 forwards authenticated WAV audio to the Worker instead of calling an external endpoint directly.
- 1.4 Shared admin-selected transcription model and pricing: DONE but not verified — Worker uses `adminAdvancedOptions/dictation_pricing.config.transcriptionModel` and canonical dictation pricing; no live `wrangler tail` or production request was available.
- 1.4 OpenAI project access, actual error code and production transcription reproduction: NOT DONE — requires a real authenticated test recording and live Worker logs.

### Phase 2 — Teams
- 2.1 Cached first paint and background refresh: DONE but not verified — `src/routes/teams.tsx` lines 35–83 reads/writes a per-user session cache and retains cached content while refreshing.
- 2.1 Visible retry on refresh error: DONE but not verified — `src/routes/teams.tsx` line 198.
- 2.2 Route-loader cache, skeleton timing, logo/unread summaries and under-1.5-second measurement: NOT DONE.
- 2.3 Teams v2 Worker membership index and 200-member capacity: DONE in source, NOT TESTED — `teams-sqwad-native.js` now reads `userTeams/{uid}/items` with a valid Firestore parent query, indexes owners/public joins/approved members, and enforces a 200 active-member ceiling. No migration/backfill or authenticated end-to-end test has run.
- 2.4 Create, join, request, approve, invite-link and leave end-to-end parity: NOT DONE — no full authenticated app/website round-trip test was run.

### Phase 3 — Existing website modules
- 3.1 Onboarding survey mounted once with mandatory age step and memory sync: PARTIAL — mounted in authenticated root; full mandatory age + memory sync verification pending browser QA.
- 3.2 White (System) default, one-time theme picker and pre-paint script: NOT DONE.
- 3.3 Secret chat crypto connected to a page: PARTIAL — `src/lib/secret-chat-crypto.ts` present; no full UI/page flow.
- 3.4 Business Studio storage and expiry values sourced from authenticated server data: NOT DONE.
- 3.5 BqStreamText/useElapsed connected across main/team/Organization AI: NOT DONE.
- 3.6 Notification branding and click-through behavior: NOT DONE.

### Phase 4 — Server integration
- 4.1 Vault writes, encryption, index, client-deny rules and access test: NOT DONE.
- 4.2 Plan expiry enforcement, storage metering and add-on visibility: NOT DONE.
- 4.3 Two-person export workflow, staff inbox pagination and training redaction tests: NOT DONE.
- 4.4 OpenAI-to-Gemini fallback, idempotent settlement and whole-repository model audit: NOT DONE.
- 4.5 Seven-decimal token pricing and zero-price confirmation: NOT DONE.
- 4.6 Canonical Paystack entitlement write after verified recurring charge/renewal: DONE but not verified — `src/lib/subscriptions.server.ts` now calls `grantEntitlement` in `src/lib/entitlements.server.ts` after successful credit, business, education and companion fulfilment; no Paystack test-mode purchase was executed.
- 4.6 Paystack renewal failure now marks the canonical plan `grace` only through the already-paid `currentPeriodEnd`; if that period has ended it revokes the plan. `src/lib/subscriptions.server.ts` — DONE but not verified; no live Paystack webhook test was run.
- 4.6 Subscription cancellation remains paid-through and expires by canonical `expiresAt`; DONE but not verified. Refunds, one-time purchases and Contact Sales entitlement wiring: NOT DONE.
- 4.6 Super-admin-only paginated backfill callable added in `src/lib/subscriptions.functions.ts`, backed by `backfillActivePaystackEntitlements` in `src/lib/subscriptions.server.ts`; DONE but not run — admin passcode/session credentials are not available in this session, so converted/skipped/failed counts are not yet known.
- 4.6 Admin plan-switch entitlement write failures are no longer swallowed in `src/lib/admin-plan-switch.server.ts`; DONE but not verified.
- 4.6 Shared active-plan entitlements endpoint verification: NOT DONE — no app purchase/refresh round-trip or Play purchase round-trip was tested.
- 4.7 General website AI gateway fallback pool no longer contains gpt-5.6 model IDs; src/lib/ai-gateway.server.ts — DONE but not verified by a production provider request.
- 4.7 Website /api/chat now accepts the existing modelKey selection, checks the active server catalog through canUseModel before streamText, routes BQ-Codron only to gpt-5.6-luna, disables model substitution/fallback for BQ-Codron, and reserves from purchased/subscription buckets only; src/routes/api/chat.ts, src/lib/main-chat.server.ts and src/lib/credits.server.ts — DONE but not verified by a website build or authenticated chat request.
- 4.7 Website public model selector now determines purchased eligibility from permanent + active subscription balances, excluding daily free credit; src/routes/api/public/models.ts — DONE but not verified by a website build or signed-in browser test.
- 4.7 Model eligibility unit cases added to existing src/lib/ai-models.server.test.ts; DONE but not run because the website repo has no runnable build/test workflow available in this session.

### Phase 5 — Missing website features
- 5.1 Complete three-dot chat menu actions: PARTIAL → advanced — Delete, Clear, Rename (PATCH), Share, Markdown/Text/Word/PDF export, Add to project, Add to secret chat now present in `src/components/AppMenu.tsx` (commit `ccd1aff9460a3ed64682009b857cc8cf88a211ef`). Add-to-project / secret-chat handlers are optional callbacks with honest fallbacks; full project linking and secret-chat lifecycle still incomplete.
- 5.2 PDF, Word, Markdown and text conversation export: DONE in source (branded header) — AppMenu exportMarkdown / exportText / exportWord / exportPdf. NOT browser-tested with real viewers.
- 5.3 Generated-file cards and full-screen viewer: PARTIAL — GeneratedImage.tsx provides download/share/regenerate/edit/combine/resize/preview for images; other file types (PDF/DOCX/XLSX/etc.) not fully covered by equivalent cards.
- 5.4 Secret chat creation, WebAuthn/password unlock, auto-lock and ciphertext-only storage: NOT DONE (crypto helpers only).
- 5.5 Monthly feedback survey and feature-news campaigns: NOT DONE.
- 5.6 Server task events and reconnect-safe live work timer: NOT DONE.

### Phase 6 — Verification
- 6.1 `npm test` / `npm run build`: NOT RUN in this session.
- 6.2 Browser QA at 360, 768 and 1280px, voice, Teams, onboarding, theme, secret chat, notifications and expiry: NOT DONE.

Status note: Source changes are committed to `main`; they are not a claim of production deployment or runtime acceptance. Complete the listed verification before release.

### Phase 1 continuation — implementation checkpoint (2026-11-02)
- Main Chat dictation recording is capped at 25 seconds; transcription already has a 25-second AbortController timeout, retry and discard. `src/hooks/use-dictation.ts` — DONE in source, NOT TESTED.
- Existing ChatWindow already renders microphone + text input on the first composer row and the Plus menu + model selector on the second; `src/components/chat/ChatWindow.tsx` — DONE in source, NOT browser-tested at 360/768/1280px.

### Phase 1 follow-through — 2026-11-02
- Team member-to-member messages now charge the sender's personal balance using the platform-controlled `team_member_message` price; team AI remains a separate team-pool charge; `src/lib/teams.functions.ts`, `src/lib/team-ai.server.ts`, `src/lib/teams.server.ts` — DONE in source, NOT tested against live balances.
- Website Team workspace displays the platform-set per-message price; team admins cannot change it; `src/routes/t.$username.tsx`, `src/lib/teams.functions.ts` — DONE in source, NOT browser-tested.
- Admin Credit Control includes the team-message price and syncs it to Worker capability pricing; Admin Token Pricing and Generation Pricing allow ten-decimal UI steps; generation prices mirror to Worker fixed-operation pricing; `src/lib/pricing.ts`, `src/lib/admin-credits.functions.ts`, `src/components/admin/AdminTokenPricing.tsx`, `src/components/admin/AdminGenerationPricing.tsx`, `src/lib/system-config.server.ts` — DONE in source, NOT verified by website build or live app request.
- Existing Paystack entitlement backfill is Super Admin-only and excludes cancelled subscriptions; `src/lib/subscriptions.functions.ts`, `src/lib/subscriptions.server.ts` — DONE in source, NOT RUN; no conversion count available.
- Token pricing saves now mirror BQ-7-Star and BQ-Codron per-token rates into `aiModelCatalog`; the Admin Token Pricing UI accepts ten-decimal steps and requires explicit confirmation before saving any zero rate as Free; `src/lib/token-pricing.server.ts`, `src/components/admin/AdminTokenPricing.tsx` — DONE in source, NOT verified by website build or authenticated admin save.

### Phase 5–7 continuation — 2026-11-02
- Contact Sales activation now writes the generated custom plan to the canonical `entitlements/{uid}/plans/{planId}` record with `source: "contact_sales"`, and cancellation/expiry revoke that canonical entitlement; `src/lib/admin-tags-tasks.server.ts` lines 362–414 and 447 — DONE in source, NOT runtime-tested. The existing expiry processor remains manually callable; no automatic scheduler was configured.
- Phase 5 agent builder, production OAuth/API-key/mTLS integration lifecycle, real provider-backed KYC verification, account-opening integration, per-customer verified memory, Business Inbox, two-person export, and Training Storage dashboard — NOT DONE / NOT VERIFIED. Existing mock-bank playbooks and server verification metadata are not production identity verification.
- Phase 6 website My Tasks route exists at `src/routes/tasks.tsx`; task/tag server operations exist at `src/lib/admin-tags-tasks.server.ts` — DONE in source, NOT browser-tested. Android My Tasks screen, team credit budget/memory/GitHub parity, notification preference controls, Organization AI final parity, and complete live analytics — NOT DONE / NOT VERIFIED.
- Phase 7 website build/tests, Worker tests, Android unit tests/build, device/browser QA, cross-client entitlement purchase/expiry round-trips, and production deployment — NOT RUN in this session. GitHub file editing was available, but no repository checkout/build runtime or authenticated production test credentials were available.
- No Phase 5–7 production-complete claim is made. The implementation and verification gaps above remain release blockers.


## Phase 2–4 continuation — 2026-11-02

### Phase 2 — Admin dashboard parity inventory
- Website admin remains at /admin with the existing AdminControlCenter categories and authenticated RequireAuth(requireAdmin) wrapper. Existing website server actions continue to use requirePermission/role checks; this continuation did not weaken or replace those checks. Evidence: src/routes/admin.tsx and src/lib/admin-access.server.ts.
- Android-to-website screen coverage checked against the existing admin component tree: AdminAppEditorPanel → AdminAppConfig; AdminAuthBackgroundVideoPanel → AdminAuthMedia; AdminContactSalesScreen → AdminBusiness + AdminSalesRouting; AdminControlSurface → /admin AdminControlCenter; AdminFeatureTestLab → AdminTestCenter; AdminFeedbackPanel → AdminSupportInbox; AdminLivePricingScreen → AdminGenerationPricing + AdminTokenPricing; AdminModelManagement → AdminAiProviders; AdminOperationsPanel → AdminMonitoring + AdminIncidents; AdminOrganizationTestPanel → AdminTestCenter + AdminOrganizationPlans; AdminPlanCatalogScreen → AdminOrganizationPlans + AdminPlanTest; AdminProviderSecretsScreen → AdminAiProviders (health/configured status only; no secret read-back); AdminRuntimeScreen → AdminAppConfig + AdminMonitoring; AdminSecurityScreen → AdminSecurity + AdminRoles + AdminAudit; AdminTrainingLibraryPanel → AdminVideoTraining + AdminLearningStudio; AdminWorkspaceScopeScreen → AdminRoles + AdminTeams.
- Website AdminFileBoxRetention is now mounted in the website Admin dashboard and calls the existing super-admin-only Worker /admin/file-box-retention endpoint for default retention and usage counts. Evidence: src/components/admin/AdminFileBoxRetention.tsx lines 1–107 and src/routes/admin.tsx lines 163–165 and 411–415. DONE in source, NOT browser-tested. A dedicated Training Storage dashboard with the requested exclusions remains NOT FOUND; AdminVideoTraining is a video-training workflow, not a complete training-storage dashboard. Android training-library source remains retained.

### Phase 3 — Existing modules
- Website first-run onboarding is mounted inside the authenticated root shell. It checks /api/native/onboarding, posts the completed profile, and shares the same endpoint as Android. Evidence: src/components/onboarding/OnboardingSurvey.tsx lines 222–290 and src/routes/__root.tsx lines 25 and 281. DONE in source, NOT browser-tested.
- Onboarding facts now call the canonical saveMemory path with pinned=true, so they are stored in aiMemories rows consumed by memoryPrompt rather than an unrelated nested users/{uid}/aiMemories path. Evidence: src/lib/onboarding.server.ts lines 35–49. DONE in source, NOT runtime-tested.
- Memory manager now supports editing and pin/unpin, in addition to deletion and Forget everything. Evidence: src/components/settings/MemoryPanel.tsx lines 85–115 and 310–322. DONE in source, NOT browser-tested.
- The website MemoryPanel is already mounted in Settings. Rolling chat summaries, explicit master-off across all client paths, and Android parity remain NOT DONE / NOT VERIFIED. memoryPrompt currently includes up to 120 stored facts; it is not a rolling conversation-summary implementation.
- BqStreamText and useElapsed remain unmounted. Business Studio storage/expiry placeholders, dedicated Training Storage dashboard and server-backed app expiry UI remain NOT DONE / NOT VERIFIED.

### Phase 4 — Chat and secret chat (updated 2026-11-02)
- Main website ChatWindow mounts AppMenu. Conversation actions now include:
  - Delete / Clear (authenticated `/api/native/chats` DELETE)
  - Rename (authenticated PATCH, title 1–120 chars)
  - Share (Web Share API or clipboard)
  - Download Markdown / plain text / Word-compatible RTF / Print-or-Save PDF (all branded BQ Sqwad Technologies / BQ Sqwad AI)
  - Add to project (optional callback; honest fallback navigates to Organization AI)
  - Add to secret chat (optional callback; honest message that full lifecycle is still connecting)
  Evidence: `src/components/AppMenu.tsx` (commit `ccd1aff9460a3ed64682009b857cc8cf88a211ef`), `src/components/chat/ChatWindow.tsx`, `src/routes/api/native/chats.ts` PATCH/DELETE.
- GeneratedImage card: download, share, regenerate, edit, combine, resize, full-screen preview — DONE for images. Other generated file types still partial.
- Website and Android SecretChatCrypto helpers exist (`src/lib/secret-chat-crypto.ts`, Android `SecretChatCrypto.kt`). Full secret-chat creation / unlock / recovery / auto-lock / FLAG_SECURE / ciphertext-only sync / exclusion from history/search/exports/memory/training remains NOT DONE.
- Coding hint, server taskStarted/phase/taskEnded events and live timer, and complete team chat branding remain NOT DONE / NOT VERIFIED.
- No full website Vitest/lint/build, Worker tests, Android unit tests/build, browser/device QA or production deploy was run in this continuation. GitHub file editing did not provide a checked-out build runtime or production credentials.

### Phase 5–7 scheduler continuation — 2026-11-02
- The existing secret-authenticated `/api/public/billing-renew` scheduler now runs Contact Sales custom-plan expiry and the existing daily plan-expiry/usage alert processor in addition to trial reminders, renewals and pending refunds. Response reports expired custom plans and alert counts. Evidence: `src/routes/api/public/billing-renew.ts` — DONE in source; endpoint was not invoked because production cron credentials are not available.
- Contact Sales activation/cancellation/expiry canonical entitlement writes remain in `src/lib/admin-tags-tasks.server.ts` — DONE in source, not runtime-tested. The automatic expiry path depends on the already-configured external scheduler actually calling `/api/public/billing-renew`; scheduler configuration and execution are NOT VERIFIED.
- Website `/tasks` route and authenticated task assignment/status functions exist; Android My Tasks and tag dashboards remain NOT DONE. Phase 5 production verification/integrations, Business Inbox staff workflow, two-person export, Training Storage exclusions, Organization AI/analytics parity, all builds/tests and manual QA remain NOT DONE / NOT RUN as listed above.

## Phase 2–4 close-out note (2026-11-02)
- Conversation menu (website) is now feature-complete for the required action list at the UI level; backend persistence for rename/delete is present; project/secret-chat deep linking is still partial.
- Exports are implemented and branded.
- Secret chat, rolling memory summaries, master memory-off, live work timer, coding hint, full generated-file type coverage, Training Storage admin dashboard, and end-to-end builds/QA remain open.
- Do not mark Phases 2–4 complete until the acceptance criteria and verification steps in the handoff are satisfied.


## Additional source hardening — 2026-11-02
- Business vault export approval helpers now require an authenticated admin object for both request and approval, generate collision-resistant request IDs, bind approval to the stored requester, reject self-approval, require pending status and a 24-hour approval window, and reject malformed/expired requests. Storage meter inputs are normalized to finite non-negative values and add-on offers require a real quota plus an active plan. Source: `src/lib/business-vault.server.ts`; commit `45077c971d3345fbfe52e5a4436503ab86ae8663`.
- Added regression cases for invalid/expired entitlements, malformed storage values, quota threshold behavior, and distinct-admin export approval. Source: `src/lib/business-vault.test.ts`; commit `a55efc13de9eee8b33b481caed7319c9a61d752d`.
- Website Teams public-join and private-request approval now use atomic membership state transitions and atomic team-count increments, preventing concurrent duplicate join/approval requests from inflating the active member count. Source: `src/lib/teams.server.ts`; commit `b3978d8ca88739f96598003d21a3d67011fe632e`.
- Worker Teams join/approve/leave now use Firestore update-time compare-and-set transitions and atomic count updates; leaving marks the membership as left rather than racing deletes/decrements. Source: `cloudflare-worker/src/teams-sqwad-native.js`; commit `ddcbf3205f67703a4e6e26b00f421399543b0c01`.
- These are source changes only. No website tests/build, Worker tests/check, Android tests/build, browser/device QA, production deployment, or live concurrency test was run. The export request/approval helpers still require wiring to an authorized admin UI/API and a real export generation + secure delivery pipeline; do not treat the helper hardening as a completed export workflow.


## Audit corrections — current source status, 2026-11-02
- Earlier Phase 2.3 wording that described a 200-member active-seat ceiling is superseded. Current website and Worker source no longer enforce a fixed 200-seat cap. Website and Worker membership state transitions now use atomic guards to prevent duplicate concurrent count changes. A 500-member load test and cross-client pagination QA remain NOT RUN.
- Earlier Phase 3.4 / Business Studio placeholder wording is superseded for the website: authenticated `getBusinessStudioMetrics` reads the actual entitlement expiry and `businessStorage/{uid}` values, and `BusinessStudioMetrics` is mounted in `/business/studio`. Runtime data accuracy and browser QA remain NOT VERIFIED; the dedicated Training Storage dashboard remains NOT DONE.


## Additional Phase 5–6 input and approval hardening — 2026-11-02
- Vault export approval now uses an atomic Firestore update so two concurrent admin approvals cannot overwrite each other's approver record; caller identity is taken from the verified admin object, not a caller-supplied UID. Commit: `1e50fae0cfce602d43597cfe479e13af77581516`.
- Contact Sales task status updates now validate the lifecycle value on the server (`open | in_progress | blocked | done`) and reject malformed task IDs. Added `src/lib/admin-tags-tasks.test.ts` regression coverage. Commits: `593722891459face6b895c16b886ed1065a2bcdd`, `19097ed3882a090bf22ad2c7136a416d4e0e0a0e`.
- Tests were added but not executed, as requested. The export workflow still has no complete UI/API wiring or secure export delivery pipeline; no claim of completion is made.

## Phase 2–4 implementation continuation — 2026-11-02 (source only)
- Fixed a duplicate OnboardingProfile type import in src/components/onboarding/OnboardingSurvey.tsx (commit c327e8eee9c8ffc76559ef549bf9ffba2584d5be).
- Fixed malformed PDF export HTML escaping in src/components/AppMenu.tsx; branded print/PDF export now escapes ampersands, angle brackets, quotes and apostrophes before inserting conversation text into the print document (commit 26e737595953f1b5d5ce1bdf91081b053cb411fe).
- Added authenticated /secret-chats page for listing, password/recovery-code unlock, and deletion of ciphertext-only secret-chat records. Plaintext is cleared on explicit lock, after five minutes of inactivity, and when the tab becomes hidden. Source: src/routes/secret-chats.tsx and src/routeTree.gen.ts (commits 31b07dff1c58d3b3a5aa8fbf64e0750e88894290 and 7114c6e770b81e6e86c3b25bd95f9b90e986d30f).
- Added Secret Chats link to website AppMenu (commit 6497588c6baa5dc334679a4441aaaab43c1d7dd5).
- Secret-chat move rolls back the encrypted record if deletion of the ordinary plaintext chat fails (commit 8e592785e0ee98f85d75e6948523b5d293f36a45).
- Mounted BqStreamText around the formatted assistant response in website Main Chat, preserving MessageResponse formatting while showing the BQ logo cursor during active streaming; BqLoader appears while a response is submitted (commits f5115072f453b71d01667254923b0138a85e4a74 and a1a82a8ea79f83f4fbfbc7342b0c0d9aa3972362).
- Existing BusinessStudioMetrics is already mounted in /business/studio and reads authenticated entitlement expiry and storage usage. This supersedes older website placeholder notes.
- The once-per-conversation BQ-Codron hint and AppMenu callbacks already exist in current Main Chat source. Add-to-project remains a navigation/copy handoff, not a persistent project association.
- Web secret-chat limitations remain: no biometric/WebAuthn unlock, no Android FLAG_SECURE equivalent, and no verified cross-client encryption/restore round-trip. New page is source-only and not browser-tested.
- Rolling summaries and memory master-off enforcement across every model path; Worker taskStarted/phase/taskEnded events and a real elapsed timer; full non-image generated-file cards/viewers; dedicated Training Storage admin controls; complete Android menu/export/secret-chat parity; and persistent project assignment remain NOT DONE / NOT VERIFIED.
- No builds, tests, lint, browser/device QA or production deployment were run in this continuation, at the user's request to leave build/test for them. Run website build/tests, Android Gradle tests/build, and Worker tests/check before release.

## Phase 2–4 source continuation — 2026-11-02 (coding only)
- Added `rollingSummary` to shared chat records in `src/lib/chat.server.ts`. The server derives a bounded extractive summary from older saved turns and persists it with the canonical conversation record.
- Updated `src/routes/api/chat.ts` to load the owned chat's rolling summary and include it in the system context for later turns. It is included in the prompt-token preflight estimate. Summary retrieval is best-effort and cannot block a chat request.
- Updated `src/lib/account.functions.ts` to invalidate the per-user chat-context cache immediately when the account memory-enabled preference changes. This prevents a stale memory-enabled cache from persisting after the user opts out.
- These changes are source-only. The rolling summary is extractive rather than model-generated; it depends on the client saving the conversation before the next request. Long-context continuity and memory-off behavior still require integration testing across all AI routes and clients.
- The website secret-chat save, ciphertext API, unlock/recovery viewer and auto-lock are present in source. They are not a complete security certification: biometric/WebAuthn is not implemented, no Android `FLAG_SECURE` parity exists, and no browser security review or cross-client test has been run.
- Remaining Phase 2–4 items include full admin-screen parity and Training Storage administration; persistent project assignment; Android conversation menu/export/secret-chat parity; native generated-file cards/viewers for every requested format; real task lifecycle events and elapsed timer; Android business storage/expiry UI wiring; and end-to-end provider/Worker integration verification.
- No build, test, lint, browser/device QA or deployment was run. User explicitly requested source coding only and will perform build/test.
- Hardened website memory opt-out: `memory.functions.ts` now checks the verified account's `memoryEnabled` flag before allowing memory create/edit writes, and `MemoryPanel` disables add/edit/pin controls while memory is off. Deletion and Forget everything remain available. This supplements immediate chat-context cache invalidation; cross-route and Android parity still require testing.
- Completed all `routeTree.gen.ts` type maps/unions for the `/secret-chats` route after the initial route registration was found to be incomplete. Build-generated route type consistency remains unverified until the user runs the website build.



## Additional Phase 5–6 implementation — 2026-11-02 (source only)
- Business Inbox now has an authenticated owner-scoped page API using Firestore offset/limit and a Load More control. The initial snapshot is merged with subsequent pages; customer image attachments are rendered only from HTTPS URLs. Commits: `59281c40`, `d0e68e6d`, `9ffc05bd`, `d8349bf8`. The page API and browser interaction are NOT TESTED; Firestore index/query behavior still needs build/runtime verification.
- Notification preferences are account-scoped in `notificationPreferences/{uid}`. Website Notification Center exposes in-app and push toggles; notification history respects in-app preferences; all website user push sends now enforce the push preference; Worker exposes the same GET/PUT preference contract and admin broadcasts filter opted-out accounts. Commits: `6d739db8`, `247caaac`, `2ef8377c`, `b679c139`, `59aecc86`, `7aa547ee`. Android Settings syncs its combined notification toggle with the shared preference document. This is source-complete for the current global toggle, not independently configurable per notification category on Android.
- Training Storage dashboard is mounted in website Admin and uses the existing super-admin Worker endpoints to prepare, review and export metadata-approved candidates without showing message content. Worker candidate preparation now requires explicit consent plus the new server-owned adult-only gate, excludes business/organization/team and private/secret chats, excludes attachments/media, and redacts additional identifiers. Parental consent alone no longer qualifies a minor for training. Commits: `3a7436af`, `8564e2d3`, `544454fd`, `71c4686e`, `c3fe1503`, `c748efd7`, `59592752`. New contract tests were added but NOT RUN. Existing consent records must be re-saved through the adult-verified flow before they qualify under the new field.
- Team member listing now accepts up to 500 entries and clamps requested limits; test coverage was added. Commits: `5bb9f1da`, `4fe5a4a7`, `772266d8`. This does not prove 500-member live capacity or load behavior.
- Remaining Phase 5 blockers: provider-backed identity verification/KYC and account-opening integrations; a production agent builder with sandboxed execution, integration credential lifecycle and verified customer memory; a complete two-person vault export generation + secure delivery + audit workflow; end-to-end vault persistence/object storage/rules; real integration health and staff inbox QA.
- Remaining Phase 6 blockers: Android team memory/credit-budget/GitHub integration parity and verified 500-member load; live organization parity/analytics; category-level Android notification preferences; actual external scheduler invocation and provider OAuth/mTLS lifecycle verification.
- No build, unit test, lint, browser/device QA, live provider test, production deployment or data migration was run. The requester will run build and tests. Do not mark Phases 5–7 release-complete until these checks pass.


## Additional Phase 5–6 continuation — 2026-11-02 (coding only)
- Team owner/admins can now set or clear a member's monthly team AI spend limit from the website team workspace. The server validates active membership and role, and the team credit debit path reserves the member's monthly usage atomically before debiting the shared pool; if the pool debit fails, the usage reservation is rolled back. Commits: `175da136`, `ca62c84c`, `0356968e`.
- Shared team memory now supports authenticated list/add/edit/delete operations in the website workspace and native Worker routes. Android TeamWorkspace loads the same team memory records and exposes add/edit/delete controls to owners/admins. Commits: `ac42f082`, `9834dc80`, `70cb5597`, `734042ec`, `ca62ae89`, `bd2909ed`.
- Notification Center now exposes category mute controls in addition to in-app and push delivery toggles. Fixed a React hook-order bug where the open-state effect referenced the preferences callback before its declaration. Commits: `fbf99a21`, `476eadce`.
- Source changes were re-fetched from `main). No build, tests, lint, browser/device QA, Worker deployment or authenticated cross-client verification was run.
- Remaining: Android per-member team spend-limit controls and Worker-side enforcement parity; production agent builder and credential lifecycle; authorized identity/KYC provider and account-opening integrations; end-to-end two-person vault export delivery; Android staff inbox and organization analytics parity; Android category-level notification controls; external scheduler invocation and OAuth/mTLS health verification. Phase 5–7 are not release-complete.


## Phase 2–4 follow-up — 2026-11-02 (source only)
- Main Chat now has a real Organization AI project picker. The authenticated attachChatToProject server function checks the caller's organization projects.manage permission, verifies ownership of the shared chat, stores a reference-only organizationProjectChats record, and writes an organization activity entry. Organization project cards now list attached conversation references. Commits: 121779a1, a2f073a6, 0404d21b, 5cc3d0db, a6b24e20. Not browser-tested.
- Added generated-file cards to website Main Chat for file parts, including secure URL validation, download/share, and image/PDF preview. This is a baseline viewer, not a full editor/regenerator for every document type. Commits: 3d9eed5e, 035b2246, 8f31fbc7.
- Added elapsed-work indicators while Main Chat, Team AI and Organization AI requests are in progress, using the actual client request lifecycle. Commits: 93a94450, 1bbd840d, 3b25fa5b. These are client timers, not reconnect-safe server taskStarted/phase/taskEnded event streams.
- Business Studio metrics were already connected to the authenticated entitlement and storage records through BusinessStudioMetrics; no additional website placeholder is required.
- Remaining Phase 2–4 items: Android chat menu/export/secret-chat UI parity; native secret-chat viewer and device FLAG_SECURE; WebAuthn/biometric secret unlock; full generated DOCX/XLSX/PPTX/CSV/JSON/code viewers and editing/regeneration; server-emitted reconnect-safe task lifecycle events and phase updates; monthly feedback survey/feature campaigns with admin receiver assignment; complete admin capability parity before deleting Android admin source; end-to-end secret-chat exclusion from all search/export/memory/training and cross-client crypto QA.
- No build, test, lint, browser/device QA or deployment was run. User will run these checks.


## Phase 2–4 source continuation — 2026-11-02 (coding only; builds/tests left to owner)

- **Admin Training Storage:** the existing website AdminTrainingStorage panel now combines opt-in training-candidate review with aggregate business training asset metrics from super-admin-only Worker GET /admin/training-storage. The endpoint returns counts and aggregate bytes only; it does not expose private asset contents or signed download URLs. The dashboard is mounted in /admin. DONE in source; no browser verification.
- **Business Studio:** the authenticated Worker /business/storage route now reads quota data by canonical business workspace ID, derives expiry from the workspace plan context, and returns server time and add-on/renewal flags. Android WorkspaceApiClient.businessStorage() is connected to BusinessWorkspaceScreen's existing BusinessStorageMeter and BusinessPlanExpiryBanner. DONE in source; live data not verified.
- **Main chat:** rolling extractive summaries are persisted with shared chat history and injected into later requests for the same chat. The memory master switch still controls long-term personal memory retrieval; this summary is separate from long-term memory. DONE in source; token-budget and cross-client behavior not runtime-tested.
- **Secret chats:** website has ciphertext-only save/list/read/delete, password and recovery-code encryption, a five-minute inactivity/visibility lock, and rollback if ordinary-history deletion fails. Android now has an encrypted SecretChatsDialog connected to the shared Worker /secret-chats API, using the same PBKDF2-HMAC-SHA256 600,000-iteration + AES-256-GCM blob format; it supports save/move, password/recovery unlock, delete, five-minute auto-lock, foreground-loss lock and FLAG_SECURE. DONE in source for the implemented password/recovery flow; WebAuthn/biometric unlock and device interoperability QA remain open.
- **Android chat menu:** the native header now exposes an overflow menu with Share, Rename (shared authenticated PATCH), Clear and Delete actions. Secret Chats opens the native encrypted manager. Project assignment and native PDF/Word/Markdown export are still not implemented; share is plain-text sharing.
- **Teams branding:** team creation accepts an optional HTTPS logo URL and a blue-family theme (blue/indigo/violet/cyan); team workspace displays the stored logo and theme. Team branding edit after creation and main-chat-wallpaper inheritance are not implemented.
- **Generated files:** website ChatWindow renders generic file cards for file parts with safe HTTPS/same-origin links and image/PDF previews, download and share. DOCX/XLSX/PPTX/CSV/JSON/code-specific viewers, edit/regenerate actions, and Android parity remain incomplete.
- **Task timing:** website main chat, team AI and Organization AI show client-side elapsed timers. These are not server-emitted reconnect-safe taskStarted/phase/taskEnded events; server event stream and true phase progress remain open.
- **Still outstanding:** monthly feedback survey and admin-assigned campaign receiver; complete Android project assignment and export formats; secret-chat WebAuthn/biometric unlock; team logo/theme editing and wallpaper inheritance; complete generated-file type-specific viewers and actions; final website/Android admin parity before deleting Android admin source.
- No build, test, lint, browser/device QA, Worker deploy or production deploy was run. The user requested source coding only and will run build/test.

## Phase 2–4 current source continuation — 2026-11-02
- Added website Training Storage aggregate metrics to the existing super-admin Training Storage review panel. The UI calls Worker GET /admin/training-storage alongside the existing candidate list/review/export actions; metrics are aggregate-only and report when the 500-row cap truncates results.
- Added team creation inputs for optional HTTPS logo URL and a blue-family theme (blue/indigo/violet/cyan). Team records persist these fields; team detail uses the selected accent and logo; team summaries now carry themeColor and logoUrl.
- Added generated-file card rendering to Main Chat for assistant file parts. The component validates HTTPS/same-origin URLs and allows download/share plus image/PDF preview. It is not a full editor or regeneration workflow for Office, spreadsheet, code, or arbitrary structured-data files.
- Re-fetched source for website Main Chat, AppMenu, secret chat API/viewer, MemoryPanel, settings and Admin routes. Rename uses an existing authenticated PATCH handler; Add-to-Project uses the organization permission-checked reference-only attach function; Add-to-Secret-Chat mounts the ciphertext-only save dialog.
- Rolling summaries are persisted in shared chat records and retrieved by the website chat route. Account memory preference changes invalidate the website chat-context cache; server memory write functions reject add/edit while memory is disabled.
- Remaining Phase 2–4 gaps: monthly feedback survey and admin-assigned receiver/campaign delivery; WebAuthn/biometric secret unlock; a full audit proving secret chats are excluded from every search/export/memory/training path; all-format generated-file viewers/edit/regenerate; server-emitted reconnect-safe task lifecycle events (elapsed UI currently measures request duration client-side); Android Add-to-Organization-project and direct Main Chat download parity; complete admin capability parity before deleting Android admin source.
- No website build/tests/lint, Worker tests/check, Android Gradle build/tests, browser/device QA or deployment were run. User will perform these checks.
- Team branding is now editable after creation by team admins/owners: HTTPS logo URL and a blue-family theme are persisted through an authenticated server function and rendered in the team workspace. Main-chat wallpaper inheritance remains open.


## Phase 2–4 source continuation — 2026-11-02 (coding only)
- Reconciled the Training Storage dashboard against the actual Worker data collections: paged aggregate reads now cover `businessTrainingAssets`, adult-consented `userConsents`, active `consented_contributions`, and prepared `agentTrainingCandidates`. The UI displays prepared candidate counts and reports when one or more sources hit the 500-record cap. Worker commit: `f82e621189c2c597b243bf0d9a8a60d620c8a5f1`; UI commit: `77422d2a4e74afb68faa9c575c81114761a979ae`.
- Team creation and discovery now include persisted logo/theme metadata, with blue-family theme choices and logo rendering in team cards. Commits: `a5da622db29d3be2f88fadce249519b23634f387`, `60e9f8f8b8a00ed05c375f4458c46d7f2187d309`, `727c13604c2fd20077003090a0d07148695feb51`, `37d82a6052a42b2e9b81d3b1ee8173dc508315e0`.
- The BQ-Codron hint now persists its once-per-chat marker across browser sessions rather than only within one tab session. Commit: `a63f5c9e2563fcbab742061e07fcb84d78ab88fa`.
- **Correction to the preceding Worker Business storage note:** Android's `/business/storage` endpoint reads the existing `businessStorage/{uid}` document (the current account-scoped schema), while the workspace plan context supplies expiry. Worker commit: `1634b2e2fed3d7215eafc74aa61d5bf16bb78757`. Do not interpret this as a workspace-ID-keyed storage document.
- Remaining Phase 2–4 gaps remain: monthly feedback survey/campaign delivery with admin receiver assignment; WebAuthn/biometric secret unlock; complete secret-chat exclusion audit across every search/export/memory/training path; Office/code/structured-data generated-file edit/regenerate viewers; reconnect-safe server task lifecycle events; Android project assignment and PDF/Word export; admin capability parity before Android admin source removal.
- No website build/tests/lint, Worker tests/check, Android Gradle build/tests, browser/device QA, workflows or production deployment were run. User will perform build and tests.


## Monthly feedback campaign — 2026-11-02 (website source only)
- Added authenticated monthly survey state/submission functions. A user may submit one rating/category/comment per UTC month; duplicate submissions are rejected with an atomic create guard.
- Survey submissions are stored in `monthlyFeedback/{YYYY-MM}_{uid}` and create an in-app notification under the configured administrator's `notifications/{uid}/items` inbox.
- Added a signed-in-user monthly survey prompt in the website root shell. Dismissal is remembered for that month in browser storage; submission is enforced server-side and remains one per account/month.
- Added Admin > Monthly feedback campaign controls to enable/disable the campaign, set the prompt title/message, assign a verified administrator UID, and review the latest 100 submissions routed to the signed-in administrator.
- Commits: `b912969d6fdd47215a8c5e6820eca3ea84e8c528`, `f2784e695c33de0340ebf3eb5bae245cee6ac291`, `0d54370d8976b40233c43d54838fbeb885ccea39`, `c9cb1cf3b950781908ec0bbfdf2ee83ec2b138ff`, `d5b0143928bd6622d3c3f6133f2213f7c6a72aeb`, `fa6f53d4759bfd12fb5e2991fd7d5060df9a5993`, `5c1e5a84879cdf25d4da02bd7900c2c43c185099`, `9c5dfa186a6b17bac2eaf17f374bf815629a9805`, `7d277a6960a85bf5622846693c84e2026af7291d`, `2b6c990a839f9a18db073b7c92e0fdfbe901d76a`, `9cdafa31b794b46d35c7bf9c48736cdead9b0c0a`, `1ed5c28bbcd39555129941ca509597617b298dcd`, `683535191efe514f5c7b835f950fd182802f2e1a`.
- This survey and receiver inbox are website-only source implementations. Android survey parity, push/email campaign delivery, automatic external scheduling and browser/server runtime verification remain outstanding. No tests/build were run.


## Phase 6 source re-audit correction — 2026-11-02
- The prior note that Android team spend-limit controls and Worker enforcement were absent is stale. Current Android TeamWorkspace exposes owner/admin monthly caps through `POST /native/teams/member/spend-limit`; the Worker enforces them in `teamsAskAi` with atomic monthly usage reservation before team-pool debit and rollback on insufficient pool balance. Website owner/admin controls and website-side settlement reservation are also present. Source parity is present; concurrency and live cross-client enforcement remain unverified.
- Remaining validation: cap boundary, concurrent requests, admin cap edits during in-flight requests, UTC month rollover and rollback failure scenarios. No tests/builds were run.
- The other blockers remain: production Business AI agent/tool execution and credential lifecycle, approved identity/KYC/account-opening provider credentials, two-person encrypted vault export and secure delivery, Android Business Inbox/Organization analytics parity, external scheduler invocation, and live OAuth/mTLS health verification.

## Feedback phase completion — 2026-11-02 (website workflow; source only)
- Re-audited the monthly survey prompt in the authenticated website shell, the Admin > Monthly feedback campaign panel, and the server functions. Campaign configuration is restricted to verified admins; the selected receiver must be an administrator; survey eligibility and one-submission-per-account/month are enforced server-side using a UTC month key.
- Survey submissions are stored once under `monthlyFeedback/{YYYY-MM}_{uid}`. A deterministic in-app notification is delivered to the configured administrator's notification inbox. Admin can enable/disable the campaign, edit the prompt, assign the receiving admin UID, and review the latest 100 submissions routed to that admin.
- Hardened retry behavior: if feedback commits but notification delivery fails, a retry can finish delivery without creating another submission or notification. The notification recipient and displayed rating/category are now taken from the committed submission, so changing the campaign receiver later cannot reroute an earlier submission.
- Commits: `e6f4b9a5aea3fc0b901f4a1176b25e7787028627` (retry-safe notification delivery), `12b457953295a431f94a45956ddd27a7d2920eb0` (immutable assigned-recipient delivery on retry).
- Scope: this completes the website monthly survey + in-app admin recipient workflow. It does not implement Android monthly survey UI, push/email campaign delivery, or an external scheduled campaign runner. The survey prompt is delivered by the website shell to eligible signed-in users when they visit during the active month.
- No build, tests, lint, browser/device QA, workflows or deployment were run. These remain for the user.
