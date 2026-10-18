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

## Shared account finance and provider-specific billing
- The Worker credit engine and website credit engine both read/write the user profile keyed by `users/{uid}`; credit reservations, ledger entries and purchases remain server-authoritative.
- Paystack remains the website's payment provider and Google Play Billing remains the Android app's payment provider. Neither provider is replaced or used to bypass the other provider's verification.
- Paystack's existing internal `planId` values and Paystack plan codes, and Google Play's existing `productId`, `basePlanId`, `offerId`, and mapped plan IDs are immutable integration identifiers. Do not rename, regenerate, or remap them as part of UI, admin, or synchronization work.
- Each provider must verify its own payment/renewal/refund/revocation using its server-side checker. Shared entitlements are projections of verified records, never client claims. A Paystack subscription does not become a Google Play purchase and a Google Play purchase does not become a Paystack transaction.
- The native billing status endpoint returns safe, read-only Paystack subscription summaries and a sanitized Google Play entitlement summary. It never returns purchase tokens, private provider secrets, or service-account data.
- Expired general subscription tiers must not remain entitled merely because a stale `subscriptionPlan` string remains on the profile. The server-authoritative subscription period controls active access; permanent credits are not deleted when a subscription expires.
- Admin catalog/configuration must preserve all existing IDs and provider mappings. Administrative edits must not silently rewrite live identifiers or retroactively alter verified receipts.

## Saved memories and settings
- Canonical saved facts use owner-scoped `aiMemories/{id}` records. Website memory listing imports legacy Worker `userMemory/{uid}.items` with stable IDs, then removes only successfully migrated items from the legacy array. Worker memory reads include canonical records; Worker-created facts are written to `aiMemories`. Memory enablement is shared through `users/{uid}.memoryEnabled`, with the legacy flag used only when the profile has no explicit preference. Runtime migration and deletion behavior still requires testing.
- Device permissions and active camera/microphone sessions are device-local and must never be synchronized as granted permissions.

## Reliability and security
- Preserve stable IDs, retry-safe requests and owner checks.
- Use server-generated timestamps and server-side credit/account entitlement checks.
- Errors must not expose tokens, secret values or other users' records.
- No workflow/build/release automation is initiated by this implementation.
