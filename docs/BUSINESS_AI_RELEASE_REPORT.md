# BUSINESS_AI_RELEASE_REPORT

## End-to-end on main

### Server
- `business-playbooks.server.ts` — three playbooks (change DOB, BVN confirmation, open account)
- Mock bank connect / deactivate / reactivate
- Playbook start → single-use verification URL (no OTP/BVN/NIN in chat)
- Complete after verification → mock bank action + audit
- `business-verification.server.ts` — HMAC links, single-use, TTL
- `business-ai.server.ts` — agents + entitlement mirror

### API
- `GET/POST /api/native/business-playbooks`

### UI
- `BusinessPlaybookConsole` + route `/business/playbooks`
- Plan cards included

### Tests
- `src/lib/business-playbooks.test.ts` (vitest)
- Contract assertions: three playbooks, secret fields only on verification surface

### Android (paired repo)
- `BusinessPlaybookClient` + `BusinessPlaybookScreen` on app main

## Security
- Chat-safe messages only
- Integration deactivation blocks bank actions
- Audit entries omit secrets
