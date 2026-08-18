# Plan: BQ Sqwad AI — AI Live Voice & Live Camera Performance Upgrade

Upgrade the AI Live Voice and AI Live Camera features with improved accuracy, lower latency, and a professional multimodal UI, while preserving the existing core engine.

## User-facing changes

- **Improved Voice Accuracy**: The assistant will hear you more clearly, including support for Nigerian Pidgin, Chinese, and other languages with automatic detection.
- **Faster Responses**: Optimized AI pipeline for near-instant replies after you finish speaking.
- **New Professional Visualization**: The old red waveform is replaced by a soft, glowing AI orb that responds to your actual voice level in real-time.
- **Natural Interruption**: You can naturally speak over the AI to change the subject or stop its response.
- **Automatic Transcription**: No more manual buttons — just speak and the AI understands.
- **Cinematic Live Camera**: A new wide-screen layout for Live Camera with integrated settings for camera and microphone selection.
- **Focused Interaction**: The text chat box automatically minimizes during live voice sessions to give you a full-screen immersive experience.

## Technical details

- **Voice Engine (`use-voice-engine.ts`)**:
  - Enforce "Fast Response Mode" (480ms endpointing) for all live sessions.
  - Refine Voice Activity Detection (VAD) thresholds (`SPEECH_MARGIN`, `SPEECH_FLOOR`) for better background noise rejection.
  - Optimize `runTurn` to parallelize authentication, vision frame capture, and transcription.
  - Implement robust barge-in detection with adaptive noise floor monitoring.
- **Intelligence (`voice-turn.ts`)**:
  - Ensure the system authoritative routing defaults to the `GPT-5.6 Luna` model for low-latency multimodal reasoning.
  - Update system prompts to emphasize natural, concise, spoken-friendly responses without markdown or emojis.
- **Visualization (`VoiceVisualizer.tsx`)**:
  - Remove legacy bar-based visualization.
  - Implement a `framer-motion` based organic orb with:
    - **Listening**: Soft emerald pulse scaling with real-time mic amplitude.
    - **Processing**: Amber "thinking" shimmer/rotation.
    - **Speaking**: Neon-blue ripple synchronized with TTS playback level.
- **UI/UX Architecture**:
  - **`LiveAssistant.tsx`**: Coordinate state between voice engine and visualizer; remove legacy red waveform references.
  - **`LiveCameraView.tsx`**: Refactor layout to `aspect-video` for cinematic feel; add `CameraSettingsOverlay` for local device control.
  - **`ChatWindow.tsx`**: Add `isLiveActive` context check to hide `PromptInput` when the live assistant is in use.
- **STT Pipeline (`transcribe.ts`)**:
  - Confirm OpenAI Whisper endpoint is configured for automatic language detection to support Pidgin/Multilingual inputs.

## Constraints & Preservation
- **DO NOT** rebuild the voice engine; improve the existing one.
- **DO NOT** modify General AI, Video Generator, or Admin Dashboard.
- **DO NOT** expose API keys in the frontend.
- **DO NOT** change the BQ Sqwad AI logo.
