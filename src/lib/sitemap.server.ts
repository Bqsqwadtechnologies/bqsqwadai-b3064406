import { seedSubjects } from "@/lib/learning-taxonomy";

const BASE_URL = "https://bqsqwadai.com";

/**
 * Production Sitemap Generator
 * 
 * Filters only for legitimate, publicly accessible, indexable pages.
 * Excludes: /admin, /api, /dashboard, /settings, /profile, /chat, etc.
 */
export async function generateSitemap() {
  const entries: Array<{ path: string; changefreq?: string; priority?: string }> = [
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
    { path: "/organization", changefreq: "monthly", priority: "0.8" },
    { path: "/organization/studio", changefreq: "monthly", priority: "0.7" },
    { path: "/studio", changefreq: "monthly", priority: "0.8" },
    { path: "/animation", changefreq: "monthly", priority: "0.9" },
    { path: "/pricing", changefreq: "monthly", priority: "0.8" },
    { path: "/contact", changefreq: "monthly", priority: "0.7" },
    { path: "/lifematters", changefreq: "monthly", priority: "0.7" },
    { path: "/truthguard", changefreq: "weekly", priority: "0.8" },
    { path: "/privacy-policy", changefreq: "yearly", priority: "0.5" },
    { path: "/terms", changefreq: "yearly", priority: "0.3" },
    { path: "/refund-policy", changefreq: "yearly", priority: "0.3" },
    { path: "/community-guidelines", changefreq: "yearly", priority: "0.3" },
    { path: "/ai-usage", changefreq: "yearly", priority: "0.3" },
    { path: "/copyright", changefreq: "yearly", priority: "0.3" },
  ];

  // Learning subjects
  // Only include subjects from the seed catalogue that are genuinely indexable
  // We prioritize Core Foundations (tier 1) and Major Academic Fields (tier 2).
  const subjects = seedSubjects();
  // Include subjects from importance tiers 1 and 2 that are verified to exist
  const publicSubjects = subjects.filter(s => s.importance_tier <= 2 && s.subject_id);
  
  for (const subject of publicSubjects) {
    entries.push({
      path: `/learn/${subject.subject_id}`,
      changefreq: "monthly",
      priority: "0.6",
    });
  }

  const urls = entries.map((e) => {
    return `  <url>
    <loc>${BASE_URL}${e.path}</loc>
    <changefreq>${e.changefreq}</changefreq>
    <priority>${e.priority}</priority>
  </url>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>`;
}
