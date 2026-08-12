# BQ Sqwad AI — Android / Google Play release guide

This documents the real state of the Android build. Nothing here is aspirational:
where something still requires a human action or a policy decision, it says so.

## 1. App identity (already in place — do not change)

| Item | Value |
| --- | --- |
| Application ID | `com.bqsqwad.ai` (pre-existing, preserved) |
| App name | BQ Sqwad AI |
| Short description | AI Chat, Voice AI, Learning, Animation and Smart Tools |
| Loaded URL | `https://bqsqwadai.com` (production web app + backend) |
| Launcher icon | adaptive icon, black brand background, existing logo foreground |
| Splash | `res/drawable*/splash.png`, black background, no spinner |

The Android app is a Capacitor shell around the production web app, so it shares
the exact same accounts, Firebase project, credits, pricing and Paystack backend.
There is no second auth, credit or payment system.

## 2. Versioning

`android/variables.gradle` holds:

```
appVersionCode = 1
appVersionName = '1.0.0'
```

Rules: increment `appVersionCode` by 1 for **every** upload to Play (a published
code can never be reused); move `appVersionName` for user-visible releases. Record
each release in `docs/ANDROID_CHANGELOG.md`.

## 3. Release signing (credentials are never committed)

`android/app/build.gradle` reads signing material from, in order:

1. `android/keystore.properties` — git-ignored, local only:

   ```
   storeFile=/absolute/path/to/bqsqwad-upload.jks
   storePassword=...
   keyAlias=bqsqwad-upload
   keyPassword=...
   ```

2. Environment variables on a build machine: `BQ_ANDROID_KEYSTORE`,
   `BQ_ANDROID_KEYSTORE_PASSWORD`, `BQ_ANDROID_KEY_ALIAS`, `BQ_ANDROID_KEY_PASSWORD`.

If neither is present the release build is simply unsigned — no fake signing
config is generated. `*.jks`, `*.keystore` and `keystore.properties` are
git-ignored.

Create the upload key once, on your own machine:

```
keytool -genkey -v -keystore bqsqwad-upload.jks -keyalg RSA -keysize 2048 \
  -validity 10000 -alias bqsqwad-upload
```

Store the keystore and its passwords in a password manager and enable Play App
Signing. Losing the upload key means you can no longer update the listing.

## 4. Building the production artifact

```
bun install
bunx cap sync android
cd android && ./gradlew bundleRelease     # -> app/build/outputs/bundle/release/app-release.aab
```

Play requires the `.aab`; `assembleRelease` (APK) is for local testing only.

## 5. Google Play billing policy — decision required before publishing

BQ Sqwad AI sells digital goods (credit subscriptions, Learning/Business/Companion
plans) through Paystack. Google Play's Payments policy requires Google Play Billing
for in-app purchases of digital content consumed inside the app, with a narrow set
of exemptions. This has **not** been silently "made compliant" — the shell must not
ship a Paystack purchase flow inside the Android app until one of these is chosen:

1. **Google Play Billing** for Android purchases: add a billing plugin, map each
   Play SKU to the existing internal plan id, and grant entitlements only after
   server-side receipt verification against the same credit/subscription tables the
   Paystack webhooks already write. The website keeps Paystack unchanged.
2. **Purchases outside the app**: the Android build hides plan purchase entry points
   and users subscribe on the website. Entitlements sync automatically because the
   account and backend are shared.

Until option 1 is implemented, option 2 is the compliant path. Verify current policy
text at the time of submission — it changes.

## 6. Data safety disclosures (what BQ Sqwad AI actually collects)

| Category | Collected | Purpose | Notes |
| --- | --- | --- | --- |
| Email, name, account id | Yes | Account, auth | Firebase Auth |
| User content (chats, projects, prompts) | Yes | App functionality, AI processing | Stored per user |
| Uploaded files (images, audio, video, documents) | Yes | Feature the user invoked | Stored per user |
| Voice audio | Yes, only while the user runs Voice/Live AI | Transcription and responses | Not recorded in the background |
| Camera frames | Processed while Live Camera is open | Vision responses | Permission requested at first use |
| Approximate/precise location | Only when the user asks for maps/nearby | Feature fulfilment | Permission requested at first use |
| Contacts, phone | Only for an explicit call/SMS command | Device actions | Never uploaded |
| Payment info | Handled by Paystack | Billing | No card data stored by the app |
| App activity / analytics | Yes | Product analytics (GA4) | Aggregate |

Data is encrypted in transit. Account deletion is available in the app; provider API
keys, Firebase Admin credentials and Paystack secrets live only server-side and are
never present in the Android bundle.

## 7. Store listing checklist

- Privacy Policy URL: `https://bqsqwadai.com/privacy`
- Terms URL: `https://bqsqwadai.com/terms`
- Support/contact: `https://bqsqwadai.com/contact`
- Account deletion URL: `https://bqsqwadai.com/settings`
- Content rating questionnaire, target audience, and ads declaration: none served.