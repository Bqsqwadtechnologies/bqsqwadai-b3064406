# Security Hardening & Admin Scroll Fix Plan

Ensure the application follows the principle of "Never trust the browser" by enforcing all security, credit, and administrative rules server-side. Additionally, fix a UI bug where the Admin Dashboard fails to scroll correctly.

## Proposed Changes

### 1. Security & Credit Enforcement (Server-Side)
- **Unified Credit Validation**: Create a `verifyCredits` helper in `src/lib/credits.server.ts` that acts as a central guard for every AI generation or expensive operation. This will verify the user's authoritative balance from the database and atomically reserve/deduct credits.
- **API Hardening**: 
    - Audit and update `src/routes/api/chat.ts`, `src/lib/studio.server.ts`, and other generation endpoints to ensure they use the `verifyCredits` guard.
    - Ensure every protected endpoint verifies the Firebase UID and permissions server-side using `requireUid` or `resolveAdmin`.
- **Admin Access Protection**: Strengthen the `resolveAdmin` and `requirePermission` logic in `src/lib/admin-access.server.ts` to ensure admin status is never derived from client-side state.

### 2. Admin Dashboard Scroll Fix
- **Root Cause Analysis**: The `Layout` component in `src/components/Layout.tsx` uses `h-dvh` and `overflow-hidden` for the `bare` mode (which Admin uses), effectively locking the viewport.
- **Fix**: Update `src/components/Layout.tsx` to allow vertical scrolling in `bare` mode while maintaining the flex structure. Ensure `src/routes/admin.tsx` and its panels don't have conflicting `fixed` or `overflow-hidden` styles that break scrolling.

### 3. Rate Limiting & Input Validation
- **Global Rate Limits**: Apply `enforceRateLimit` from `src/lib/guard.server.ts` to all high-cost endpoints (Video, Image, Audio generation).
- **Zod Validation**: Ensure all server functions and API handlers use strict Zod schema validation for incoming data.

### 4. Security Logging & Auditing
- **Enhanced Audit Trail**: Expand the `logAudit` function to capture more security-relevant events like repeated authorization failures or suspicious credit patterns.

## Technical Details

- **Atomic Credit Updates**: Use Firestore transactions in `src/lib/credits.server.ts` for credit deductions to prevent race conditions (double-spending).
- **CSS Layout Adjustments**:
  - Remove `overflow-hidden` from the layout wrapper in `bare` mode if it's meant to be scrollable.
  - Ensure nested containers in the admin dashboard use `h-auto` or `min-h-full` instead of fixed `h-screen`.

## Verification Plan

### Security Tests
- [ ] Attempt to call AI generation endpoints without an `idToken`.
- [ ] Attempt to call credit-consuming endpoints with a modified `credits` value in the request body (verify it's ignored).
- [ ] Attempt to access another user's conversation by changing `chatId` in a request.
- [ ] Verify that a non-admin account is rejected when calling any `createServerFn` under `admin.functions.ts`.

### UI Tests
- [ ] Log into the Admin Dashboard on mobile and desktop.
- [ ] Verify that every section is reachable via vertical scrolling.
- [ ] Verify that the three-dot menu and other popups don't permanently lock the page scroll.
