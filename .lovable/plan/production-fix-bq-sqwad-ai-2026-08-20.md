# Production Fix: BQ Sqwad AI

## Issues to Fix
1.  **AI Chat Reply Failure**: Root cause analysis of why messages (especially text-only) sometimes fail to receive a response.
2.  **Orchestration Over-Interception**: Prevent ordinary text messages containing keywords like "analyze" from being hijacked into specialized routes if they don't have required attachments.
3.  **Keyboard/Composer Position**: Fix the gap between the mobile keyboard and the composer using `visualViewport` pinning and correct safe-area handling.
4.  **Header Branding Orientation**: Change "BQ Sqwad AI" text orientation from vertical to horizontal.
5.  **Reliability & UX**: Ensure messages don't disappear, handle long messages, and provide clear error feedback.

## Technical Details

### 1. AI Orchestration (`src/lib/orchestrator.ts` & `src/lib/orchestrator.server.ts`)
- **Correction**: Modify keyword-based signals to be more specific or require attachments for tool-specific routing (e.g., `DOC_SIGNALS` should only trigger document mode if a file is present).
- **Fallback**: Ensure that any message that doesn't explicitly meet tool requirements fall back to the "model" kind.
- **Complexity Mapping**: Review `src/lib/ai-models.server.ts` to ensure "complex" keywords don't block normal text chat.

### 2. Chat Composer UI (`src/components/chat/ChatWindow.tsx`)
- **Keyboard Pinning**: Refine the `visualViewport` listener to handle `window.visualViewport.offsetTop` and `height` correctly.
- **Styling**: Remove `sticky bottom-0` if it conflicts with manual `translateY` pinning. Use `fixed` or absolute positioning within a relative container for the composer during keyboard interaction.
- **Safe Area**: Ensure `env(safe-area-inset-bottom)` is only applied when the keyboard is closed.

### 3. Header Branding (`src/components/chat/ChatWindow.tsx` & `src/components/Logo.tsx`)
- **Fix**: Remove any `flex-col` or `writing-mode: vertical` from the brand name container.
- **Branding**: Ensure "BQ Sqwad AI" stays horizontal.

### 4. Chat Reliability (`src/routes/api/chat.ts` & `src/components/chat/ChatWindow.tsx`)
- **State Management**: Ensure optimistic messages are only added if the API call succeeds or handle rollbacks.
- **Idempotency**: Verify `requestId` generation and usage in `src/routes/api/chat.ts`.
- **Error Handling**: Update the frontend `error` display in `ChatWindow.tsx` to be user-friendly.

## Implementation Steps
1.  Modify `src/lib/orchestrator.ts` to prioritize "model" routing for text-only messages.
2.  Update `src/lib/orchestrator.server.ts` to only plan specialized steps when valid inputs (like files) exist.
3.  Rewrite `visualViewport` logic in `ChatWindow.tsx` for zero-gap keyboard adherence.
4.  Fix branding orientation in `ChatWindow.tsx` header.
5.  Verify fixes with a targeted Playwright test script.
