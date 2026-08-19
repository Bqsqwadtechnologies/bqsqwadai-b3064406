# Plan - BQ Sqwad AI Production Hardening

## User Summary
Stabilizing the chat composer for mobile (keyboard handling, sizing), fixing message reliability (preventing lost messages), and ensuring the PWA Service Worker is correctly activated and controlling the page. Also enlarging the BQ Sqwad AI logo and optimizing the AI response pipeline.

## Technical Details

### 1. Chat Composer & UI
- **Visual Viewport Synchronization**: Refine `ChatWindow.tsx` and `PersonaChat.tsx` (if applicable) to use the `visualViewport` API more robustly. Ensure the composer pins to the top of the virtual keyboard with zero gap.
- **Compact Sizing**: Update `ChatWindow.tsx` composer grid to be more compact. Set a `max-height` on the textarea with internal scrolling for long messages.
- **Attachment UX**: Move `AttachmentTray` above the input area in `ChatWindow.tsx` so it doesn't push buttons out of alignment.
- **Responsive Layout**: Use `max-w-4xl` with proper horizontal padding for a professional centered look on large screens.

### 2. Message Reliability & AI Pipeline
- **Stop/Cancel Generation**: Implement `AbortController` in `useChat` transport and UI. Add a "Stop" button that replaces "Send" during generation.
- **Idempotency & State Recovery**:
    - Update `src/routes/api/chat.ts` to use a more robust idempotency check.
    - Ensure `useChat` in `ChatWindow.tsx` correctly handles errors and allows retries without losing the user's input.
- **Fast Response**: Ensure `streamText` is used correctly with immediate flushing. Verify that `orchestrate()` in `src/lib/orchestrator.ts` doesn't "swallow" complex intents by accidentally routing them to non-chat surfaces.
- **Long Message Support**: Verify server-side truncation logic in `src/lib/assistant.server.ts` to ensure prompts up to 100k chars are handled gracefully.

### 3. PWA & Service Worker
- **SW Lifecycle**: Update `public/sw.js` to ensure `self.skipWaiting()` and `self.clients.claim()` are correctly implemented to force immediate control.
- **Registration**: Verify `src/routes/__root.tsx` registers the worker at the root scope `/` and handles updates correctly.
- **Icon Branding**: Verify `public/manifest.webmanifest` and icon assets to ensure the BQ Sqwad AI logo is centered and legible.

### 4. Branding & Logo
- **Logo Size**: Adjust `LogoMark` in `src/components/Logo.tsx` to use larger dimensions for `sm`, `md`, `lg`, and `xl` variants.

## Verification Plan
- **Automated Tests**: Use Playwright to verify:
    - SW registration and activation status.
    - Composer positioning when "keyboard" (viewport resize) occurs.
    - Message submission and response streaming.
- **Manual Verification**:
    - 5x message cycle test (Short, Long, Multi-part, Image, Research keyword).
    - Stop/Cancel functionality.
    - Attachment preview placement.
