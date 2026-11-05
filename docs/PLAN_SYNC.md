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

## Writers now connected

The canonical `entitlements/{uid}/plans/{planId}` projection is now written/read by:

1. Recurring Paystack subscription verification and renewal.
2. Legacy premium checkout fulfilment, direct Business checkout, specialist-product purchases, renewals and failed-payment/cancellation revocation.
3. Verified Google Play subscription purchases and RTDN refreshes in the Worker.
4. Existing admin plan grants and Contact Sales custom-plan grants.

Provider billing SKUs remain in their billing records. The canonical entitlement projection uses matching native catalog plan IDs and module names for Business, Learning, Companion, TruthGuard and Life Mathis, so the website and Android workspace gates resolve the same purchase. Existing product/base-plan IDs are unchanged.

The Android Worker `GET /entitlements` route now includes canonical subcollection rows and exposes their module, source, features and expiry fields. Android refreshes the shared website entitlement endpoint again before presenting a plan-required catalog action.

## Plan-covered usage

`includedFeatures` on an active plan must skip credit deduction (website usage policy + Worker). UI should show "Included in your plan" when applicable. Full path verification requires a signed-in Firebase session and configured provider rates.

## Runtime verification still required

- Deploy the website and Worker changes, then verify a real Paystack website purchase appears in Android.
- Verify a real Google Play purchase appears on the website under the same Firebase account.
- Install the updated signed Android build and confirm a subscribed workspace opens directly after tapping it.
- Confirm expired/cancelled plans stop granting access after their verified expiry/status update.

No real payment was made or entitlement manually granted as part of this source change.
