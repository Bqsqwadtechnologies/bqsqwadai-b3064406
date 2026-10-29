# App contract — Teams (website → Android)

Status: website Phase 1 shipped on `main` (types, server engine, `/teams`, `/t/{username}`).
Android implements the same documents and credit rules; do not invent a second pricing path.

## Collections

```
teams/{teamId}
  name, username, logoUrl, visibility: public|private, ownerUid,
  creditPoolId, memberCount, projectCount, description, createdAt, updatedAt

teamUsernames/{username}          { teamId, claimedAt, claimedBy }   // unique claim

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

## Rules of engagement

1. **Team AI never uses personal credits.** Settlement always debits `teamCreditPools/{creditPoolId}`.
2. Zero team balance → single clear reply: *"This team has no credits. Ask an admin to add credits, or continue in your personal chat."*
3. Username is unique; claim via `teamUsernames/{username}` with exists:false / optimistic concurrency.
4. Public join is immediate (`status: active`); private join is `pending` until admin/owner approves.
5. Search lists public teams; exact username resolves private teams without listing them.
6. Recommended onboarding team username: `white` (when present).
7. Messages are paginated (30); realtime listener should attach only to the newest page.
8. AI prompt must include participant roster (display names) so the model can address members by name.
9. Provider routing + Gemini fallback come from the admin config (Prompt 1); team chat uses the same orchestrator with team billing context.

## Website endpoints (TanStack server functions)

- `teamCreate`, `teamSearch`, `teamJoin`, `teamApproveMember`
- `teamListMine`, `teamGet`, `teamListMembers`
- `teamListProjects`, `teamCreateProject`
- `teamListMessages`, `teamPostMessage`
- `teamListMemory`, `teamAddMemory`

Native Worker routes under `/native/team/*` should mirror these for Android.

## Security

Browser never writes Firestore directly (global deny in `firestore.rules`). All mutations go through verified ID tokens and server functions.
