import { seedSubjects } from "@/lib/learning-taxonomy";
import { SEED_DOMAINS } from "@/lib/learning-taxonomy-seed";

const BASE_URL = "https://bqsqwadai.com";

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

  // Learning subjects
  // Only include subjects from the seed catalogue that are publicly indexable
  const subjects = seedSubjects();
  
  // We prioritize Core Foundations (tier 1) and Major Academic Fields (tier 2)
  // for the sitemap to keep it clean and high-quality.
  const publicSubjects = subjects.filter(s => s.importance_tier <= 2);
  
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
