# Plan: Production-Grade Conversation & Memory Hardening

Audit and repair the BQ Sqwad AI conversation system to ensure message integrity, reliable context, and production-ready memory management.

## User Review Required

> [!IMPORTANT]
> This plan focuses on fixing the "wrong message" bug by enforcing server-side source of truth for conversation history and hardening the frontend state management.

- **Report Response**: A new "Report Response" button will be added to AI messages.
- **Credit Deductions**: We will ensure credits are only deducted once per turn using idempotency keys.

## Proposed Changes

### 1. Backend: Authoritative History & Idempotency
- **File**: `src/routes/api/chat.ts`
- **Action**: 
    - Verify `chatId` ownership and fetch history from Firestore instead of relying solely on client-supplied `messages`.
    - Use `turnKey` (idempotency) to prevent double-charging and duplicate responses.
    - Ensure `convertToModelMessages` processes history in strict chronological order.
    - Implement a "Report Response" endpoint under `src/routes/api/public/report.ts` or similar.

### 2. Frontend: State & Race Condition Hardening
- **File**: `src/components/chat/ChatWindow.tsx`
- **Action**:
    - Use `chatId` as a strict guard; clear or transition state cleanly when switching conversations.
    - Prevent simultaneous `sendMessage` calls while `isBusy` is true.
    - Ensure `lastRequestIdRef` is correctly associated with the *initiated* turn.
    - Add the "Report Response" UI element to `MessageResponse` or `ChatWindow`.

### 3. Database: Reports Collection
- **Action**:
    - Create a `reports` collection in Firestore to store inappropriate AI output reports.
    - Fields: `messageId`, `conversationId`, `userId`, `reason`, `timestamp`, `metadata`.

### 4. Quality Audit & Simulation
- **Action**:
    - Run the "countries -> ChatGPT" simulation to verify fixes.
    - Test multi-tab behavior and network interruptions.

## Technical Details
- **Idempotency**: `turn_${hash(chatId + lastMessageId)}`.
- **Context Window**: Strictly clamped to 24 turns (as seen in `src/routes/api/chat.ts`) to avoid context bloat.
- **State Management**: Using `useChat` from AI SDK, but wrapping it with tighter lifecycle controls in `ChatWindow`.

## Security & Protection
- **Ownership Verification**: Every `chatId` access on the backend will check `uid` ownership.
- **PII Scrubbing**: `src/lib/monitoring.server.ts` handles scrubbing for logs; we'll ensure reports also respect privacy.
