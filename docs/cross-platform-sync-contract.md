# BQ Sqwad AI Cross-Platform Data Contract

Status: implementation baseline; runtime verification remains required.

## Identity and trust
- Firebase Authentication UID is the stable account key on both clients.
- Every server API must verify the Firebase ID token and derive UID from the verified token. Never accept a client UID as authorization.
- Browser and Android clients must not access private Firestore documents directly; server-side services enforce ownership.

## Shared chat records
- Authoritative collection: Firestore `chats/{chatId}`, managed by the website server functions in `src/lib/chat.server.ts`.
- Ownership: `uid` must equal the verified Firebase UID.
- Shared fields: `id`, `uid`, `title`, `preview`, `messages` (JSON string using AI SDK message shape: `{id, role, parts}`), `messageCount`, `createdAt`, `updatedAt`, `pinned`, `archived`.
- Android transport: `GET /api/native/chats`, `GET /api/native/chats?chatId={id}`, `POST /api/native/chats`, `PATCH /api/native/chats` (title/pinned/archived), `DELETE /api/native/chats?chatId={id}`. All require `Authorization: Bearer <Firebase ID token>`.
- Old Android-only records in Worker `chatHistory/{id}` are imported on authenticated list requests. Import is non-destructive; deletion of the shared record also attempts to remove its legacy copy.
- The migration is best-effort and should be monitored before any legacy collection is retired.

## Shared account finance
- The Worker credit engine and website credit engine both read/write the user profile keyed by `users/{uid}`; credit reservations, ledger entries and purchases remain server-authoritative.
- Subscription/feature entitlements remain provider-specific verified records resolved by server-side entitlement services. Clients may display entitlements but cannot grant them.
- Do not merge billing catalogs or rewrite existing Google Play product/base-plan identifiers as part of data synchronization.

## Saved memories and settings
- Canonical saved facts use owner-scoped `aiMemories/{id}` records. Website memory listing imports legacy Worker `userMemory/{uid}.items` with stable IDs, then removes only successfully migrated items from the legacy array. Worker memory reads include canonical records; Worker-created facts are written to `aiMemories`. Memory enablement is shared through `users/{uid}.memoryEnabled`, with the legacy flag used only when the profile has no explicit preference. Runtime migration and deletion behavior still requires testing.
- Device permissions and active camera/microphone sessions are device-local and must never be synchronized as granted permissions.

## Reliability and security
- Preserve stable IDs, retry-safe requests and owner checks.
- Use server-generated timestamps and server-side credit/account entitlement checks.
- Errors must not expose tokens, secret values or other users' records.
- No workflow/build/release automation is initiated by this implementation.
