# OpenAI Service Account Migration and Chat Repair Plan

Repair the main AI chat functionality and implement server-side request tracing for OpenAI calls using the new service-account secret.

## Proposed Changes

### 1. Tracing and Logging
- Create `src/lib/tracing.server.ts` to provide correlation IDs and redacted logging.
- Implement server-side request tracing in `src/routes/api/chat.ts` and `src/routes/api/transcribe.ts`.

### 2. AI Infrastructure
- Create `src/routes/api/public/health.ts` for secure OpenAI connectivity verification.
- Ensure `src/lib/main-chat.server.ts` and `src/lib/ai-gateway.server.ts` use `service_account_api_key` exclusively.

### 3. Chat Logic Repair
- **Backend (`src/routes/api/chat.ts`)**:
    - Add robust retry/backoff logic for OpenAI calls.
    - Improve error reporting to the frontend (differentiate between auth, quota, and transient errors).
- **Frontend (`src/components/chat/ChatWindow.tsx`)**:
    - Fix the "Thinking" disappearance issue by improving stream state handling.
    - Ensure messages are preserved in the UI even during API failures.
    - Fix a potential React runtime error related to router/hydration mismatches.

### 4. Security and Hardening
- Strictly isolate the OpenAI secret to the server environment.
- Remove all fallback references to personal OpenAI keys for the main chatbot.

## Technical Details
- **Tracing**: Use a `correlation-id` header passed from the client or generated on the server.
- **Retries**: Implement exponential backoff (max 3 retries) for 5xx and 429 errors.
- **Persistence**: Ensure `localStorage` sync happens before and after the API request.

## Acceptance Criteria
- [ ] `service_account_api_key` is the only key used for main chat.
- [ ] Server logs show redacted traces with correlation IDs.
- [ ] Health check endpoint returns `SUCCESS` for OpenAI.
- [ ] Chat UI handles errors gracefully without erasing user input.
- [ ] No React runtime errors on the chat page.
