# Cross-platform sync contract

## Presence
- `POST /presence/ping` → `presence/{uid}` `{ platform, lastSeen, signedIn }`
- Active = lastSeen within 90s

## Usage analytics
- `usageDaily/{yyyymmdd}/shards/{n}` feature counters (no message content)

## One-time welcome credits
- Eligible Firebase Auth accounts created on/after 2026-11-12 receive exactly 2 credits once.
- Website profile sync and Cloudflare Worker share the idempotency receipt `welcomeCreditGrants/{uid}`.
- Ledger entry: `creditTransactions/welcome_{uid}`; permanent balance is stored in `users/{uid}.credits`.
- Recurring `dailyFreeCredits` fields are retired, set to zero on balance access, and never replenished.
- Existing accounts do not receive a retroactive welcome grant.

## Business vault
- Storage paths server-only: `vault/...`
- Index: `businessThreads`, `businessStorage`
- Ingress: `businessIngressAllowed` on every agent message

## Composio / plan tools
- Tools from plan catalog; connections under `businessWorkspaces/{id}/composioConnections/*`
- Not forced KYC fields

## Entitlements / teams / notifications
- See prior Prompt I/J docs; entitlements multi-plan; notifications under `notifications/{uid}/items/*`


## Presence ping — implementation status
- Worker route: authenticated `POST /presence/ping` with `{ platform }`.
- Canonical record: `presence/{uid}` with platform, lastSeen, signedIn, updatedAt. Presence is active for 90 seconds.
- Do not put chat content, OTP, BVN, NIN, passwords, or connector secrets in presence records.

## Business client navigation
- Android Business workspace now mounts Playbooks and Connect tools entries. Playbooks use `/api/native/business-playbooks`; tool handoff opens `/business/studio`.
- Missing/empty plan tool IDs show the broad optional catalog; KYC/BVN/NIN are never mandatory.
- Catalog visibility is not authorization. Server-side entitlement and connected-session checks remain mandatory for execution.

## Outstanding parity
- Worker chat model keys map BQ-7-Star to `gpt-6-luna` by default and BQ-Codron to `gpt-5.6-luna` only when selected. Gemini fallback remains incomplete: the current provider helper attempts only the primary provider, and the separate orchestrator helper is not wired.
- The Worker sharded `usageDaily` helper is not yet proven on every feature settlement path.
- Free-credit notification delivery, teams v2 pooled billing, organization AI parity, live phase events, notifications inbox, encrypted vault persistence/hash chain, staff inbox pagination, and storage expiry/meter data require additional wiring and runtime tests.
- Website Business Studio currently uses placeholder expiry/storage values; replace with authenticated server values before production release.


## Team membership consistency
- Team creation starts with one active owner; do not impose a fixed 200-member ceiling.
- Website team public-join and private-request approval use atomic membership state transitions plus atomic team-count updates.
- Worker team public-join, approval and leave use Firestore update-time compare-and-set writes; duplicate concurrent transitions must not increment/decrement memberCount more than once.
- Worker leave retains a `status: left` membership record and removes the active membership index; public rejoin can reactivate the membership.
- Member listing remains request-paginated/limited. A per-page limit is not a team capacity limit. Run cross-client concurrency and 500-member load verification before release.



## Shared account notifications
- Website and Android use `notificationPreferences/{uid}` as the shared preference record: `inAppEnabled`, `pushEnabled`, and `mutedKinds`.
- Website Notification Center loads/saves the record. Android Settings loads/saves the same record; the Android master toggle currently applies the same value to both in-app and push delivery.
- Server push dispatch and Worker admin broadcasts must skip accounts with `pushEnabled: false`; website in-app history must skip accounts with `inAppEnabled: false`.

## My Tasks cross-client contract
- Canonical task records remain `adminTasks/{taskId}` and assignees are stored as UID strings.
- Android reads `GET /tasks/my`; the Worker filters by authenticated UID. Android status updates use `PATCH /tasks/my/status`; the Worker verifies assignment and only accepts `open`, `in_progress`, `blocked`, or `done`.
- Website task dashboard continues to use authenticated server functions; clients cannot supply another user's UID to read or mutate a task.

## Training-data privacy contract
- Candidate preparation requires explicit current consent and a server-owned adult-only verification gate. Parental consent alone is not an adult gate.
- Exclude all minors, Business/Organization/Team workspace content, private/secret chats and any chat/message with attachments or media. Sanitize direct identifiers and credentials before review.
- Training candidate preparation remains disabled by the server feature flag unless explicitly enabled by the platform owner; candidate preparation does not train or publish a model.


## Token pricing unit contract

Customer token prices are canonical **credits per one token**: `inputCreditsPerToken`, `cachedInputCreditsPerToken`, and `outputCreditsPerToken`. Admin writes and the shared settlement calculation use these per-token values. Existing Firestore documents containing `inputCreditsPer1k`, `cachedInputCreditsPer1k`, or `outputCreditsPer1k` remain readable through the shared conversion helpers and are normalized to per-token values; legacy mirrors remain only for compatibility. Provider USD telemetry (`*UsdPerToken`, `*UsdPerMillion`, or USD-per-1k fields) is a separate internal cost measure and must never be confused with customer credit prices.


## BQ chat model identity contract

- BQ-7-Star is the user-facing catalogue name for the exact OpenAI provider model ID `gpt-6-luna`.
- BQ-Codron is the user-facing catalogue name for the exact OpenAI provider model ID `gpt-5.6-luna`.
- Website, Android, and Cloudflare Worker requests, provider validation, usage attribution, and token-pricing rule matching must use those exact provider model IDs. Never send the BQ display name to OpenAI.
- Public client model projections expose only BQ display names and catalogue keys; provider model IDs and provider USD costs remain server/admin-only.
- GPT-6 Luna remains the default. BQ-Codron is available only when explicitly selected. Both IDs are allowed for the Worker `text-chat` feature.
- Customer credit rates are configured separately for each exact model ID in `tokenPricingRules`, with provider `openai` and feature `chat` (Worker also accepts the `text-chat` alias). Provider USD-per-million rates are internal telemetry, not customer credit prices.
