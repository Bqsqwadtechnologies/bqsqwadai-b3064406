# COMPLETION_AUDIT — Prompts G, H, I vs main (updated 2026-11-01)

**Repos:** `Bqsqwadtechnologies/Bq-sqwad-AI-app-` + `Bqsqwadtechnologies/bqsqwadai-b3064406`  
**Branch:** main only  
**Admin dashboard:** website only (not mirrored into the Android app product surface for end users).

## Done / advanced this continuation

### Website
- Entitlements: `entitlements.server.ts`, `GET /api/native/entitlements`, `me.plans`
- Onboarding: `onboarding.server.ts`, `GET/POST /api/native/onboarding` (persist + memory mirror)
- Composer helpers: `ChatComposerExtras.tsx` (ModelSelector + Plus)
- Business plan cards: `BusinessPlanCards.tsx` (Business / Enterprise / Contact Sales copy)
- Catalog, public models, theme default White (System), secret-chat crypto foundations (prior)

### Android app
- `EntitlementsClient` → website `/api/native/entitlements` and `/api/native/me`
- `WorkspaceAccessGate` accepts `trialing`; reads `adminPlanTest`
- `ModelSelector` bottom sheet + public catalog
- `PlusAttachmentButton` sheet (Camera, Photos, Files, Connectors, Create image/file)
- `OnboardingSurveyScreen` full multi-step flow
- `BusinessPlanCards` matching website plan blurbs
- `BqConversationNotification` MessagingStyle + Person logo path
- ChatApiClient already sends `modelKey`; getPublicModels hits website

## Still partial / needs integration into mega UI files

| Item | Note |
|---|---|
| ChatWindow.tsx / BQSqwadApp.kt | Import `ChatComposerExtras` / `ModelSelector` / `PlusAttachmentButton` into the live composer layout (files are very large; components are ready) |
| Onboarding launch gate | Call `/api/native/onboarding` after sign-in and show survey when `needsOnboarding` |
| grantEntitlement on Paystack/Play writers | Route payment success through server grant |
| Secret chat folder UI | Crypto done; folder/biometric screens still to mount |
| Full Business AI agents platform | Plan cards + entitlement gates only; agent builder/integrations not full product yet |
| `npm test` / `./gradlew test` | Not executed in this agent environment |

## Synchronization contract

Same Firebase project. Plans via `entitlements/{uid}/plans/*`. Models via `aiModelCatalog` + `/api/public/models`. Onboarding via `users/{uid}/profile/onboarding`. App reads website native APIs with Bearer ID token.
