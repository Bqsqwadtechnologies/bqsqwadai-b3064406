# BQ Sqwad AI — Firebase Storage deployment

## Canonical project and bucket
- Firebase project: `bqsqwadai`
- Storage bucket configured in the website client: `bqsqwadai.firebasestorage.app`
- Storage rules source: `storage.rules`
- Firebase CLI configuration: `firebase.json`

## Automatic deployment
The `Deploy Firebase Storage rules` workflow runs on `main` when `storage.rules`, `firebase.json`, or the workflow changes. It can also be dispatched manually from GitHub Actions. It deploys **Storage rules only**. It does not deploy Firestore rules or modify the Firebase bucket's provisioning, region, billing, or App Check settings.

Required GitHub Actions repository secret:
- `FIREBASE_SERVICE_ACCOUNT`: complete service-account JSON for project `bqsqwadai`, with permission to deploy Firebase Storage rules.

The workflow verifies that the secret is present and its `project_id` equals `bqsqwadai` before attempting deployment. The secret must be added in GitHub repository Settings → Secrets and variables → Actions. Never commit the JSON into the repository.

## Rules and storage paths
- `auth-background/**`: public read, verified owner-admin write.
- `chat-background/**`: public read, verified owner-admin write for the shared Main Chat background.
- `branding/notification-logo/**`: public read, verified owner-admin image uploads (PNG/JPEG/WebP, max 5 MiB).
- `users/{uid}/uploads/**`: owner-only access, max 25 MiB.
- `users/{uid}/generated-files/**`: owner-only access, max 50 MiB.
- `avatars/{uid}/**`: signed-in reads, owner-only image writes (max 5 MiB).

The same Storage rules are maintained in the Android repository so both clients use matching permissions. Storage objects and profile metadata only synchronize when both clients use the same Firebase project/bucket and persist the same object URL/path in the shared profile or chat record.

## Verification
After a successful workflow run:
1. In Firebase Console → Storage, confirm the bucket exists and Storage is enabled.
2. Test owner upload/read/delete under the allowed user prefixes.
3. Confirm a different signed-in user cannot read or write another user's private uploads.
4. Confirm an ordinary non-admin cannot overwrite auth backgrounds, Main Chat backgrounds, or notification branding.
5. Test wallpaper and notification-logo updates from the website and verify the Android client sees the same published object.
6. Do not treat the rules as deployed unless the GitHub Actions run is green.

## Current limitation
A workflow run on 2026-10-28 failed at credential validation because `FIREBASE_SERVICE_ACCOUNT` was empty. The code and workflow are prepared, but the actual Firebase deployment cannot succeed until the secret is configured.
