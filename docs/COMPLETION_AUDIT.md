# COMPLETION_AUDIT — Phase 0 + Phase 1 status

## Phase 0.2 model eligibility — DONE in source (not verified)
## Phase 0.3 vault client-deny — DONE in source (not verified)
## Phase 0.4 model rule audit — DONE in source (not verified)

## Phase 1 — composer / voice / Teams — 2026-11-02
- Instant Teams create/join and native composer voice mode live primarily on the Android app + Cloudflare Worker (`Bq-sqwad-AI-app-`).
- Website Firestore continues to deny all direct client vault access; model eligibility remains as Phase 0.2/0.4.
- Full website Teams UI parity was not re-audited in this session.
- Status: website Phase 0 closed in source; Phase 1 Teams/voice ownership is on the app repo (see that `docs/COMPLETION_AUDIT.md`).

## Prior long-form audit
- Full body history on `main` includes `a4f083f77466728417340d36af33f0eff19c0663` and parents.


## Phase 2 — Website white theme

- **DONE — not build-verified:** `src/lib/theme-store.ts` defaults to explicit Light and migrates pre-v2 persisted System defaults to `LIGHT_THEME` without overwriting existing explicit Dark/custom selections.
- **DONE — not build-verified:** `src/components/theme/ThemeManager.tsx` only syncs object-shaped profile themes; resolves Dark/System/Custom/Light/unknown modes correctly; sets `data-theme`, color scheme and theme-color meta; custom hex brightness is resolved with luminance.
- **DONE — not build-verified:** `src/routes/__root.tsx` reads the actual Zustand key `bq-theme-storage` before first paint and defaults to Light; browser theme-color and tile-color metadata are White.
- **DONE — not build-verified:** `src/styles.css` has a White body fallback, scopes dark design tokens to `:root.dark`, and declares explicit White base tokens before JavaScript.
- **NOT RUN:** website install, test, lint and production build; dark-mode device hard-refresh/no-flash QA.


## PDF Phase 3 — Firebase rules ownership and storage alignment

- **DONE — source aligned:** APP `firestore.rules` is the single deployed Firestore rules source for the shared Firebase project. WEB `firebase.json` still deploys only Storage rules.
- **DONE — source aligned:** WEB `firestore.rules` begins with a NOT DEPLOYED ownership comment pointing to APP `firestore.rules`.
- **DONE — source aligned:** WEB `storage.rules` now includes the APP `/vault/**` and `/vaultIndex/**` explicit deny blocks and retains the final catch-all deny.
- **NOT VERIFIED:** Firebase Storage rules deployment and runtime/simulator checks are pending.

## PDF Phase 5 — Live task timer events

- **DONE — source implemented, build pending:** Website `/api/chat` emits `data-taskStarted`, `data-phase`, and `data-taskEnded` UI-message data parts; step labels are emitted from actual model/tool step starts.
- **DONE — source implemented, build pending:** `ChatWindow.tsx` consumes task data parts, uses the server start timestamp, and shows the current phase with the elapsed timer while a response is active.
- **NOT VERIFIED:** Website TypeScript build and tests are pending; the current website repository has no build/test workflow, and the shared verification workflow may skip website checks if its repository token is unavailable.

## PDF Phase 6 — Single-token pricing

- **DONE — source implemented, build pending:** Shared helpers `creditsPerToken`, `cachedInputCreditsPerToken`, and `outputCreditsPerToken` define the canonical per-one-token unit and normalize legacy per-1k records.
- **DONE — source implemented, build pending:** Admin pricing UI displays and submits per-token rates; `organization.functions.ts` accepts canonical rates and legacy inputs; `token-pricing.server.ts` normalizes reads/writes; `usage-billing.ts`, server settlement and chat preflight use the helpers.
- **DONE — test sources updated:** Root and `tests/` billing vectors use per-token fields; tests cover identical charges for canonical and legacy values and canonical persistence.
- **Legacy `Per1k` references retained intentionally:** `token-pricing.ts` legacy type fields; `token-pricing.server.ts` legacy document conversion/mirrors; `organization.functions.ts` legacy request compatibility; `AdminTokenPricing.tsx` legacy in-memory edit fields while displaying/saving per-token values; `usage-billing.ts` and tests exercise legacy compatibility. Worker `orchestrator-native.js` `inputPer1k`/`outputPer1k` and `token-billing-native.js` USD-per-million conversions are provider-cost telemetry, not customer-credit prices. These are not unconverted customer billing calculations.
- **NOT VERIFIED:** Website tests, lint, production build and Worker tests are still pending. The shared verification workflow cannot download website source because `BQ_WEBSITE_REPO_TOKEN` returns HTTP 403.

## PDF Phase 7 — Missing website routes

- **DONE — source implemented, not build-verified:** Added `src/routes/verify.$token.tsx`; the server validates HS256 JWT issuer/audience, allowed step, ten-minute expiry, one-use `jti`, and five-attempt cap. It renders only the signed step and redirects to the configured HTTPS provider; the page never collects or returns OTP, BVN, NIN, document images or face data.
- **DONE — source implemented, not build-verified:** `business-services.server.ts` issues short-lived handoff tokens after service requests and persists only token-use status, attempt count, timestamp and SHA-256 hash. `business-services.functions.ts` exposes the server verifier; `BusinessServices.tsx` lets owners select one step per flow.
- **CONFIGURATION REQUIRED:** Set `VERIFY_LINK_SECRET` to a random secret of at least 32 characters. Until configured, the existing official provider link remains the fallback.
- **DONE — source implemented, not build-verified:** Added `src/routes/docs.business-ai.integration.tsx` with the Business AI capability groups and integration/security guidance; linked it from `src/routes/business/studio.tsx`. `src/routeTree.gen.ts` was not edited.
- **NOT VERIFIED:** Website route generation, TypeScript build, lint and tests cannot run in the shared workflow while `BQ_WEBSITE_REPO_TOKEN` returns HTTP 403.

## PDF Phase 8 — Android admin UI inventory and website mapping (final phase)

| Android screen | Website admin equivalent | Mapping status |
|---|---|---|
| `AdminAppEditorPanel.kt` | `AdminAppConfig.tsx` | MAPPED |
| `AdminAuthBackgroundVideoPanel.kt` | `AdminAuthMedia.tsx` | MAPPED |
| `AdminContactSalesScreen.kt` | `AdminSalesRouting.tsx` | MAPPED |
| `AdminControlSurface.kt` | `AdminOverview.tsx` + `AdminStudio.tsx` | MAPPED |
| `AdminFeatureTestLab.kt` | `AdminTestCenter.tsx` + `AdminAiAgentLab.tsx` | MAPPED |
| `AdminFeedbackPanel.kt` | `AdminSupportInbox.tsx` | MAPPED |
| `AdminFileBoxRetentionPanel.kt` | `AdminFileBoxRetention.tsx` | MAPPED |
| `AdminLivePricingScreen.kt` | `AdminGenerationPricing.tsx` + `AdminTokenPricing.tsx` | MAPPED |
| `AdminModelManagement.kt` | `AdminAiProviders.tsx` + `AdminAssistant.tsx` | MAPPED |
| `AdminMonthlyFeedbackCampaign.kt` | `AdminMonthlyFeedback.tsx` | MAPPED |
| `AdminOperationsPanel.kt` | `AdminMonitoring.tsx` + `AdminIncidents.tsx` | MAPPED |
| `AdminOrganizationTestPanel.kt` | `AdminPlanTest.tsx` | MAPPED |
| `AdminPlanCatalogScreen.kt` | `AdminOrganizationPlans.tsx` | MAPPED |
| `AdminProviderSecretsScreen.kt` | `AdminAiProviders.tsx` + `AdminVideoProviders.tsx` | MAPPED |
| `AdminRuntimeScreen.kt` | `AdminStudio.tsx` + `AdminAppConfig.tsx` | MAPPED |
| `AdminSecurityScreen.kt` | `AdminSecurity.tsx` + `AdminVerification.tsx` | MAPPED |
| `AdminTrainingLibraryPanel.kt` | `AdminTrainingStorage.tsx` + `AdminLearningStudio.tsx` | MAPPED |
| `AdminWorkspaceScopeScreen.kt` | `AdminRoles.tsx` + `AdminTeams.tsx` | MAPPED |

- `BQSqwadApp.kt` contains **zero references** to the 18 listed screen names; there are no admin drawer/navigation entry points there to remove. The 18 UI screen files are not imported by the active app navigation. `Admin*Client.kt` and configuration readers remain untouched.
- Website `/admin` now runs `verifyAdminRouteAccess` server-side through `requirePermission()` before rendering the control center. `/admin/login` remains public by design; every privileged admin server function retains its own permission check.
- **Build gate:** `assembleDebug` completed and packaged the debug APK in run `41494815972`; unit tests had one failing `NoInfrastructureNamesInUserCopyTest` assertion. Admin UI files are being removed only after the entry-point audit; a fresh rebuild/test is required after deletion.

- **DONE — source changed, rebuild pending:** Removed the 18 listed Android `ui/Admin*.kt` screen files after confirming they had no active `BQSqwadApp.kt` entry points. Kept the core `Admin*Client.kt` and configuration-reading code. No `.github/` workflow files were changed.
- **DONE — source changed, not build-verified:** `src/routes/admin.tsx` now gates the dashboard through `AdminRouteGate` → `verifyAdminRouteAccess` → server-side `requirePermission()`. `src/routes/admin.login.tsx` remains public as the login route; privileged actions continue to require their own server permissions.
- **NOT VERIFIED:** Rebuild and unit tests after deleting the Android screens are queued in GitHub Actions. Website build remains blocked because `BQ_WEBSITE_REPO_TOKEN` receives HTTP 403.

- **Security hardening:** `business-services.functions.ts` rejects configured request fields whose keys or labels imply OTP, BVN, NIN, passwords, PINs, card data, biometrics or identity documents. `handleFileRequest` rechecks existing saved flows server-side and refuses to persist those fields; the assistant prompt directs identity data to the official provider page.

## Phase 8 — Business KYC handoff and canonical per-token pricing

- **DONE — hosted-link connector:** Business service flows now support a provider selection (`custom`, `dojah`, `smile_id`, `youverify`, `prembly`, `ninja`) and a business-owned HTTPS hosted verification URL. The Business Services UI includes a provider selector and provider setup directory. Customers complete verification on the provider's own page through a short-lived, single-use BQ handoff.
- **IMPORTANT LIMITATION:** This is hosted-link handoff, not a universal provider API integration. No provider API key is collected or stored. API-key mode requires provider-specific adapters and encrypted per-business secret storage; do not paste private keys into the URL field. A redirect is not a verified result; the business must check the provider dashboard and update the request until a signed provider webhook adapter is implemented.
- **DONE — sensitive-data safeguards:** Business request schemas and server-side file-request handling reject sensitive identity fields; the assistant directs customers to the official provider page. The handoff uses a ten-minute signed token and one-use consumption record. Configure `VERIFY_LINK_SECRET` with at least 32 random characters.
- **DONE — canonical per-token pricing:** Admin input state, saved customer rate fields and settlement use `inputCreditsPerToken`, `cachedInputCreditsPerToken`, and `outputCreditsPerToken`. The server derives per-1k mirror fields only for older Worker compatibility; the Worker reads per-token values first and falls back to legacy fields only when older records lack them. Customer charge calculation multiplies actual token counts by individual-token rates.
- **DONE — regression tests updated:** Worker tests now assert the per-token contract and current module locations after the Android admin screens and older Worker helper modules were removed.
- **NOT VERIFIED:** Website TypeScript/build/test/lint not run. The website repository has no existing app-build workflow; its only workflow is Firebase rules deployment. Do not claim website build success until run in a proper Node environment.
