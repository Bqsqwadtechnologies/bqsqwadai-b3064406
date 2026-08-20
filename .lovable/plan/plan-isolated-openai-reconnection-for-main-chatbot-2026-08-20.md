# Plan: Isolated OpenAI Reconnection for Main Chatbot

Ask for the Open AI secret  API key then reconnect it to the main ai chat do not touch any other things will isolate the main text chatbot's AI integration and reconnect it to a dedicated OpenAI configuration using a new, strictly scoped server secret. This plan ensures no cross-contamination with other AI features while preserving user data and UI.

## Audit Summary

- **Main Chatbot Trace:** `ChatWindow.tsx` -> `useChat` -> `POST /api/chat` -> `assistant.server.ts` -> `ai-gateway.server.ts`.
- **Current Provider Selection:** Orchestrated via `selectAssistant` which uses `resolveChatProviders` to return an ordered chain (OpenAI primary, then fallbacks).
- **Key Reference:** Uses `OPENAI_API_KEY` (and variants) via `getOpenAiApiKey()`.

## Implementation Strategy

### 1. Dedicated Configuration

- Create `src/lib/main-chat.server.ts` to host the isolated OpenAI provider and selection logic.
- Use `OPENAI_TEXT_CHAT_API_KEY` as the mandatory secret.
- **Strict Rule:** No fallbacks to other providers or keys within this module.

### 2. Backend Routing Update

- Modify `src/routes/api/chat.ts` to call the new isolated logic instead of the shared orchestrator.
- Maintain existing credit reservation and Firestore persistence.

### 3. Verification & Testing

- Deploy changes and verify that the endpoint fails gracefully if the secret is missing.
- Perform functional tests: "Hello" and "2 + 2".

## Technical Details

### New File: `src/lib/main-chat.server.ts`

- Implements `getMainChatModel(tier: RoutingTier)` which returns a `LanguageModel`.
- Directly reads `OPENAI_TEXT_CHAT_API_KEY`.
- Maps tiers ("normal", "complex", "extreme") to specific gpt-4o/o1 model versions.

### Modified File: `src/routes/api/chat.ts`

- Imports `getMainChatModel` and `openAiModelForTier`.
- Replaces the shared `selectAssistant` call with a direct model resolution.

## Risk Mitigation

- **Data Preservation:** Firestore `chats` and `creditTransactions` collections remain untouched.
- **Feature Isolation:** `OPENAI_API_KEY` remains for Camera, Voice, and Studio features; they will not be affected by the main chat's transition to the new key.