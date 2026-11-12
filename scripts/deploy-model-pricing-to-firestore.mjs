import crypto from "node:crypto";

const PROJECT_ID = "bqsqwadai";
const MARKER = "adminAdvancedOptions/bq_token_credit_pricing_defaults_v8";
const SERVICE_ACCOUNT_RAW = process.env.FIREBASE_SERVICE_ACCOUNT;

const expected = [
  { id: "default-openai-gpt-6-luna", model: "gpt-6-luna", rates: { inputCreditsPerToken: 0.000005833333333333333, cachedInputCreditsPerToken: 0.0000005833333333333333, outputCreditsPerToken: 0.000029166666666666667, reasoningCreditsPerToken: 0.000029166666666666667 } },
  { id: "default-openai-gpt-5-6-luna", model: "gpt-5.6-luna", rates: { inputCreditsPerToken: 0.000011666666666666668, cachedInputCreditsPerToken: 0.0000011666666666666668, outputCreditsPerToken: 0.00007, reasoningCreditsPerToken: 0.000069345667 } },
  { id: "default-openai-gpt-image-2-5-sunburst", model: "gpt-image-2.5-sunburst", rates: { inputCreditsPerToken: 0.0002916666666666667, cachedInputCreditsPerToken: 0.00007291666666666667, outputCreditsPerToken: 0, inputImageCreditsPerToken: 0.00046666666666666666, cachedInputImageCreditsPerToken: 0.00011666666666666667, outputImageCreditsPerToken: 0.00175 } },
  { id: "default-openai-gpt-realtime-2-1-mini", model: "gpt-realtime-2.1-mini", rates: { inputCreditsPerToken: 0.000035, cachedInputCreditsPerToken: 0.0000035, outputCreditsPerToken: 0.00014, reasoningCreditsPerToken: 0.0002, liveVoiceReasoningCreditsPerToken: 0.0002, liveCameraReasoningCreditsPerToken: 0.0006, inputAudioCreditsPerToken: 0.0005833333333333334, cachedInputAudioCreditsPerToken: 0.0000175, outputAudioCreditsPerToken: 0.0011666666666666668, inputImageCreditsPerToken: 0.00004666666666666667, cachedInputImageCreditsPerToken: 0.000004666666666666667 } },
  { id: "default-openai-gpt-image-1-mini", model: "gpt-image-1-mini", rates: { inputCreditsPerToken: 0.00011666666666666667, cachedInputCreditsPerToken: 0.000011666666666666668, outputCreditsPerToken: 0.00046666666666666666, inputImageCreditsPerToken: 0.00014583333333333335, cachedInputImageCreditsPerToken: 0.000014583333333333333, outputImageCreditsPerToken: 0.00046666666666666666 } },
  { id: "default-openai-gpt-4o-mini-transcribe", model: "gpt-4o-mini-transcribe", rates: { inputCreditsPerToken: 0, cachedInputCreditsPerToken: 0, outputCreditsPerToken: 0.0002916666666666667, inputAudioCreditsPerToken: 0.00007291666666666667 } },
  { id: "default-openai-gpt-4o-mini-tts", model: "gpt-4o-mini-tts", rates: { inputCreditsPerToken: 0.000035, cachedInputCreditsPerToken: 0.000035, outputCreditsPerToken: 0, outputAudioCreditsPerToken: 0.0007 } },
  { id: "default-openai-text-embedding-3-small", model: "text-embedding-3-small", rates: { inputCreditsPerToken: 0.0000011666666666666668, cachedInputCreditsPerToken: 0.0000011666666666666668, outputCreditsPerToken: 0 } },
  { id: "default-openai-omni-moderation-latest", model: "omni-moderation-latest", rates: { inputCreditsPerToken: 0.00001, cachedInputCreditsPerToken: 0.00001, outputCreditsPerToken: 0 } },
];

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}
if (!SERVICE_ACCOUNT_RAW) fail("Missing FIREBASE_SERVICE_ACCOUNT; no Firestore changes were made.");
let serviceAccount;
try { serviceAccount = JSON.parse(SERVICE_ACCOUNT_RAW); }
catch { fail("FIREBASE_SERVICE_ACCOUNT is not valid JSON; no Firestore changes were made."); }
if (serviceAccount.project_id !== PROJECT_ID || !serviceAccount.client_email || !serviceAccount.private_key) {
  fail(`Service account must belong to ${PROJECT_ID}; no Firestore changes were made.`);
}
const b64url = value => Buffer.from(value).toString("base64url");
async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(JSON.stringify({ iss: serviceAccount.client_email, sub: serviceAccount.client_email, aud: "https://oauth2.googleapis.com/token", scope: "https://www.googleapis.com/auth/datastore", iat: now, exp: now + 3600 }));
  const unsigned = `${head}.${claims}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned); signer.end();
  const assertion = `${unsigned}.${signer.sign(serviceAccount.private_key.replace(/\\n/g, "\n"), "base64url")}`;
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }) });
  if (!response.ok) throw new Error(`Google OAuth token exchange failed: HTTP ${response.status}`);
  const body = await response.json();
  if (!body.access_token) throw new Error("Google OAuth returned no access token.");
  return body.access_token;
}
function decodeValue(v) {
  if (!v || typeof v !== "object") return null;
  if ("stringValue" in v) return v.stringValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("mapValue" in v) return decodeFields(v.mapValue.fields || {});
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(decodeValue);
  return null;
}
function decodeFields(fields = {}) { return Object.fromEntries(Object.entries(fields).map(([k,v]) => [k,decodeValue(v)])); }
function encodeValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encodeValue) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k,x]) => [k,encodeValue(x)])) } };
}
function encodeFields(fields) { return Object.fromEntries(Object.entries(fields).map(([k,v]) => [k,encodeValue(v)])); }

const bearer = await accessToken();
const base = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
async function request(path, init = {}) {
  const r = await fetch(`${base}/${path}`, { ...init, headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json", ...(init.headers || {}) } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Firestore ${path} failed: HTTP ${r.status} ${(await r.text()).slice(0,400)}`);
  return r.status === 204 ? {} : r.json();
}
async function getDoc(path) {
  const doc = await request(path);
  return doc ? { fields: decodeFields(doc.fields || {}), updateTime: doc.updateTime } : null;
}
async function listRules() {
  const rows = [];
  let pageToken = "";
  do {
    const q = new URLSearchParams({ pageSize: "1000" });
    if (pageToken) q.set("pageToken", pageToken);
    const page = await request(`tokenPricingRules?${q}`);
    rows.push(...(page?.documents || []).map(d => ({ id: d.name.split("/").pop(), ...decodeFields(d.fields || {}) })));
    pageToken = page?.nextPageToken || "";
  } while (pageToken);
  return rows;
}
async function patchDoc(path, fields) {
  const q = new URLSearchParams();
  for (const key of Object.keys(fields)) q.append("updateMask.fieldPaths", key);
  await request(`${path}?${q}`, { method: "PATCH", body: JSON.stringify({ fields: encodeFields(fields) }) });
}

console.log(`Model token pricing deployment · Firebase project ${PROJECT_ID}`);
const marker = await getDoc(MARKER);
const rows = await listRules();
for (const item of expected) {
  const matches = rows.filter(r => String(r.provider || "").toLowerCase() === "openai" && r.model === item.model && String(r.customerClass || "all").toLowerCase() === "all");
  if (matches.length > 1) throw new Error(`Duplicate active-scope records for ${item.model}; refusing an ambiguous write.`);
  const existing = matches[0];
  if (existing) {
    if (existing.status !== "active") throw new Error(`Existing rule for ${item.model} is not active; preserving it and stopping.`);
    const differences = Object.entries(item.rates).filter(([key,value]) => Math.abs(Number(existing[key] ?? 0) - value) > Math.max(1e-12, Math.abs(value) * 1e-9));
    const approvedChanges = {
      "gpt-5.6-luna": new Set(["reasoningCreditsPerToken"]),
      "gpt-realtime-2.1-mini": new Set(["liveVoiceReasoningCreditsPerToken", "liveCameraReasoningCreditsPerToken"]),
    }[item.model] || new Set();
    const unapproved = differences.filter(([key]) => !approvedChanges.has(key));
    if (unapproved.length) throw new Error(`Existing admin price differs for ${item.model}: ${JSON.stringify(unapproved)}. No unapproved price was overwritten.`);
    if (differences.length) {
      const approvedRatePatch = Object.fromEntries(differences.map(([key,value]) => [key,value]));
      await patchDoc(`tokenPricingRules/${existing.id}`, { ...approvedRatePatch, version: Math.max(8, Number(existing.version || 0) + 1), seededDefaultVersion: 8, source: "BQ customer-approved reasoning rates", updatedAt: new Date().toISOString() });
      console.log(`UPDATED approved reasoning rate fields only for ${item.model}: ${JSON.stringify(approvedRatePatch)}`);
    } else {
      console.log(`PRESERVED ${item.model}: existing active Firestore rates match the manifest.`);
    }
  } else {
    const now = new Date().toISOString();
    const fields = {
      id: item.id, provider: "openai", model: item.model, customerClass: "all", status: "active",
      ...item.rates,
      inputCreditsPer1k: item.rates.inputCreditsPerToken * 1000,
      cachedInputCreditsPer1k: item.rates.cachedInputCreditsPerToken * 1000,
      outputCreditsPer1k: item.rates.outputCreditsPerToken * 1000,
      minimumCredits: 0, plans: [], features: [], effectiveFrom: now,
      version: 8, seededDefaultVersion: 8, source: "BQ customer credit defaults", updatedAt: now,
    };
    await patchDoc(`tokenPricingRules/${item.id}`, fields);
    console.log(`CREATED missing model pricing rule for ${item.model}.`);
  }
}
for (const item of expected) {
  const rowsAfter = await listRules();
  const matches = rowsAfter.filter(r => String(r.provider || "").toLowerCase() === "openai" && r.model === item.model && String(r.customerClass || "all").toLowerCase() === "all" && r.status === "active");
  if (matches.length !== 1) throw new Error(`Read-after-write verification failed for ${item.model}: found ${matches.length} active matching rules.`);
  for (const [key,value] of Object.entries(item.rates)) {
    if (Number(matches[0][key] ?? 0) !== value) throw new Error(`Rate verification failed for ${item.model} field ${key}.`);
  }
  console.log(`VERIFIED ${item.model}: ${JSON.stringify(item.rates)}`);
}
if (!(marker?.fields?.applied === true && Number(marker.fields.version) >= 8)) {
  await patchDoc(MARKER, { applied: true, version: 8, source: "BQ customer credit defaults", updatedAt: new Date().toISOString() });
  console.log("SET shared version-eight marker after every model rate passed verification.");
} else {
  console.log("PRESERVED shared version-eight marker; all active rates were already verified.");
}
console.log("SUCCESS: all nine model token-price records are active and verified. No generation prices, HeyGen settings, checkout IDs, or user balances were changed.");
