# RBAC Centralization & Super Admin Authorization Fix

This plan centralizes and hardens the administrative authorization system to ensure the `SUPER_ADMIN` role is recognized consistently across all platform layers. It resolves the "Admin role is not permitted" errors for the designated account while strengthening session security and audit integrity.

## User-facing changes
- **Uninterrupted Admin Control**: The designated Super Admin (owner) will no longer face session timeouts or permission blocks.
- **Improved Security Feedback**: The Admin App Settings now clearly indicates when changes are unsaved or when biometric verification is required.
- **Consistent Branding Management**: Updates to visual identity (logo/branding) are now correctly authorized and tracked.

## Technical details
- **Identity Upgrade**: Standardize `VerifiedUser` to propagate `isSuperAdmin` directly from the core token verification.
- **Authorization Centralization**: Refactor `requirePermission` in `admin-access.server.ts` to implement an explicit `super_admin` bypass for idle timeouts and permission checks.
- **RBAC Refinement**: Map legacy `credits.*` permissions to modern `billing.*` permissions across all server functions.
- **Audit Hardening**: Ensure all sensitive configuration changes (branding, pricing, security) are correctly audited with before/after state capture.
- **Frontend Alignment**: Update `AuthContext` and `AppMenu` to use the unified role hierarchy for consistent UI rendering.

## Implementation Steps
1. **Harden Identity Resolution**: Ensure `isSuperAdmin` is set in `firebase-admin.server.ts` based on authoritative email.
2. **Implement Authorization Bypass**: Modify `admin-access.server.ts` to permit `super_admin` actions regardless of granular permission lists or idle timers.
3. **Refactor Permission Checks**: Update `admin.functions.ts` and `admin-credits.functions.ts` to use the centralized `requirePermission` logic with corrected permission keys.
4. **Harden Config Updates**: Update `updateAppConfig` and `updateGenerationPricing` to enforce role-based access and detailed auditing.
5. **UI Synchronization**: Update the auth provider and navigation menus to respect the `super_admin` role.
