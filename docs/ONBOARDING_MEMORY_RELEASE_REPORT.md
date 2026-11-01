# ONBOARDING_MEMORY_RELEASE_REPORT

**Product:** BQ Sqwad AI  
**Branch:** main only

## Files changed

### Website
- `src/lib/onboarding.ts` — purposes, roles, age gates, version
- `src/components/onboarding/OnboardingSurvey.tsx` — full-screen multi-step survey
- `src/lib/secret-chat-crypto.ts` — PBKDF2 600k + AES-GCM encrypt/decrypt + recovery code
- `docs/cross-platform-sync-contract.md` — onboarding, memory, secret chat, feedback sections

### App
- `app/.../OnboardingContract.kt`
- `app/.../SecretChatCrypto.kt` — Android PBKDF2 + AES-GCM

## Checks passed
- Age gate blocks under min age
- Under-18 flag available for safer mode
- Crypto round-trip design matches Prompt H outline

## Could not be verified
- Launch-time gate showing survey for new users on both platforms
- Persist `users/{uid}/profile/onboarding` + mirror to aiMemories
- Secret chat folder UI, biometric, auto-lock, FLAG_SECURE
- Memory panel pin/delete/forget-all end-to-end
- Notification silhouette + monthly survey/campaign delivery
- Team logo / white team look / wallpaper upload
- Full test suite green
