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
- Android transport: `GET /api/native/chats`, `GET /api/native/chats?chatId={id}`, `POST /api/native/chats`, `DELETE /api/native/chats?chatId={id}`. All require `Authorization: Bearer <Firebase ID token>`.
- Old Android-only records in Worker `chatHistory/{id}` are imported on authenticated list requests. Import is non-destructive; deletion of the shared record also attempts to remove its legacy copy.
- The migration is best-effort and should be monitored before any legacy collection is retired.

## Shared account finance
- The Worker credit engine and website credit engine both read/write the user profile keyed by `users/{uid}`; credit reservations, ledger entries and purchases remain server-authoritative.
- Subscription/feature entitlements remain provider-specific verified records resolved by server-side entitlement services. Clients may display entitlements but cannot grant them.
- Do not merge billing catalogs or rewrite existing Google Play product/base-plan identifiers as part of data synchronization.

## Saved memories and settings
- Website saved facts currently use owner-scoped `aiMemories/{id}` records and account-level memory preferences; the Worker currently has a legacy `userMemory/{uid}` shape. These schemas are not yet unified by this baseline. Do not silently import or delete these records until a consent-preserving migration adapter is implemented and tested.
- Device permissions and active camera/microphone sessions are device-local and must never be synchronized as granted permissions.

## Reliability and security
- Preserve stable IDs, retry-safe requests and owner checks.
- Use server-generated timestamps and server-side credit/account entitlement checks.
- Errors must not expose tokens, secret values or other users' records.
- No workflow/build/release automation is initiated by this implementation.
