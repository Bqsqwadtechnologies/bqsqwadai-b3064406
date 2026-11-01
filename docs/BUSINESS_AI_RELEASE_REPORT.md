# BUSINESS_AI_RELEASE_REPORT

**Product:** BQ Sqwad AI  
**Branch:** main  
**Date:** 2026-11-01

## Scope (Prompt I Part 2)

Customer-care agents for Business / Enterprise: builder, integrations, actions, playbooks, secure verification handoff, account-opening template, billing caps, dashboard, documentation, safeguards.

## Files changed this pass

- Plan/entitlement foundation only (see `docs/PLAN_SYNC.md`) — required gate for Business features:
  - `src/lib/entitlements.server.ts`
  - `src/routes/api/native/entitlements.ts`
  - `src/routes/api/native/me.ts` (`plans` summary)
- Entitlement feature keys to enforce server-side (not yet gated in business routes):
  - `business.customer_care_agents`
  - `business.integrations`
  - `business.verification`
  - `enterprise.approvals`
  - `enterprise.audit`

## Checks passed

- Documented plan catalog blurbs:
  - **Business:** AI customer-care agents that verify customers securely and work with your own systems.
  - **Enterprise:** Unlimited agents, advanced approvals, audit trail and dedicated support.
  - **Contact Sales:** Custom deployment, integrations and pricing, set up by our team.

## Not implemented yet (must not claim done)

- Agent builder UI / Firestore collections for agents, playbooks, integrations
- Encrypted credential store + SSRF-safe outbound calls
- Action registry + risk policy + human approval
- Verification JWT links + hosted `/verify/{token}` page
- Sandbox end-to-end playbooks (DOB change, BVN, open account)
- In-app Business workspace mirror
- `/docs/business-ai/integration` guide pages
- Automated safeguard tests

## Unverified

All runtime Business AI flows until the above exists and tests are green on a signed-in Business plan account.
