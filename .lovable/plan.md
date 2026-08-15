---
name: Professional Admin Control Center
description: Implementation plan for a real-time, authoritative admin system with Four-Eyes security and dynamic pricing.
type: feature
---

# Professional Admin Control Center Implementation Plan

Transition the current admin infrastructure to a fully integrated, live backend management system for BQ Sqwad AI.

## Objectives
- **Authoritative Data**: Remove hardcoded configurations; everything flows from Firestore.
- **Enhanced Security**: Implement the Four-Eyes principle (dual approval) for high-impact actions.
- **Unified Controls**: Centralize management for pricing, users, and AI routing.

## Technical Details

### 1. Dynamic Pricing Migration
- **Firestore Source**: Use `config/pricing` as the single source of truth.
- **Paystack Sync**: Update `src/lib/paystack-plans.ts` to fetch and cache plans from Firestore instead of using static constants.
- **Runtime Refresh**: Ensure price changes in the admin UI are reflected across the platform within 5 seconds via existing TTL logic.

### 2. Four-Eyes Approval System
- **Collection**: `adminApprovals/` in Firestore.
- **Sensitive Actions**: Wire `requirePermission` in `src/lib/admin-access.server.ts` to block sensitive operations (e.g., `access.revoke`, `account.delete`) until a second admin approves.
- **Request Lifecycle**: `requested` -> `decided` (approved/rejected).

### 3. Admin UI Integration
- **Dashboard**: Populate `AdminOverview.tsx` with live metrics from `getAdminOverview`.
- **Price Management**: Connect `AdminGenerationPricing.tsx` to `updateConfiguration` for real-time updates.
- **Role Control**: Wire `AdminRoles.tsx` to the new approval workflow.

### 4. Safety & Audit
- **Immutable Logs**: Ensure every admin action writes to `auditLogs/` with actor IP and metadata.
- **MFA Enforcement**: Enforce multi-factor authentication for all non-owner admin accounts.

## Implementation Steps
1. Refactor `src/lib/paystack-plans.ts` for dynamic loading.
2. Implement the dual-approval logic in `src/lib/admin-access.server.ts`.
3. Connect remaining "fake" UI buttons to their respective server functions.
4. Verify the end-to-end flow for a sensitive action requiring approval.
