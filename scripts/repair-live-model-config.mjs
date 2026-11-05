import crypto from "node:crypto";

const PROJECT_ID = "bqsqwadai";
const REALTIME_MODEL = "gpt-realtime-2.1-mini";
const SERVICE_ACCOUNT_RAW = process.env.FIREBASE_SERVICE_ACCOUNT;

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}

if (!SERVICE_ACCOUNT_RAW) {
  fail("Missing FIREBASE_SERVICE_ACCOUNT repository/environment secret. No Firestore changes were made.");
}

let serviceAccount;
try {
  serviceAccount = JSON.parse(SERVICE_ACCOUNT_RAW);
} catch {
  fail("FIREBASE_SERVICE_ACCOUNT is not valid JSON. No Firestore changes were made.");
}
if (
  serviceAccount.project_id !== PROJECT_ID ||
  typeof serviceAccount.client_email !== "string" ||
  typeof serviceAccount.private_key !== "string"
) {
  fail(`Service account must contain client_email/private_key and belong to ${PROJECT_ID}. No Firestore changes were made.`);
}

function base64url(value) {
  return Buffer.from(value).toString("base64url");
}

async function getAccessToken() {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64url(JSON.stringify({
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: "https://oauth2.googleapis.com/token",
    scope: "https://www.googleapis.com/auth/datastore",
    iat: now,
    exp: now + 3600,
  }));
  const unsigned = `${header}.${claims}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${signer.sign(serviceAccount.private_key.replace(/\\n/g, "\n"), "base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!response.ok) throw new Error(`Google OAuth token exchange failed: HTTP ${response.status}`);
  const body = await response.json();
  if (!body.access_token) throw new Error("Google OAuth returned no access token.");
  return body.access_token;
}

function fromValue(value) {
  if (!value || typeof value !== "object") return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if ("mapValue" in value) return fromFields(value.mapValue.fields || {});
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(fromValue);
  return null;
}
function fromFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, fromValue(value)]));
}
function toValue(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value)
    ? { integerValue: String(value) }
    : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(toValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toValue(item)])) } };
}
function toFields(fields) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, toValue(value)]));
}

const token = await getAccessToken();
const base = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
async function firestore(path, init = {}) {
  const response = await fetch(`${base}/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (response.status === 404) return null;
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Firestore request failed for ${path}: HTTP ${response.status} ${body.slice(0, 500)}`);
  }
  if (response.status === 204) return {};
  return response.json();
}
async function getDoc(path) {
  const doc = await firestore(path);
  return doc ? { fields: fromFields(doc.fields || {}), updateTime: doc.updateTime } : null;
}
async function listCollection(collection) {
  const response = await firestore(collection);
  return (response?.documents || []).map((doc) => ({
    id: doc.name.split("/").pop(),
    ...fromFields(doc.fields || {}),
  }));
}
async function createDoc(path, fields) {
  const query = new URLSearchParams(Object.keys(fields).map((key) => ["updateMask.fieldPaths", key]));
  await firestore(`${path}?${query.toString()}`, {
    method: "PATCH",
    body: JSON.stringify({ fields: toFields(fields) }),
  });
}

const now = new Date().toISOString();
const expected = [
  {
    operation: "live.voice",
    label: "Live voice",
    credits: 0,
    creditsPerUnit: 0.34056155,
    unit: "second",
    id: "default-live-voice-gpt-realtime-2-1-mini",
  },
  {
    operation: "live.camera",
    label: "Live camera / screen",
    credits: 0,
    creditsPerUnit: 0.72977475,
    unit: "second",
    id: "default-live-camera-gpt-realtime-2-1-mini",
  },
];

console.log(`BQ Sqwad AI Firestore repair · project ${PROJECT_ID}`);
console.log(`Realtime model expected by website pricing UI: ${REALTIME_MODEL}`);
const existingRules = await listCollection("generationCostRules");
for (const rule of expected) {
  const found = existingRules.find((item) =>
    String(item.operation || "").trim().toLowerCase() === rule.operation &&
    String(item.model || "*").trim() === REALTIME_MODEL
  ) || existingRules.find((item) =>
    String(item.operation || "").trim().toLowerCase() === rule.operation &&
    (!item.model || String(item.model).trim() === "*")
  );

  const id = found?.id || rule.id;
  const path = `generationCostRules/${id}`;
  if (found) {
    console.log(`PRESERVED ${path}: existing admin-configured price was not overwritten (${found.credits ?? "?"} base credits, ${found.creditsPerUnit ?? "?"} credits/${found.unit || "unit"}).`);
  } else {
    const fields = {
      id,
      operation: rule.operation,
      model: REALTIME_MODEL,
      label: rule.label,
      credits: rule.credits,
      creditsPerUnit: rule.creditsPerUnit,
      unit: rule.unit,
      status: "active",
      version: 1,
      seededDefaultVersion: 1,
      updatedAt: now,
      source: "BQ Sqwad AI guarded Firestore repair workflow",
    };
    await createDoc(path, fields);
    console.log(`CREATED ${path} with the source-code default rate; existing pricing was absent.`);
  }

  const verified = await getDoc(path);
  if (!verified) throw new Error(`Read-after-write verification failed for ${path}`);
  if (
    verified.fields.operation !== rule.operation ||
    !(verified.fields.model === REALTIME_MODEL || verified.fields.model === "*") ||
    verified.fields.unit !== "second" ||
    verified.fields.status !== "active"
  ) {
    throw new Error(`Verification mismatch for ${path}; inspect the document before further changes.`);
  }
  console.log(`VERIFIED ${path}: active, model ${verified.fields.model}, unit ${verified.fields.unit}.`);
}

for (const path of [
  "adminAdvancedOptions/live_voice_pricing",
  "adminAdvancedOptions/live_camera_pricing",
  "adminAdvancedOptions/capability_live_voice",
  "adminAdvancedOptions/capability_live_camera",
]) {
  const doc = await getDoc(path);
  console.log(`${doc ? "FOUND" : "MISSING"} ${path} (audit only; schema preserved, no speculative write).`);
  if (doc) console.log(`  fields: ${JSON.stringify(doc.fields).slice(0, 1800)}`);
}

for (const collection of ["aiModelRegistry", "aiModelCatalog"]) {
  const rows = await listCollection(collection);
  const matches = rows.filter((row) => {
    const searchable = JSON.stringify(row).toLowerCase();
    return searchable.includes(REALTIME_MODEL) || searchable.includes("live_voice") || searchable.includes("live_voice");
  });
  console.log(`AUDIT ${collection}: ${rows.length} document(s); ${matches.length} document(s) matched the realtime/live configuration search.`);
  for (const row of rows) {
    const summary = Object.fromEntries(["name", "model", "modelId", "provider", "status", "enabled", "userSelectable", "type", "feature", "capability"].filter((key) => row[key] !== undefined).map((key) => [key, row[key]]));
    console.log(`  ${collection}/${row.id}: ${JSON.stringify(summary)}`);
  }
}

console.log("Repair workflow completed. No existing admin prices, model-registry documents, Firestore Rules, or user records were overwritten.");
