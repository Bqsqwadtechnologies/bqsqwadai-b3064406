# Centralizing AI Capabilities: Chat-First Intelligent Workspace

This plan reorganizes BQ Sqwad AI to make the main chatbot the central entry point for all general-purpose AI tasks (Image, Document, PDF, Resume), while focusing Studio on high-end video and visual production.

## 1. Central Intelligence Router (`src/lib/orchestrator.ts`)
- Upgrade intent recognition to handle:
  - **Image Gen/Edit**: Detect "generate image", "edit photo", "remove background".
  - **Document/PDF**: Detect "summarize PDF", "analyze document", "read file".
  - **Resume**: Detect "create CV", "improve resume".
  - **Caption**: Detect "write Instagram caption".
- Ensure router considers attachments (e.g., Image + "remove background" = Image Edit).

## 2. Integrated Chat Capabilities (`src/routes/api/chat.ts`)
- Add **AI Tools** to the streaming chat handler:
  - `generateImage`: Calls `runImageGeneration` from Studio backend.
  - `editImage`: Calls `runImageEdit` from Studio backend.
  - `analyzeDocument`: Handles PDF/Document text extraction and analysis.
  - `createResume`: Generates professional CVs using existing resume logic.
- Ensure tool results (images, docs, text) are rendered directly in the conversation.

## 3. UI Refinement (`src/components/chat/ChatWindow.tsx`)
- **Header Standard**: Logo only on left, `[X/+]` and `[⋮]` on right.
- **X/Plus Menu**: Reorganize into logical categories:
  - **CHAT**: General AI.
  - **CREATE**: Image Gen, Image Edit, Captions.
  - **DOCS**: Document AI, PDF AI, Resume AI.
  - **LIVE**: Voice, Camera.
  - **STUDIO**: Video Gen, Video Edit, Animation.
- **Composer Improvements**: Ensure attachments are visible and clearly linked to the current request.

## 4. Studio Focused Workspace (`src/routes/studio.tsx`)
- Simplify Studio navigation:
  - Keep: Video Generation, Video Editing, Animation, Captions.
  - Move to Chat: PDF, Resume, Document, General Image Gen.
- Maintain shared backend services so Image Editing and Captions are available in both Chat and Studio.

## 5. PWA & Mobile Stabilization
- Fix Android 15 edge-to-edge issues and safe area handling.
- Verify Service Worker registration at the root scope for full PWA functionality.

## Technical Requirements
- Reuse all existing Firebase, Supabase, and AI Gateway configurations.
- Maintain strict credit tracking: each tool call in chat must deduct the correct feature-specific credits.
- Ensure failed AI operations auto-refund reserved credits.

