# Plan: BQ Sqwad AI — Centralized Intelligence Reorganization

The goal is to transform the main chatbot into a central AI workspace while narrowing the Studio's focus to professional video/visual production. We will implement intelligent routing, attachment-aware tool execution, and unified credit handling.

## 1. Intelligence Orchestration & Routing
- Update `src/lib/orchestrator.ts` (client) to detect more intents:
    - **Image Generation/Editing**: Improved signals for background removal, upscaling, etc.
    - **Document AI**: Detect `pdf`, `resume`, `cv`, `summarize`, `extract` with file signals.
    - **Captions**: Detect social media platforms (Instagram, TikTok).
- Enhance `src/lib/orchestrator.server.ts` to include these intents in the server-side plan, ensuring the correct tool is pre-selected.
- Update `src/lib/ai-models.server.ts` to route "Document AI" or "Image Editing" requests to the appropriate reasoning tier (likely "extreme" for multimodal/vision).

## 2. Integrated Tool Execution in `/api/chat`
Modify `src/routes/api/chat.ts` to implement the following tools:
- **`generateImage`**: Call `runImageGeneration` from `studio-actions.server`. Return result in a standard format the UI renders.
- **`editImage`**: Detect operation (background remove, etc.) and call `runImageEdit`.
- **`analyzeDocument`**: Detect file type. Use `readAttachments` (Studio engine) to extract text/content, then provide it to the model for analysis/summarization.
- **`createResume`**: If the user asks to create/polish a resume, call `runResumeGeneration`.
- **`createDocument`**: Call `runDocumentGeneration` for PDFs, Word docs, etc.

## 3. UI Refinement: Chat Workspace
- Update `src/components/chat/ChatWindow.tsx`:
    - Ensure the attachment system (`useComposerAttachments`) correctly handles and previews multiple files.
    - Display tool outputs (images, document links) inline using existing `MessageContent` extensions.
    - Show specific loading labels: "Analyzing document...", "Generating image...", etc.
- Update `src/components/chat/FeatureMenu.tsx`:
    - Group tools as: **CHAT** (General), **CREATE** (Image Gen, Image Edit, Captions), **DOCUMENTS** (Doc AI, PDF AI, Resume), **LEARNING**, **LIVE**, **STUDIO** (Video, Animation).

## 4. Studio Optimization
- Simplify `src/components/studio/StudioWorkbench.tsx`:
    - Focus exclusively on **Video Generation**, **Video Editing**, **Animation**, and professional **Visual FX**.
    - Remove general-purpose document/PDF tools from the Studio interface to reduce redundancy.

## 5. Credit & Security Hardening
- Ensure every tool call in `/api/chat` verifies the user's credit balance before execution.
- Maintain existing credit reservation/settlement logic.
- Verify file ownership and request isolation.

## Technical Details
- **Tool Mapping**: Map natural language intents (e.g. "make this image brighter") to specific tool schema operations (`editImage` with `operation: 'enhance'`).
- **File Flow**: Attachments in chat will be passed as `dataUrl` (base64) to server tools, consistent with the existing Studio action engine.
- **PWA Integrity**: No changes to the service worker or manifest; focus entirely on route and component logic.
