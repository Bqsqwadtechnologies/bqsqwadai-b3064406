# Production Fix: Startup Performance and Chat Reliability

Improve app startup speed by backgrounding non-critical sync tasks and harden the chat pipeline to prevent message loss and ensure responsive AI generation.

## User Review Required

> [!IMPORTANT]
> - **Startup Performance**: Backgrounding profile sync and credit checks will make the chat interface appear immediately, but your full credit balance and profile details might take a few seconds to hydrate in the background.
> - **Chat Interaction**: The login prompt is now delayed until you try to *send* a message, allowing guests to explore the interface and type their first message freely.

## Proposed Changes

### Core Reliability and Performance

#### [Startup Optimization]
- **Background Profile Sync**: Update `AuthProvider` in `src/lib/auth-context.tsx` to not block the `loading` state while `syncUserProfile` is running. This will ensure the app shell and `/chat` route render instantly.
- **Non-blocking Credit Hydration**: Update `CreditsProvider` in `src/lib/credits-context.tsx` to set `loading: false` immediately, allowing credit data to populate asynchronously without delaying the initial UI.

#### [Chat Pipeline Hardening]
- **Message Idempotency**: Refactor the idempotency check in `src/routes/api/chat.ts` to return the original response stream if a replay is detected, instead of a 409 error, ensuring a seamless experience for retries.
- **Error Sanitization**: Standardize `classifyProviderError` in `src/routes/api/chat.ts` and `src/lib/assistant.server.ts` to always return clean, user-friendly strings without technical debug data.
- **Improved Intent Routing**: Refine `planOrchestration` in `src/lib/orchestrator.server.ts` to ensure messages with no attachments always default to the primary model, preventing misrouting to vision/file tools.

#### [UX Improvements]
- **Delayed Login Guard**: Update `ChatWindow.tsx` to remove the immediate redirect to `/login` on focus or typing. The guard will now only trigger when the user clicks the "Send" button.
- **Generative Cancellation**: Add an explicit "Stop" button in the chat composer that immediately halts the active AI stream and releases server-side resources.

### Technical Details

- **Visual Viewport Stability**: Adjust the visual viewport pinning in `ChatWindow.tsx` to handle dynamic keyboard height changes on mobile browsers more reliably.
- **Service Worker Health**: Increment the PWA Service Worker version to `1.0.4` and add a safety bypass for `/api/chat` to ensure the streaming response is never intercepted or cached by the worker.
- **Firestore Isolation**: Double-check UID isolation in `src/lib/chat.server.ts` to ensure no cross-user message leakage occurs.

## Quality Assurance

### Automated Tests
- `lovable-exec test src/lib/assistant.server.test.ts`
- `lovable-exec test src/lib/orchestrator.server.test.ts`
- Playwright script to verify PWA registration and composer pinning.

### Manual Verification
- Verify 30s startup delay is reduced to <2s.
- Test "Send" with guest user triggers login.
- Test 5x message cycle (text, research keyword, large text, stop generation).
