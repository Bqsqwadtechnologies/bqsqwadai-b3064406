# BQ Sqwad AI — AI Orchestration & Multimodal Infrastructure Upgrade

This plan overhauls the AI orchestration layer to provide a centralized, autonomous, and multimodal experience. It ensures intelligent routing across models (Luna/Terra/Sol), enforces multimodal integrity for images and files, and establishes the foundation for deep research and autonomous agent modes.

## User-Facing Changes
- **Unified Intelligence:** The AI better understands intent (e.g., distinguishing between a request for a device action vs. a complex research task).
- **Proactive Model Selection:** Complex tasks automatically use stronger models (Terra/Sol), while simple chat stays cost-efficient (Luna).
- **Reliable Multimodal Input:** Uploaded images and documents are processed as raw visual/data input, fixing "fake" text-marker substitutions.
- **Enhanced Attachment UX:** Visible progress states (Uploading → Ready) and clear error handling for failed uploads.
- **Autonomous Feedback:** When performing multi-step tasks, the AI shows high-level progress (e.g., "Searching...", "Analyzing...") without exposing internal logs.

## Technical Details

### 1. Orchestration Layer (`src/lib/orchestrator.ts`)
- **Intent Expansion:** Add new intent categories for `research`, `task`, and `multimodal`.
- **Intelligent Routing:** Enhance the router to detect complexity signals and force the appropriate model tier (`normal`, `complex`, `extreme`).

### 2. AI Gateway & Models (`src/lib/ai-gateway.server.ts`, `src/lib/ai-models.server.ts`)
- **Capability Detection:** Implement a server-side probe to ensure a model supports the requested feature (vision, search, tools).
- **Fallback Logic:** Harden the failover chain to prevent falling back from a vision-capable model to a text-only model when attachments are present.

### 3. Chat Endpoint (`src/routes/api/chat.ts`)
- **Real Multimodal Construction:** Ensure `streamText` receives raw data for all attachment types (Image, PDF, DOCX, CSV).
- **Task Mode Integration:** Support multi-step execution by enabling tool-calling loops (`stepCountIs(10)` or similar).

### 4. UI/UX Hardening (`src/components/chat/ChatWindow.tsx`)
- **Attachment Lifecycle:** Implement robust state tracking for uploads with "Retry" and "Cancel" capabilities.
- **Agent Status:** Show concise progress indicators for autonomous tasks.

### 5. Memory & Context (`src/lib/memory.server.ts`, `src/lib/chat-context.server.ts`)
- **Fact Retention:** Improve the `rememberFact` tool to better identify when a user is correcting or updating a previously stored fact.

## Verification Plan
- **Automated Checks:** Run `tsgo` for type safety across server functions and components.
- **Manual Verification:**
  - Test complex reasoning prompts (triggering Terra/Sol).
  - Upload multiple files (Image + PDF) and verify multimodal understanding.
  - Verify device action interception (Torch/Brightness) still works instantly.
  - Verify credit reservation/commit flow for paid generations.
