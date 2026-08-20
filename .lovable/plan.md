# BQ Sqwad AI — Chatbox & Voice-to-Text Restoration Plan

This plan restores the existing chatbox and voice-to-text functionality while connecting it securely to OpenAI as the primary provider. It adheres strictly to the request to NOT touch any other features.

## Restoration Scope

### 1. Chat Interface & Input
- Fix `ChatWindow.tsx` to ensure the text input reliably receives focus and opens the mobile keyboard.
- Correct `pointer-events` and `z-index` issues that prevent clicking the composer or its buttons (Mic, Send, File).
- Ensure React state (`input`, `isTyping`) updates correctly to activate the Send button.
- Fix Enter key and tap-to-send handlers.

### 2. AI Response Pipeline
- Update `/api/chat` to strictly prioritize OpenAI.
- Ensure the server-side orchestration uses the project's secure `OPENAI_API_KEY`.
- Maintain streaming response functionality for fast "thinking" to "replying" transitions.
- Expose descriptive errors for backend failures to aid troubleshooting.

### 3. Voice-to-Text
- Refine the microphone button handler in `ChatWindow.tsx`.
- Update `useDictation.ts` to ensure transcribed text appends to the composer without erasing existing content.
- Verify the `/api/transcribe` endpoint for accuracy and speed.

### 4. Message Persistence
- Ensure both user messages and AI responses are saved to Firestore via `writeChat`.
- Verify the dual-layer storage (Local Storage + Firestore) for reliable history recovery on refresh.

## Technical Details

- **Secure Secrets:** `OPENAI_API_KEY` is already present in the environment; no hardcoding required.
- **Provider Priority:** `src/lib/ai-gateway.server.ts` already lists `openai` as the first builder; I will verify `resolveChatProviders` correctly picks it.
- **VAD & Latency:** Maintain the 480ms-1200ms VAD (Voice Activity Detection) settings for quick transcription.
- **Z-Index Fix:** Ensure `id="chat-composer-container"` has correct positioning to avoid occlusion by the mobile keyboard.

## Verification Steps

### Text Chat Test
1. Type "Hello" in the composer.
2. Verify Send button highlights.
3. Click Send.
4. Confirm message appears, is sent to `/api/chat`, and OpenAI returns a real response.
5. Refresh the page and confirm the conversation history remains.

### Voice Chat Test
1. Tap Microphone button.
2. Speak a sentence.
3. Verify transcription appears in the text box.
4. Manually edit or add text.
5. Send and confirm AI response.
