/**
 * BQ-Codron "Publish to the web": builds the project inside the user's
 * workspace, uploads the static output to Firebase Storage and serves it at
 * /sites/<slug>/ on the website. Same feature for the website and the app.
 *
 * Published pages are user content, so /sites/* is served with a CSP sandbox
 * (opaque origin): a published page can never read the BQ Sqwad AI session,
 * cookies or storage of the main site.
 */
import { adminDeleteDoc, adminGetDoc, adminSetDoc } from "@/lib/firebase-admin.server";
import { readCodronPricing } from "@/lib/codron-pricing.server";
import { chargeCodron, openWorkspace } from "@/lib/codron-workspace.server";
import * as daytona from "@/lib/daytona.server";
import {
  liveVersionOf,
  normalizeHistory,
  recordVersion,
  rollbackProblem,
  type SiteVersion,
} from "@/lib/codron-site-history";
import {
  mergeErrorReport,
  normalizeErrors,
  normalizeSeo,
  normalizeStats,
  parseErrorReport,
  recordView,
  seoProblem,
  summarizeStats,
  type SiteErrorReport,
  type SiteSeo,
  type StatsSummary,
} from "@/lib/codron-site-extras";

export const SITE_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const MAX_SITE_FILES = 1500;
const MAX_SITE_BYTES = 15 * 1024 * 1024;
const RESERVED = new Set(["admin", "api", "www", "app", "bq", "bqsqwad", "login", "codron", "support"]);

export type CodronSite = {
  slug: string;
  uid: string;
  workspaceId: string;
  title: string;
  /** Newest published version number. */
  version: number;
  /** Version visitors see (lower than `version` after a rollback). */
  liveVersion: number;
  /** Taken offline by the owner; the record stays so version numbers keep counting. */
  offline: boolean;
  history: SiteVersion[];
  /** A35: search and share settings applied to every served page. */
  seo: SiteSeo;
  files: number;
  bytes: number;
  publishedAt: string;
  url: string;
};

const sitePath = (slug: string) => `codronSites/${slug}`;
export const siteObjectPrefix = (slug: string, version: number) => `codron-sites/${slug}/v${version}`;

export function siteUrl(slug: string): string {
  const base = (process.env["PUBLIC_SITE_URL"] || "https://bqsqwadai.com").replace(/\/$/, "");
  return `${base}/sites/${slug}/`;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

function toSite(row: Record<string, unknown> | null, slug: string): CodronSite | null {
  if (!row) return null;
  return {
    slug,
    uid: String(row.uid ?? ""),
    workspaceId: String(row.workspaceId ?? ""),
    title: String(row.title ?? slug),
    version: Number(row.version ?? 0),
    liveVersion: liveVersionOf(row),
    offline: row.offline === true,
    history: normalizeHistory(row.history),
    seo: normalizeSeo(row.seo),
    files: Number(row.files ?? 0),
    bytes: Number(row.bytes ?? 0),
    publishedAt: String(row.publishedAt ?? ""),
    url: siteUrl(slug),
  };
}

export async function getSite(slug: string): Promise<CodronSite | null> {
  if (!SITE_SLUG_RE.test(slug)) return null;
  return toSite(await adminGetDoc(sitePath(slug)), slug);
}

/** The site currently published from a workspace, if any. */
export async function siteForWorkspace(uid: string, workspaceId: string): Promise<CodronSite | null> {
  const ws = await adminGetDoc(`codronWorkspaces/${workspaceId}`);
  if (!ws || String(ws.uid ?? "") !== uid) throw new Error("Workspace not found.");
  const slug = String(ws.publishedSlug ?? "");
  if (!slug) return null;
  const site = await getSite(slug);
  return site && site.uid === uid && !site.offline ? site : null;
}

const BUNDLE_SCRIPT = (folder: string, out: string) => `python3 - <<'PY'
import base64, json, os, subprocess, sys
root = ${JSON.stringify(daytona.WORKSPACE_ROOT)}
wanted = ${JSON.stringify(folder)}.strip().strip("/")
out = ${JSON.stringify(out)}
skip = {"node_modules", ".git", ".venv", "__pycache__", "tools", ".codron-logs", ".codron"}

def fail(msg):
    print("__CODRON_PUBLISH_ERROR__" + msg)
    sys.exit(0)

def project_dirs():
    if wanted:
        p = os.path.realpath(os.path.join(root, wanted))
        if not p.startswith(os.path.realpath(root)) or not os.path.isdir(p):
            fail("That folder does not exist in this workspace.")
        return [p]
    cands = [root] + sorted(
        os.path.join(root, d) for d in os.listdir(root)
        if os.path.isdir(os.path.join(root, d)) and d not in skip and not d.startswith(".")
    )
    return cands

def has_build(d):
    pj = os.path.join(d, "package.json")
    if not os.path.isfile(pj):
        return None
    try:
        data = json.load(open(pj))
    except Exception:
        return None
    return (data.get("scripts") or {}).get("build")

site = None
for d in project_dirs():
    build = has_build(d)
    if build:
        if not os.path.isdir(os.path.join(d, "node_modules")):
            subprocess.run("npm install --no-audit --no-fund", shell=True, cwd=d, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=400)
        cmd = "npm run build"
        if "vite" in build:
            cmd = "npm run build -- --base=./"
        r = subprocess.run(cmd, shell=True, cwd=d, capture_output=True, text=True, timeout=500)
        if r.returncode != 0:
            tail = (r.stdout + r.stderr).strip().splitlines()[-12:]
            fail("The production build failed. Fix the build errors and publish again.\\n" + "\\n".join(tail))
        for o in ("dist", "build", "out", "public"):
            if os.path.isfile(os.path.join(d, o, "index.html")):
                site = os.path.join(d, o)
                break
        if site:
            break
    for o in ("", "dist", "build", "out", "public"):
        p = os.path.join(d, o) if o else d
        if os.path.isfile(os.path.join(p, "index.html")):
            site = p
            break
    if site:
        break

if not site:
    fail("No website was found to publish. Add an index.html or a build script, or ask the agent to prepare the project for publishing.")

files, total = [], 0
for d, dirs, names in os.walk(site):
    dirs[:] = [x for x in dirs if x not in skip and not x.startswith(".")]
    for n in names:
        if n.startswith("."):
            continue
        p = os.path.join(d, n)
        size = os.path.getsize(p)
        total += size
        if total > ${MAX_SITE_BYTES}:
            fail("The website is larger than 15 MB. Make images smaller or move large media elsewhere.")
        files.append({"path": os.path.relpath(p, site).replace(os.sep, "/"), "b64": base64.b64encode(open(p, "rb").read()).decode()})
        if len(files) > ${MAX_SITE_FILES}:
            fail("The website has more than ${MAX_SITE_FILES} files.")
json.dump({"files": files, "bytes": total, "folder": os.path.relpath(site, root)}, open(out, "w"))
print("__CODRON_PUBLISH_OK__")
PY`;

const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  htm: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  json: "application/json; charset=utf-8",
  map: "application/json; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  webmanifest: "application/manifest+json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  ico: "image/x-icon",
  wasm: "application/wasm",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  wav: "audio/wav",
  mp4: "video/mp4",
  webm: "video/webm",
  glb: "model/gltf-binary",
  gltf: "model/gltf+json",
  pck: "application/octet-stream",
};
export function contentTypeFor(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return TYPES[ext] ?? "application/octet-stream";
}

export async function publishSite(
  uid: string,
  workspaceId: string,
  input: { slug?: string; folder?: string; title?: string },
): Promise<CodronSite> {
  const { ws, toolbox } = await openWorkspace(uid, workspaceId);
  const existing = await siteForWorkspace(uid, workspaceId);
  let slug = (input.slug ?? "").trim().toLowerCase() || existing?.slug || "";
  if (!slug) slug = `${slugify(ws.name) || "site"}-${ws.id.slice(0, 5).toLowerCase()}`;
  if (!SITE_SLUG_RE.test(slug) || RESERVED.has(slug))
    throw new Error("Use 3–40 lowercase letters, numbers or dashes for the web address.");
  const owner = await getSite(slug);
  if (owner && owner.uid !== uid) throw new Error("That web address is already taken. Try another one.");

  const pricing = await readCodronPricing();
  const price = pricing.items.publish_site;
  if (!price.enabled) throw new Error("Publishing is currently unavailable.");

  const out = `/tmp/codron-site-${ws.id}.json`;
  const r = await daytona.execCommand(toolbox, BUNDLE_SCRIPT(input.folder ?? "", out), { timeoutSec: 600 });
  const errAt = r.output.indexOf("__CODRON_PUBLISH_ERROR__");
  if (errAt >= 0) throw new Error(r.output.slice(errAt + 24).trim().slice(0, 900));
  if (!r.output.includes("__CODRON_PUBLISH_OK__")) throw new Error("The website could not be prepared for publishing.");
  const bundleFile = await daytona.readFileBase64(toolbox, out, 25 * 1024 * 1024);
  await daytona.execCommand(toolbox, `rm -f ${out}`, { timeoutSec: 10 }).catch(() => undefined);
  const bundle = JSON.parse(Buffer.from(bundleFile.base64, "base64").toString("utf8")) as {
    files: Array<{ path: string; b64: string }>;
    bytes: number;
  };
  if (!bundle.files.some((f) => f.path === "index.html")) throw new Error("The website has no index.html.");

  const version = (owner?.version ?? 0) + 1;
  // Charged once per published version (idempotent request id, so a retry never charges twice).
  await chargeCodron(uid, price.credits, `BQ-Codron publish — ${slug} (v${version})`, `codron:${ws.id}:publish:${slug}:${version}`, {
    workspaceId: ws.id,
    slug,
    version,
  });

  const { uploadObject } = await import("@/lib/gcs-storage.server");
  const prefix = siteObjectPrefix(slug, version);
  const queue = [...bundle.files];
  const workers = Array.from({ length: 8 }, async () => {
    for (let f = queue.shift(); f; f = queue.shift()) {
      const clean = f.path.split("/").filter((p) => p && p !== "." && p !== "..").join("/");
      if (!clean) continue;
      await uploadObject(`${prefix}/${clean}`, Buffer.from(f.b64, "base64"), contentTypeFor(clean));
    }
  });
  await Promise.all(workers);

  const publishedAt = new Date().toISOString();
  const history = recordVersion(owner?.history ?? [], {
    version,
    publishedAt,
    files: bundle.files.length,
    bytes: bundle.bytes,
  });
  const site = {
    uid,
    workspaceId: ws.id,
    title: (input.title ?? "").trim().slice(0, 80) || ws.name,
    version,
    liveVersion: version,
    offline: false,
    history,
    seo: owner?.seo ?? normalizeSeo({ title: input.title }),
    files: bundle.files.length,
    bytes: bundle.bytes,
    publishedAt,
  };
  await adminSetDoc(sitePath(slug), site as never, false);
  await adminSetDoc(`codronWorkspaces/${ws.id}`, { publishedSlug: slug });
  if (existing && existing.slug !== slug) await adminDeleteDoc(sitePath(existing.slug)).catch(() => undefined);
  return { slug, ...site, url: siteUrl(slug) };
}

/**
 * Puts an earlier published version back live. Free and instant: every
 * version is still stored, so only the served version changes.
 */
export async function rollbackSite(uid: string, workspaceId: string, target: number): Promise<CodronSite> {
  const site = await siteForWorkspace(uid, workspaceId);
  if (!site || site.offline) throw new Error("Publish the site first.");
  const problem = rollbackProblem(site.history, site.liveVersion, target);
  if (problem) throw new Error(problem);
  const entry = site.history.find((v) => v.version === target)!;
  await adminSetDoc(sitePath(site.slug), {
    liveVersion: target,
    files: entry.files,
    bytes: entry.bytes,
  });
  return { ...site, liveVersion: target, files: entry.files, bytes: entry.bytes };
}

export async function unpublishSite(uid: string, workspaceId: string) {
  const site = await siteForWorkspace(uid, workspaceId);
  // Keep the record (marked offline) so the next publish continues the version
  // numbers and the address stays reserved for this owner.
  if (site) await adminSetDoc(sitePath(site.slug), { offline: true });
  await adminSetDoc(`codronWorkspaces/${workspaceId}`, { publishedSlug: "" });
  return { ok: true };
}

// ---------- A35 SEO, A34 visitors, A33 visitor error reports ----------

async function liveSite(uid: string, workspaceId: string): Promise<CodronSite> {
  const site = await siteForWorkspace(uid, workspaceId);
  if (!site) throw new Error("Publish the site first.");
  return site;
}

export async function saveSiteSeo(uid: string, workspaceId: string, raw: unknown): Promise<CodronSite> {
  const site = await liveSite(uid, workspaceId);
  const seo = normalizeSeo(raw);
  const problem = seoProblem(seo);
  if (problem) throw new Error(problem);
  await adminSetDoc(sitePath(site.slug), { seo: seo as never });
  return { ...site, seo };
}

const statsPath = (slug: string) => `codronSiteStats/${slug}`;
const errorsPath = (slug: string) => `codronSiteErrors/${slug}`;

/** Counts one page view (HTML page loads only). Never throws, never blocks the page. */
export async function recordSiteView(slug: string, referrer: string): Promise<void> {
  const { adminUpdateAtomic } = await import("@/lib/firebase-admin.server");
  await adminUpdateAtomic(statsPath(slug), (cur) => {
    const next = recordView(normalizeStats(cur), new Date(), referrer);
    return { patch: next as never, result: undefined };
  }, 3).catch(() => undefined);
}

export async function siteStats(uid: string, workspaceId: string): Promise<StatsSummary> {
  const site = await liveSite(uid, workspaceId);
  return summarizeStats(normalizeStats(await adminGetDoc(statsPath(site.slug)).catch(() => null)), new Date());
}

// Per-instance flood guard: a broken page can't write the database in a loop.
const errorBudget = new Map<string, { at: number; n: number }>();
function allowErrorWrite(slug: string): boolean {
  const now = Date.now();
  const b = errorBudget.get(slug);
  if (!b || now - b.at > 60_000) {
    errorBudget.set(slug, { at: now, n: 1 });
    if (errorBudget.size > 2000) errorBudget.clear();
    return true;
  }
  b.n += 1;
  return b.n <= 20;
}

export async function reportSiteError(slug: string, body: string): Promise<boolean> {
  if (!SITE_SLUG_RE.test(slug) || body.length > 4096) return false;
  const report = parseErrorReport(body);
  if (!report || !allowErrorWrite(slug)) return false;
  const site = await getSite(slug).catch(() => null);
  if (!site || site.offline || !site.seo.errorReports) return false;
  const { adminUpdateAtomic } = await import("@/lib/firebase-admin.server");
  await adminUpdateAtomic(errorsPath(slug), (cur) => ({
    patch: { errors: mergeErrorReport(normalizeErrors(cur?.errors), report, new Date()) as never, workspaceId: site.workspaceId },
    result: undefined,
  }), 3).catch(() => undefined);
  return true;
}

export async function siteErrors(uid: string, workspaceId: string): Promise<SiteErrorReport[]> {
  const site = await liveSite(uid, workspaceId);
  const row = await adminGetDoc(errorsPath(site.slug)).catch(() => null);
  return normalizeErrors(row?.errors);
}

export async function clearSiteErrors(uid: string, workspaceId: string): Promise<{ ok: true }> {
  const site = await liveSite(uid, workspaceId);
  await adminSetDoc(errorsPath(site.slug), { errors: [] });
  return { ok: true };
}
