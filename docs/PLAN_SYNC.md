# PLAN_SYNC — website ↔ app entitlements (Prompt I)

**Product:** BQ Sqwad AI  
**Branch:** main only  
**Date:** 2026-11-01

## Problem

- `GET /api/native/me` previously returned profile + credits only — no plan/entitlement list.
- The Android app expects `items[]` with `planId` + `module` (WorkspaceAccessGate).
- The Worker historically read a single `entitlements/{uid}` document (`planId`, `state`/`status`, `expiresAt`), which cannot represent multiple concurrent plans (Business + Learning + Companion + Organization, admin grants).

## Canonical model

```
entitlements/{uid}                       { updatedAt, planId?, module?, state?, … legacy primary }
entitlements/{uid}/plans/{planId}        { planId, module, state, source, startsAt, expiresAt, includedFeatures[], seats?, orgId? }
```

- Writers: `grantEntitlement` / `revokeEntitlement` in `src/lib/entitlements.server.ts` (transactional intent: plan doc + legacy root).
- Readers: `listEntitlements(uid)` → active items only.
- Legacy root remains readable for old Worker paths; derived from highest active plan.

## API

| Endpoint | Purpose |
|---|---|
| `GET /api/native/entitlements` | `{ items: [...], adminPlanTest, updatedAt }` |
| `GET /api/native/me` | Adds `plans` summary + `adminPlanTest` |

## Writers to wire (follow-up)

Trace and route through `grantEntitlement`:

1. Paystack payment verification / `billing.server.ts`
2. Admin plan grants / `adminPlanTest/{uid}`
3. Organization plan assignment
4. Contact Sales custom plans
5. Google Play (Worker) — keep product IDs unchanged; write same subcollection when verifying

## Plan-covered usage

`includedFeatures` on an active plan must skip credit deduction (website usage policy + Worker). UI should show "Included in your plan" when applicable. Full path verification requires a signed-in Firebase session and configured provider rates.

## Unverified

- Live grant on website → appears in app within seconds (needs deployed website + device)
- Paystack / Play purchase writers not yet all routed through `grantEntitlement`
- Worker `/entitlements` mirror route not added in this pass (app can use website base URL)
