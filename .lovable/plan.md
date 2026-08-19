# Admin Upgrade Plan

## 1. UI Refinements
- **Logo Size**: Increase the BQ Sqwad AI logo size in `src/components/Logo.tsx` by updating the CSS classes in the `sizes` constant for better visibility.
- **Admin Dashboard Structure**: Update `src/routes/admin.tsx` to include new categories: "Branding", "App Config", and "Audit Logs".

## 2. Centralized App Configuration
- **Backend**: Update `src/lib/system-config.server.ts` to manage a new `config/appConfig` document (app name, description, logo URL, global feature toggles).
- **Frontend**: Create `src/components/admin/AdminAppConfig.tsx` to allow admins to edit these settings.
- **Integration**: Update `src/lib/config.functions.ts` to expose these settings to the frontend.

## 3. Real Admin Functionality
- **User Management**: Connect suspension/reactivation buttons in `src/components/admin/AdminOverview.tsx` to real backend actions in `src/lib/admin.functions.ts` and ensure status is checked in the auth/gateway flow.
- **Credit Management**: Harden `src/lib/credit-ledger.server.ts` to enforce mandatory reasons and idempotency for all grants.
- **Price Management**: Connect the subscription plan editors in `src/components/admin/AdminCredits.tsx` to the backend.

## 4. Admin Assistant & Audit Logs
- **Audit Log UI**: Create `src/components/admin/AdminAuditLog.tsx` to display entries from `adminAudit` and `auditLogs`.
- **Admin Assistant**: Create `src/components/admin/AdminAssistant.tsx` using a controlled tool-calling system for natural language app management.

## 5. Security & Verification
- **Backend Enforcement**: Ensure every admin server function in `src/lib/admin.functions.ts` and `src/lib/admin-credits.functions.ts` calls `requirePermission` with the appropriate scope.
- **Lockdown & Maintenance**: Verify `system.lockdown` and `system.maintenance` modes are correctly enforced in the API and UI.

## 6. Testing
- End-to-end verification of logo changes, pricing updates, user suspension, and credit grants to ensure they persist and reflect in the app.
