# Plan: Professional Multimodal AI Input & Image Understanding Fix

This plan overhauls the AI chat pipeline to support genuine multimodal input (images, PDFs, documents), ensuring that files are sent as visual data to vision-capable models rather than simple text markers.

## User Review Required

> [!IMPORTANT]
> The AI chat will now automatically switch to vision-capable models (like `gpt-5.6-sol` or `gemini-3.6-flash`) when an image is attached. This may use more credits than standard text chat.

- **Multimodal Support**: Send actual image data to AI instead of `[Image uploaded]` text.
- **Improved UI**: Better attachment previews, real-time "Analyzing..." status, and retry logic.
- **Robust Routing**: Detect file types (images, PDFs, docs) and route them correctly to models.

## Technical Details

### 1. Unified Multimodal request Structure
- Update `src/routes/api/chat.ts` to handle `parts` in the message structure, supporting both `text` and `file` types.
- Adapt `src/lib/ai-gateway.server.ts` to map multimodal parts to specific provider formats (OpenAI vs. Gemini).

### 2. Vision Model Routing
- Modify `src/lib/assistant.server.ts` to detect attachments and force a higher model tier (e.g., `extreme` or `complex`) that supports vision.
- Update `classifyRoutingTier` in `src/lib/ai-models.server.ts` to include `hasFile` as a strong signal for a vision-capable tier.

### 3. Frontend Enhancement
- Refactor `ChatWindow.tsx` to handle multimodal `sendMessage` calls correctly.
- Implement better attachment rendering in the chat history to display thumbnails.
- Replace generic "Thinking..." with specific states like "Analyzing image..." or "Reading PDF..." based on the input.

### 4. File Handling & Security
- Ensure server-side validation of file sizes and types.
- Maintain existing PWA and Service Worker configurations.

### 5. Credits & Analytics
- Adjust credit calculation to account for image processing costs.
- Log multimodal request performance and success rates.

```mermaid
graph LR
    A[User Input + Image] --> B[Frontend Composer]
    B --> C[API /api/chat]
    C --> D[Assistant Router]
    D --> E[Vision Model]
    E --> F[Streaming Response]
    F --> G[Chat History + UI]
```
