# BQ Sqwad AI Website — Release Runbook

Repository: `bqsqwadai/bqsqwadai-b3064406`, branch `main`.

## Changes in this work

- `src/components/chat/ChatWindow.tsx`: saved assistant messages render image file parts and also fall back to a legacy HTTPS `imageUrl`.
- `src/lib/chat.server.ts`: chat compaction preserves HTTPS image URLs and normalizes legacy `imageUrl` fields into the shared `{ type: "file", mediaType: "image/png", url, filename }` part shape.

Publish through the existing Lovable-connected project. No website build or live test has been run here.

## Firebase rules

Deploy the repository's current `storage.rules` and `firestore.rules` to the Firebase project when publishing the associated rules changes. **Rules committed to the repository do nothing until deployed.** This batch did not modify either rules file.

## Remaining release checks

- Confirm a generated image persists through chat save/reload on the website and is visible in the Android app.
- Add/verify the website admin action to save default usage-billing documents idempotently; it is not implemented in this batch.
- Run the website's lint/build and relevant chat-history tests after source work is complete.
