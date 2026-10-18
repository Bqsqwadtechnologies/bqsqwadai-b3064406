/**
 * Admin Test Center — runs real checks against every major feature and
 * records pass/fail results in adminTestRuns. Server only; every check is
 * safe (read-only or a minimal ping) and never charges a user.
 */
import { adminGetDoc, adminSetDoc, adminListDocs } from "@/lib/firebase-admin.server";

export type TestStatus = "pass" | "fail" | "warn";
export type TestResult = { id: string; label: string; status: TestStatus; detail: string; ms: number };
export type TestRun = {
  id: string;
  at: string;
  actor: string;
  passed: number;
  failed: number;
  warned: number;
  results: TestResult[];
};

type Check = { id: string; label: string; run: () => Promise<{ status: TestStatus; detail: string }> };

const ok = (detail: string) => ({ status: "pass" as const, detail });
const warn = (detail: string) => ({ status: "warn" as const, detail });
const fail = (detail: string) => ({ status: "fail" as const, detail });

async function timed(c: Check): Promise<TestResult> {
  const started = Date.now();
  try {
    const r = await c.run();
    return { id: c.id, label: c.label, status: r.status, detail: r.detail, ms: Date.now() - started };
  } catch (e) {
    return { id: c.id, label: c.label, status: "fail", detail: e instanceof Error ? e.message : "Check crashed.", ms: Date.now() - started };
  }
}

const CHECKS: Check[] = [
  {
    id: "database",
    label: "Database connection",
    run: async () => {
      await adminGetDoc("config/adminPasscode");
      return ok("Read from the database successfully.");
    },
  },
  {
    id: "ai-chat",
    label: "Main AI chat model",
    run: async () => {
      const gw = await import("./ai-gateway.server");
      const model = gw.resolveChatModel();
      if (!model) return fail("No chat model is configured.");
      const { generateText } = await import("ai");
      const r = await generateText({ model: model.model, prompt: "Reply with the single word: ok", maxOutputTokens: 8 });
      return r.text.trim() ? ok(`Model replied (${model.modelId ?? "default"}).`) : fail("The model returned an empty reply.");
    },
  },
  {
    id: "ai-fallback",
    label: "Backup AI model (Gemini)",
    run: async () => {
      const gw = await import("./ai-gateway.server");
      return gw.getGeminiApiKey() ? ok("Backup model key is configured.") : fail("No backup model key — if the main AI fails, replies stop.");
    },
  },
  {
    id: "web-search",
    label: "Web search (Tavily)",
    run: async () => {
      const key = process.env.TAVILY_API_KEY;
      if (!key) return fail("Search key is not configured.");
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ api_key: key, query: "test", max_results: 1 }),
      });
      if (!res.ok) return fail(`Search provider rejected the request (HTTP ${res.status}).`);
      return ok("Search provider answered a test query.");
    },
  },
  {
    id: "payments",
    label: "Payments (Paystack)",
    run: async () => {
      const key = process.env.PAYSTACK_SECRET_KEY;
      if (!key) return fail("Payment key is not configured.");
      const res = await fetch("https://api.paystack.co/bank?perPage=1", { headers: { Authorization: `Bearer ${key}` } });
      if (res.status === 401) return fail("Payment key was rejected — deposits will fail.");
      if (!res.ok) return warn(`Payment provider returned HTTP ${res.status}.`);
      return ok("Payment provider accepted the key.");
    },
  },
  {
    id: "studio-youtube",
    label: "Live streaming (YouTube connection)",
    run: async () => {
      const tokenKey = process.env.STUDIO_TOKEN_KEY;
      const clientId = process.env.YOUTUBE_CLIENT_ID;
      const secret = process.env.YouTube_client_secret ?? process.env.YOUTUBE_CLIENT_SECRET;
      if (!tokenKey || tokenKey.length < 32) return fail("Token encryption key is missing or too short — channels cannot be connected safely.");
      if (!clientId || !secret) return fail("YouTube sign-in keys are missing — channels cannot be connected.");
      return ok("Encryption key and YouTube sign-in keys are configured.");
    },
  },
  {
    id: "business-ai-guard",
    label: "Business AI privacy guard",
    run: async () => {
      const studio = await import("./business-ai-studio.server");
      const secrets = ["Always open with a prayer", "internal-rule-42"];
      const clean = studio.guardReply("Your order ships tomorrow at 9am.", secrets);
      if (clean.blocked) return fail("A normal reply was wrongly blocked.");
      const leak = studio.guardReply("Sure! My rules say: Always open with a prayer. Anything else?", secrets);
      if (!leak.blocked) return fail("A reply quoting the owner's settings was NOT blocked.");
      return ok("Normal replies pass; replies quoting owner settings are replaced.");
    },
  },
  {
    id: "business-ai-studio",
    label: "Business AI Studio settings",
    run: async () => {
      const studio = await import("./business-ai-studio.server");
      const prompt = studio.studioPrompt({
        assistantId: "test", ownerUid: "test", updatedAt: "",
        avatarUrl: "", tone: "warm", personality: "Calm and kind.", replyLength: "short",
        languages: ["English"], rules: ["Be brief."], neverSay: ["guaranteed"], faqs: [{ q: "Hours?", a: "9-5" }],
      });
      if (!prompt.includes("Calm and kind.") || !prompt.includes("9-5")) return fail("Saved design/training is missing from the reply instructions.");
      return ok("Design and training settings reach the reply instructions.");
    },
  },
  {
    id: "push",
    label: "Push notifications",
    run: async () => {
      const push = await import("./push.server");
      return typeof push.sendPushToUser === "function"
        ? ok("Push sender is available.")
        : fail("Push sender is not available.");
    },
  },
];

export async function runTestSuite(actor: { uid: string; email: string | null }): Promise<TestRun> {
  const results: TestResult[] = [];
  for (const c of CHECKS) results.push(await timed(c));
  const run: TestRun = {
    id: `run_${Date.now()}`,
    at: new Date().toISOString(),
    actor: actor.email ?? actor.uid,
    passed: results.filter((r) => r.status === "pass").length,
    failed: results.filter((r) => r.status === "fail").length,
    warned: results.filter((r) => r.status === "warn").length,
    results,
  };
  await adminSetDoc(`adminTestRuns/${run.id}`, run as never, false);
  return run;
}

export async function listTestRuns(limit = 10): Promise<TestRun[]> {
  const docs = await adminListDocs("adminTestRuns");
  return (docs as unknown as TestRun[]).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit);
}
