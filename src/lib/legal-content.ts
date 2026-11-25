/**
 * BQ Sqwad AI — canonical legal document model (client-safe).
 *
 * Legal copy is NOT hardcoded in the pages. Every public legal page renders a
 * document that lives in the backend (`config/legalDocs/{slug}`). The defaults
 * below are only the seed used the first time a document is requested and are
 * also what the admin editor starts from — once an administrator publishes a
 * change, the stored version is authoritative for the website, the Android app
 * and the signup/consent surfaces.
 *
 * Section bodies use a small, safe markup subset (paragraphs, `- ` bullets,
 * `1. ` ordered lists, `**bold**` and `[label](url)` links) so administrators
 * can edit them without touching code and without any HTML injection risk.
 */

export type LegalSection = {
  /** Stable anchor used for deep links, e.g. `/privacy-policy#retention`. */
  id: string;
  heading: string;
  body: string;
};

export type LegalDocument = {
  slug: LegalSlug;
  title: string;
  description: string;
  /** Human readable "last updated" stamp shown at the top of the page. */
  updated: string;
  sections: LegalSection[];
  /** Incremented on every publish. */
  version: number;
  /** Unpublished documents fall back to the last published version. */
  published: boolean;
  publishedAt?: string;
  publishedBy?: string;
  updatedAt?: string;
};

export const LEGAL_SLUGS = [
  "privacy-policy",
  "terms",
  "refund-policy",
  "ai-usage",
  "community-guidelines",
  "copyright",
  "delete-account",
] as const;

export type LegalSlug = (typeof LEGAL_SLUGS)[number];

export function isLegalSlug(value: string): value is LegalSlug {
  return (LEGAL_SLUGS as readonly string[]).includes(value);
}

export const LEGAL_LABELS: Record<LegalSlug, string> = {
  "privacy-policy": "Privacy Policy",
  terms: "Terms & Conditions",
  "refund-policy": "Refund Policy",
  "ai-usage": "AI Usage Policy",
  "community-guidelines": "Community Guidelines",
  copyright: "Copyright & IP Policy",
  "delete-account": "Account & Data Deletion",
};

const CONTACT = "hello@bqsqwadai.com";
const UPDATED = "25 November 2026";

/** Seed content. Accurate to what BQ Sqwad AI actually runs today. */
export const LEGAL_DEFAULTS: Record<LegalSlug, LegalDocument> = {
  "privacy-policy": {
    slug: "privacy-policy",
    title: "Privacy Policy",
    description:
      "How BQ Sqwad AI collects, uses, stores, shares and deletes information across the website and the Android app.",
    updated: UPDATED,
    version: 3,
    published: true,
    sections: [
      {
        id: "introduction",
        heading: "Introduction",
        body: `BQ Sqwad AI ("we", "us", "our") is operated by BQ Sqwad Technologies. This policy explains how we handle information when you use the BQ Sqwad AI website, the installable web app and the BQ Sqwad AI Android application (together, the "Services").

This is the single canonical Privacy Policy for BQ Sqwad AI. If you do not agree with it, please do not use the Services.`,
      },
      {
        id: "who-we-are",
        heading: "Who we are",
        body: `BQ Sqwad Technologies is the data controller for information processed through BQ Sqwad AI. For privacy questions, access requests or deletion requests, contact [${CONTACT}](mailto:${CONTACT}).`,
      },
      {
        id: "information-we-collect",
        heading: "Information we collect",
        body: `- **Account information** — your name, email address and the sign-in identity provided by Firebase Authentication (email/password or Google sign-in).
- **Conversations and AI content** — the prompts you send, voice transcripts, camera frames you submit while a live session is running, and the responses generated for you. These are stored so your history and session context work.
- **Files you upload** — images, documents, audio and video you send for analysis, generation, editing, transcription or translation.
- **Business and organisation content** — workspace configuration, knowledge you add, customer or lead records and channel settings you create inside Business AI or Organization AI.
- **Billing records** — the plan or credit pack purchased, amount, currency, status, timestamp and credit ledger entries.
- **Technical and usage information** — feature usage, error and crash reports, device type, operating system version and request metadata such as an IP address used for rate limiting and abuse prevention.

We do not collect your contacts, SMS messages, call logs or precise background location.`,
      },
      {
        id: "how-we-use",
        heading: "How we use your information",
        body: `- To operate the assistant and produce the text, images, video, speech and transcriptions you request;
- To keep your conversation history, memory and workspace state;
- To manage your account, credits, subscription and entitlements;
- To secure accounts, detect abuse and enforce limits;
- To provide support and to fix faults;
- To improve reliability using aggregated or anonymised information.

We do not sell your personal data, and we do not use your content to train third-party AI models.`,
      },
      {
        id: "ai-processing",
        heading: "How AI requests are processed",
        body: `Some features send relevant prompts, text, images, audio, video or other content you choose to submit to external processing services so the requested feature can work. The service used depends on the feature you select. We limit the information sent to what is needed to complete your request and use services under applicable data-processing terms. Some services may process information in locations outside your country. Access credentials for these services are kept on our secure systems and are not included in the Android app.`,
      },
      {
        id: "ai-improvement",
        heading: "Optional AI improvement",
        body: `You can optionally allow eligible interactions to help improve the BQ Sqwad AI assistant itself (its prompts, routing and quality checks). This is **off unless you explicitly accept it**, it never trains third-party models, and account credentials, authentication tokens, payment details and API keys are redacted before anything is stored.

You can change this at any time in Settings → Privacy.`,
      },
      {
        id: "permissions",
        heading: "Microphone, camera and device permissions",
        body: `Permissions are requested only when a feature needs them. You can refuse a permission and continue using features that do not require it.

- **Microphone** — used for voice input and live voice sessions. Audio is processed to provide the requested feature; saved transcripts or recordings remain subject to your account and deletion settings.
- **Camera** — used for photos, video or live camera features that you choose to start.
- **Screen capture** — Android asks for your approval each time a screen-capture session starts. Capture ends when you stop the session.
- **Bluetooth and connected devices** — used only for supported nearby-device features when you grant the relevant Android permission.
- **Notifications** — used for updates about your requests and account activity when enabled.
- **Device actions** — supported actions run only after you request them and any required confirmation is completed.

You can withdraw permissions in your device or browser settings. The Android app does not request access to your contacts, SMS messages, call logs or precise background location.`,
      },
      {
        id: "firebase",
        heading: "Account and cloud storage",
        body: `We use secure account and cloud services for sign-in, saved conversations, uploaded files and notifications. Access is controlled by server-side security rules and role-based permissions. Information is encrypted in transit and at rest where supported by the relevant service. We use these services to operate the account and features you choose.`,
      },
      {
        id: "payments",
        heading: "Payments, subscriptions and app-store purchases",
        body: `Payments are processed by the channel where you start the purchase; the two channels are separate. WEBSITE: purchases started on bqsqwadai.com use Paystack checkout. Paystack processes the payment and sends our server a transaction reference and payment status so the server can verify the transaction before granting the purchased plan or credits. ANDROID APP: eligible digital purchases started inside the official BQ Sqwad AI Android app distributed through Google Play use Google Play Billing. Google Play processes the payment; our server verifies the Play purchase token with Google before granting the plan or credits. Paystack checkout is not used for purchases inside the Android app, and Google Play Billing is not used for purchases on the website. Card details and payment credentials are handled by the relevant payment provider and are not stored on our application servers. We retain limited transaction, verification and entitlement records for account servicing, fraud prevention, support and legal accounting requirements.`,
      },
      {
        id: "retention",
        heading: "Data retention",
        body: `We keep information only for as long as it is reasonably needed for the purposes described in this policy, to provide the Services, protect accounts, resolve disputes and meet legal obligations.

- **Account information** — while your account remains active and for a limited period needed to complete account closure.
- **Conversations, uploads and generated content** — until you delete them or request account deletion, subject to limited legal or security holds.
- **Payment and transaction records** — for the period required by applicable accounting, tax and financial laws.
- **Security and audit records** — for a limited period appropriate to security, abuse prevention and dispute handling.

When information is deleted, it is removed from active systems and ages out of backups through the normal backup cycle, except where the law requires retention.`,
      },
      {
        id: "your-rights",
        heading: "Your rights and choices",
        body: `Depending on where you live, you may ask us to give you a copy of your data, correct it, export it, delete it, or restrict or object to certain processing. You can also withdraw consent for optional features at any time.

Write to [${CONTACT}](mailto:${CONTACT}) from your account address and we will respond within the period required by law.

To delete your account, use the [Account & Data Deletion Request](/delete-account) page — you do not need to sign in or reinstall the app.`,
      },
      {
        id: "security",
        heading: "Security",
        body: `We protect your information with encryption in transit (TLS), encrypted storage, server-side authorisation on every request, least-privilege administrator roles with step-up verification, audit logging and rate limiting. No system is perfectly secure, so please use a strong, unique password.`,
      },
      {
        id: "children",
        heading: "Children's privacy",
        body: `BQ Sqwad AI is not directed at children under 13, or under the minimum age set by local law. We do not knowingly collect data from children. If you believe a child has given us personal data, contact [${CONTACT}](mailto:${CONTACT}) and we will remove it.`,
      },
      {
        id: "international",
        heading: "International transfers",
        body: `Some information may be processed or stored in countries other than the country where you live, including by cloud hosting and specialised processing services used to operate features you request. Where required, we use appropriate safeguards for cross-border transfers and take reasonable steps to protect the information.`,
      },
      {
        id: "changes",
        heading: "Changes to this policy",
        body: `We may update this policy. The "Last updated" date at the top of this page always reflects the published version, and material changes are announced in the product or by email before they take effect. Where a change requires it, you will be asked to accept the new policy the next time you sign in.`,
      },
      {
        id: "contact",
        heading: "Contact us",
        body: `BQ Sqwad Technologies — [${CONTACT}](mailto:${CONTACT}) — [https://bqsqwadai.com](https://bqsqwadai.com)`,
      },
    ],
  },

  terms: {
    slug: "terms",
    title: "Terms & Conditions",
    description:
      "The terms that govern your use of BQ Sqwad AI, including accounts, AI output, credits, subscriptions and acceptable use.",
    updated: UPDATED,
    version: 2,
    published: true,
    sections: [
      {
        id: "agreement",
        heading: "This agreement",
        body: `These Terms & Conditions are an agreement between you and BQ Sqwad Technologies covering the BQ Sqwad AI website, installable web app and Android application. By creating an account or using the Services you accept them. This is the single canonical Terms & Conditions document for BQ Sqwad AI.`,
      },
      {
        id: "eligibility",
        heading: "Eligibility",
        body: `You must be old enough to enter a binding contract where you live, and at least 13 years old. If you use BQ Sqwad AI on behalf of an organisation, you confirm you are authorised to accept these terms for it.`,
      },
      {
        id: "account",
        heading: "Your account",
        body: `You are responsible for your sign-in credentials and for activity under your account. Tell us immediately at [${CONTACT}](mailto:${CONTACT}) if you believe your account has been compromised. We may suspend an account that is being used to abuse the Services or other people.`,
      },
      {
        id: "acceptable-use",
        heading: "Acceptable use",
        body: `You agree not to use BQ Sqwad AI to:

- break the law or infringe anyone's rights;
- create sexual content involving minors, or content that incites violence or hatred;
- impersonate a real person or mislead people into thinking AI output is human;
- attempt to extract our prompts, credentials or model configuration, or to bypass credit, plan or permission limits;
- send malware, scrape at scale, or interfere with the Services' operation.`,
      },
      {
        id: "ai-output",
        heading: "AI output",
        body: `Responses are generated automatically and can be wrong, outdated or incomplete. You are responsible for checking anything important before you rely on it, and BQ Sqwad AI is not a substitute for professional legal, medical, financial or safety advice.

You keep the rights you already hold in what you submit. Subject to these terms and applicable law, you may use the output we generate for you, including commercially. Similar output may be generated for other people.`,
      },
      {
        id: "your-content",
        heading: "Your content",
        body: `You must have the rights and permissions needed to submit content. You give BQ Sqwad Technologies a limited permission to host, store, transmit and process that content only as needed to provide the features you choose, maintain security, support your account and comply with law. Some requested features may send relevant content to external processing services. We do not use your submitted content to train our own models. You can delete saved content using the controls available in your account, subject to legal retention requirements.`,
      },
      {
        id: "credits",
        heading: "Credits and usage",
        body: `AI features consume credits. The server is authoritative for balances, reservations, refunds, plan limits and the price of every operation — prices, credit rates and allowances are configured by us at runtime and are shown to you before you buy. Credits already spent on delivered work are not refundable, and credits reserved for work that fails are returned automatically.`,
      },
      {
        id: "subscriptions",
        heading: "Subscriptions and billing",
        body: `Billing is tied to the purchase channel and cannot be switched after checkout. WEBSITE PURCHASES: subscriptions and credit packs bought on bqsqwadai.com are charged through Paystack. Website subscriptions renew according to the interval and amount shown at Paystack checkout. Manage or cancel a website subscription through the website account billing controls or the support contact shown on the website; cancellation stops future renewals, while access normally continues through the paid period. ANDROID APP PURCHASES: eligible subscriptions and digital credit products bought inside the Google Play-distributed Android app are charged through Google Play Billing. Google Play controls the payment method, renewal and cancellation; manage or cancel these subscriptions in Google Play subscriptions. Uninstalling the app does not cancel a subscription. The server grants or changes access only after it verifies the relevant Paystack transaction or Google Play purchase. A website purchase is not converted into a Play purchase, and a Play purchase is not converted into a Paystack purchase. Refunds follow the purchase channel and our [Refund Policy](/refund-policy), subject to mandatory consumer rights.`,
      },
      {
        id: "availability",
        heading: "Availability and changes",
        body: `We work to keep BQ Sqwad AI available but we do not guarantee uninterrupted service. Features may be added, changed, limited or withdrawn, and where a change materially reduces something you paid for we will tell you first.`,
      },
      {
        id: "termination",
        heading: "Suspension and termination",
        body: `You can stop using the Services at any time and request deletion through the [Account & Data Deletion Request](/delete-account) page. We may suspend or end access where these terms are seriously or repeatedly broken, where required by law, or to protect other users.`,
      },
      {
        id: "liability",
        heading: "Disclaimers and liability",
        body: `The Services are provided "as is" to the fullest extent permitted by law. We are not liable for indirect or consequential loss, lost profits or lost data, and our total liability is limited to the amount you paid us in the 12 months before the claim. Nothing here limits liability that cannot be limited by law.`,
      },
      {
        id: "law",
        heading: "Governing law",
        body: `These terms are governed by the laws of the Federal Republic of Nigeria, without prejudice to consumer rights you have under the law of your own country of residence.`,
      },
      {
        id: "updates",
        heading: "Updates to these terms",
        body: `We may update these terms. The "Last updated" date reflects the published version and material changes are announced before they take effect. Continuing to use the Services after that means you accept the updated terms.`,
      },
      {
        id: "contact",
        heading: "Contact",
        body: `BQ Sqwad Technologies — [${CONTACT}](mailto:${CONTACT}) — [https://bqsqwadai.com](https://bqsqwadai.com)`,
      },
    ],
  },

  "refund-policy": {
    slug: "refund-policy",
    title: "Refund Policy",
    description:
      "How billing, cancellations and refunds work for BQ Sqwad AI subscriptions and credits.",
    updated: UPDATED,
    version: 2,
    published: true,
    sections: [
      {
        id: "subscriptions",
        heading: "Subscriptions",
        body: `Subscriptions and credit packs are offered through separate purchase channels. On bqsqwadai.com, checkout is processed by Paystack. In the official Android app distributed through Google Play, eligible digital products are purchased only through Google Play Billing. The price, currency, billing interval and included allowance shown in the relevant checkout or Play purchase sheet apply to that transaction. A purchase made on one channel does not create a second purchase on the other channel. Cancelling a subscription stops future renewals; access normally continues until the end of the already-paid period. Part-used periods are not pro-rated except where required by law.`,
      },
      {
        id: "credits",
        heading: "Credits",
        body: `Credits are consumed as you use AI features. Credits already spent on successfully delivered work are not refundable, and unused credits from a cancelled or expired subscription are not converted to cash.`,
      },
      {
        id: "automatic",
        heading: "Automatic return for failed work",
        body: `If a request fails, or a generated video or audio file is not delivered, the credits reserved for it are returned to your balance automatically. You do not need to contact us for that.`,
      },
      {
        id: "money-refunds",
        heading: "When we refund money",
        body: `Refunds may be considered for: duplicate or double charges for the same period; a charge taken after a valid cancellation; a verified payment where the purchased plan or credit allowance was not delivered; or any case where a refund is required by consumer law. A successful AI request that has already been delivered and the credits consumed for it are not refundable, except where applicable law requires otherwise. Unused credits from an expired or cancelled subscription are not automatically converted to cash.`,
      },
      {
        id: "how-to-request",
        heading: "How to request a refund",
        body: `WEBSITE / PAYSTACK: contact [${CONTACT}](mailto:${CONTACT}) from your account email with the Paystack transaction reference, date, amount and issue. We review the request and, if approved, submit the refund through the original Paystack payment route; provider and bank processing times may vary. ANDROID / GOOGLE PLAY: request the refund through Google Play using the Google Play order history or Google Play refund process. Google Play determines and processes refunds for Play purchases. If a payment was completed but the purchased allowance was not delivered, contact [${CONTACT}](mailto:${CONTACT}) with the Play order ID so we can investigate the entitlement; do not send a purchase token or payment credentials.`,
      },
      {
        id: "app-store",
        heading: "Purchases made through an app store",
        body: `Google Play purchases made inside the Android app are governed by the applicable Google Play purchase terms and refund process. Submit a refund request to Google Play for the Play order. Paystack cannot refund a Google Play transaction, and Google Play cannot refund a Paystack website transaction.`,
      },
    ],
  },

  "ai-usage": {
    slug: "ai-usage",
    title: "AI Usage Policy",
    description: "What BQ Sqwad AI may be used for, and the limits of AI output.",
    updated: UPDATED,
    version: 1,
    published: true,
    sections: [
      {
        id: "purpose",
        heading: "Purpose",
        body: `This policy sets out how the AI features of BQ Sqwad AI — chat, live voice, live camera, image and video generation, transcription, translation, agents and business assistants — may be used. It works alongside our [Terms & Conditions](/terms) and [Community Guidelines](/community-guidelines).`,
      },
      {
        id: "limits",
        heading: "AI output has limits",
        body: `AI output can be inaccurate or fabricated, and confident phrasing is not proof of accuracy. Check anything consequential, and never treat output as professional legal, medical, financial or safety advice.`,
      },
      {
        id: "prohibited",
        heading: "Prohibited uses",
        body: `- Generating sexual content involving minors, or content that sexualises real people without consent.
- Creating deceptive impersonations, fake identity documents, or misleading political or health claims.
- Producing malware, exploits, or instructions for weapons or serious physical harm.
- Automated harassment, spam, or high-volume scraping.
- Presenting AI output as human-written where that would deceive someone materially.`,
      },
      {
        id: "business",
        heading: "Business and automated replies",
        body: `Where you let a business assistant reply to customers, you remain responsible for what it says. Automatic publishing or replying only happens where you or your administrator explicitly enabled an automation rule, and human takeover and approval controls stay available.`,
      },
      {
        id: "device-actions",
        heading: "Device actions",
        body: `Device actions run only when you clearly and explicitly ask for them. The assistant does not perform device actions from ordinary conversation.`,
      },
      {
        id: "enforcement",
        heading: "Enforcement",
        body: `We may limit features, suspend an account or report unlawful activity where this policy is broken. Report misuse to [${CONTACT}](mailto:${CONTACT}).`,
      },
    ],
  },

  "community-guidelines": {
    slug: "community-guidelines",
    title: "Community Guidelines",
    description: "How to behave when using BQ Sqwad AI and its shared and business features.",
    updated: UPDATED,
    version: 1,
    published: true,
    sections: [
      {
        id: "respect",
        heading: "Respect other people",
        body: `Do not use BQ Sqwad AI to harass, threaten, defame, sexualise or discriminate against anyone, and do not share other people's private information without their consent.`,
      },
      {
        id: "safety",
        heading: "Safety",
        body: `Content that promotes self-harm, terrorism, human trafficking, child sexual abuse or serious physical harm is never allowed and may be reported to the authorities.`,
      },
      {
        id: "authenticity",
        heading: "Authenticity",
        body: `Do not impersonate other people or organisations, and label AI-generated media where someone could otherwise be misled.`,
      },
      {
        id: "shared-spaces",
        heading: "Shared and business spaces",
        body: `In business and organisation workspaces, only add knowledge, documents or customer data you are authorised to share, and respect the roles and permissions your administrator has set.`,
      },
      {
        id: "reporting",
        heading: "Reporting and consequences",
        body: `Report anything that breaks these guidelines to [${CONTACT}](mailto:${CONTACT}). We may remove content, restrict features or close accounts where the guidelines are broken.`,
      },
    ],
  },

  copyright: {
    slug: "copyright",
    title: "Copyright & IP Policy",
    description:
      "Who owns what in BQ Sqwad AI, and how to report intellectual-property infringement.",
    updated: UPDATED,
    version: 1,
    published: true,
    sections: [
      {
        id: "your-content",
        heading: "Your content",
        body: `You keep the rights you already hold in the prompts, files and documents you submit. You must have permission to upload what you upload.`,
      },
      {
        id: "generated-content",
        heading: "Generated content",
        body: `Subject to our [Terms & Conditions](/terms) and applicable law, you may use the output generated for your account, including commercially. Similar output may be generated for other people, and copyright in AI-generated material differs between countries.`,
      },
      {
        id: "our-content",
        heading: "Our brand and platform",
        body: `The BQ Sqwad AI name, logo, interface, software and documentation belong to BQ Sqwad Technologies. Please do not copy the brand or use it in a way that suggests an endorsement that does not exist.`,
      },
      {
        id: "reporting",
        heading: "Reporting infringement",
        body: `To report material you believe infringes your rights, email [${CONTACT}](mailto:${CONTACT}) with:

1. identification of the work and of the material in question;
2. a link or other way for us to find it;
3. your contact details;
4. a statement that you hold the rights or act for the rights holder, and that the information is accurate.

We review reports promptly and may remove content or restrict accounts. Repeat infringement can end an account.`,
      },
      {
        id: "counter-notice",
        heading: "Counter-notice",
        body: `If your content was removed and you believe that was wrong, reply to our notice explaining why and we will review it.`,
      },
    ],
  },

  "delete-account": {
    slug: "delete-account",
    title: "Account & Data Deletion Request",
    description:
      "Request permanent deletion of your BQ Sqwad AI account and the personal data linked to it. You do not need to sign in or reinstall the app.",
    updated: UPDATED,
    version: 1,
    published: true,
    sections: [
      {
        id: "how-it-works",
        heading: "How the request works",
        body: `1. Enter the email address of the BQ Sqwad AI account you want deleted.
2. We email that address a confirmation link. Deletion only proceeds after you click it, so nobody can delete an account they do not control.
3. Once confirmed, your account and associated data are permanently removed within 30 days.
4. You receive a final confirmation when the deletion is complete.`,
      },
      {
        id: "what-is-deleted",
        heading: "What gets deleted",
        body: `- Your account and sign-in identity.
- Your profile, preferences, saved voice and memory settings.
- Conversations, prompts, transcripts and generated text, images, video and audio stored under your account.
- Files you uploaded for analysis, generation, editing or translation.
- Learning progress, companion history, business or organisation workspace content and referral records.
- Your remaining credit balance and any active subscription entitlement.`,
      },
      {
        id: "what-is-retained",
        heading: "What we must retain, and for how long",
        body: `- **Payment and transaction records** — for accounting, tax and anti-fraud obligations, typically up to 7 years. Card details are never held by us; they stay with our payment processor.
- **Security and abuse logs** — in minimised form for up to 12 months.
- **Aggregated or anonymised statistics** — retained, but no longer linkable to you.`,
      },
      {
        id: "notes",
        heading: "Important notes",
        body: `- Deletion is permanent and cannot be undone.
- Any active subscription is cancelled and unused credits are not refundable.
- You can cancel a pending request before it is processed by emailing us from the same address.`,
      },
      {
        id: "contact",
        heading: "Contact",
        body: `For deletion questions, email [${CONTACT}](mailto:${CONTACT}) from your account address. BQ Sqwad Technologies, bqsqwadai.com.`,
      },
    ],
  },
};

/** The default document for a slug, cloned so callers can edit it freely. */
export function defaultLegalDocument(slug: LegalSlug): LegalDocument {
  return structuredClone(LEGAL_DEFAULTS[slug]);
}
