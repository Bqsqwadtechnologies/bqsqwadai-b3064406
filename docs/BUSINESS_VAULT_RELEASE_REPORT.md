# BUSINESS_VAULT_RELEASE_REPORT

## Website modules on main
- `src/lib/business-vault.server.ts`: ingress gate, redaction, storage meter calculations, two-person export request/approval helpers.
- `src/lib/composio-tools.server.ts`: plan catalog normalization and connection persistence helpers.
- `BusinessToolStudio`, `BusinessPlaybookConsole`, `BusinessExpiryBanner`, `BusinessStorageMeter`, and `PlanToolsConnect` UI components exist. Studio connect actions hand off to Settings > Connectors for the current authenticated Composio OAuth flow; the broad catalog is not yet fully mapped to every supported connector or per-plan state.
- `/business/studio` and `/business/playbooks` routes exist.

## App / Worker modules on main
- Worker vault, presence/usage, provider routing, Composio, and broad optional tool catalog modules exist.
- Authenticated `POST /presence/ping` is now wired into Worker `index.js`.
- Android Business workspace now mounts Playbooks and Connect tools navigation; tool handoff opens Settings > Connectors.
- Playbook screen uses the website native API. Tool connection handoff opens the website Business Tool Studio.

## Security boundaries
- KYC/BVN/NIN integrations remain optional and business-selected.
- OTP/BVN/NIN and connector secrets must remain out of chat and vault plaintext; verification must happen through secure out-of-band flows.
- Vault storage must remain server-only. Export approval must require a second authorized administrator and an audit record.
- A helper or UI component alone does not prove that production storage rules or every live route enforce the policy.

## Verified in this pass
- GitHub main-branch read-back of relevant source files.
- Worker presence route commit and Android navigation commit.
- Static composer unlock checks recorded in the app-side report.

## Unverified / incomplete
- Vault helpers are not yet proven integrated into the actual conversation persistence path.
- Hash-chain helper is not evidence of end-to-end encrypted object storage.
- Firebase Storage rules denying all client access to vault objects have not been deployed/verified here.
- Live two-person export generation/download pipeline and staff inbox pagination are not verified end-to-end.
- Training storage exclusions and redaction are not fully covered by tests.
- Website Business Studio currently passes placeholder storage and expiry values; replace with authenticated server-side data.
- No website build/test or Worker npm test was run in this hosted editing environment.


## Source hardening update — 2026-11-02
- Export request/approval helper now enforces admin caller objects, distinct requester/approver identities, pending-only approval, a 24-hour approval deadline, collision-resistant IDs, and request-bound approval. Storage metering now clamps malformed and negative values and only offers add-ons when an active plan has a non-zero quota. See `src/lib/business-vault.server.ts` and `src/lib/business-vault.test.ts`.
- The helpers are still not mounted behind a complete authorized admin request/review UI or an export generation/download service. The two-person export workflow remains incomplete until those paths and audit logging are connected and verified.
- `getBusinessStudioMetrics` in `src/lib/business-workspace.functions.ts` already reads actual account-scoped plan expiry and `businessStorage/{uid}` values. This endpoint exists in source; UI consumption and runtime data accuracy still need verification.
- No tests/builds/deployments were run for this update.


## Metrics wiring correction — 2026-11-02
- The earlier note that Business Studio still displays placeholder expiry/storage values is stale. `getBusinessStudioMetrics` reads the authenticated user's real Business entitlement expiry and `businessStorage/{uid}` record; `BusinessStudioMetrics` loads that server response and is mounted by `src/routes/business/studio.tsx`. This is implemented in source, but actual Firestore values and browser behavior remain unverified.



## Inbox and Training Storage implementation update — 2026-11-02
- Business Inbox page loading is now connected end-to-end in website source: authenticated owner-scoped Firestore page query, server function and Load More UI. HTTPS customer image attachments display in thread history. Commits: `59281c40`, `d0e68e6d`, `9ffc05bd`, `d8349bf8`.
- Website Admin now mounts Training Storage review UI using existing super-admin Worker candidate/build/status/export routes. Candidate metadata is shown; message content is not exposed in the review list. Commits: `c748efd7`, `59592752`.
- Worker training selection requires explicit consent, age gate and new adult-only gate; excludes business/organization/team and private/secret chats, attachments/media, and sanitizes additional identifier patterns. Commits: `3a7436af`, `8564e2d3`, `544454fd`, `71c4686e`, `c3fe1503`. Existing consent records need to be refreshed through the adult-verified consent flow to populate the new gate field.
- The two-person vault export helper remains unconnected to a complete admin review UI and secure export generation/download service. No end-to-end export is claimed. No tests/build/deploy were run.
