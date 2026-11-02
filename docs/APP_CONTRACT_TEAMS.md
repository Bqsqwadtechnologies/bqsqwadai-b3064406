# App contract — Teams (website → Android)

Status: website teams on `main`. Android implements the same documents and credit rules.

## Collections

```
teams/{teamId}
  name, username, logoUrl, visibility: public|private, ownerUid,
  creditPoolId, memberCount, projectCount, description, createdAt, updatedAt

teamUsernames/{username}          { teamId, claimedAt, claimedBy }

teams/{teamId}/members/{uid}
  role: owner|admin|member|viewer, displayName, photoUrl, email,
  status: active|pending|invited, tags[], joinedAt, spendLimitCredits?

teams/{teamId}/projects/{pid}
  name, description, createdBy, lastMessageAt, archived, createdAt

teams/{teamId}/projects/{pid}/messages/{mid}
  authorUid|"ai", authorName, text, attachments[], createdAt,
  tokenUsage?, credits?, sources[]

teams/{teamId}/memory/{id}
  title, text, createdBy, createdAt

teams/{teamId}/usage/{yyyymm}_{uid}
  credits, tokens, updatedAt

teamCreditPools/{creditPoolId}
  teamId, balance, lifetimeGranted, lifetimeSpent, updatedAt

teamInvites/{token}
  teamId, email?, role, createdBy, expiresAt, status
```

## AI behaviour (critical)

1. **Member-to-member messages never call the model; the sender pays the platform-configured per-message price from their personal balance.**
2. The AI runs only when explicitly asked:
   - UI **Ask AI** action, or
   - message text matches invoke patterns (`@ai`, `@bq`, `AI:`, etc.).
3. When the AI runs, it uses the shared main-chat model path (OpenAI primary → Gemini fallback when configured) and debits **only** `teamCreditPools/{creditPoolId}` from measured token usage.
4. Zero team balance → single clear reply: *"This team has no credits. Ask an admin to add credits, or continue in your personal chat."*
5. AI prompt includes participant roster and recent room history so it can address members by name.

## Other rules

- Username unique via `teamUsernames/{username}`.
- Public join immediate; private = pending until admin/owner approves.
- Search lists public teams; exact username resolves private teams.
- Recommended onboarding team username: `white`.
- Messages paginated (30).

## Website endpoints

- `teamCreate`, `teamSeedWhite`, `teamSearch`, `teamJoin`, `teamApproveMember`
- `teamListMine`, `teamGet`, `teamListMembers`
- `teamListProjects`, `teamCreateProject`
- `teamListMessages`, `teamPostMessage` (member or @ai escalate)
- `teamAskAi` (explicit AI turn)
- `teamListMemory`, `teamAddMemory`

Native Worker routes under `/native/team/*` should mirror these for Android.
