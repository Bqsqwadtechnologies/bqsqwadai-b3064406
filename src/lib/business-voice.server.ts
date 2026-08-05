/**
 * §5 Custom brand voice — server only.
 *
 * A Business Premium/Enterprise account can clone a short voice sample into a
 * brand voice its assistant speaks with. Rules enforced here, not in the UI:
 *  - the business must confirm in writing that it owns the rights to the sample
 *    and that any identifiable speaker consented; without that flag nothing is
 *    created;
 *  - the provider voice id is encrypted at rest and stored with `ownerUid`, so
 *    one business can never read or speak with another's brand voice;
 *  - every create/delete is written to the audit trail.
 *
 * Firestore: businessVoices/{id}
 */
import { adminDeleteDoc, adminGetDoc, adminQuery, adminSetDoc } from "@/lib/firebase-admin.server";
import { decryptText, encryptText, logAudit, newId } from "@/lib/business.server";

export type CustomVoice = {
  id: string;
  ownerUid: string;
  name: string;
  /** "ready" once a provider voice exists; "pending" while it is being set up. */
  status: "pending" | "ready" | "failed";
  language: string;
  consentConfirmed: true;
  consentName: string;
  createdAt: string;
  note: string;
};

const str = (v: unknown, fallback = "") => (v === undefined || v === null ? fallback : String(v));

function mapVoice(row: Record<string, unknown>): CustomVoice {
  return {
    id: str(row.id),
    ownerUid: str(row.ownerUid),
    name: str(row.name, "Brand voice"),
    status: (["pending", "ready", "failed"] as const).includes(row.status as never)
      ? (row.status as CustomVoice["status"])
      : "pending",
    language: str(row.language, "en"),
    consentConfirmed: true,
    consentName: str(row.consentName),
    createdAt: str(row.createdAt),
    note: str(row.note),
  };
}

export async function listCustomVoices(ownerUid: string): Promise<CustomVoice[]> {
  const rows = await adminQuery({
    from: [{ collectionId: "businessVoices" }],
    where: {
      fieldFilter: {
        field: { fieldPath: "ownerUid" },
        op: "EQUAL",
        value: { stringValue: ownerUid },
      },
    },
    limit: 50,
  });
  return rows.map(mapVoice).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * Creates a brand voice from a base64 audio sample.
 *
 * When the ElevenLabs connector is linked the sample is cloned immediately and
 * the voice is usable straight away; otherwise the request is stored as
 * `pending` and the assistant keeps using its catalogue voice until an admin
 * links the connector — no silent failure, no fake "ready" voice.
 */
export async function createCustomVoice(input: {
  ownerUid: string;
  ownerEmail: string | null;
  name: string;
  language: string;
  consentConfirmed: boolean;
  consentName: string;
  sampleBase64: string;
  sampleMime: string;
}): Promise<CustomVoice> {
  if (!input.consentConfirmed || input.consentName.trim().length < 2) {
    throw new Error(
      "You must confirm you own the rights to this voice sample and name the person who consented.",
    );
  }
  const bytes = Uint8Array.from(atob(input.sampleBase64), (c) => c.charCodeAt(0));
  if (bytes.length < 20_000)
    throw new Error("That sample is too short — record at least 15 seconds.");
  if (bytes.length > 8_000_000) throw new Error("That sample is too large — keep it under 8 MB.");

  const id = newId();
  const createdAt = new Date().toISOString();
  let status: CustomVoice["status"] = "pending";
  let note = "Waiting for a voice provider to be connected by an administrator.";
  let providerVoiceId = "";

  const elevenKey = process.env.ELEVENLABS_API_KEY;
  if (elevenKey) {
    const form = new FormData();
    form.append("name", `bq-${input.ownerUid.slice(0, 8)}-${input.name}`.slice(0, 60));
    form.append(
      "description",
      `BQ Sqwad AI brand voice. Rights confirmed by ${input.consentName}.`,
    );
    form.append("files", new Blob([bytes], { type: input.sampleMime }), "sample.mp3");
    const response = await fetch("https://api.elevenlabs.io/v1/voices/add", {
      method: "POST",
      headers: { "xi-api-key": elevenKey },
      body: form,
    });
    if (!response.ok) {
      status = "failed";
      note = `Voice provider rejected the sample [${response.status}]: ${await response.text()}`;
    } else {
      const json = (await response.json()) as { voice_id?: string };
      if (json.voice_id) {
        providerVoiceId = json.voice_id;
        status = "ready";
        note = "Brand voice ready — select it on any assistant.";
      } else {
        status = "failed";
        note = "Voice provider did not return a voice id.";
      }
    }
  }

  const record = {
    ownerUid: input.ownerUid,
    name: input.name.trim().slice(0, 60),
    status,
    language: input.language,
    consentConfirmed: true,
    consentName: input.consentName.trim().slice(0, 120),
    createdAt,
    note,
    // Encrypted at rest and never returned to any client.
    providerVoiceId: providerVoiceId ? await encryptText(providerVoiceId) : "",
  };
  await adminSetDoc(`businessVoices/${id}`, record as never);
  await logAudit({
    uid: input.ownerUid,
    email: input.ownerEmail,
    route: "business/voices",
    ip: null,
    kind: "business.voice.create",
    detail: `Custom brand voice "${record.name}" (${status}); rights confirmed by ${record.consentName}.`,
  });
  return mapVoice({ ...record, id });
}

export async function deleteCustomVoice(ownerUid: string, id: string): Promise<void> {
  const row = await adminGetDoc(`businessVoices/${id}`);
  if (!row || str(row.ownerUid) !== ownerUid) throw new Error("Voice not found.");
  await adminDeleteDoc(`businessVoices/${id}`);
  await logAudit({
    uid: ownerUid,
    email: null,
    route: "business/voices",
    ip: null,
    kind: "business.voice.delete",
    detail: `Deleted custom brand voice ${str(row.name)}.`,
  });
}

/**
 * Turns a `custom:<id>` selection into the provider voice id, but only for the
 * business that owns it. Returns null when the caller is not the owner or the
 * voice is not ready — the caller then falls back to a catalogue voice.
 */
export async function resolveCustomVoiceForOwner(
  ownerUid: string,
  selection: string,
): Promise<string | null> {
  const id = selection.replace(/^custom:/, "").trim();
  if (!id) return null;
  const row = await adminGetDoc(`businessVoices/${id}`);
  if (!row || str(row.ownerUid) !== ownerUid || str(row.status) !== "ready") return null;
  const encrypted = str(row.providerVoiceId);
  if (!encrypted) return null;
  try {
    return await decryptText(encrypted);
  } catch {
    return null;
  }
}
