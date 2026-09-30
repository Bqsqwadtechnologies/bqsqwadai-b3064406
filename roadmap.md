# BQ Sqwad AI — Android app work (phased)

Website is the source of truth for plans, prices, credits and entitlements.
Live plan data already reaches the app through `/api/native/pricing`, `/api/native/billing`,
`/api/native/payments`. Nothing pricing-related may be hardcoded in the app.

## Phase 0 — Audit — DONE (report sent, awaiting answers)

## Feature audit table

| Area | Status | Note |
| --- | --- | --- |
| Brand spelling ("BQ Sqwad AI") | EXISTS | No wrong spelling found anywhere in `android/app/src/main`. |
| Shared logo composable | PARTIAL | `BqSqwadAppIcon` loads the launcher icon via PackageManager, fixed 170dp, not reused on most screens. The JPG named in the brief does not exist in the repo. |
| Design system (tokens, Bq* components) | PARTIAL | `Theme.kt` = colours only (49 lines). No typography/shape/spacing scale, no shared components, no follow-system choice, no standard loading/empty/error/offline states. |
| Navigation + routes | EXISTS | AUTH, HOME, CHAT, HISTORY, VOICE, CAMERA, SETTINGS, BILLING, LEGAL, ADMIN, COMPANION, SPECIALIZED, BUSINESS, BUSINESS_WORKSPACE, BUSINESS_ADVANCED all wired with back navigation. No drawer. |
| Navigation drawer | MISSING | |
| Splash screen | MISSING | |
| Auth (email + Google, Firebase) | EXISTS | `AuthScreen.kt` (793 lines). Needs restyle to sketch + "continue the pending action" behaviour verified. |
| Open-app-without-sign-in | PARTIAL | Needs verification that chat opens first and sign-in is action-triggered. |
| Consent (required + optional training) | PARTIAL | `/api/native/consent` exists; native consent screen and versioning to verify. |
| Forgot password / verify email | PARTIAL | To verify in AuthScreen. |
| Chat send / stream / history | EXISTS | `ChatScreen.kt`, `ChatViewModel.kt`, failed-message retry already added. |
| Response actions (copy, read aloud, thumbs, regenerate, versions, share, more) | MISSING | None of the per-message action row exists. |
| Prompt library | MISSING | |
| Memory screen | MISSING | |
| Attachments in chat | PARTIAL | To verify. |
| Settings | PARTIAL | `SettingsScreen.kt` is 192 lines — far short of the grouped sections in the brief. |
| Notifications list | MISSING | FCM exists on the backend; no in-app list. |
| Plugins & connections screen | MISSING | |
| Live voice | EXISTS | `VoiceService`, `RealtimeVoiceEngine`, barge-in, TTS queue. |
| Live camera | EXISTS | `LiveCameraController/Service/Vision`, `CameraScreen`. |
| History extras (search, rename, pin, archive, export) | PARTIAL | List/open/delete exist; extras missing. |
| Business workspace | PARTIAL | `BusinessScreen.kt` (1028 lines) wired to real backend: assistants, knowledge, conversations, reply, test. |
| Channels | PARTIAL | Only Telegram connects natively. Every other channel says "Set this channel up on bqsqwadai.com". |
| WhatsApp / Messenger / Instagram / TikTok / X / YouTube / widget / email / SMS | MISSING | No provider credentials found; cannot be built for real yet. |
| Unified inbox | PARTIAL | Conversations + reply exist; no filters, assign, tags, snooze, notes, per-conversation AI pause. |
| Leads / CRM | MISSING (native) | Backend has customers/leads. |
| Knowledge base screen | PARTIAL | Add/remove exists; no indexing status, re-index, website import, coverage gaps. |
| Automations & handoff rules | MISSING (native) | Backend has workflows. |
| Catalog / orders | PARTIAL | `BusinessCatalogScreen.kt` (159 lines). |
| Team & roles | MISSING (native) | |
| Business analytics | MISSING (native) | Backend has analytics. |
| Broadcasts / templates / content posting | MISSING | |
| Paystack payments | EXISTS | `PaystackService`, `PaymentRepository` (1033 lines). |
| Google Play Billing | MISSING | Library not in `app/build.gradle`. No backend purchase-verification endpoint. |
| Payment provider switch (play/paystack) | MISSING | |
| Payment history / restore / manage subscription | PARTIAL | |
| Specialized modes | EXISTS | `SpecializedFeatureScreen`, `CompanionScreen`. Need shared mode layout + per-mode settings. |
| Admin in app | PARTIAL | `AdminControlScreen.kt` (300 lines). No feedback, channels, flags, logs sections. |
| Legal links | PARTIAL | `LegalScreen.kt` (85 lines); website pages exist at /terms, /privacy-policy, /refund-policy. |
| TODO/FIXME/fake code | CLEAN | Only Compose `placeholder =` hints, which are real UI. |

## Blocked on the user
- Logo: `drawable-nodpi/bq_sqwad_ai_main_app_logo.jpg` does not exist. Needs uploading.
- Play Billing: product-ID mapping must be confirmed before finalising; Play Console + service account setup needed.
- Channels: no WhatsApp/Meta/TikTok/X developer credentials in the project.

## Remaining phases
2 design system · 3 navigation/drawer · 4 auth polish · 5 consent/privacy ·
6 chat response actions · 7 settings · 8-11 business (channels, inbox, leads,
knowledge, automations, analytics) · 12 plans + Play Billing · 13 modes ·
14 voice/camera/history/memory · 15 admin.

## Current round (website)
- [x] Studio pay-as-you-go: Billing tab, balance/history, Deposit dialog (Paystack), admin prices/Test Mode/overrides/plan on-off
- [ ] End-to-end tests with test account — waiting on user's test login
- [ ] TikTok in Studio Channels (connect, schedule, live, end, status; "pending approval" state per declined scope)
- [ ] Business AI advanced assistant tiers (profiles, avatars, shared knowledge, guided steps, test-before-deploy)
- [ ] Server-side verification codes (SMS/email, warning text, rate-limit/expiry, admin log + session revoke), admin-activated per plan
- [ ] Email sending from support.bqsqwadai.com (sender domain setup)
