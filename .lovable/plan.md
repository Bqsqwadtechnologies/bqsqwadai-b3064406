# BQ Sqwad AI — Final Main Chat Intelligence + AI Life Mathis Fix

This plan refines the BQ Sqwad AI experience by streamlining the main chat interface, implementing intelligent tool routing, hardening message processing reliability, and standardizing the "AI Life Mathis" feature naming and identity.

## User Interface & Experience
- **Clean Main Chat**: Remove the horizontal toolbar of specific tool buttons (Image, PDF, Doc, etc.) from the chat composer. The interface will now be a single, intelligent conversation entry point.
- **Unified Feature Menu**: Maintain the `+` (plus/cross) menu for accessing dedicated experiences like AI Live Camera, AI Live Voice, and AI Life Mathis.
- **AI Life Mathis Rebranding**: 
    - Standardize the name to "AI Life Mathis" across the entire application (Navigation, Feature Cards, Page Titles, Tooltips).
    - Remove large explanatory descriptions like "Solve any type of maths in the world" to maintain a professional, clean interface.
- **Hardened Chat Composer**: Ensure the composer correctly handles long/short messages, questions, and specific intent keywords without dropping requests.
- **State-Aware UI**: Replace generic "Processing..." toasts with proper message states (sending, processing, streaming, completed, failed) and provide a "Retry" mechanism for failed requests that preserves the user's original text.

## Intelligent Routing
- **Automatic Intent Detection**: The AI will automatically route requests to the appropriate internal capability (Image Generation, Document Analysis, Resume AI, etc.) based on the user's message and attachments.
- **Integrated Workspace**: Results from specialized tools (like a generated image or PDF summary) will appear directly within the main conversation flow, providing a seamless "One AI" experience.

## Reliability & Performance
- **Zero Message Loss**: Ensure every valid message enters the processing pipeline. The composer will only clear after a message is successfully registered.
- **Improved Context Management**: Harden the history synchronization between client and server to prevent context loss or duplicate charges.
- **Failover & Error Handling**: Implement graceful degradation and useful error messages for service interruptions, ensuring the user is never left with a silent failure.

## Technical Details
- **`src/lib/modes.ts` & `src/components/chat/FeatureMenu.tsx`**: Update all "AI Math/Maths" references to "AI Life Mathis".
- **`src/components/chat/ChatWindow.tsx` & `src/components/chat/PersonaChat.tsx`**:
    - Remove the hardcoded toolbelt buttons above the composer.
    - Implement a "Retry" system that persists failed user messages.
    - Ensure `sendMessage` handles orchestration plans correctly for all intents.
- **`src/lib/orchestrator.ts`**: Refine the client-side intent detection for image/document tasks to ensure they flow into the model's tool-handling path instead of being intercepted by UI placeholders.
- **`src/routes/api/chat.ts`**: Harder idempotency checks and improved server-side routing logic.
- **Global Search & Replace**: Audit the codebase for "AI Math", "AI Maths", and "AI Life Maths" and unify under "AI Life Mathis".
