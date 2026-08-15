# Plan - Ultimate Professional Admin Control Center

Upgrade the existing BQ Sqwad AI Admin Control Center to a production-grade SaaS-style management suite with full backend integration, live data metrics, authoritative pricing management, and hardened security controls.

## User Review Required

> [!IMPORTANT]
> - All administrative actions (credits, price changes, role updates) will be performed via server-side functions and verified against the caller's permissions.
> - Historical transaction data and credit ledger remain immutable; adjustments create new offsetting entries.
> - Paystack integration requires `PAYSTACK_SECRET_KEY` in the environment.

## Proposed Changes

### 1. Centralized Admin Orchestration
- Enhance `src/routes/admin.tsx` to serve as the unified SaaS-style shell.
- Implement a global "Live Dashboard" with real-time metrics (Total/Active users, AI requests, revenue, health).
- Add a "Refresh All" capability that triggers re-fetching for all active monitoring data.

### 2. Live Price & Product Management
- Build `AdminProductManager.tsx` and `AdminPricingManager.tsx`.
- Connect to `config/pricing` (Firestore) to manage credit packages and subscriptions live.
- Implement authoritative price retrieval on the server to prevent client-side price manipulation.
- Track price change history in a dedicated audit log.

### 3. Comprehensive Credit & Subscription Suite
- Upgrade `AdminCreditControl.tsx` to handle user balance lookups by email/ID.
- Connect Subscription Management to Paystack's real status via backend verified webhooks.
- Implement "Audit Explorer" for credits: view immutable ledger entries for any user.

### 4. AI Service & Provider Control
- Refactor `AdminAiProviders.tsx` to allow enabling/disabling models and providers live.
- Connect "Test Connection" to actual health-check handlers for Gemini, OpenAI, etc.
- Implement model-specific credit multipliers in the UI that sync to `src/lib/ai-models.server.ts`.

### 5. Advanced User & Role Management
- Professionalize the User Management table with search, filtering, and pagination.
- Implement Role-Based Access Control (RBAC) in `src/lib/admin-access.server.ts` with real enforcement.
- Add "Maintenance Mode" toggle that affects all non-admin routes.

### 6. Audit & System Health
- Create `AdminSystemHealth.tsx` showing the actual status of Storage, Database, Auth, and APIs.
- Enhance `AdminAudit.tsx` to show all sensitive actions with "Before/After" diffs.

## Technical Details

- **Backend**: TanStack Start `createServerFn` for all admin actions.
- **Database**: Firestore REST via `firebase-admin.server.ts` for all configuration and audit logs.
- **Security**: Mandatory MFA check for non-owner admins (if configured).
- **Billing**: Integration with `src/lib/paystack.server.ts` for transaction verification and refunds.
- **Performance**: Pagination for large user/audit datasets; code-splitting for all admin panels.
