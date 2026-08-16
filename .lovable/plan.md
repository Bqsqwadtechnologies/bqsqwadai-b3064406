# BQ Sqwad AI Production Stabilization Plan

Complete audit and hardening of core platform services: Live Assistant, HeyGen Video transition, and Referral/Payment idempotency.

## 1. Live Assistant Architecture Fix
The `LiveProvider` currently attempts to access auth and credit contexts before they are ready, causing a blank screen/crash on page load.
- Harden `src/lib/live/live-context.tsx` with defensive guards and `useHydrated` logic.
- Ensure the provider remains silent and non-breaking if dependencies are missing.
- Placement remains in `__root.tsx` but inside a strict initialization gate.

## 2. Video System: Strict HeyGen Migration
Google Veo and Kling are being retired as primary generators. HeyGen is now the official provider.
- **Remove Obsolete Code**: Delete `src/lib/veo.server.ts` and `src/lib/gateway-video.server.ts`.
- **Refactor Studio**: Update `src/lib/studio-actions.server.ts` and `src/lib/video-edit.server.ts` to route all video generation and editing through `src/lib/heygen-actions.server.ts`.
- **Update Registry**: Modify `src/lib/video-provider.server.ts` to strictly return HeyGen as the active provider and remove Kling/Veo fallback logic.
- **Credit Safety**: Ensure all failed HeyGen jobs trigger automatic refunds via `settleHeygenJob`.

## 3. Referral & Payment Hardening
Current bug: Renewal payments duplicate referral counts and rewards.
- **Idempotency**: Add an explicit check in `recordSubscribedReferral` within `src/lib/referral-program.server.ts`.
- **Uniqueness**: Ensure `subscribedReferrals` only increments once per referred user, even across multiple payments, by checking for existing `referral-subscription` events for that specific invitee.
- **Webhook Integrity**: Confirm `paystack-webhook.ts` uses HMAC verification and direct provider verification (already present, will be verified).

## 4. Admin Dashboard Audit
Replace remaining stub data in the Control Center with real Firestore queries.
- **Overview**: Implement real user counts, revenue totals, and activity logs in `src/lib/admin.functions.ts`.
- **Security**: Ensure `requirePermission` in `src/lib/admin-access.server.ts` is called for every admin action.

## 5. Verification
- Run production build and typecheck.
- Verify public routes load without authentication.
- Verify Live Assistant does not crash the homepage.
- Test HeyGen video start/poll flow.
- Test referral idempotency with a simulated renewal.

### Technical Details
- HeyGen integration uses `v3/videos` and `v3/video-agents`.
- Credit ledger remains the immutable source of truth for all billing events.
- Audit logs are mandatory for every admin price change.
