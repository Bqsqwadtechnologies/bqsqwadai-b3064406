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
  const rows = [];
  let pageToken = null;
  do {
    const query = new URLSearchParams({ pageSize: "1000" });
    if (pageToken) query.set("pageToken", pageToken);
    const response = await firestore(`${collection}?${query.toString()}`);
    rows.push(...(response?.documents || []).map((doc) => ({
      id: doc.name.split("/").pop(),
      ...fromFields(doc.fields || {}),
    })));
    pageToken = response?.nextPageToken || null;
  } while (pageToken);
  return rows;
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
    creditsPerUnit: 0.045,
    unit: "second",
    id: "default-live-voice-gpt-realtime-2-1-mini",
  },
  {
    operation: "live.camera",
    label: "Live camera / screen",
    credits: 0,
    creditsPerUnit: 0.09,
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


async function patchDoc(path, patch) {
  const query = new URLSearchParams(Object.keys(patch).map((key) => ["updateMask.fieldPaths", key]));
  await firestore(`${path}?${query.toString()}`, {
    method: "PATCH",
    body: JSON.stringify({ fields: toFields(patch) }),
  });
}

const liveModelRepairs = [
  {
    registryPath: "aiModelRegistry/current-live-voice",
    expectedFeature: "live-voice",
    name: "GPT Realtime 2.1 Mini — Live Voice",
    pricingPath: "adminAdvancedOptions/live_voice_pricing",
    capabilityPath: "adminAdvancedOptions/capability_live_voice",
  },
  {
    registryPath: "aiModelRegistry/current-live-camera",
    expectedFeature: "live-camera",
    name: "GPT Realtime 2.1 Mini — Live Camera",
    pricingPath: "adminAdvancedOptions/live_camera_pricing",
    capabilityPath: "adminAdvancedOptions/capability_live_camera",
  },
];

for (const item of liveModelRepairs) {
  const registry = await getDoc(item.registryPath);
  if (!registry) throw new Error(`Required registry document missing: ${item.registryPath}; no replacement document was invented.`);
  if (registry.fields.feature !== item.expectedFeature) {
    throw new Error(`Registry feature mismatch at ${item.registryPath}; refusing to update the wrong model.`);
  }
  await patchDoc(item.registryPath, {
    modelId: REALTIME_MODEL,
    name: item.name,
    updatedAt: now,
  });
  const verifiedRegistry = await getDoc(item.registryPath);
  if (verifiedRegistry?.fields.modelId !== REALTIME_MODEL) {
    throw new Error(`Registry model ID verification failed at ${item.registryPath}`);
  }
  console.log(`UPDATED + VERIFIED ${item.registryPath}: ${REALTIME_MODEL}`);

  const pricing = await getDoc(item.pricingPath);
  if (!pricing && item.expectedFeature === "live-camera") {
    await createDoc(item.pricingPath, { modelId: REALTIME_MODEL, updatedAt: now });
    console.log(`CREATED ${item.pricingPath} using the existing live_voice_pricing document's two-field schema.`);
  } else if (!pricing) {
    throw new Error(`Required pricing document missing: ${item.pricingPath}`);
  } else {
    await patchDoc(item.pricingPath, { modelId: REALTIME_MODEL, updatedAt: now });
    console.log(`UPDATED ${item.pricingPath}: ${REALTIME_MODEL}`);
  }
  const verifiedPricing = await getDoc(item.pricingPath);
  if (verifiedPricing?.fields.modelId !== REALTIME_MODEL) {
    throw new Error(`Pricing model ID verification failed at ${item.pricingPath}`);
  }

  const capability = await getDoc(item.capabilityPath);
  if (!capability) throw new Error(`Required capability document missing: ${item.capabilityPath}`);
  await patchDoc(item.capabilityPath, {
    modelId: REALTIME_MODEL,
    selectedRegistryModelName: item.name,
    updatedAt: now,
  });
  const verifiedCapability = await getDoc(item.capabilityPath);
  if (
    verifiedCapability?.fields.modelId !== REALTIME_MODEL ||
    verifiedCapability?.fields.selectedRegistryModelName !== item.name
  ) {
    throw new Error(`Capability model verification failed at ${item.capabilityPath}`);
  }
  console.log(`UPDATED + VERIFIED ${item.capabilityPath}; kept its existing billing and provider settings unchanged.`);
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


const expectedTokenRates = {
  "gpt-6-luna": { inputCreditsPerToken: 0.000005833333333333333, cachedInputCreditsPerToken: 0.0000005833333333333333, outputCreditsPerToken: 0.000029166666666666667 },
  "gpt-5.6-luna": { inputCreditsPerToken: 0.000011666666666666668, cachedInputCreditsPerToken: 0.0000011666666666666668, outputCreditsPerToken: 0.00007 },
  "gpt-image-2.5-sunburst": { inputCreditsPerToken: 0.0002916666666666667, cachedInputCreditsPerToken: 0.00007291666666666667, outputCreditsPerToken: 0, inputImageCreditsPerToken: 0.00046666666666666666, cachedInputImageCreditsPerToken: 0.00011666666666666667, outputImageCreditsPerToken: 0.00175 },
  "gpt-realtime-2.1-mini": { inputCreditsPerToken: 0.000035, cachedInputCreditsPerToken: 0.0000035, outputCreditsPerToken: 0.00014, inputAudioCreditsPerToken: 0.0005833333333333334, cachedInputAudioCreditsPerToken: 0.0000175, outputAudioCreditsPerToken: 0.0011666666666666668, inputImageCreditsPerToken: 0.00004666666666666667, cachedInputImageCreditsPerToken: 0.000004666666666666667 },
  "gpt-image-1-mini": { inputCreditsPerToken: 0.00011666666666666667, cachedInputCreditsPerToken: 0.000011666666666666668, outputCreditsPerToken: 0.00046666666666666666, inputImageCreditsPerToken: 0.00014583333333333335, cachedInputImageCreditsPerToken: 0.000014583333333333333, outputImageCreditsPerToken: 0.00046666666666666666 },
  "gpt-4o-mini-transcribe": { inputCreditsPerToken: 0, cachedInputCreditsPerToken: 0, outputCreditsPerToken: 0.0002916666666666667, inputAudioCreditsPerToken: 0.00007291666666666667 },
  "gpt-4o-mini-tts": { inputCreditsPerToken: 0.000035, cachedInputCreditsPerToken: 0.000035, outputCreditsPerToken: 0, outputAudioCreditsPerToken: 0.0007 },
  "text-embedding-3-small": { inputCreditsPerToken: 0.0000011666666666666668, cachedInputCreditsPerToken: 0.0000011666666666666668, outputCreditsPerToken: 0 },
  "omni-moderation-latest": { inputCreditsPerToken: 0.00001, cachedInputCreditsPerToken: 0.00001, outputCreditsPerToken: 0 },
};
const expectedGenerationRates = [
  ["live.voice", 0, 0.045, "second"], ["live.camera", 0, 0.09, "second"],
  ["speech.transcribe", 0, 0.0204337, "second"], ["speech.synthesize", 0, 0.0145833, "second"],
  ["file.pdf", 0, 0.3, "page"], ["file.docx", 0, 0.3, "page"], ["file.xlsx", 0, 0.45, "page"],
  ["file.csv", 0.15, 0, "none"], ["file.txt", 0.15, 0, "none"], ["file.md", 0.15, 0, "none"],
  ["file.html", 0.15, 0, "none"], ["file.json", 0.15, 0, "none"], ["file.code", 0.15, 0, "none"],
  ["file.xml", 0.15, 0, "none"], ["file.yaml", 0.15, 0, "none"],
  ["web.search", 0, 0.2, "page"], ["web.research", 7, 0, "none"],
  ["chat.background_upload", 2, 0, "none"], ["team.member_message", 0, 0, "none"],
  ["feature.connector_action", 0.4, 0, "none"], ["resume.generate", 0.75, 0, "none"],
  ["video.generate", 0, 87.573, "second"], ["music.generate", 0, 1.5, "second"],
  ["music.render", 0, 0.3, "second"],
];
const tokenRows = await listCollection("tokenPricingRules");
const generationRows = await listCollection("generationCostRules");
const legacyFieldPattern = /UsdPer(Million|Token)$/;
const legacyDocuments = [];
for (const [collection, rows] of [["tokenPricingRules", tokenRows], ["generationCostRules", generationRows]]) {
  for (const row of rows) {
    const fields = Object.keys(row).filter((key) => legacyFieldPattern.test(key));
    if (fields.length) legacyDocuments.push({ collection, id: row.id, fields });
  }
}
console.log(`PRICE AUDIT tokenPricingRules: ${tokenRows.length} document(s)`);
for (const [model, rates] of Object.entries(expectedTokenRates)) {
  const matches = tokenRows.filter((row) => row.model === model && row.status === "active");
  if (!matches.length) {
    console.log(`MISSING TOKEN RULE ${model}`);
    continue;
  }
  for (const row of matches) {
    const differences = Object.entries(rates).filter(([key, value]) => Number(row[key]) !== value).map(([key, value]) => ({ field: key, expected: value, actual: row[key] ?? null }));
    console.log(`TOKEN ${model} ${row.id}: ${JSON.stringify(Object.fromEntries(Object.keys(rates).map((key) => [key, row[key] ?? null])))}; differences=${JSON.stringify(differences)}`);
  }
}
console.log(`PRICE AUDIT generationCostRules: ${generationRows.length} document(s)`);
for (const [operation, credits, creditsPerUnit, unit] of expectedGenerationRates) {
  const matches = generationRows.filter((row) => row.operation === operation && row.status === "active");
  if (!matches.length) {
    console.log(`MISSING GENERATION RULE ${operation}`);
    continue;
  }
  for (const row of matches) {
    const actual = { credits: Number(row.credits || 0), creditsPerUnit: Number(row.creditsPerUnit || 0), unit: String(row.unit || "none") };
    const expected = { credits, creditsPerUnit, unit };
    console.log(`GENERATION ${operation} ${row.id}: ${JSON.stringify(actual)}; expected=${JSON.stringify(expected)}; match=${actual.credits === credits && actual.creditsPerUnit === creditsPerUnit && actual.unit === unit}`);
  }
}
console.log(`LEGACY RATE-FIELD DOCUMENTS: ${legacyDocuments.length}`);
for (const row of legacyDocuments) console.log(`LEGACY FIELDS ${row.collection}/${row.id}: ${row.fields.join(",")}`);
const liveVoicePricing = await getDoc("adminAdvancedOptions/live_voice_pricing");
const liveCameraPricing = await getDoc("adminAdvancedOptions/live_camera_pricing");
console.log(`LIVE START BALANCES voice=${liveVoicePricing?.fields.minimumBalanceToStart ?? liveVoicePricing?.fields.config?.minimumBalanceToStart ?? "missing"} credits; camera=${liveCameraPricing?.fields.minimumBalanceToStart ?? liveCameraPricing?.fields.config?.minimumBalanceToStart ?? "missing"} credits.`);

console.log("Repair workflow completed. Live Voice and Live Camera model IDs were aligned with the website realtime model. Existing admin prices, capability billing fields, Firestore Rules, and user records were preserved.");
