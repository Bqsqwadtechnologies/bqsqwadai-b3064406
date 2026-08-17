# Plan: BQ Sqwad AI Voice & Orchestration Upgrade

Harden the AI orchestration layer and upgrade the Voice/Live systems for production-grade reliability, multi-language accuracy, and natural interaction.

## Improvements

### AI Orchestration & Routing
- Enforce strict capability matching in `src/lib/assistant.server.ts` (e.g., vision for images, toolCalling for research).
- Implement server-side intent classification in `src/lib/orchestrator.server.ts` to route between Normal, Complex (Terra), and Extreme (Sol) tiers.
- Harden `src/routes/api/chat.ts` with UID-based idempotency keys and plan-based credit reconciliation.

### Voice & Live Conversation
- Upgrade `src/hooks/use-voice-engine.ts` with Fast Response Mode (480ms VAD) and natural barge-in support.
- Refactor `src/lib/live/live-context.tsx` to use the authoritative `useVoiceEngine` for unified audio management.
- Update `src/routes/api/voice-turn.ts` to preserve user language (Pidgin, Igbo, Yoruba, etc.) and integrate with real web search.
- Implement isolated session recovery: Live failures will show a status message but won't crash the main app.

### Mobile & Production Hardening
- Optimize PWA/Android permissions for microphone and camera.
- Release all audio/camera resources on logout, navigation, or app backgrounding.
- Add admin monitoring for Live session latency and provider failures.

## Technical Details

- **Routing:** Tiers LUNA (1.0x), TERRA (3.0x), SOL (8.0x) based on `RoutingTier`.
- **Latency:** Chunked TTS streaming with 1.25x default rate; VAD adaptive noise floor.
- **Context:** Unified Firestore history sync across all surfaces.
- **Security:** Zero-exposure of API keys; server-authoritative credit checks.
