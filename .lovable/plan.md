# Plan: Connect OpenAI features to Service Account Secret

The goal is to update all OpenAI-powered features (Chat, Transcription, Image Generation, etc.) to use the new `service_account_api_key` stored in the project's secrets.

## Proposed Changes

### 1. Centralize OpenAI Key Retrieval
- Update `src/lib/ai-gateway.server.ts`'s `getOpenAiApiKey` function to prioritize `service_account_api_key` over `OPENAI_API_KEY`.

### 2. Update Transcription Endpoint
- Modify `src/routes/api/transcribe.ts` to use the centralized `getOpenAiApiKey()` helper instead of reading `process.env.OPENAI_API_KEY` directly.

### 3. Update Main Chatbot Configuration
- Modify `src/lib/main-chat.server.ts` to prioritize `service_account_api_key` while maintaining the option for `OPENAI_TEXT_CHAT_API_KEY` as a fallback.

### 4. Update Admin & Status Utilities
- Update `src/lib/admin-extra.functions.ts` to use `getOpenAiApiKey()`.
- Update `src/lib/animation.server.ts`'s `providerStatuses` to check for `service_account_api_key` when reporting OpenAI status.

## Technical Details
- The `service_account_api_key` has been validated as a functional OpenAI API key.
- Using a centralized helper ensures consistency across the application and makes future rotations easier.
- All changes are server-side only; no exposure of the secret to the client.

## Verification Plan
- Run a node script to verify that `getOpenAiApiKey()` correctly returns the service account key when present.
- Use `curl` to test the `/api/chat` and `/api/transcribe` endpoints to ensure they still function with the new key.
