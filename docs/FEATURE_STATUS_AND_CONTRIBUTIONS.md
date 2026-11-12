# Feature status + product contributions

Date: 2026-10-29 · Website `main`

## Legal (done in code)

Public `/privacy-policy` and `/terms` now:
- Scrub vendor / model brand names at read time
- Inject **Teams** privacy and terms sections automatically
- Soften “AI processing and providers” wording

No separate MD for you to paste. Admin Legal Center still edits drafts; public always gets scrubbed output.

## Features that are real end-to-end (website)

| Area | Status |
|------|--------|
| Main chat stream + credits | Working when keys + pricing rules set |
| One-time welcome credits | 2 credits once for eligible new accounts; shared Firestore receipt across website and Worker |
| Connectors panel + OAuth link validation | Working via Worker |
| Chat connector tools when connected | Wired in `api/chat` |
| Teams create/join/leave/Ask AI | Working on website |
| Admin broadcast + acknowledge gate | Working |
| Admin teams search | Working |
| Token / generation pricing admin | Working |
| Paystack checkout | Working (config dependent) |
| Notifications + search | Working |

## Features partial / not fully real yet

| Area | Gap |
|------|-----|
| Android native team routes | Contract only |
| Team true realtime (WebSocket) | 8s poll only |
| Chat wallpaper 2-credit path | Need generation rule `chat.wallpaper` if missing |
| Transparent logo asset | File not in repo |
| White team seed | Admin must run once in prod |
| Business AI every plan matrix | Depends on org plan docs + Worker entitlements |
| TruthGuard deep claims database | Product surface exists; claim corpus quality is data, not code |
| Live camera/voice on all browsers | Device + permission dependent |

## Contributions — Main chat

1. Keep composer clear: Send vs tool actions separated; never auto-burn credits on empty sends.
2. Show **CreditReloadBanner** above composer when total = 0 (team done; mount same on `/chat`).
3. When connectors connected, surface a one-line “Connected services available” under composer (already tool-backed in API).
4. Fail closed if token price missing — already pattern; keep user message plain: “This action isn’t priced yet.”

## Contributions — Tools / connectors

1. Only connect where the Worker returns tools; never invent local OAuth.
2. Reconnect UI already in ConnectorsPanel — keep Connected / Reconnect states.
3. Business AI should use the same connector sessions as main chat (same uid) — no second OAuth stack.
4. Places that only need read-only should request `read_only` scope only.

## Contributions — TruthGuard / verification tools

1. Label outputs as assistance, not legal proof (align with Terms AI output section).
2. Prefer source links when web research is priced and enabled.
3. Never claim internal model vendor names in UI copy.

## Contributions — Business AI / plans

1. Enforce plan limits **server-side** only (member count, token allowance, feature flags).
2. Contact Sales path creates pipeline + task — keep human follow-up required before enterprise activation.
3. Each plan should map to: allowed features list, credit/token ceiling, connector access level.
4. If a plan feature is disabled, UI should hide or soft-disable, API must still reject.

## Integration rule (Composio / connectors)

- Connect only where chat or Business AI needs external actions.
- Leave pure local features (theme, legal pages, credit ledger display) unconnected.
- Credentials stay in Worker; website never holds connector secrets.
