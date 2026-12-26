import { describe, expect, it } from "vitest";
import {
  errorFixPrompt,
  injectSiteHead,
  mergeErrorReport,
  normalizeSeo,
  normalizeStats,
  parseErrorReport,
  recordView,
  referrerHost,
  seoProblem,
  shareTargets,
  summarizeStats,
} from "./codron-site-extras";

const opts = { slug: "demo-site", url: "https://bqsqwadai.com/sites/demo-site/" };

describe("site SEO", () => {
  it("cleans settings and drops unsafe images", () => {
    const s = normalizeSeo({ title: "  My\nShop ", description: "x".repeat(400), imageUrl: "javascript:alert(1)" });
    expect(s.title).toBe("My Shop");
    expect(s.description.length).toBe(160);
    expect(s.imageUrl).toBe("");
    expect(normalizeSeo({ imageUrl: "../secret.png" }).imageUrl).toBe("");
    expect(normalizeSeo({ imageUrl: "img/og.png" }).imageUrl).toBe("img/og.png");
    expect(s.errorReports).toBe(true);
    expect(seoProblem(normalizeSeo({ title: "ab" }))).toMatch(/3 characters/);
  });
  it("replaces the title, adds tags and escapes text", () => {
    const html = "<html><head><title>Old</title><meta name=\"description\" content=\"old\"></head><body></body></html>";
    const out = injectSiteHead(html, normalizeSeo({ title: 'Tom & "Jerry"', description: "A cartoon about cats", imageUrl: "og.png", hidden: true }), opts);
    expect(out).toContain("<title>Tom &amp; &quot;Jerry&quot;</title>");
    expect(out).not.toContain('content="old"');
    expect(out).toContain('og:image" content="https://bqsqwadai.com/sites/demo-site/og.png"');
    expect(out).toContain("noindex");
    expect(out).toContain("/sites/demo-site/__bq/error");
  });
  it("leaves pages alone when nothing is set and reports are off", () => {
    const html = "<p>hi</p>";
    expect(injectSiteHead(html, normalizeSeo({ errorReports: false }), opts)).toBe(html);
  });
});

describe("site visitors", () => {
  it("counts views per day, keeps 60 days and top referrers", () => {
    let s = normalizeStats({ days: { "2020-01-01": 5, bad: 3 }, total: 5 });
    expect(s.days.bad).toBeUndefined();
    const now = new Date("2026-12-26T10:00:00Z");
    s = recordView(s, now, "google.com");
    s = recordView(s, now);
    expect(s.days["2026-12-26"]).toBe(2);
    expect(s.days["2020-01-01"]).toBeUndefined();
    expect(s.total).toBe(7);
    const sum = summarizeStats(s, now);
    expect(sum.series).toHaveLength(30);
    expect(sum.today).toBe(2);
    expect(sum.topReferrers[0]).toEqual({ host: "google.com", views: 1 });
  });
  it("keeps only the referring host", () => {
    expect(referrerHost("https://www.Google.com/search?q=me", "bqsqwadai.com")).toBe("google.com");
    expect(referrerHost("https://bqsqwadai.com/x", "bqsqwadai.com")).toBe("");
    expect(referrerHost("not a url", "x.com")).toBe("");
  });
});

describe("visitor error reports", () => {
  it("parses, strips origins and merges repeats", () => {
    const r = parseErrorReport(JSON.stringify({ message: "x is not defined", source: "https://bqsqwadai.com/sites/demo-site/assets/app.js?v=2", line: 12, page: "/sites/demo-site/about" }))!;
    expect(r.source).toBe("assets/app.js");
    expect(r.page).toBe("/about");
    expect(parseErrorReport("{bad json")).toBeNull();
    expect(parseErrorReport({ message: "" })).toBeNull();
    const now = new Date("2026-12-26T10:00:00Z");
    let list = mergeErrorReport([], r, now);
    list = mergeErrorReport(list, r, now);
    expect(list).toHaveLength(1);
    expect(list[0].count).toBe(2);
    expect(errorFixPrompt(list)).toContain("assets/app.js:12");
  });
});

describe("share targets", () => {
  it("encodes the link for each app", () => {
    const t = shareTargets("https://bqsqwadai.com/sites/a-b/", "My site");
    expect(t.map((x) => x.id)).toEqual(["whatsapp", "x", "facebook", "telegram", "email"]);
    expect(t[0].url).toContain(encodeURIComponent("https://bqsqwadai.com/sites/a-b/"));
  });
});
