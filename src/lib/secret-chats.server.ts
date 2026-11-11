import { adminDeleteDoc, adminGetDoc, adminQuery, adminUpdateAtomic } from "@/lib/firebase-admin.server";

const COLLECTION = "secretChats";
const MAX_BLOB = 900_000;

export type SecretBlob = {
  salt: string;
  iv: string;
  ciphertext: string;
};

function docId(uid: string, chatId: string): string {
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(chatId)) throw new Error("A valid secret-chat id is required.");
  return `${uid}_${chatId}`;
}

function assertBlob(value: unknown, label: string): SecretBlob {
  if (!value || typeof value !== "object") throw new Error(`${label} is required.`);
  const blob = value as Record<string, unknown>;
  const { salt, iv, ciphertext } = blob;
  if (
    typeof salt !== "string" || salt.length !== 24 || !/^[A-Za-z0-9+/]{22}==$/.test(salt) ||
    typeof iv !== "string" || iv.length !== 16 || !/^[A-Za-z0-9+/]{16}$/.test(iv) ||
    typeof ciphertext !== "string" || ciphertext.length < 24 || ciphertext.length > MAX_BLOB ||
    ciphertext.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(ciphertext)
  ) {
    throw new Error(`${label} is malformed or too large.`);
  }
  return { salt, iv, ciphertext };
}

/** Reject any body that tries to persist readable conversation text. */
export function assertCiphertextOnly(body: Record<string, unknown>): {
  chatId: string;
  primary: SecretBlob;
  recovery: SecretBlob;
} {
  for (const banned of ["messages", "plaintext", "text", "transcript", "title", "parts"]) {
    if (banned in body) throw new Error("Secret chats accept ciphertext only.");
  }
  const chatId = typeof body.chatId === "string" ? body.chatId.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(chatId)) throw new Error("A conversation id is required.");
  return {
    chatId,
    primary: assertBlob(body.primary, "primary"),
    recovery: assertBlob(body.recovery, "recovery"),
  };
}

export async function saveSecretChat(
  uid: string,
  input: { chatId: string; primary: SecretBlob; recovery: SecretBlob },
): Promise<{ id: string; updatedAt: string }> {
  const now = new Date().toISOString();
  const id = docId(uid, input.chatId);
  await adminUpdateAtomic(`${COLLECTION}/${id}`, (existing) => {
    // The legacy document ID concatenates UID and chat ID. Check ownership
    // inside the conditional write so a crafted ID collision cannot overwrite
    // another account's ciphertext, including during concurrent first saves.
    if (existing && existing.uid !== uid) throw new Error("Secret chat not found.");
    const record = {
      uid,
      chatId: input.chatId,
      kind: "secret",
      // Fixed label only. Conversation content stays inside the ciphertext.
      label: "Secret chat",
      primary: input.primary,
      recovery: input.recovery,
      updatedAt: now,
      createdAt: (existing?.createdAt as string) || now,
    };
    return { patch: record, result: undefined };
  });
  return { id: input.chatId, updatedAt: now };
}

export async function listSecretChats(uid: string): Promise<Array<{ id: string; updatedAt: string }>> {
  const rows = await adminQuery({
    from: [{ collectionId: COLLECTION }],
    where: {
      fieldFilter: { field: { fieldPath: "uid" }, op: "EQUAL", value: { stringValue: uid } },
    },
    select: { fields: [{ fieldPath: "chatId" }, { fieldPath: "updatedAt" }, { fieldPath: "label" }] },
    limit: 100,
  });
  return rows.map((row) => ({
    id: String(row.chatId ?? row.id ?? ""),
    updatedAt: String(row.updatedAt ?? ""),
  })).filter((row) => row.id);
}

export async function readSecretChat(uid: string, chatId: string): Promise<{
  primary: SecretBlob;
  recovery: SecretBlob;
  updatedAt: string;
} | null> {
  const row = await adminGetDoc(`${COLLECTION}/${docId(uid, chatId)}`);
  if (!row || row.uid !== uid) return null;
  return {
    primary: assertBlob(row.primary, "primary"),
    recovery: assertBlob(row.recovery, "recovery"),
    updatedAt: String(row.updatedAt ?? ""),
  };
}

export async function removeSecretChat(uid: string, chatId: string): Promise<void> {
  const existing = await adminGetDoc(`${COLLECTION}/${docId(uid, chatId)}`);
  if (!existing || existing.uid !== uid) throw new Error("Secret chat not found.");
  await adminDeleteDoc(`${COLLECTION}/${docId(uid, chatId)}`);
}
