# BQ Sqwad AI — Advanced Intelligence, Search & Reliability Upgrade

Professional hardening of the core conversation engine, intelligent web search, and user memory.

## User Experience
- **Intelligent Web Search**: Toggle between Auto/On/Off. The assistant proactively searches for real-time data when needed.
- **Enhanced Citations**: Clickable source links with snippets for every search result.
- **Reliable Memory**: The assistant remembers user preferences and corrections naturally, with a dedicated panel for management.
- **Production-Grade Reliability**: Faster response times, better error handling, and cross-session chat persistence.

## Technical Details

### Core Intelligence & Routing (`src/routes/api/chat.ts`)
- **Intent Classification**: Implement pre-flight analysis to detect "Deep Research", "Agent Mode", or "Vision" tasks and route to Sol (Extreme) tier automatically.
- **Idempotency**: Use UID + ChatID + Turn Hash for strict idempotency, preventing duplicate charges or message rendering.
- **History Sync**: Authoritative Firestore history loading with client-side merging to ensure no turns are lost or duplicated.
- **Parallelization**: Parallelize profile verification, credit reservation, and context loading to reduce TTFT.

### Web Search Enhancement (`src/lib/search.server.ts`)
- **Provider Chain**: Prioritize Brave/Tavily/Serper with a keyless DuckDuckGo/Wikipedia fallback.
- **Authoritative Filtering**: Boost `.gov`, `.edu`, and reputable news outlets in search results.
- **Source Snippets**: Ensure every result includes a high-quality snippet for inline citations.

### User Memory & Context (`src/lib/memory.server.ts`)
- **Structured Categories**: Add `user_correction` and `conversation_topic` categories.
- **Natural Injection**: Hardened system prompt for natural memory usage without reciting lists.
- **Permission Controls**: Strict enforcement of `profile.memoryEnabled`.

### UI Hardening (`src/components/chat/ChatWindow.tsx`)
- **Search Controls**: Integrated toggle (Auto/On/Off) in the chat composer.
- **Citation Rendering**: Professional `SearchSources` component with hoverable snippets.
- **State Resilience**: Fix race conditions in the `useChat` hook for stop/regenerate functionality.
