/**
 * BQ-Codron "bring your own account" catalog (client-safe, no secrets).
 *
 * BQ Sqwad never pays for these services. When a task needs one of them, the
 * agent asks the user to create their own account (most have a free tier),
 * paste the key into BQ-Codron, and press "Continue with my account". The
 * key is encrypted on the server and is only placed in the environment of
 * the single command that needs it. Every entry also lists a free
 * alternative the agent can use instead.
 */
export type CodronAccountField = { env: string; label: string; placeholder?: string };

export type CodronAccountService = {
  id: string;
  name: string;
  purpose: string;
  /** Plain-language cost note shown to the user. */
  cost: string;
  signupUrl: string;
  keyUrl: string;
  keyHelp: string;
  fields: CodronAccountField[];
  /** Free option the agent offers instead (described without vendor names). */
  freeAlternative: string;
};

export const CODRON_ACCOUNT_SERVICES: CodronAccountService[] = [
  {
    id: "github",
    name: "GitHub",
    purpose: "Clone your repositories, push code and open pull requests.",
    cost: "Free account.",
    signupUrl: "https://github.com/signup",
    keyUrl: "https://github.com/settings/personal-access-tokens/new",
    keyHelp:
      "Create a fine-grained token with access to the repositories you want, with Contents, Pull requests and Webhooks set to Read and write. For Git sync to create new repositories for you, also allow All repositories and Administration: Read and write.",
    fields: [{ env: "GITHUB_TOKEN", label: "Access token", placeholder: "github_pat_…" }],
    freeAlternative: "Keep the code in the workspace and download it as a ZIP.",
  },
  {
    id: "gitlab",
    name: "GitLab",
    purpose: "Two-way sync a workspace with a GitLab project, create projects and push code.",
    cost: "Free account.",
    signupUrl: "https://gitlab.com/users/sign_up",
    keyUrl: "https://gitlab.com/-/user_settings/personal_access_tokens",
    keyHelp: "Create a personal access token with the api and write_repository scopes.",
    fields: [{ env: "GITLAB_TOKEN", label: "Access token", placeholder: "glpat-…" }],
    freeAlternative: "Keep the code in the workspace and download it as a ZIP.",
  },
  {
    id: "bitbucket",
    name: "Bitbucket",
    purpose: "Two-way sync a workspace with a Bitbucket repository, create repositories and push code.",
    cost: "Free account.",
    signupUrl: "https://bitbucket.org/account/signup/",
    keyUrl: "https://id.atlassian.com/manage-profile/security/api-tokens",
    keyHelp:
      "Create an API token with scopes, choose Bitbucket, and allow read:repository, write:repository, admin:repository and read:webhook / write:webhook. Enter the email of your Atlassian account too.",
    fields: [
      { env: "BITBUCKET_EMAIL", label: "Atlassian account email", placeholder: "you@example.com" },
      { env: "BITBUCKET_TOKEN", label: "API token" },
    ],
    freeAlternative: "Keep the code in the workspace and download it as a ZIP.",
  },
  {
    id: "git",
    name: "Other Git host",
    purpose: "Two-way sync with any Git host that accepts a username and token over HTTPS (Gitea, Codeberg, Azure Repos, self-hosted).",
    cost: "Depends on your host.",
    signupUrl: "https://codeberg.org/user/sign_up",
    keyUrl: "https://codeberg.org/user/settings/applications",
    keyHelp: "Create an access token that can read and write repositories, and enter the username it belongs to.",
    fields: [
      { env: "GIT_USERNAME", label: "Username" },
      { env: "GIT_TOKEN", label: "Access token or password" },
    ],
    freeAlternative: "Keep the code in the workspace and download it as a ZIP.",
  },
  {
    id: "netlify",
    name: "Netlify",
    purpose: "Deploy finished sites and web games to a public URL.",
    cost: "Free starter plan; paid plans for heavy traffic.",
    signupUrl: "https://app.netlify.com/signup",
    keyUrl: "https://app.netlify.com/user/applications#personal-access-tokens",
    keyHelp: "Create a personal access token under User settings → Applications.",
    fields: [{ env: "NETLIFY_AUTH_TOKEN", label: "Personal access token" }],
    freeAlternative: "Use the live preview link, or download a ready-to-host ZIP.",
  },
  {
    id: "vercel",
    name: "Vercel",
    purpose: "Deploy web apps to a public URL.",
    cost: "Free hobby plan.",
    signupUrl: "https://vercel.com/signup",
    keyUrl: "https://vercel.com/account/tokens",
    keyHelp: "Create a token under Account settings → Tokens.",
    fields: [{ env: "VERCEL_TOKEN", label: "Token" }],
    freeAlternative: "Use the live preview link, or download a ready-to-host ZIP.",
  },
  {
    id: "huggingface",
    name: "Hugging Face",
    purpose: "Download gated open models and datasets, and publish trained models.",
    cost: "Free account.",
    signupUrl: "https://huggingface.co/join",
    keyUrl: "https://huggingface.co/settings/tokens",
    keyHelp: "Create a token with Read access (Write if you want to publish models).",
    fields: [{ env: "HF_TOKEN", label: "Access token", placeholder: "hf_…" }],
    freeAlternative: "Use public models and datasets that need no sign-in.",
  },
  {
    id: "modal",
    name: "Modal",
    purpose: "Run GPU training and heavy jobs on your own GPU account.",
    cost: "Includes monthly free compute credit; you pay them for usage beyond it.",
    signupUrl: "https://modal.com/signup",
    keyUrl: "https://modal.com/settings/tokens",
    keyHelp: "Create a new token and copy both the token ID and the token secret.",
    fields: [
      { env: "MODAL_TOKEN_ID", label: "Token ID", placeholder: "ak-…" },
      { env: "MODAL_TOKEN_SECRET", label: "Token secret", placeholder: "as-…" },
    ],
    freeAlternative: "Train a smaller model on the workspace CPU (slower, no extra account).",
  },
  {
    id: "meshy",
    name: "Meshy",
    purpose: "AI text-to-3D and image-to-3D models, texturing and automatic character rigging.",
    cost: "Paid credits on your Meshy account (limited free trial).",
    signupUrl: "https://www.meshy.ai/",
    keyUrl: "https://www.meshy.ai/settings/api",
    keyHelp: "Open Settings → API and create an API key.",
    fields: [{ env: "MESHY_API_KEY", label: "API key", placeholder: "msy_…" }],
    freeAlternative:
      "Build the model procedurally with the built-in 3D modelling tools and rig it with an automatic skeleton script.",
  },
  {
    id: "replicate",
    name: "Replicate",
    purpose: "Run hosted AI models (image, 3D, audio) that need a GPU.",
    cost: "Pay per use on your Replicate account.",
    signupUrl: "https://replicate.com/signin",
    keyUrl: "https://replicate.com/account/api-tokens",
    keyHelp: "Create an API token.",
    fields: [{ env: "REPLICATE_API_TOKEN", label: "API token", placeholder: "r8_…" }],
    freeAlternative: "Use a small open model on the workspace CPU, or procedural generation.",
  },
  {
    id: "cloudflare",
    name: "Cloudflare",
    purpose: "Deploy static sites and web games to Cloudflare Pages.",
    cost: "Free plan.",
    signupUrl: "https://dash.cloudflare.com/sign-up",
    keyUrl: "https://dash.cloudflare.com/profile/api-tokens",
    keyHelp:
      "Create an API token with the Cloudflare Pages: Edit permission, and copy your Account ID from the dashboard.",
    fields: [
      { env: "CLOUDFLARE_API_TOKEN", label: "API token" },
      { env: "CLOUDFLARE_ACCOUNT_ID", label: "Account ID" },
    ],
    freeAlternative: "Use the live preview link, or download a ready-to-host ZIP.",
  },
];

export const CODRON_ACCOUNT_IDS = CODRON_ACCOUNT_SERVICES.map((s) => s.id);

export function findAccountService(id: string): CodronAccountService | undefined {
  return CODRON_ACCOUNT_SERVICES.find((s) => s.id === id);
}
