/**
 * Lightweight web search for the optional "Search the web" chat mode.
 * Uses DuckDuckGo's HTML-lite endpoint (no API key, works from the Worker runtime).
 */

export type SearchResult = {
  title: string;
  url: string;
  snippet: string;
};

function decodeEntities(input: string): string {
  return input
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanUrl(href: string): string {
  try {
    const url = href.startsWith("//") ? `https:${href}` : href;
    const parsed = new URL(url, "https://duckduckgo.com");
    const redirected = parsed.searchParams.get("uddg");
    return redirected ? decodeURIComponent(redirected) : parsed.toString();
  } catch {
    return href;
  }
}

export async function searchWeb(query: string, limit = 5): Promise<SearchResult[]> {
  const res = await fetch("https://html.duckduckgo.com/html/", {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      "user-agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
    },
    body: new URLSearchParams({ q: query }),
  });
  if (!res.ok) throw new Error(`Web search failed (${res.status})`);
  const html = await res.text();

  const results: SearchResult[] = [];
  const linkRe =
    /<a[^>]+class="[^"]*result__a[^"]*"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)(?=<a[^>]+class="[^"]*result__a|<\/body>)/g;
  let match: RegExpExecArray | null;
  while ((match = linkRe.exec(html)) && results.length < limit) {
    const url = cleanUrl(match[1]);
    const title = decodeEntities(match[2]);
    const snippetMatch = /class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/.exec(match[3]);
    const snippet = snippetMatch ? decodeEntities(snippetMatch[1]) : "";
    if (!title || !url.startsWith("http")) continue;
    if (results.some((r) => r.url === url)) continue;
    results.push({ title, url, snippet });
  }
  return results;
}