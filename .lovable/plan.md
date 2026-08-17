# Production Hardening and Advanced Features Plan

## Overview
This plan outlines the steps to professionally harden the BQ Sqwad AI application, improve the AI architecture, and completely enhance the Learning and Admin systems as requested.

## 1. Global Production Audit and Fixes
- **Audit & Repair:** Fix TypeScript errors, console errors, and dead buttons.
- **Loading States:** Ensure all interactive elements have correct loading and fallback states.
- **State Sync:** Resolve race conditions and duplicate requests.
- **Mobile UX:** Audit and fix layout overflows on Android.

## 2. AI Architecture Enhancements
- **Unique IDs:** Ensure every request has a unique message ID and requestId.
- **Context Integrity:** Prevent the AI from answering older messages by enforcing strict ordering.
- **UI Actions:** Add/Hardened support for stop generation, regenerate, edit/resend, copy, share, and delete.

## 3. Advanced Learning System (The "Tutor Engine")
- **Subject Intelligence:** Integrate the ~1,100 subject taxonomy from `learning-taxonomy-seed.ts` more deeply into the lesson generation prompt.
- **Adaptive Difficulty:** Track learner performance (scores/history) to automatically adjust difficulty levels (Beginner to Expert).
- **Active Recall:** Add UI and logic for flashcards, quick quizzes, and timed practice sessions.
- **No-Repetition Engine:** Store topic-level fingerprints to ensure the AI provides deeper explanations or new examples instead of repeating content.
- **Learning Dashboard:** Create a professional dashboard showing streak, accuracy, weak subjects, and progress.

## 4. Admin Control Center (Professional Grade)
- **Live Analytics:** Ensure all charts (revenue, usage, tokens) use real Firestore data.
- **User Management:** Enable real-time suspension, role management, and credit adjustments.
- **Pricing Security:** Implement server-side confirmation for pricing changes with a history log.
- **Health Monitoring:** Connect the monitoring panel to real error logs and provider status metrics.

## 5. System Hardening
- **Video Studio:** Harden HeyGen integration, handling pagination and avatar validation.
- **Credit Security:** Enforce server-authoritative credit checks for every premium operation.
- **PWA/Offline:** Verify service worker caching strategies to exclude private data while providing a professional offline fallback.

## Technical Details
- **Backend:** Firestore transactions for credit movement.
- **AI:** central `runAssistant` and `selectAssistant` in `assistant.server.ts` for unified routing.
- **Components:** Modularize `LearningWindow`, `AdminSecurity`, and `AdminAnalytics`.
