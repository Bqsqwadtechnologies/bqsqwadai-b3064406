# Cross-platform sync contract (BQ Sqwad AI)

**Authority:** one Firebase project. Website and Android share users, credits, plans, catalog.

## Entitlements
- Path: `entitlements/{uid}/plans/{planId}` (+ legacy root `entitlements/{uid}`)
- API: `GET /api/native/entitlements` (Bearer Firebase ID token)
- Writers: `grantEntitlement` / `revokeEntitlement` only (`entitlements.server.ts`)
- States: `active` | `trialing` | `grace` | `expired` | `cancelled`
- Modules: `business`, `enterprise`, `learning`, `companion`, `organization`, `credits`, …

## Models
- Catalog: admin `aiModelCatalog` → public `GET /api/public/models`
- User-facing keys: `bq-7-star` (default), `bq-codron` (purchased credits)
- Clients send `modelKey`; Worker/website map to provider models server-side

## Onboarding
- `users/{uid}/profile/onboarding`
- API: `GET/POST /api/native/onboarding`
- Mirrored into pinned `aiMemories`

## Business AI
- Agents: `businessWorkspaces/{id}/agents/*`
- Verifications: single-use signed links; no OTP/BVN/NIN in chat
- Audit: `businessWorkspaces/{id}/audit/*`
- Entitlement features: `business.customer_care_agents`, `business.integrations`, `business.verification`, `enterprise.approvals`, `enterprise.audit`

## Credits
- `users/{uid}` credit fields remain authoritative for balance
- Plan-covered usage must not double-charge when entitlement covers the feature

## Clients
- Android: `EntitlementsClient`, `OnboardingApiClient`, `ChatApiClient.getPublicModels`, `modelKey` on send
- Website: `/api/native/*`, ChatWindow `modelKey` + `ChatComposerExtras`
