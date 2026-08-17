# BQ Sqwad AI — Advanced Intelligence, Search, Memory & Reliability Upgrade

## Goal
Upgrade the BQ Sqwad AI platform to a professional-grade, reliable AI system with advanced intelligence, deep web search, long-term memory, and robust reliability features.

## Proposed Changes

### 1. Core Intelligence & Orchestration (`src/routes/api/chat.ts`, `src/lib/assistant.server.ts`)
- **Intent Classification**: Implement pre-flight logic to detect if a request is a simple query, a deep research task, or an autonomous agent objective.
- **Idempotency**: Use a strict `turn_{hash}` idempotency key derived from `chatId`, `lastMessageId`, and `uid` to prevent duplicate charges and responses.
- **Tier-Based Routing**: Align with OpenAI-first priority: Luna (1.0x), Terra (3.0x), Sol (8.0x).
- **History Sync**: Enforce Firestore as the single source of truth for conversation history to prevent client-side context injection attacks.

### 2. Web Search & Citations (`src/lib/search.server.ts`, `src/routes/api/chat.ts`, `ChatWindow.tsx`)
- **Advanced Search Provider**: Refactor `searchWeb` to use specialized providers (Brave/Tavily/Serper) with a robust keyless fallback.
- **Automatic Search**: AI decides when to search based on "news", "prices", "events" or factual uncertainty.
- **Citations**: Implement clickable markdown citations in the UI that link to verified sources with snippets.
- **Source Quality**: Prioritize `.gov`, `.edu`, `.org`, and major news outlets.

### 3. Professional Memory System (`src/lib/memory.server.ts`, `MemoryPanel.tsx`)
- **Categorized Memory**: Store facts under `personal`, `work`, `learning`, `user_correction`, etc.
- **Memory Injection**: Separate short-term history from long-term memory. Memory is injected as a structured block at the end of the system prompt.
- **Management UI**: Allow users to filter, batch delete, and pin memories.
- **Implicit Learning**: AI proactively offers to "remember" new facts using the `rememberFact` tool.

### 4. Reliability & Error Recovery (`src/routes/api/chat.ts`, `src/components/chat/ChatWindow.tsx`)
- **Fast TTFT**: Optimize Voice Activity Detection (VAD) and phrase-based TTS streaming.
- **Stop/Regenerate**: Harden the "Stop" and "Retry" functionality in the UI to correctly handle credit reconciliation.
- **Incident Monitoring**: Add an admin incident console for tracking provider failures and quota exhausts.
- **Multimodal Integrity**: Ensure attachments (PDF, Images) are correctly routed to vision-capable models (Sol tier).

### 5. Credit & Subscription Hardening (`src/lib/credits.server.ts`)
- **Pre-flight Reservation**: Reserve credits based on estimated complexity before starting the AI stream.
- **Post-response Reconciliation**: Settle exact token usage after the stream closes to ensure fair billing.
- **Free Daily Requests**: Enforce the 15-request free limit for non-subscribers.

## Technical Details
- **Stack**: React 19, TanStack Start, Vercel AI SDK, Firestore.
- **OpenAI Priority**: Primary routing to OpenAI GPT-4o family models (Luna/Terra/Sol).
- **Idempotency**: `hash(uid + chatId + lastUserMessageId)` ensures a retry within 5 minutes returns the same response.
- **Security**: RBAC for admin tools, RLS for user data, mandatory reasons for credit adjustments.

## User Impact
- **Ultra-Fast Responses**: Users see tokens faster due to parallelized context loading.
- **Smarter Assistant**: The AI remembers their preferences and searches the live web for news.
- **Professional Reliability**: Fewer "network error" messages; better handling of complex research tasks.
