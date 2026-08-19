# Unified AI Voice, Camera, and Life Mathis Advancement Plan

Consolidate AI Voice, Camera, and specialised workspaces (Mathis, Companion) into a unified, high-performance architecture powered by a single central AI core. Standardize voice consistency, optimize response speeds, and implement seamless background capabilities.

## User Experience
- **Immediate Chat Access**: Ensure the app opens directly to the main chat without splash screens or delays.
- **Unified Voice Identity**: Maintain a consistent selected voice (Male/Female) across all features (Voice, Camera, Mathis, Companion).
- **Fast Multimodal Response**: Optimized "Fast Response Mode" for Voice/Camera with low-latency VAD (480ms) and streaming TTS.
- **Natural Dictation**: Smooth "Speak -> Live Transcript -> Pause -> Process -> Manual Send" workflow in main chat.
- **Background Voice**: Capability to continue voice interactions when the app is in the background or screen is off (where platform-supported).

## Technical Details

### 1. Central AI Core Integration
- **`src/lib/orchestrator.ts`**: Verify all entries point to the central AI core. Ensure intents like "solve this math problem" route to `lifematters` while sharing the same underlying model and context.
- **`src/routes/api/chat.ts`**: Ensure persona-specific prompts (`PERSONA_PROMPTS`) are consistent with the "BQ Sqwad AI" identity.

### 2. Voice Consistency & Persistence
- **`src/lib/voice-preference.ts`**: Ensure `applyVoicePreference` is called on app startup and whenever a voice is changed.
- **`src/hooks/use-voice-engine.ts`**: Verify it pulls from the authoritative `settings.voiceId` to prevent random voice switching.
- **`src/lib/speech.ts`**: Centralize `activeVoiceId` and ensure `speakText` and `createSpeechStream` always respect it.

### 3. Response Latency & VAD Optimization
- **`src/hooks/use-voice-engine.ts`**: 
    - Enforce `FAST_END_SILENCE_MS = 480` as the default.
    - Ensure `createSpeechStream` starts playback on the first sentence chunk.
- **`src/hooks/use-dictation.ts`**: Align silence thresholds for "Auto-transcribe" to feel natural but snappy.

### 4. Background Voice Capability
- **`src/hooks/use-voice-engine.ts`**: Implement handling for `visibilitychange` to keep the audio context and stream alive where permitted.
- **`public/sw.js`**: (If needed) add basic support for keeping sessions active during background transitions.
- **Permissions**: Ensure explicit user consent for background mic usage if the platform requires a separate permission.

### 5. AI Life Mathis & Companion Stabilization
- **`src/routes/lifematters.tsx`** & **`src/routes/companion.tsx`**: 
    - Ensure they use the unified `PersonaChat` component.
    - Confirm they inherit the global voice settings and speech engine optimizations.

### 6. Main Chat Reliability
- **`src/components/chat/ChatWindow.tsx`**:
    - Fix message "swallowing": ensure `sendMessage` state transitions (IDLE -> SENDING -> PROCESSING -> STREAMING) are always visible.
    - Preserve user message in UI even if the backend returns an error.
    - Add "Retry" functionality to the message bubble itself on failure.

### 7. Global UI & Accessibility
- **Responsive Layouts**: Audit `LiveVoiceView.tsx` and `LiveCameraView.tsx` for foldables and various tablet aspect ratios.
- **Keyboard Pinning**: Re-verify zero-gap pinning for the composer across different mobile browsers.

## Acceptance Criteria
- [ ] App opens to Chat without any intro delay.
- [ ] Voice selection (Male/Female) stays fixed across Voice, Camera, and Companion.
- [ ] Voice VAD triggers processing within ~500ms of user silence.
- [ ] Voice replies start within ~1s of processing (streaming TTS).
- [ ] Camera correctly identifies objects and maintains conversation context.
- [ ] Background voice interaction stays active when the screen is locked (Android/Browser permitting).
- [ ] AI Life Mathis solves a math problem via voice/camera.
- [ ] No internal model names (GPT-4, etc.) are shown to the user.
