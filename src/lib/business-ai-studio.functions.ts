/** Business owner AI Studio API. Verifies the token, the Business plan and the assistant_studio entitlement. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const token = z.string().min(20);
const aid = z.string().trim().min(1).max(120);
const studioInput = z.object({
  avatarUrl: z.string().trim().max(400_000).refine((v) => !v || /^https:\/\//.test(v) || v.startsWith("data:image/"), "Avatar must be an https link or an uploaded image").default(""),
  tone: z.string().trim().max(60).default("friendly"),
  personality: z.string().trim().max(4000).default(""),
  replyLength: z.enum(["short", "medium", "detailed"]).default("short"),
  languages: z.array(z.string().trim().min(2).max(40)).max(10).default([]),
  rules: z.array(z.string().trim().min(2).max(400)).max(50).default([]),
  neverSay: z.array(z.string().trim().min(2).max(300)).max(50).default([]),
  faqs: z.array(z.object({ q: z.string().trim().min(2).max(300), a: z.string().trim().min(1).max(2000) })).max(200).default([]),
});

async function ctx(idToken: string, route: string) {
  const admin = await import("./firebase-admin.server");
  const business = await import("./business.server");
  const workspace = await import("./business-workspace.server");
  const user = await admin.verifyIdToken(idToken);
  const access = await business.requireBusinessAccess(user, route, null);
  await workspace.requireFeature(user, access, "assistant_studio", route, null);
  return { user, studio: await import("./business-ai-studio.server") };
}
const friendly = <T,>(p: Promise<T>) => p.catch((e: unknown) => { throw new Error(e instanceof Error ? e.message : "Something went wrong."); });

export const getAssistantStudio = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, assistantId: aid }).parse(d))
  .handler(({ data }) => friendly((async () => {
    const { user, studio } = await ctx(data.idToken, "/business/ai-studio");
    const versions = await studio.listVersions(user, data.assistantId);
    return { studio: await studio.getStudio(data.assistantId, user.uid), versions };
  })()));

export const saveAssistantStudio = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, assistantId: aid, studio: studioInput, note: z.string().max(120).optional() }).parse(d))
  .handler(({ data }) => friendly((async () => {
    const { user, studio } = await ctx(data.idToken, "/business/ai-studio");
    if (data.studio.avatarUrl.startsWith("data:") && data.studio.avatarUrl.length > 400_000) throw new Error("Avatar image must be under 300 KB.");
    const s = await studio.saveStudio(user, data.assistantId, data.studio, data.note || "Saved");
    return { studio: s, versions: await studio.listVersions(user, data.assistantId) };
  })()));

export const restoreAssistantVersion = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, assistantId: aid, versionId: z.string().min(3).max(200) }).parse(d))
  .handler(({ data }) => friendly((async () => {
    const { user, studio } = await ctx(data.idToken, "/business/ai-studio");
    const r = await studio.restoreVersion(user, data.assistantId, data.versionId);
    return { studio: r.studio, versions: await studio.listVersions(user, data.assistantId) };
  })()));

export const resetAssistantStudio = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ idToken: token, assistantId: aid }).parse(d))
  .handler(({ data }) => friendly((async () => {
    const { user, studio } = await ctx(data.idToken, "/business/ai-studio");
    const s = await studio.resetStudio(user, data.assistantId);
    return { studio: s, versions: await studio.listVersions(user, data.assistantId) };
  })()));
