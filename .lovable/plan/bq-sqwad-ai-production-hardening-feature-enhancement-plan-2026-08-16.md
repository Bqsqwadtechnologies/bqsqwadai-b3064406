# BQ Sqwad AI — Production Hardening & Feature Enhancement Plan

This plan outlines the professional hardening and enhancement of BQ Sqwad AI into a production-grade AI platform.

## Proposed Changes

### 1. Global Production Quality & Stability
- **Audit & Fix**: Comprehensive audit of all routes to ensure reliability.
- **Race Condition Prevention**: Implement request/message ID tracking in `src/lib/orchestrator.ts` and `src/components/chat/ChatWindow.tsx` to handle async state safely.
- **AI Core Hardening**: Enhance `runAssistant` in `src/lib/assistant.server.ts` to reliably answer the latest message and support streaming with unique IDs.

### 2. Advanced Learning System
- **No Repetition Engine**: Implement a lesson history check in `src/lib/learning.server.ts` to prevent duplicate content generation.
- **Adaptive Difficulty**: Refine `generateLesson` to adjust complexity based on learner performance and history.
- **Global Taxonomy**: Ensure the ~1,100 subject taxonomy from `learning-taxonomy-seed.ts` is fully integrated and searchable.
- **Exam Mode**: Implement professional timed exams with automated scoring.

### 3. AI Live & Multimodal Enhancements
- **Response Speed**: Optimize TTFT (Time To First Token) for Live mode.
- **Language Preservation**: Detect and stick to the user's preferred language (English, Pidgin, Yoruba, Igbo, etc.).
- **Barge-In Stability**: Refine interruption logic to prevent AI "talking over" users.

### 4. Business & Security
- **Server-Authoritative Credits**: Ensure all credit spend/refund operations are finalized on the server.
- **Zero-Trust Admin**: Enforce MFA/Biometric step-up auth for sensitive financial and configuration changes.
- **Audit Logging**: Implement immutable audit trails for all administrative actions.

## Technical Details

- **Request ID Implementation**:
  ```typescript
  // Example in orchestrator.ts
  export interface OrchestrationRequest {
    id: string; // Unique UUID
    input: string;
    timestamp: number;
  }
  ```
- **Learning Path Generation**:
  - Update `src/lib/learning-explore.server.ts` to use a more structured JSON output from the AI.
- **Credit Metering**:
  - Implement a `reservationId` pattern: reserve credits -> perform task -> settle actual cost -> refund remainder.

## User Impact

- **Reliability**: No more missed messages or out-of-order AI responses.
- **Personalization**: Learning content that actually adapts to your progress.
- **Professionalism**: A hardened, secure interface for both users and administrators.
- **Speed**: Instant-feeling voice and live camera responses.
