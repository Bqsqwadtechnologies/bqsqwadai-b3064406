# Cross-platform sync contract

## Presence
- `POST /presence/ping` → `presence/{uid}` `{ platform, lastSeen, signedIn }`
- Active = lastSeen within 90s

## Usage analytics
- `usageDaily/{yyyymmdd}/shards/{n}` feature counters (no message content)

## Free daily credit
- Grant via `dailyFreeCreditGrant`; notify `notifications/{uid}/items/free_credit_*` + FCM

## Business vault
- Storage paths server-only: `vault/...`
- Index: `businessThreads`, `businessStorage`
- Ingress: `businessIngressAllowed` on every agent message

## Composio / plan tools
- Tools from plan catalog; connections under `businessWorkspaces/{id}/composioConnections/*`
- Not forced KYC fields

## Entitlements / teams / notifications
- See prior Prompt I/J docs; entitlements multi-plan; notifications under `notifications/{uid}/items/*`
