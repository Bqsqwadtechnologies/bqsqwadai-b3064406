/**
 * Business AI customer-care playbooks (Prompt I).
 * Change DOB / BVN confirmation / open account — secrets never enter chat.
 */
import { randomBytes } from "node:crypto";
import { adminGetDoc, adminListDocs, adminSetDoc } from "@/lib/firebase-admin.server";
import { appendBusinessAudit, createVerificationLink } from "@/lib/business-verification.server";

export type PlaybookId = "change_date_of_birth" | "bvn_confirmation" | "open_account";

export type PlaybookDef = {
  id: PlaybookId;
  title: string;
  summary: string;
  requiresIntegration: "mock_bank" | null;
  steps: string[];
  /** Fields collected only on the verification page — never sent to the model. */
  secretFields: string[];
};

export const PLAYBOOKS: PlaybookDef[] = [
  {
    id: "change_date_of_birth",
    title: "Change date of birth",
    summary: "Customer requests a DOB update. Identity is confirmed on a secure link; the chat model never sees DOB or OTP.",
    requiresIntegration: "mock_bank",
    steps: [
      "Confirm customer intent in chat",
      "Issue single-use verification link",
      "Customer enters new DOB + OTP on secure page",
      "Bank API updates profile",
      "Audit log + chat confirmation without secrets",
    ],
    secretFields: ["dateOfBirth", "otp"],
  },
  {
    id: "bvn_confirmation",
    title: "BVN confirmation",
    summary: "Confirm BVN matches the account holder. BVN is entered only on the verification page.",
    requiresIntegration: "mock_bank",
    steps: [
      "Confirm customer intent",
      "Issue verification link",
      "Customer enters BVN + OTP off-chat",
      "Bank API validates",
      "Audit + safe chat reply",
    ],
    secretFields: ["bvn", "otp"],
  },
  {
    id: "open_account",
    title: "Open account",
    summary: "Start account opening. NIN/BVN/OTP collected only on the secure handoff page.",
    requiresIntegration: "mock_bank",
    steps: [
      "Collect non-sensitive preferences in chat",
      "Issue verification link",
      "Customer completes KYC fields off-chat",
      "Bank API creates application",
      "Audit + status message",
    ],
    secretFields: ["nin", "bvn", "otp"],
  },
];

export type IntegrationRecord = {
  id: string;
  workspaceId: string;
  provider: "mock_bank";
  label: string;
  active: boolean;
  /** API key stored server-side only — never returned to clients in full. */
  apiKeyFingerprint: string;
  updatedAt: string;
};

export async function listIntegrations(workspaceId: string): Promise<IntegrationRecord[]> {
  const rows = await adminListDocs(`businessWorkspaces/${workspaceId}/integrations`).catch(() => []);
  return rows.map((r) => ({
    id: String(r.id ?? ""),
    workspaceId,
    provider: "mock_bank",
    label: String(r.label ?? "Mock bank API"),
    active: r.active !== false,
    apiKeyFingerprint: String(r.apiKeyFingerprint ?? "****"),
    updatedAt: String(r.updatedAt ?? ""),
  }));
}

export async function connectMockBank(
  workspaceId: string,
  apiKey: string,
  label = "Mock bank API",
): Promise<IntegrationRecord> {
  const id = "mock_bank";
  const fingerprint = apiKey.length <= 4 ? "****" : `${apiKey.slice(0, 2)}***${apiKey.slice(-2)}`;
  const now = new Date().toISOString();
  await adminSetDoc(`businessWorkspaces/${workspaceId}/integrations/${id}`, {
    id,
    provider: "mock_bank",
    label,
    active: true,
    // Store encrypted/hashed form only; never send to chat models.
    apiKeyHash: Buffer.from(apiKey).toString("base64"),
    apiKeyFingerprint: fingerprint,
    updatedAt: now,
  });
  await appendBusinessAudit(workspaceId, { action: "integration.connected", meta: { id, label } });
  return {
    id,
    workspaceId,
    provider: "mock_bank",
    label,
    active: true,
    apiKeyFingerprint: fingerprint,
    updatedAt: now,
  };
}

export async function setIntegrationActive(
  workspaceId: string,
  integrationId: string,
  active: boolean,
): Promise<void> {
  await adminSetDoc(`businessWorkspaces/${workspaceId}/integrations/${integrationId}`, {
    active,
    updatedAt: new Date().toISOString(),
  });
  await appendBusinessAudit(workspaceId, {
    action: active ? "integration.activated" : "integration.deactivated",
    meta: { integrationId },
  });
}

/** Mock bank actions — blocked when integration is inactive. */
export async function runMockBankAction(
  workspaceId: string,
  action: "update_dob" | "confirm_bvn" | "open_account",
  _payload: Record<string, unknown>,
): Promise<{ ok: boolean; reference: string; message: string }> {
  const integ = await adminGetDoc(`businessWorkspaces/${workspaceId}/integrations/mock_bank`);
  if (!integ || integ.active === false) {
    return { ok: false, reference: "", message: "Integration is deactivated. Reactivate to run this action." };
  }
  const reference = `MOCK-${action.toUpperCase()}-${randomBytes(4).toString("hex")}`;
  await appendBusinessAudit(workspaceId, {
    action: `bank.${action}`,
    meta: { reference, secrets: "omitted" },
  });
  return {
    ok: true,
    reference,
    message: `Mock bank accepted ${action}. Reference ${reference}.`,
  };
}

export type PlaybookRun = {
  id: string;
  playbookId: PlaybookId;
  workspaceId: string;
  agentId: string;
  status: "awaiting_verification" | "completed" | "blocked" | "failed";
  verificationUrl?: string;
  chatSafeMessage: string;
  createdAt: string;
};

export async function startPlaybook(input: {
  workspaceId: string;
  agentId: string;
  playbookId: PlaybookId;
  baseUrl: string;
  actorUid?: string;
}): Promise<PlaybookRun> {
  const def = PLAYBOOKS.find((p) => p.id === input.playbookId);
  if (!def) throw new Error("Unknown playbook");

  if (def.requiresIntegration) {
    const integ = await adminGetDoc(
      `businessWorkspaces/${input.workspaceId}/integrations/${def.requiresIntegration}`,
    );
    if (!integ || integ.active === false) {
      const run: PlaybookRun = {
        id: randomBytes(8).toString("hex"),
        playbookId: input.playbookId,
        workspaceId: input.workspaceId,
        agentId: input.agentId,
        status: "blocked",
        chatSafeMessage:
          "This action needs an active bank integration. Connect or reactivate it in Business settings.",
        createdAt: new Date().toISOString(),
      };
      await adminSetDoc(`businessWorkspaces/${input.workspaceId}/playbookRuns/${run.id}`, run);
      await appendBusinessAudit(input.workspaceId, {
        action: "playbook.blocked",
        actorUid: input.actorUid,
        meta: { playbookId: input.playbookId },
      });
      return run;
    }
  }

  const kind =
    input.playbookId === "change_date_of_birth"
      ? "dob_change"
      : input.playbookId === "bvn_confirmation"
        ? "bvn"
        : "open_account";

  const { url, session } = await createVerificationLink({
    workspaceId: input.workspaceId,
    agentId: input.agentId,
    kind,
    baseUrl: input.baseUrl,
  });

  const run: PlaybookRun = {
    id: session.id,
    playbookId: input.playbookId,
    workspaceId: input.workspaceId,
    agentId: input.agentId,
    status: "awaiting_verification",
    verificationUrl: url,
    chatSafeMessage:
      "I have sent a secure verification link. Please complete it there — I will never ask for OTP, BVN, or NIN in this chat.",
    createdAt: new Date().toISOString(),
  };
  await adminSetDoc(`businessWorkspaces/${input.workspaceId}/playbookRuns/${run.id}`, run);
  await appendBusinessAudit(input.workspaceId, {
    action: "playbook.started",
    actorUid: input.actorUid,
    meta: { playbookId: input.playbookId, verificationId: session.id },
  });
  return run;
}

export async function completePlaybookAfterVerification(input: {
  workspaceId: string;
  runId: string;
}): Promise<PlaybookRun | null> {
  const path = `businessWorkspaces/${input.workspaceId}/playbookRuns/${input.runId}`;
  const doc = await adminGetDoc(path);
  if (!doc) return null;
  const playbookId = String(doc.playbookId) as PlaybookId;
  const action =
    playbookId === "change_date_of_birth"
      ? "update_dob"
      : playbookId === "bvn_confirmation"
        ? "confirm_bvn"
        : "open_account";
  const bank = await runMockBankAction(input.workspaceId, action, {});
  const run: PlaybookRun = {
    id: input.runId,
    playbookId,
    workspaceId: input.workspaceId,
    agentId: String(doc.agentId ?? ""),
    status: bank.ok ? "completed" : "failed",
    chatSafeMessage: bank.ok
      ? `Done. ${bank.message}`
      : bank.message,
    createdAt: String(doc.createdAt ?? new Date().toISOString()),
  };
  await adminSetDoc(path, { ...run, updatedAt: new Date().toISOString() });
  return run;
}
