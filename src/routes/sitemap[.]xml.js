import { createFileRoute } from "@tanstack/react-router";
const BASE_URL = "https://bqsqwadai.com";
export const Route = createFileRoute("/sitemap.xml")({
    server: {
        handlers: {
            GET: async () => {
                const entries = [
                    { path: "/", changefreq: "weekly", priority: "1.0" },
                    { path: "/about", changefreq: "monthly", priority: "0.8" },
                    { path: "/features", changefreq: "monthly", priority: "0.8" },
                    { path: "/ai-assistant", changefreq: "monthly", priority: "0.9" },
                    { path: "/products", changefreq: "monthly", priority: "0.8" },
                    { path: "/ai-video-generator", changefreq: "monthly", priority: "0.9" },
                    { path: "/learning", changefreq: "monthly", priority: "0.8" },
                    { path: "/learn", changefreq: "weekly", priority: "0.9" },
                    { path: "/companion", changefreq: "monthly", priority: "0.8" },
                    { path: "/business", changefreq: "monthly", priority: "0.8" },
                    { path: "/studio", changefreq: "monthly", priority: "0.8" },
                    { path: "/animation", changefreq: "monthly", priority: "0.9" },
                    { path: "/credits", changefreq: "monthly", priority: "0.7" },
                    { path: "/referrals", changefreq: "daily", priority: "0.7" },
                    { path: "/lifematters", changefreq: "monthly", priority: "0.7" },
                    { path: "/truthguard", changefreq: "weekly", priority: "0.8" },
                    { path: "/pricing", changefreq: "monthly", priority: "0.8" },
                    { path: "/contact", changefreq: "monthly", priority: "0.7" },
                    { path: "/privacy-policy", changefreq: "yearly", priority: "0.5" },
                    { path: "/delete-account", changefreq: "yearly", priority: "0.5" },
                    { path: "/terms", changefreq: "yearly", priority: "0.3" },
                    { path: "/refund-policy", changefreq: "yearly", priority: "0.3" },
                    { path: "/community-guidelines", changefreq: "yearly", priority: "0.3" },
                    { path: "/ai-usage", changefreq: "yearly", priority: "0.3" },
                    { path: "/copyright", changefreq: "yearly", priority: "0.3" },
                ];
                // Indexable subject pages: the highest-importance subjects from the
                // learning catalogue, so each one is discoverable on its own.
                const { seedSubjects } = await import("@/lib/learning-taxonomy");
                const subjects = seedSubjects()
                    .filter((s) => s.importance_tier <= 2)
                    .slice(0, 400);
                for (const subject of subjects) {
                    entries.push({
                        path: `/learn/${subject.subject_id}`,
                        changefreq: "monthly",
                        priority: "0.6",
                    });
                }
                const urls = entries.map((e) => [
                    `  <url>`,
                    `    <loc>${BASE_URL}${e.path}</loc>`,
                    e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
                    e.priority ? `    <priority>${e.priority}</priority>` : null,
                    `  </url>`,
                ]
                    .filter(Boolean)
                    .join("\n"));
                const xml = [
                    `<?xml version="1.0" encoding="UTF-8"?>`,
                    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
                    ...urls,
                    `</urlset>`,
                ].join("\n");
                return new Response(xml, {
                    headers: { "Content-Type": "application/xml", "Cache-Control": "public, max-age=3600" },
                });
            },
        },
    },
});
