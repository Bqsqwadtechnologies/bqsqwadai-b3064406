# Hardening and Production Grade Implementation Plan

Audited the core systems for BQ Sqwad AI and identified critical hardening tasks for production reliability. This plan focuses on ensuring AI response integrity, expanding the learning ecosystem with adaptive intelligence, and securing administrative operations.

## AI Orchestration & Response Integrity
- **Unique Request ID Propagation**: Ensure every client request generates a unique ID that is passed through the Orchestrator to the AI Gateway and logged in the credits ledger for immutable tracking.
- **Model Fallback & Routing**: Finalize the failover rotation between OpenAI (Luna/Terra/Sol), Gemini, and Claude to maintain 100% availability.
- **Context Preservation**: Strictly enforce user language detection and historical context in all AI turns to prevent "amnesia" and ensure high-accuracy responses.

## Advanced Learning Ecosystem
- **Adaptive Intelligence**: Implement `difficulty` and `explanationStyle` parameters in lesson generation to tailor content from Beginner to Expert levels.
- **No-Repetition Engine**: Strengthen the Firestore-backed deduplication to ensure learners never receive the same lesson topic or learning path plan twice.
- **Subject Taxonomy Studio**: Complete the Admin Subject Studio to allow real-time management of the ~1,100 subjects without requiring code deployments.

## Business & Security Hardening
- **Immutable Credit Ledger**: Reconcile all AI operations (Video Gen, Chat, Studio) against the server-authoritative credit ledger using the unique Request IDs.
- **Zero-Trust Admin Gates**: Enforce step-up biometric authentication for sensitive operations (financial changes, role assignments) in the Admin Control Center.
- **Video Studio Resilience**: Add quota detection and automatic pagination recovery for HeyGen and Veo integrations.

## Technical Details
- Unique IDs: Using UUID v4 generated at the orchestrator level.
- Learning: Firestore queries scoped by `learnerId` and `uid`.
- Credits: Server-side reservation and post-response settlement via `credits.server.ts`.
- Routing: Tier classification based on input length and conversation complexity.
