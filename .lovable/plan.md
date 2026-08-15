# Plan - Ultimate Next-Generation AI Platform Upgrade

This plan implements the "Ultimate Next-Generation AI Platform" upgrade for BQ Sqwad AI, transforming it into a unified AI operating environment. We will build a central orchestration layer, a multi-model provider architecture, intelligent routing, and advanced agent/research modes while preserving all existing PWA and Firebase functionality.

## Proposed Changes

### AI Orchestration & Routing
- **Central Intelligence Engine**: Refactor `src/lib/orchestrator.ts` to implement a deep intent detection layer. It will classify requests into TEXT, VISION, IMAGE EDITING/GENERATION, VIDEO, VOICE, DOCUMENT, SEARCH, and AGENT modes.
- **Multi-Model Provider Architecture**: Overhaul `src/lib/ai-gateway.server.ts` to support a provider abstraction where each provider (OpenAI, Gemini, etc.) declares its capabilities (vision, reasoning, coding, etc.).
- **Intelligent Tiered Routing**: Enhance `src/lib/assistant.server.ts` and `src/lib/ai-models.server.ts` to automatically select the best model (Luna/Terra/Sol) based on the detected intent, complexity, and required capabilities.

### Multi-Step Agents & Research
- **Autonomous Agent Mode**: Implement the `task` kind in the orchestrator to support multi-step objectives. The system will create a plan, execute tools, and verify results with high-level progress tracking.
- **Deep Research Mode**: Build a dedicated research pipeline that searches multiple sources, compares data, detects contradictions, and produces structured results with references.

### Integrated Creative Studio
- **Unified Creative Architecture**: Create a shared architecture for image and video generation that respects user-defined consistency (e.g., BQ Sqwad character engine).
- **Storyboard Engine**: Implement a server-side storyboard generator that converts natural language into production-ready scene descriptions (Scene #, Duration, Characters, Camera direction).
- **BQ Sqwad Universe Engine**: Codify official characters (STAR, ELLA, EP, etc.) and locations (LANTLY) into a structured character engine for consistent generation.

### Professional UI & Multimodal Integrity
- **Unified Chat Interface**: Update `ChatWindow.tsx` to handle all orchestrated intents (Device, Route, Task, Research) through a single, consistent UI.
- **Professional File Handling**: Implement a robust upload/processing state in `ChatWindow.tsx` with immediate thumbnails and progress indicators. Ensure raw multimodal data (images/docs) is passed directly to models.
- **Permission-Based Memory**: Build a user-facing memory management UI allowing users to view, edit, and delete what the AI remembers, respecting privacy and explicit permission.

### Device & Phone Assistant
- **Device Action Abstraction**: Harden the existing device action engine in `src/lib/device/intents.ts` to support more actions (brightness, flashlight, etc.) while strictly respecting PWA and browser security boundaries.

## Technical Details
- **Provider Abstraction**: Use a `Map<ProviderId, ProviderCapabilities>` to track what each AI provider can do.
- **Agent Loops**: Support `maxSteps` (up to 10) in `src/routes/api/chat.ts` for autonomous loops using the AI SDK's `onStepFinish` for progress updates.
- **Metadata Integrity**: Ensure `shrinkPart` in `chat.server.ts` preserves essential metadata for images and documents while keeping serialised sizes within Firestore limits.
- **PWA Preservation**: Strictly avoid modifying `sw.js` and `manifest.webmanifest` unless required for the new branding assets.

## User Review Required
- **Branding Assets**: Please confirm if you have new official logos for STAR, ELLA, and other BQ Sqwad characters, or if we should generate them using the engine during the upgrade.
- **API Keys**: Ensure `OPENAI_API_KEY` and `GEMINI_API_KEY` are configured in your environment for the multi-model architecture to function correctly.
