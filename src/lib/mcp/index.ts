import { auth, defineMcp } from "@lovable.dev/mcp-js";
import catalogTool from "./tools/catalog";

const FIREBASE_PROJECT_ID = "bqsqwadai";
const MCP_RESOURCE = "https://bqsqwadai.com/mcp";

export default defineMcp<{ uid: string }>({
  name: "bq-sqwad-ai",
  title: "BQ Sqwad AI",
  version: "0.1.0",
  instructions:
    "Authenticated BQ Sqwad AI account connection. The current tool exposes the public BQ catalog only; it never exposes another user's chats, credits or business records.",
  // Firebase ID tokens are signed by Google's Secure Token service. This
  // resource-server configuration verifies issuer, project audience, expiry
  // and signature. Firebase ID tokens do not contain OAuth client_id/azp, so
  // that single SDK check is intentionally disabled; account existence and
  // suspension are checked again below for every MCP HTTP request.
  auth: auth.oauth.issuer({
    issuer: `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`,
    resource: MCP_RESOURCE,
    acceptedAudiences: FIREBASE_PROJECT_ID,
    jwksUri:
      "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
    requireOAuthClientClaim: false,
  }),
  createAppContext: async ({ auth: identity }) => {
    const uid = identity.getUserId();
    if (!uid) throw new Error("A signed-in BQ Sqwad AI account is required.");
    const { adminGetDoc } = await import("@/lib/firebase-admin.server");
    const account = await adminGetDoc(`users/${uid}`);
    if (!account || account.suspended === true || account.disabled === true) {
      throw new Error("This BQ Sqwad AI account is unavailable.");
    }
    return { uid };
  },
  tools: [catalogTool],
});
