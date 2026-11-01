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
