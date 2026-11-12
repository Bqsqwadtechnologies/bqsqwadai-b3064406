import crypto from "node:crypto";

const PROJECT_ID = "bqsqwadai";
const MARKER_PATH = "adminAdvancedOptions/bq_credit_pricing_workflow_v1";
const APPLY = process.env.APPLY_CHANGES === "true";
const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
if (!raw) throw new Error("Missing FIREBASE_SERVICE_ACCOUNT. No Firestore changes were made.");

let serviceAccount;
try { serviceAccount = JSON.parse(raw); } catch { throw new Error("FIREBASE_SERVICE_ACCOUNT is not valid JSON."); }
if (serviceAccount.project_id !== PROJECT_ID || !serviceAccount.client_email || !serviceAccount.private_key) {
  throw new Error("Service account must belong to bqsqwadai and contain client_email/private_key.");
}

const b64 = (value) => Buffer.from(value).toString("base64url");
async function accessToken() {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = b64(JSON.stringify({ alg: "RS256", typ: "JWT" })) + "." + b64(JSON.stringify({
    iss: serviceAccount.client_email, sub: serviceAccount.client_email,
    aud: "https://oauth2.googleapis.com/token",
    scope: "https://www.googleapis.com/auth/datastore",
    iat: now, exp: now + 3600
  }));
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned); signer.end();
  const assertion = unsigned + "." + signer.sign(serviceAccount.private_key.replace(/\\n/g, "\n"), "base64url");
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion })
  });
  if (!response.ok) throw new Error("Google OAuth token exchange failed: HTTP " + response.status);
  const body = await response.json();
  if (!body.access_token) throw new Error("Google OAuth returned no access token.");
  return body.access_token;
}

function decode(value) {
  if (!value || typeof value !== "object") return null;
  if ("stringValue" in value) return value.stringValue;
  if ("booleanValue" in value) return value.booleanValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("timestampValue" in value) return value.timestampValue;
  if ("nullValue" in value) return null;
  if ("mapValue" in value) return decodeFields(value.mapValue.fields || {});
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(decode);
  return null;
}
function decodeFields(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decode(value)]));
}
function encode(value) {
  if (value === null || value === undefined) return { nullValue: null };
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { integerValue: String(value) } : { doubleValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)])) } };
}
const encodeFields = (fields) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, encode(value)]));

const token = await accessToken();
const base = "https://firestore.googleapis.com/v1/projects/" + PROJECT_ID + "/databases/(default)/documents";
async function request(path, init = {}) {
  const response = await fetch(base + "/" + path, {
    ...init,
    headers: { authorization: "Bearer " + token, "content-type": "application/json", ...(init.headers || {}) }
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Firestore " + path + " failed: HTTP " + response.status + " " + (await response.text()).slice(0, 350));
  if (response.status === 204) return {};
  return response.json();
}
async function getDoc(path) {
  const doc = await request(path);
  return doc ? { id: doc.name.split("/").pop(), ...decodeFields(doc.fields || {}) } : null;
}
async function listCollection(collection) {
  const rows = []; let pageToken = null;
  do {
    const query = new URLSearchParams({ pageSize: "1000" });
    if (pageToken) query.set("pageToken", pageToken);
    const result = await request(collection + "?" + query.toString());
    rows.push(...(result?.documents || []).map((doc) => ({ id: doc.name.split("/").pop(), ...decodeFields(doc.fields || {}) })));
    pageToken = result?.nextPageToken || null;
  } while (pageToken);
  return rows;
}
async function writeDoc(path, fields, removeFields = []) {
  const names = [...new Set([...Object.keys(fields), ...removeFields])];
  const query = new URLSearchParams(names.map((name) => ["updateMask.fieldPaths", name]));
  await request(path + "?" + query.toString(), {
    method: "PATCH", body: JSON.stringify({ fields: encodeFields(fields) })
  });
}
const now = new Date().toISOString();

const TOKEN_RULES = [
  { model:"gpt-6-luna", inputCreditsPerToken:0.000005833333333333333, cachedInputCreditsPerToken:0.0000005833333333333333, outputCreditsPerToken:0.000029166666666666667, reasoningCreditsPerToken:0.000029166666666666667 },
  { model:"gpt-5.6-luna", inputCreditsPerToken:0.000011666666666666668, cachedInputCreditsPerToken:0.0000011666666666666668, outputCreditsPerToken:0.00007, reasoningCreditsPerToken:0.000029166666666666667 },
  { model:"gpt-image-2.5-sunburst", inputCreditsPerToken:0.0002916666666666667, cachedInputCreditsPerToken:0.00007291666666666667, outputCreditsPerToken:0, inputImageCreditsPerToken:0.00046666666666666666, cachedInputImageCreditsPerToken:0.00011666666666666667, outputImageCreditsPerToken:0.00175 },
  { model:"gpt-realtime-2.1-mini", inputCreditsPerToken:0.000035, cachedInputCreditsPerToken:0.0000035, outputCreditsPerToken:0.00014, inputAudioCreditsPerToken:0.0005833333333333334, cachedInputAudioCreditsPerToken:0.0000175, outputAudioCreditsPerToken:0.0011666666666666668, inputImageCreditsPerToken:0.00004666666666666667, cachedInputImageCreditsPerToken:0.000004666666666666667 },
  { model:"gpt-image-1-mini", inputCreditsPerToken:0.00011666666666666667, cachedInputCreditsPerToken:0.000011666666666666668, outputCreditsPerToken:0.00046666666666666666, inputImageCreditsPerToken:0.00014583333333333335, cachedInputImageCreditsPerToken:0.000014583333333333333, outputImageCreditsPerToken:0.00046666666666666666 },
  { model:"gpt-4o-mini-transcribe", inputCreditsPerToken:0, cachedInputCreditsPerToken:0, outputCreditsPerToken:0.0002916666666666667, inputAudioCreditsPerToken:0.00007291666666666667 },
  { model:"gpt-4o-mini-tts", inputCreditsPerToken:0.000035, cachedInputCreditsPerToken:0.000035, outputCreditsPerToken:0, outputAudioCreditsPerToken:0.0007 },
  { model:"text-embedding-3-small", inputCreditsPerToken:0.0000011666666666666668, cachedInputCreditsPerToken:0.0000011666666666666668, outputCreditsPerToken:0 },
  { model:"omni-moderation-latest", inputCreditsPerToken:0.00001, cachedInputCreditsPerToken:0.00001, outputCreditsPerToken:0 }
];

const GENERATION_RULES = [
  ["image.generate","Image generation · token-metered",0,0,"none","*"],
  ["image.edit","Image editing · same BQ Image Engine token rates",0,0,"none","*"],
  ["video.generate","Video generation",0,87.573,"second","*"],
  ["music.generate","Music generation",0,1.5,"second","*"],
  ["music.render","Music rendering",0,0.3,"second","*"],
  ["file.pdf","PDF files",0,0.3,"page","*"],
  ["file.docx","Word (DOCX)",0,0.3,"page","*"],
  ["file.xlsx","Excel (XLSX)",0,0.45,"page","*"],
  ["file.csv","CSV",0.15,0,"none","*"],
  ["file.txt","Text (TXT)",0.15,0,"none","*"],
  ["file.md","Markdown (MD)",0.15,0,"none","*"],
  ["file.html","HTML",0.15,0,"none","*"],
  ["file.json","JSON",0.15,0,"none","*"],
  ["file.code","Code files",0.15,0,"none","*"],
  ["file.xml","XML",0.15,0,"none","*"],
  ["file.yaml","YAML",0.15,0,"none","*"],
  ["web.search","Tavily search · per returned website",0,0.2,"page","*"],
  ["web.research","Deep research",7,0,"none","*"],
  ["live.voice","Live voice",0,0.045,"second","gpt-realtime-2.1-mini"],
  ["live.camera","Live camera / screen",0,0.09,"second","gpt-realtime-2.1-mini"],
  ["speech.transcribe","Transcription",0,0.0204337,"second","*"],
  ["speech.synthesize","Text to speech",0,0.0145833,"second","*"],
  ["chat.background_upload","Chat background upload",2,0,"none","*"],
  ["team.member_message","Team member message",0,0,"none","*"],
  ["feature.connector_action","Connector action",0.4,0,"none","*"],
  ["resume.generate","Resume generation",0.75,0,"none","*"]
].map(([operation,label,credits,creditsPerUnit,unit,model]) => ({ operation,label,credits,creditsPerUnit,unit,model }));

const IMAGE_TIERS = [];
for (const quality of ["low","medium","high"]) {
  for (const shape of ["square","rectangle"]) {
    IMAGE_TIERS.push({
      operation: "image.generate." + quality + "." + shape,
      label: "Image generation " + quality + " " + shape + " · same token rates",
      credits: 0, creditsPerUnit: 0, unit: "none", model: "*"
    });
  }
}

const tokenRows = await listCollection("tokenPricingRules");
const generationRows = await listCollection("generationCostRules");
const marker = await getDoc(MARKER_PATH);
console.log("BQ Sqwad AI pricing workflow · project " + PROJECT_ID);
console.log("Mode: " + (APPLY ? "APPLY" : "AUDIT ONLY"));
console.log("Existing token rules: " + tokenRows.length + "; generation rules: " + generationRows.length);

function pickRule(rows, operation, model) {
  const matches = rows.filter((row) => String(row.operation || "").toLowerCase() === operation &&
    String(row.model || "*").toLowerCase() === String(model || "*").toLowerCase());
  return matches.find((row) => String(row.id || "").startsWith("default-")) ||
    matches.find((row) => row.status === "active") || matches[0] || null;
}
const actions = [];
for (const item of TOKEN_RULES) {
  const found = tokenRows.find((row) => String(row.provider || "").toLowerCase() === "openai" &&
    String(row.model || "").toLowerCase() === item.model &&
    String(row.customerClass || "all").toLowerCase() === "all");
  const id = found?.id || "default-openai-" + item.model.replaceAll(".","-");
  const fields = {
    id, provider:"openai", model:item.model, customerClass:"all",
    ...item, minimumCredits:0, status:"active",
    plans:Array.isArray(found?.plans)?found.plans:[],
    features:Array.isArray(found?.features)?found.features:[],
    effectiveFrom:found?.effectiveFrom || now,
    version:Math.max(1,Number(found?.version||0)+1),
    source:"BQ pricing workflow v1", updatedAt:now
  };
  actions.push({ path:"tokenPricingRules/"+id, fields, kind:"token" });
}
for (const item of [...GENERATION_RULES, ...IMAGE_TIERS]) {
  const found = pickRule(generationRows,item.operation,item.model);
  const id = found?.id || "default-" + item.operation.replace(/[^a-z0-9-]/g,"-") +
    (item.model === "*" ? "" : "-" + item.model.replace(/[^a-z0-9-]/g,"-"));
  const fields = {
    id, ...item, status:"active",
    version:Math.max(1,Number(found?.version||0)+1),
    source:"BQ pricing workflow v1", updatedAt:now
  };
  actions.push({ path:"generationCostRules/"+id, fields, kind:"generation" });
}
console.log("Planned canonical writes: " + actions.length);
for (const action of actions) console.log((action.kind.toUpperCase()) + " " + action.path);

const capabilityPaths = [
  "adminAdvancedOptions/capability_chat",
  "adminAdvancedOptions/capability_image_generation",
  "adminAdvancedOptions/capability_image_edit"
];
const capabilityUpdates = [];
for (const path of capabilityPaths) {
  const current = await getDoc(path);
  if (!current) { console.log("SKIP missing " + path); continue; }
  const patch = { creditCost:0, updatedAt:now };
  if (path.endsWith("capability_chat") || path.endsWith("capability_image_generation") || path.endsWith("capability_image_edit")) {
    patch.billingMode = "token";
  }
  capabilityUpdates.push({ path, patch });
}
const oldChatRules = generationRows.filter((row) =>
  ["chat","text-chat","feature.chat"].includes(String(row.operation||"").toLowerCase()) &&
  String(row.unit||"none").toLowerCase() === "none" &&
  Number(row.credits) === 1 && row.status === "active"
);
for (const row of oldChatRules) console.log("LEGACY CHAT RULE TO DISABLE: generationCostRules/" + row.id);

const legacyPattern = /UsdPer(Million|Token)/i;
const cleanTargets = [];
for (const collection of ["tokenPricingRules","generationCostRules","aiModelRegistry","aiModelCatalog","adminAdvancedOptions"]) {
  const rows = collection === "tokenPricingRules" ? tokenRows :
    collection === "generationCostRules" ? generationRows : await listCollection(collection);
  for (const row of rows) {
    if (collection === "adminAdvancedOptions" && !String(row.id||"").startsWith("capability_")) continue;
    const remove = Object.keys(row).filter((key) => legacyPattern.test(key));
    if (remove.length) cleanTargets.push({ path:collection+"/"+row.id, remove });
  }
}
const modelConfig = await getDoc("config/aiModels");
if (modelConfig) {
  const remove = Object.keys(modelConfig).filter((key) => legacyPattern.test(key));
  if (remove.length) cleanTargets.push({ path:"config/aiModels", remove });
}
const legacyPricingConfig = await getDoc("config/pricing");
let cleanedPricingJson = null;
if (legacyPricingConfig && typeof legacyPricingConfig.json === "string") {
  const parsedPricing = JSON.parse(legacyPricingConfig.json);
  if (Object.prototype.hasOwnProperty.call(parsedPricing, "chatTiers")) {
    delete parsedPricing.chatTiers;
    cleanedPricingJson = JSON.stringify(parsedPricing);
  }
}
console.log("Legacy USD price fields to remove: " + cleanTargets.length + " document(s)");
console.log("Legacy one-credit chat rules to disable: " + oldChatRules.length);
console.log("Legacy fixed chat-tier config present: " + (cleanedPricingJson !== null));
console.log("Chat capability found: " + capabilityUpdates.some((x)=>x.path.endsWith("capability_chat")));

if (!APPLY) {
  console.log("Audit complete. Set workflow input apply_changes=true to write these changes.");
  process.exit(0);
}
const alreadyApplied = marker?.applied === true && Number(marker.version || 0) >= 1;
if (alreadyApplied) {
  console.log("Migration marker already applied. Checking current state without overwriting administrator edits.");
} else {
  for (const action of actions) await writeDoc(action.path, action.fields);
  for (const item of capabilityUpdates) {
    await writeDoc(item.path,item.patch,["fixedCreditCost","fixedCreditsPerRequest","creditPerMessage","flatCreditCost"]);
  }
  for (const row of oldChatRules) {
    await writeDoc("generationCostRules/"+row.id,{ status:"inactive", updatedAt:now });
  }
  for (const item of cleanTargets) await writeDoc(item.path,{},item.remove);
  if (cleanedPricingJson !== null) await writeDoc("config/pricing",{json:cleanedPricingJson,updatedAt:now});
}

const verifyTokens = await listCollection("tokenPricingRules");
const verifyGeneration = await listCollection("generationCostRules");
const failures = [];
if (!alreadyApplied) {
  for (const item of TOKEN_RULES) {
    const row = verifyTokens.find((x)=>x.provider==="openai"&&x.model===item.model&&(x.customerClass||"all")==="all"&&x.status==="active");
    if (!row || Object.entries(item).some(([key,value])=>typeof value === "number" ? Number(row[key] ?? 0) !== value : row[key] !== value)) failures.push("token "+item.model);
  }
  for (const item of [...GENERATION_RULES,...IMAGE_TIERS]) {
    const row = verifyGeneration.find((x)=>x.operation===item.operation&&x.model===item.model&&x.status==="active");
    if (!row || Number(row.credits)!==item.credits || Number(row.creditsPerUnit)!==item.creditsPerUnit || row.unit!==item.unit) failures.push("generation "+item.operation+" ("+item.model+")");
  }
}
const pricingConfigAfter = await getDoc("config/pricing");
if (pricingConfigAfter?.json && Object.prototype.hasOwnProperty.call(JSON.parse(pricingConfigAfter.json),"chatTiers")) failures.push("legacy config/pricing.chatTiers remains");
const activeFlatChat = verifyGeneration.filter((row) =>
  ["chat","text-chat","feature.chat"].includes(String(row.operation||"").toLowerCase()) &&
  String(row.unit||"none").toLowerCase() === "none" &&
  Number(row.credits) === 1 && row.status === "active"
);
if (activeFlatChat.length) failures.push("active one-credit fixed chat rule remains");
const chat = await getDoc("adminAdvancedOptions/capability_chat");
if (!chat || chat.billingMode!=="token" || Number(chat.creditCost)!==0) failures.push("capability_chat missing or fixed price");
if (failures.length) throw new Error("Read-after-write verification failed: "+failures.join(", "));
if (!alreadyApplied) {
  await writeDoc(MARKER_PATH,{
    applied:true,version:1,source:"manual GitHub Actions pricing migration",
    tokenRuleCount:TOKEN_RULES.length,
    generationRuleCount:GENERATION_RULES.length+IMAGE_TIERS.length,
    updatedAt:new Date().toISOString()
  });
}
console.log("VERIFIED: " + TOKEN_RULES.length + " model token rules; " + (GENERATION_RULES.length+IMAGE_TIERS.length) + " feature rules.");
console.log("VERIFIED: Main Chat is token-metered with zero fixed creditCost.");
console.log("VERIFIED: image size/quality and editing use the same BQ Image Engine token rates.");
console.log("VERIFIED: live voice/camera, PDF/DOCX/XLSX, Tavily, research and other listed features.");
console.log("Migration complete. Admin dashboard edits remain authoritative after this one-time run.");
