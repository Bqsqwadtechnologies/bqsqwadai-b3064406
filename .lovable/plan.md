# Advanced Intelligence & Reliability Upgrade Plan

Upgrade BQ Sqwad AI into a professional, context-aware AI platform by hardening the conversation pipeline, implementing strict memory/search controls, and fixing UI/UX friction.

## User Impact
- **Intelligence**: AI correctly follows multi-turn conversations and references ("it", "that", "the first one").
- **Reliability**: No duplicate messages, faster initial responses, and graceful error recovery with "Retry".
- **Control**: Professional "Web Search" (Auto/On/Off) and "Memory" (View/Edit/Delete) controls.
- **Safety**: Server-authoritative credit billing prevents double-charging; API keys remain hidden.

## Technical Details

### 1. Conversation Context & Intelligence
- **Intent Classification**: Update `src/routes/api/chat.ts` to classify incoming messages (follow-up, question, creative, etc.) before processing.
- **Context Hardening**: Enforce `HISTORY_TURNS = 24` with strict reference resolution in the system prompt.
- **Idempotency**: Use `turn_{hash}` based on `chatId`, `lastUserMsgId`, and `uid` to prevent duplicate AI turns.
- **Unique IDs**: Ensure every message (client and server) uses stable UUIDs/hashes to prevent rendering duplicates.

### 2. Web Search & Citations
- **UI Control**: Add a toggle in `ChatWindow.tsx` for `webSearchMode` (Auto, On, Off).
- **Search Logic**: Update `src/routes/api/chat.ts` to respect the toggle. "Auto" uses model logic; "On" forces a search step.
- **Source Filtering**: Prioritize `.gov`, `.edu`, and reputable news outlets in `src/lib/search.server.ts`.
- **Verified Citations**: Render clickable, numbered sources in a professional expandable tray beneath responses.

### 3. Memory & Personalization
- **Permission Control**: Strictly check `profile.memoryEnabled` before injecting or storing memory.
- **Memory UI**: Upgrade `MemoryPanel.tsx` with category filtering and clear "Forget all" functionality.
- **Implicit Learning**: The assistant uses `rememberFact` for genuinely useful details, avoiding trivia.

### 4. Reliability & Performance
- **Streaming Guard**: Prevent state corruption if a user navigates or starts a new chat during an active stream.
- **Credit Safety**: settle credits post-stream based on actual token usage; reserve at start to prevent overdraft.
- **Fallback Chain**: Harden the OpenAI -> Gateway -> Gemini fallback logic with specific error classification (Auth vs Rate Limit).

### 5. Mobile & PWA
- **Input UX**: Fix keyboard-opening layout shifts and ensure "Stop Generating" is always visible.
- **PWA Integrity**: Verify service worker caching for chat assets to ensure offline history availability.

## Verification Plan
1. **Multi-turn Test**: Ask "What is the capital of Nigeria?" then "What about Ghana?" — verify correct context.
2. **Web Search Test**: Ask for "current price of Bitcoin" — verify search trigger and citation tray.
3. **Memory Test**: Tell AI "I prefer dark theme" — verify it calls `rememberFact` and persists in Settings.
4. **Credit Test**: Trigger a failed response (e.g. invalid file) — verify credits are released, not deducted.
5. **Mobile Test**: Open keyboard on Android PWA — verify composer remains visible and usable.
