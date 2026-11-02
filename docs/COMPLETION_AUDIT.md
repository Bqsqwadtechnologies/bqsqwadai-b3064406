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
