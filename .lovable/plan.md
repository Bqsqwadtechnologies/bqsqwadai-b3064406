# Plan: Enterprise Admin Security & Zero-Trust Upgrade

Implement a Zero-Trust security architecture for the BQ Sqwad AI Admin Control Center. This upgrade focuses on server-side authoritative gates, WebAuthn/Passkey support, Step-Up authentication for sensitive operations, and session protection.

## Core Infrastructure

### 1. Unified Access Control (`src/lib/admin-access.server.ts`)
- Refactor `requirePermission` to consistently enforce:
    - Re-validation of the admin role from Firestore on every request.
    - Session age checks against configured limits (default 120 mins).
    - MFA enforcement for all non-platform-owner admins.
    - IP allow-listing for Super Admin roles.
    - Automated logging to the immutable `adminAudit` collection.
- Implement `requireStepUp` for sensitive actions (price changes, role management, user deletion).

### 2. Admin Roles & Permissions (`src/lib/admin-roles.ts`)
- Audit and refine the granular permission catalog.
- Define a list of `STEP_UP_ACTIONS` that require fresh authentication (biometric or TOTP) within the last 5 minutes.

## Authentication Layers

### 3. WebAuthn / Passkey Support
- Create `src/lib/webauthn.server.ts` to handle challenge generation and credential verification (server-side).
- Implement `registerPasskey` and `verifyPasskey` server functions.
- Storage: `adminPasskeys/{uid}` collection mapping WebAuthn credentials to administrators.

### 4. Admin Login & Sessions
- Implement `/admin/login` with support for:
    - Primary authentication (Firebase ID Token).
    - Secondary authentication (WebAuthn/Passkey or TOTP).
- Implement `adminSessions` collection to track active admin sessions (ID, device, IP, last active, last step-up).
- Build `terminateSession` and `terminateAllOtherSessions` functionality.

## Feature Hardening

### 5. Sensitive Operation Guards
- **Pricing & Credits**: Wrap `updateGenerationPricing`, `savePricingConfig`, and `adminAdjustCredits` with `requireStepUp`.
- **User Management**: Wrap `adminUpdateUser` (suspend/delete) with `requireStepUp`.
- **Role Management**: Wrap `adminGrantRole` and `adminRevokeRole` with `requireStepUp`.

### 6. Admin Invitations
- Implement a secure invitation flow (`adminInvitations` collection):
    - Super Admin creates an invitation (email + role).
    - Generate a cryptographically random, single-use, 24h-expiry token.
    - Enforce mandatory MFA enrollment during the first sign-in via invitation.

## Monitoring & Audit

### 7. Security Center Updates
- Connect "Live Revenue" and "Real-time Metrics" to authoritative backend queries (skipping caches).
- Wire all remaining "fake" or "placeholder" buttons in the current dashboard to real server operations.
- Ensure the audit log displays "Before/After" diffs for configuration changes.

## Verification
- Automated build check to ensure SSR compatibility.
- Audit check: Verify that no admin mutation occurs without a corresponding `requirePermission` call.
- Manual verification of the "Four-Eyes" approval flow for account deletion.

## Technical Details
- Using `jose` for token inspection and custom session logic.
- Firestore as the primary source of truth for roles and audit trails.
- No client-side storage of sensitive credentials or admin flags.
