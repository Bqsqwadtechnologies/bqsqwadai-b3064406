# Roadmap — Organization AI + Business AI upgrade

## Firestore quota independence
- [x] Private Cloud document adapter, schema and copy script built, applied and tested (atomic commits, queries, mirror rules).
- [x] Store set to `mirror` (`DOCUMENT_STORE=auto`): Firestore stays live, writes are copied to Cloud, reads fall back to Cloud when Firestore refuses for quota.
- [ ] Publish the website so mirror mode and the quota fallback reach live users (owner action).
- [ ] Full cutover to `postgres` (no Firestore reads/writes): blocked until the Android Cloudflare Worker stops writing accounts/credits straight to Firestore; cutting over earlier would split balances.

## BQ-Codron release audit (December 11)
- [ ] Verify website commits `efff355` and `833798c`: Autopilot, own-account handoff, editor, Changes, ZIP, pricing, native API and scheduler.
- [ ] Verify Android commit `326c0ed` and its release checks without triggering workflows or deployment.
- [ ] Confirm required server keys already configured; document creation steps only for missing keys.
- [ ] Run relevant website tests and browser/API checks; report any unverified real-account or device flows honestly.

## Native parity continuation (December 1)
- [ ] Continue all five native phases as source preparation and contract review; owner explicitly declined workflow changes, so keep workflows and main untouched while automatic runs remain enabled. No phase is complete without integration and signed-in verification.
- [x] Reconnect GitHub API in the newly moved workspace; verified Android main access through the new connection.
- [ ] Native source push: blocked by repository Super Rules prohibiting automatic workflows/deployment while current main pushes trigger them. Do not push until owner resolves this conflict. A draft protocol/test Git tree (ea4c391c48e7e70fe75bdac436c7e7a00f3d442f) exists without a commit or branch update; it is not a shipped app change. Five isolated native protocol tests passed; the full app and five phases are not verified or complete.
- [ ] Phase 1: improve existing native startup/chat and connect verified shared services; preserve live voice/camera implementation, changing service connections only.
- [ ] Phase 2: complete existing connector/tool, generation, file and training-vault flows against shared services.
- [ ] Phase 3: complete existing Business assistant designer, CRM/inbox and automation screens against shared services.
- [ ] Phase 4: complete existing Organization production controls and metering against shared services.
- [ ] Phase 5: complete existing Learning, Companion, TruthGuard, teams, account and Google Play add-on flows; no native marketing homepage, no price changes.
- [ ] Verify signed-in native flows on a phone and release checks; do not treat restoring the old native tree as feature completion.

- [x] Current website finish: full BQ Sqwad AI name is visible beside the original compact logo; homepage plan/pricing cards removed while the real pricing page and billing configuration remain unchanged. Desktop/phone browser checks and automatic build passed.
- [x] Current Android finish: continued the existing native image-generation parity work and restored website-generated image file parts in Android history; no home page added. Committed to app `main` as `5773b28c9097aee76933e2fb8b700ebdc001a61a`. Signed release build, package audit, Worker checks, all 248 Worker tests and standalone Kotlin image-link tests passed. Emulator tests did not reach the app because API 28 hit an ADB install timeout and API 35 hit a broken emulator connection; the older parity workflow still stops at its pre-existing provider-configuration assertion. A real signed-in phone generation remains unverified.

- [ ] Cross-app AI outage: access `Bqsqwadtechnologies/Bq-sqwad-AI-app-` through GitHub, reproduce Android and website failures across Main Chat models, Live Voice/Camera and shared features; fix verified root causes without changing payment/product IDs or triggering deployment.
- [ ] Chat waiting indicator: keep the original BQ Sqwad AI artwork unchanged, render it compactly on the AI side before each reply on Android and website, and verify the loading state.

- [ ] BQ Sqwad AI 60-second commercial: use the four unchanged Android screenshots, exact brand spelling, generated-scene references, plan, scene stills, clips and final checks; resume at reference-pack creation after the earlier credit block.

- [x] Android Worker credit-metadata repair: centralized masked Firestore commit writes with four regression tests on `fix/firestore-commit-update-masks` (`ec4ed0376d8c91bd230e46e373751ba0bbc775c6`); restored and verified all 17 missing daily-credit dates, final audit clean. Main unchanged; no Worker deploy, Actions run or Android changes.
- [ ] Merge/deploy Worker metadata fix: awaiting explicit owner approval because pushing `cloudflare-worker/**` to main automatically runs Actions and deploys production; live Worker remains vulnerable until then.

- [ ] Owner production repair (website only): unified authorized support console, scoped roles/actions and audit, authenticated issue intake, safe catalog/payment diagnostics, regression tests; no publish, workflows, payment changes or production migration.

- [x] Main chat blocker: production logs confirmed Firestore rejected unsupported create writes before inference; corrected REST resource names and exclusive update/exists:false creates. Four new contract/concurrency tests; all 75 website tests pass, automatic build OK, guest composer/sign-in prompt retains draft without runtime errors. Credits pricing binding restored; no deployment or Paystack changes.
- [ ] Main chat signed-in reply verification: blocked by unavailable Firebase browser session; the published site still uses its previous version because no deployment was requested. Separate audit follow-up: stream-failure reservation cleanup, awaited settlement and first-profile initialization race remain unverified.

- [x] Restore failed website build: fix Studio storage URL regex and Settings response-style typing; automatic build OK and 32 relevant regression tests passed. No deployment or payment changes.

- [ ] Current audit: known website revisions included; 71 website tests pass and automatic preview build OK; branding reset/metadata/migration opt-in verified with mocks. Blocked: exact GitHub repository/branch/latest intended SHA needs Project Settings evidence; deployed allowlist/claims/rules and authenticated Worker runtime remain unverified. Admin authorization mismatch and owner-verification/MFA exceptions require a focused security follow-up; no deployment or production migration performed.

- [x] Current continuation: fix credit-helper type errors and add native File Box/request-id regression tests; automatic preview build OK. Worker runtime, signed-in shared-balance and payment flows remain unverified; no deployment, workflows, Paystack changes or live balance migration.

- [ ] Urgent website billing/consent: atomic shared chat settlement, remove active trial and duplicate free-request allowances, persist/reconcile consent, focused tests and verify available Worker integration; preserve Paystack/workflows.

- [ ] Latest provider pricing: $0.1199 canonical conversion, exact per-token defaults, admin controls, proportional voice/camera/transcription, separate tokens, atomic usage settlement, regression checks; Paystack unchanged.

- [x] Uploaded pricing: centrally saved 600% markup, 0% extra fee, $0.07999/credit; Tavily 1.7/5, 12 calculation tests and billing-path audit
- [ ] Provider-cost rollout: no tokenPricingRules exist in live Firebase; model-specific costs need configuration before real charge verification. Voice/transcription and legacy media paths still require usage settlement integration; do not claim full coverage.
- [ ] Connect Cloudflare API after the latest workspace move — connection card declined; awaits user approval, do not reopen unless requested

- [x] Remove unwanted Business reply defaults, preserving explicit owner choices — neutral shared reply instruction and blank new-assistant persona; existing saved settings untouched
- [x] Complete this continuation: correct multi-step/cached chat billing, clarify active admin price controls, preserve drafts after failed saves, validate active provider rates, and run 24 regression checks
- [ ] Authenticated live charge and Business reply verification — needs a Firebase-signed-in test account and configured model-specific provider rates; public Business/Guide/Admin access checks passed, not a paid-flow verification
- [x] Add private configurable provider-cost markup and image usage settlement
- [x] Apply plan-included feature exemptions to chat/images/search and retain separate search pricing
- [ ] Extend measured provider-cost billing to remaining AI/media paths (requires provider-specific usage rates)

- [x] Sign-in required before AI replies (chat + companion chats)
- [x] Admin dashboard password (server-enforced) + settings card
- [x] Studio: one-click Start service, pre-stream check, analytics screen, caption billing
- [x] Business owner AI Studio (design, training, versions, reset, settings-leak guard)
- [x] Fix: signed-out main chat shows sign-in prompt
- [ ] Admin Test Center (pass/fail)
- [ ] One admin table for all feature and add-on prices
- [ ] Marketing design polish
- [ ] Final report

- [ ] Marketing: free visitor growth plan (research + ranked actions)
- [ ] Business workspace: phone-friendly layout + owner (super admin) assigns team roles e.g. customer care
- [ ] Uploaded studio spec (AI Director, Layout Studio, lyrics) — awaiting user priority

- [x] Sticky header brand mark removed on every page; `LogoMark` now renders at the requested pixel size instead of 384px, so footer/auth/chat/about marks are compact
- [x] Failed build cleared: chat history restore ref, learning plan feature names, signup welcome-credit read, TruthGuard plan id comparisons; automatic build OK
- [x] Blank `/chat` fixed: the learning guard's request helpers no longer pull a server-only import into the browser bundle; chat page renders with zero console errors
- [x] Top bar links sit on one row with a More menu for the remaining sections; phone menu still lists all 13 sections, no horizontal overflow

- [x] Create storage-bucket-1 through storage-bucket-10
- [x] Clear carried-over preview type errors in team, business, and admin pages; four team regression tests passed and automatic build OK.
