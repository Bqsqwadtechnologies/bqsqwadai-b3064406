# Plan: BQ Sqwad AI — ADVANCED INTELLIGENCE, WEB SEARCH, MEMORY & RELIABILITY UPGRADE

Upgrade the existing AI system into a professional, context-aware assistant with a hardened memory architecture and intelligent web search.

## User Review Required

> [!IMPORTANT]
> This upgrade maintains all existing production features (Credits, Subscription, Learning, Studio, PWA) while hardening the underlying AI logic.

- **Web Search**: I will explicitly verify if the Brave/Tavily search keys are configured. If not, the system will use the pre-built DuckDuckGo + Wikipedia fallback.
- **Memory**: Memory storage is user-permissioned via Firestore. Do you want any specific categories added beyond the current list (personal, work, family, etc.)?

## Proposed Changes

### 1. CORE AI INTELLIGENCE & CONTEXT PIPELINE
- **Refactor `src/routes/api/chat.ts`**:
    - Implement a "Pre-flight Intent Classification" step to detect follow-ups vs new topics.
    - Harden the `history` loading logic to prevent race conditions and ensure unique message IDs.
    - Improve context injection: send only relevant turns (HISTORY_TURNS = 24) but with better reference identification.
    - Prevent duplicate message processing using the existing `idempotencyKey` logic, but hardened for streaming.

### 2. CONVERSATION MEMORY (Firestore-backed)
- **Enhance `src/lib/memory.server.ts`**:
    - Separate short-term conversation context from long-term facts.
    - Add explicit permission checks: if `profile.memoryEnabled` is false, the `memoryPrompt` returns empty.
    - Update `rememberFact` and `deleteMemory` tools to be more robust.
- **UI Update**:
    - Enhance `src/components/settings/MemoryPanel.tsx` to allow easier management (view, delete, clear).
    - Add a "Memory in use" indicator in `ChatWindow.tsx` when memory is injected.

### 3. INTELLIGENT WEB SEARCH & UI
- **Refactor Web Search Logic**:
    - Ensure `src/lib/search.server.ts` prioritizes authoritative sources (gov, edu, official docs).
    - Update the AI system prompt to enforce real citations and cross-checking.
- **UI Controls**:
    - Add a "Web Search" toggle (Auto/On/Off) in `ChatWindow.tsx` Prompt Input.
    - Improve `SearchSources` component to be expandable and more professional.

### 4. FACTUAL RELIABILITY & RESPONSE QUALITY
- **Provider Resilience**:
    - Strengthen the OpenAI-first routing in `src/lib/ai-gateway.server.ts`.
    - Implement a graceful "Uncertainty Disclaimer" when search fails or confidence is low.
    - Ensure 50k character support for large prompts is handled via chunking or truncation warnings.

### 5. CHAT MANAGEMENT & RELIABILITY
- **Hardening `ChatWindow.tsx`**:
    - Fix stop/regenerate bugs.
    - Ensure credit deduction happens strictly on the server after successful stream start.
    - Implement "Edit message" and "Retry" functionality that safely updates Firestore history.
    - Ensure history is never lost on refresh by syncing server state on hydration.

## Technical Details
- **Stack**: TanStack Start v1, React 19, Firestore, OpenAI/Google AI SDK.
- **Security**: Zero-trust admin check, idToken verification for every server function, unique request IDs.
- **Performance**: Parallelized context/auth loading, streaming TTFT optimization.
