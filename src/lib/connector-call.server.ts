/**
 * Runs one connected-service (Composio) action for a signed-in user, directly
 * from this website backend. Same records and rules the legacy Worker used:
 * `composioSessions/{uid}__{toolkit}`, `composioPermissions/{uid}__{toolkit}`,
 * the read-only filter, and the `feature.connector_action` price, charged
 * before the call and refunded if the provider call fails.
 */
export const CONNECTOR_TOOLKITS = new Set([
  "googledrive", "googlecalendar", "gmail", "github", "one_drive", "outlook", "dropbox", "notion",
  "slack", "trello", "linear", "googledocs", "googlesheets", "googlemeet", "figma", "jira",
  "airtable", "salesforce", "servicenow",
]);

const PROVIDER = "https://backend.composio.dev/api/v3.1";
const READ_ONLY = /_(GET|LIST|SEARCH|FIND|READ|VIEW|CHECK|WHOAMI|QUERY|FETCH|RETRIEVE|LOOKUP|INFO|DETAILS|STATUS|PROFILE|DESCRIBE|ENUMERATE|DOWNLOAD_METADATA)(_|$)/;
const MUTATION = /CREATE|UPDATE|DELETE|REMOVE|ADD_|EDIT|PUSH|MERGE|CLOSE|OPEN_ISSUE|COMMENT|PUBLISH|UPLOAD|WRITE|DISPATCH|STAR|FORK|TRANSFER|INVITE|REVOKE|SEND_|MOVE_|ARCHIVE|TRASH|SHARE|UNSHARE|COMPLETE|CANCEL|SUBMIT|POST_/;

export function composioHeaders(extra: Record<string, string> = {}): Record<string, string> | null {
  const key = String(process.env.COMPOSIO_API_KEY ?? "").trim();
  const userKey = String(process.env.COMPOSIO_USER_API_KEY ?? "").trim();
  if (key.startsWith("uak_")) return { "x-user-api-key": key, ...extra };
  if (key) return { "x-api-key": key, ...extra };
  if (userKey) return { "x-user-api-key": userKey, ...extra };
  return null;
}

export function toolPrefix(toolkit: string): string {
  return toolkit === "one_drive" ? "ONE_DRIVE_" : toolkit === "outlook" ? "OUTLOOK_" : toolkit.toUpperCase() + "_";
}

export function isAllowedForMode(slug: string, accessMode: string): boolean {
  return accessMode === "full_access" || (READ_ONLY.test(slug) && !MUTATION.test(slug));
}

export type ConnectorCallResult =
  | { ok: true; data: unknown; creditsCharged: number; billingStatus: string }
  | { ok: false; status: number; error: string; message: string; accessMode?: string };

export async function runConnectorAction(input: {
  uid: string;
  toolkit: string;
  toolSlug: string;
  args: Record<string, unknown>;
  requestId?: string;
}): Promise<ConnectorCallResult> {
  const { uid } = input;
  const toolkit = input.toolkit.trim().toLowerCase();
  const slug = input.toolSlug.trim().toUpperCase();
  if (!CONNECTOR_TOOLKITS.has(toolkit) || !/^[A-Z0-9_]{1,100}$/.test(slug)) {
    return { ok: false, status: 400, error: "connector_tool_not_allowed", message: "This connector action is not supported." };
  }
  const { adminGetDoc } = await import("@/lib/firebase-admin.server");
  const permission = await adminGetDoc(`composioPermissions/${uid}__${toolkit}`).catch(() => null);
  const accessMode = permission && permission.uid === uid && permission.toolkit === toolkit && permission.accessMode === "full_access"
    ? "full_access" : "read_only";
  if (!slug.startsWith(toolPrefix(toolkit)) || !isAllowedForMode(slug, accessMode)) {
    return {
      ok: false, status: 403, accessMode,
      error: MUTATION.test(slug) ? "connector_write_requires_full_access" : "connector_tool_not_allowed",
      message: `This connector action requires full access permissions. Currently set to: ${accessMode}.`,
    };
  }
  const saved = await adminGetDoc(`composioSessions/${uid}__${toolkit}`).catch(() => null);
  if (!saved || saved.uid !== uid || saved.toolkit !== toolkit || !saved.sessionId) {
    return { ok: false, status: 404, error: "connector_not_initialized", message: "Connect this service first." };
  }
  if (JSON.stringify(input.args).length > 12000) {
    return { ok: false, status: 413, error: "connector_arguments_too_large", message: "The action details are too large." };
  }
  const headers = composioHeaders({ "Content-Type": "application/json", Accept: "application/json" });
  if (!headers) {
    return { ok: false, status: 503, error: "connector_service_not_configured", message: "Connected services are not configured on the server yet." };
  }

  // Charge first so a failed balance never runs the action; refund on failure.
  const { chargeForGeneration, PricingUnavailableError } = await import("@/lib/token-pricing.server");
  let price = 0;
  try {
    price = (await chargeForGeneration("feature.connector_action")).credits;
  } catch (error) {
    if (error instanceof PricingUnavailableError) {
      return { ok: false, status: 503, error: "connector_price_not_configured", message: "Connector actions have no active price yet. Nothing was charged." };
    }
    throw error;
  }
  const { spendCredits, refundCredits, ADMIN_CREDITS } = await import("@/lib/credits.server");
  const requestId = input.requestId ?? `conn_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  let charged = 0;
  let billingStatus = price > 0 ? "charged" : "zero_price";
  if (price > 0) {
    try {
      const after = await spendCredits({
        uid, feature: "feature.connector_action", credits: price, type: "usage", requestId,
        note: `Connector action · ${toolkit} · ${slug}`,
        metadata: { toolkit, tool: slug },
      });
      if (after.total >= ADMIN_CREDITS) billingStatus = "admin_exempt";
      else charged = price;
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (/not enough credits|insufficient/i.test(message)) {
        return { ok: false, status: 402, error: "insufficient_credits", message: "Insufficient credits to perform this connector action." };
      }
      throw error;
    }
  }
  const refund = async () => {
    if (charged > 0) {
      try {
        await refundCredits({
          uid, credits: charged, feature: "feature.connector_action", reference: requestId,
          note: "Connector action failed — refunded.",
        });
      } catch {
        // The ledger keeps the charge visible for manual correction.
      }
    }
  };
  try {
    const response = await fetch(`${PROVIDER}/tool_router/session/${encodeURIComponent(String(saved.sessionId))}/execute`, {
      method: "POST",
      headers,
      body: JSON.stringify({ tool_slug: slug, arguments: input.args }),
      signal: AbortSignal.timeout(25000),
    });
    const result = (await response.json().catch(() => ({}))) as { result_type?: string; error?: unknown; data?: unknown };
    if (!response.ok || result.result_type === "failed" || result.error) {
      await refund();
      return { ok: false, status: 502, error: "connector_tool_call_failed", message: "The connector action failed or was rejected by the provider. Nothing was charged." };
    }
    return { ok: true, data: result.data ?? null, creditsCharged: charged, billingStatus };
  } catch (error) {
    await refund();
    throw error;
  }
}
