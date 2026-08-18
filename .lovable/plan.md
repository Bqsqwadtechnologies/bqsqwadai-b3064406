# Plan: BQ Sqwad AI Live Talking Avatars & Performance Restoration

Restore and enhance the Live Talking Avatar system using BQ Sqwad character assets with real-time audio-driven lip-sync and optimized video generation.

## User Review Required

> [!IMPORTANT]
> The talking avatar system will use high-fidelity image-based animation. While this provides excellent real-time responsiveness, it is an approximation of lip-sync. For full cinematic talking videos, use the HeyGen Studio.

- **Avatar Selection**: Will you be providing the source image paths for EP, Ziking, Star, Goodshina, and Ella, or should I use placeholders from the existing asset structure?
- **Live Mode Layout**: The avatar will appear as an overlay in Live Camera mode. Is the current bottom-right positioning acceptable?

## Proposed Changes

### AI Live & Avatars
- **Talking Avatar Engine**: Update `PresenterAvatar.tsx` to support the five BQ Sqwad characters (EP, Ziking, Star, Goodshina, Ella).
- **Lip-Sync Restoration**: Implement audio-reactive mouth movement and subtle idle animations (breathing, eye movement) driven by the `use-voice-engine.ts` hook.
- **State Indicators**: Add clear visual feedback for "Listening", "Thinking", and "Speaking" states on the avatar overlay.
- **Character Sync**: Ensure voice selection (male/female) automatically matches the selected character's gender.

### Studio & Video Generator
- **HeyGen Optimization**: Lock HeyGen as the sole video provider. Ensure the "Video Agent" and "Avatar III" models are correctly routed in `heygen.server.ts`.
- **Quality Tiers**: Update all UI and server-side pricing to reflect the approved tiers: STANDARD (7), 1080P (10), 2K (13), 4K (16) credits per second.
- **Upload Scaling**: Remove the 4-file cap; scale allowed uploads dynamically (1 file per 20 credits in balance, up to 100).

### Performance & Security
- **Ultra-Fast Voice**: Verify VAD (Voice Activity Detection) is tuned to ~480ms for instant "barge-in" support.
- **Credit Hardening**: Ensure mandatory reasoning for all admin-initiated credit adjustments is enforced in the ledger.

## Technical Details

- **Animation**: Using `requestAnimationFrame` to sample the `AudioContext` amplitude from the voice engine at ~60fps for smooth mouth scaling.
- **Storage**: BQ character assets should be stored in `src/assets/` to ensure they are bundled correctly.
- **Server Functions**: All credit calculations and HeyGen API calls remain server-authoritative in `src/lib/heygen-actions.server.ts`.
