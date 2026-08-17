# BQ Sqwad AI — Advanced AI Orchestration Upgrade

Implement an intelligent orchestration layer to route user requests to existing capabilities (Chat, Search, File Analysis, Image Vision, Device Actions, Video/Animation Studio, Learning).

## User Review Required

> [!IMPORTANT]
> This upgrade reuses existing production services. No new providers or external API keys are introduced.

- **Automatic Selection**: The AI will now decide when to use Web Search (e.g., for current events) vs. general knowledge.
- **Multimodal Flow**: Requests like "Look at this PDF and compare with online prices" will sequence File Analysis and Web Search automatically.
- **Status Indicators**: Subtle UI updates will show orchestration states (e.g., "🔎 Searching the web").
- **Cost Integrity**: All operations continue to use the server-side credit system.

## Proposed Changes

### AI Orchestration & Logic

#### [NEW] `src/lib/orchestrator.server.ts`
- Implement server-side `orchestrateInternal` for deep intent classification.
- Sequence multi-tool requests (e.g., PDF -> Search -> Compare).
- Handle loop protection (max 5 tool calls per request).
- Manage internal states: `UNDERSTANDING`, `SELECTING_TOOL`, `SEARCHING`, etc.

#### `src/lib/orchestrator.ts` (Client)
- Upgrade `orchestrate` to support new intents: `search`, `calculation`, `multi_tool`.
- Refine existing `device`, `route`, and `task` detection patterns.

#### `src/lib/ai-models.server.ts`
- Add `orchestration` to `RoutingTier`.
- Update `classifyRoutingTier` to handle high-complexity orchestration signals.

#### `src/routes/api/chat.ts`
- Integrate `orchestrateInternal` into the main chat handler.
- Update `onFinish` to reconcile credits for multi-step tool usage.
- Ensure unique request IDs persist through orchestration chains.

### UI & UX

#### `src/components/chat/ChatWindow.tsx`
- Add orchestration state display (e.g., Lucide icons + status text).
- Handle graceful recovery for individual tool failures (Search fail != Chat crash).
- Improve rendering for citations and multi-tool results.

## Technical Details

- **Intent Detection**: Uses pre-flight regex and light-weight model classification for zero-latency routing where possible.
- **Security**: All tool execution remains server-authoritative with existing RLS and RBAC.
- **Privacy**: Respects existing memory permissions; untrusted inputs (web/files) are handled via existing sanitized pipelines.
- **Performance**: Lightweight orchestration layer; simple questions bypass complex routing to save credits and latency.
