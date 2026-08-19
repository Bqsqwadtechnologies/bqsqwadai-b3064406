# Plan: Critical Chat, Response Speed, Live Voice & Device Action Fix

Harden the core BQ Sqwad AI experience by fixing "silent" chat failures, ensuring immediate chat access, stabilizing voice selection, and repairing device actions.

## User Experience Improvements

- **Immediate Chat Access**: Ensure the main chat opens instantly after login without any "Start Chat" detours.
- **Fast & Reliable Chat**:
    - Implement a "submitted" UI state to prevent duplicate taps.
    - Guarantee every sent message reaches the AI pipeline with a unique `requestId`.
    - Display "Thinking..." immediately and stream responses as soon as tokens arrive.
- **Stable AI Voice**:
    - Persist selected voice IDs in the user profile/local storage to prevent random voice changes.
    - Ensure manual dictation workflow (Record -> Stop -> Edit -> Send) is robust.
- **True Device Actions**:
    - Repair the flashlight and other system actions (calls, maps) using the verified `BQNative` bridge.
    - Ensure AI reports actual success/failure instead of "faking" completion.

## Technical Changes

### Frontend (React / TanStack)

- **`ChatWindow.tsx` & `PersonaChat.tsx`**:
    - Synchronize the `useChat` hook with strict `idempotencyKey` and `requestId` generation.
    - Add a `status === 'submitted'` loading indicator to the send button.
    - Ensure the visual viewport listener keeps the composer above the Android keyboard.
- **`use-dictation.ts`**:
    - Stabilize state transitions between `recording`, `recorded`, and `transcribing`.
- **`LiveAssistant.tsx`**:
    - Lock the selected voice ID during sessions using `writeLocalVoiceSettings` and profile syncing.

### Backend (TanStack Start Server Functions)

- **`src/routes/api/chat.ts`**:
    - Implement server-side idempotency using `claimAiRequest` to prevent duplicate processing.
    - Harden the error-handling block to release credit reservations on failure and return honest error kinds (rate-limit, auth, timeout).
- **`src/lib/credits.server.ts`**:
    - Verify that 15 daily free requests are granted correctly based on UTC midnight resets.
- **`src/lib/orchestrator.ts`**:
    - Refine intent detection for device actions to ensure "Torch on" is never dropped or misrouted as a normal model query.

## Verification Plan

- **Login & Landing**: Confirm authenticated users are redirected from `/` to `/chat` immediately.
- **Idempotency Test**: Rapidly tap 'Send' and verify only one AI request is processed.
- **Long-Response Test**: Send a complex prompt and verify streaming starts within <1.5s.
- **Voice Stability**: Select "Atlas", send 5 voice turns, and verify the voice never switches to "Aurora".
- **Device Action**: Run "Turn on flashlight" in the PWA/Android environment and verify the `BQNative` call.
- **Multi-user Isolation**: Log in as Account A, then Account B, and verify zero message leakage.
