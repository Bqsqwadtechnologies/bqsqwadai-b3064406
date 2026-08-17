# Plan - Production-Grade Conversation & Memory Hardening

Perform a comprehensive audit and repair of the conversation engine to ensure message integrity, contextual relevance, and production-grade reliability.

## 1. Core Conversation Integrity
- **Fix Message Swapping**: Resolve the race condition where `status` and `messages` state updates in `ChatWindow.tsx` can lead to stale history being sent to the AI.
- **Server-Authoritative Context**: Modify `src/routes/api/chat.ts` to fetch authoritative history from Firestore based on `chatId` and `uid`, using the client-supplied history only as a fallback or for verification.
- **Unique Message IDs**: Enforce UUIDs for every message in the ledger. Ensure `assistant` responses explicitly link to the `parentMessageId` of the user prompt.
- **Chronological Strictness**: Implement server-side sorting by `createdAt` and `sequenceNumber` to prevent out-of-order history construction.

## 2. Advanced Context & Intent
- **Semantic Routing**: Enhance `classifyRoutingTier` in `src/lib/ai-models.server.ts` to detect topic changes vs. follow-ups, preventing the "repeated answer" bug by ensuring the model prioritizes the latest turn when a topic shift is detected.
- **Smart Summarization**: Add a summarization pass in `src/routes/api/chat.ts` for conversations exceeding 20 turns, preserving key facts and unresolved questions while trimming verbatim history.
- **Memory Filtering**: Refine `memoryPrompt` in `src/lib/memory.server.ts` to retrieve only semantically relevant memories using keyword matching before injecting them into the system prompt.

## 3. Reliability & Safety
- **Idempotency Hardening**: Update the idempotency logic in `src/routes/api/chat.ts` to use a composite key of `chatId + userMessageId` to prevent duplicate AI responses for the same turn.
- **Streaming Isolation**: Ensure each stream is bound to a unique `requestId` and `messageId` in the frontend to prevent cross-contamination in multi-tab scenarios.
- **Response Reporting**: Add a moderation tool.
    - Create `ReportResponse.tsx` component.
    - Add `api/public/report-message` endpoint to store reports in `aiModerationReports` collection.
    - Add admin view for reports.

## Technical Details
- **State Management**: Use `useRef` for the active `chatId` and `pendingRequest` in `ChatWindow.tsx` to ensure async handlers always reference the current conversation context.
- **Database**: Add `parentMessageId` and `requestId` fields to the `messages` array objects in the `chats` collection.
- **AI Gateway**: Pass `X-Request-ID` to all providers for end-to-end observability.

## Verification Plan
- **Simulation**: Run the "countries -> rate yourself vs ChatGPT" test case manually.
- **Automated Tests**: Scripted multi-turn conversation flow verification.
- **Build**: Ensure `bun run build` passes with new server function imports.
