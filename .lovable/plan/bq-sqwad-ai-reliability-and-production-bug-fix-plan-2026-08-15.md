# BQ Sqwad AI — Reliability and Production Bug Fix Plan

This plan addresses critical issues in conversation state, error handling, attachment visibility, credit system reliability, and HeyGen provider integration.

## 1. Chat State & Reliability (Turn Swapping)
- **Problem:** AI occasionally answers older messages instead of the latest turn due to race conditions or stale client state.
- **Fix:** 
    - Implement a stable `messageId` and `conversationId` mapping in `ChatWindow.tsx`.
    - Derive a unique `idempotencyKey` for every AI request turn based on the message ID and sequence to prevent duplicate/out-of-order processing.
    - Ensure `useChat` in `ChatWindow.tsx` handles `status === "submitted"` with a request-aware lock to prevent overlapping generations from corrupting the UI state.
    - Validate the backend `deriveTitle` and `writeChat` logic in `chat.server.ts` to ensure message order is strictly preserved via timestamps.

## 2. AI Error Handling
- **Problem:** AI requests can fail silently, leaving the user with a "Thinking" state that never clears.
- **Fix:**
    - Update `ChatWindow.tsx`'s `onError` handler to catch all non-credit errors and display a persistent "Retry" chip.
    - Enhance the `classifyProviderError` in `api/chat.ts` to return structured recovery hints.
    - Ensure the `watchdog` timer in `ChatWindow.tsx` not only toasts but also resets the `status` to `ready` so the user can send another message.

## 3. Attachment Visibility
- **Problem:** Files/images are uploaded but don't render in the chat history after sending.
- **Fix:**
    - Modify `src/components/ai-elements/message.tsx` to include an `Attachments` sub-component that renders thumbnails (images) and cards (docs).
    - Update `ChatWindow.tsx` to persist attachment metadata (name, type, preview URL) within the `parts` of the `UIMessage` instead of relying on a temporary `window` object.
    - Ensure the `shrinkPart` function in `chat.server.ts` preserves metadata (name, type) while only stripping large data URLs for storage efficiency.

## 4. Credit System "Maybe Later" Suppression
- **Problem:** Dismissing an upgrade prompt suppresses future (valid) credit errors for 30 minutes.
- **Fix:**
    - Modify `src/lib/credits-context.tsx`. Remove the `dismissedRecently()` check inside `openUpgrade`. 
    - The "Maybe Later" action should only close the current dialog, not prevent the *next* blocked request from informing the user.

## 5. HeyGen API Constraints (Avatar Catalog)
- **Problem:** Catalog requests use `limit=60`, but HeyGen only supports `50`.
- **Fix:**
    - Update `src/lib/heygen.server.ts`. Change all `limit=60` parameters to `limit=50`.
    - Implement a recursive/looping fetch for `getHeygenCatalog` if the results hit the 50-item limit, ensuring the full catalog is retrieved safely.

## Technical Details
- **Idempotency:** Using `turn_${hash(chatId + lastMessageId)}` for the `idempotencyKey`.
- **Storage:** Attachment metadata will be stored in Firestore as part of the message object: `{ type: 'file', data: { name, contentType, url } }`.
- **HeyGen:** Updating `getHeygenCatalog` in `src/lib/heygen.server.ts` line 263-264.
