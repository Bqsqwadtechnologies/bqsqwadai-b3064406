# Final Pre-Launch Stabilization Plan

Fixing PWA activation, logo visibility, and chat reliability for production.

## 1. PWA & Service Worker
- **Root Cause Fix**: Update `src/routes/__root.tsx` to use a more robust registration flow. Ensure `/sw.js` is registered at the root scope `/` without conflicts from legacy workers.
- **MIME & Routing**: Add a server-side route for `/sw.js` in `src/routes/api/public/sw.ts` if static file serving fails to provide the correct `application/javascript` content-type in production.
- **Manifest**: Audit `public/manifest.webmanifest` to ensure all fields are standard-compliant.

## 2. Logo Enlargement
- **Scaling**: Modify `public/manifest.webmanifest` and `src/routes/__root.tsx` head tags to point to correctly scaled icon assets.
- **Visuals**: If icons have excessive padding, I will optimize the `public/icon-*.png` files (if possible) or adjust how they are referenced to ensure the artwork fills the maskable/any areas.

## 3. Chat Reliability
- **Orchestrator Hardening**: Update `src/lib/orchestrator.ts` to ensure NO valid user message is dropped. Explicitly route complex intents to the model if specialized routing fails.
- **State Management**: Refactor `ChatWindow.tsx` and `PersonaChat.tsx` to handle "pending" messages better. Ensure the `useChat` hook correctly persists state during network fluctuations.
- **Error Handling**: Add clear, actionable error messages for credit exhaustion, timeouts, and provider failures instead of silent "Processing..." loops.
- **Long Message Support**: Verify Zod validators in `src/routes/api/chat.ts` and `src/lib/chat.server.ts` to ensure large payloads (up to token limits) aren't clipped by the database or middleware.

## 4. Production Testing
- **Deployment Check**: Verify registration and message lifecycle on `https://bqsqwadai.com/` using Playwright.

Technical details:
- Service Worker registration moved to a dedicated helper in `src/lib/pwa.ts`.
- `idempotencyKey` derived from message content + timestamp to prevent duplicates without dropping legitimate retries.
- `AbortController` usage in frontend to prevent race conditions on fast typing/sending.
