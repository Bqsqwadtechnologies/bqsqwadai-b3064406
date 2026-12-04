/**
 * Web search for the optional "Search the web" chat mode.
 *
 * Provider chain (first configured wins):
 *   1. BRAVE_SEARCH_API_KEY  — Brave Search API
 *   2. TAVILY_API_KEY        — Tavily Search API
 *   3. SERPER_API_KEY        — Serper.dev (Google)
 *   4. Keyless fallback      — DuckDuckGo Instant Answer + Wikipedia (limited coverage)
 */

export type SearchResult = {
  title: string;
  url: string;
  snippet: string;
};

export type SearchResponse = {
  results: SearchResult[];
  provider: string;
  limited: boolean;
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

type BraveResponse = {
  web?: { results?: Array<{ title: string; url: string; description?: string }> };
};
type TavilyResponse = { results?: Array<{ title: string; url: string; content?: string }> };
type SerperResponse = { organic?: Array<{ title: string; link: string; snippet?: string }> };

async function braveSearch(key: string, query: string, limit: number): Promise<SearchResult[]> {
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.searchParams.set("q", query);
  url.searchParams.set("count", String(limit));
  const res = await fetch(url, {
    headers: { accept: "application/json", "x-subscription-token": key },
  });
  if (!res.ok) throw new Error(`Brave search failed (${res.status})`);
  const json = (await res.json()) as BraveResponse;
  return (json.web?.results ?? []).slice(0, limit).map((r) => ({
    title: decodeEntities(r.title),
    url: cleanUrl(r.url),
    snippet: decodeEntities(r.description ?? ""),
  }));
}

async function tavilySearch(key: string, query: string, limit: number, deep = false): Promise<SearchResult[]> {
  // Tavily's current API authenticates with a bearer token; the legacy
  // `api_key` body field is still accepted, so both are sent for safety.
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key.trim()}`,
    },
    body: JSON.stringify({
      api_key: key.trim(),
      query,
      max_results: limit,
      search_depth: deep ? "advanced" : "basic",
      include_answer: false,
      topic: "general",
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Tavily search failed (${res.status}) ${detail.slice(0, 160)}`);
  }
  const json = (await res.json()) as TavilyResponse;
  return (json.results ?? []).slice(0, limit).map((r) => ({
    title: decodeEntities(r.title),
    url: cleanUrl(r.url),
    snippet: decodeEntities(r.content ?? ""),
  }));
}

async function serperSearch(key: string, query: string, limit: number): Promise<SearchResult[]> {
  const res = await fetch("https://google.serper.dev/search", {
    method: "POST",
    headers: { "content-type": "application/json", "X-API-KEY": key },
    body: JSON.stringify({ q: query, num: limit }),
  });
  if (!res.ok) throw new Error(`Serper search failed (${res.status})`);
  const json = (await res.json()) as SerperResponse;
  return (json.organic ?? []).slice(0, limit).map((r) => ({
    title: decodeEntities(r.title),
    url: cleanUrl(r.link),
    snippet: decodeEntities(r.snippet ?? ""),
  }));
}

/** Keyless fallback: DuckDuckGo Instant Answer plus Wikipedia article search. */
async function fallbackSearch(query: string, limit: number): Promise<SearchResult[]> {
  const results: SearchResult[] = [];

  try {
    const ddgUrl = new URL("https://api.duckduckgo.com/");
    ddgUrl.searchParams.set("q", query);
    ddgUrl.searchParams.set("format", "json");
    ddgUrl.searchParams.set("no_html", "1");
    const res = await fetch(ddgUrl);
    if (res.ok) {
      const json = (await res.json()) as {
        Abstract?: string;
        AbstractURL?: string;
        Heading?: string;
        RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
      };
      if (json.Abstract && json.AbstractURL) {
        results.push({
          title: json.Heading || query,
          url: json.AbstractURL,
          snippet: json.Abstract,
        });
      }
      for (const topic of json.RelatedTopics ?? []) {
        if (results.length >= limit) break;
        if (!topic.FirstURL || !topic.Text) continue;
        results.push({ title: topic.Text.slice(0, 90), url: topic.FirstURL, snippet: topic.Text });
      }
    }
  } catch {
    /* fall through to Wikipedia */
  }

  if (results.length < limit) {
    try {
      const wikiUrl = new URL("https://en.wikipedia.org/w/api.php");
      wikiUrl.searchParams.set("action", "query");
      wikiUrl.searchParams.set("list", "search");
      wikiUrl.searchParams.set("srsearch", query);
      wikiUrl.searchParams.set("srlimit", String(limit));
      wikiUrl.searchParams.set("format", "json");
      wikiUrl.searchParams.set("origin", "*");
      const res = await fetch(wikiUrl);
      if (res.ok) {
        const json = (await res.json()) as {
          query?: { search?: Array<{ title: string; snippet: string }> };
        };
        for (const item of json.query?.search ?? []) {
          if (results.length >= limit) break;
          const url = `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`;
          if (results.some((r) => r.url === url)) continue;
          results.push({ title: item.title, url, snippet: decodeEntities(item.snippet) });
        }
      }
    } catch {
      /* nothing else to try */
    }
  }

  return results.slice(0, limit);
}

export async function searchWeb(query: string, limit = 5, deep = false): Promise<SearchResponse> {
  const tavily = process.env.TAVILY_API_KEY;
  const brave = process.env.BRAVE_SEARCH_API_KEY;
  const serper = process.env.SERPER_API_KEY;

  console.info("[search-web] request started", { limit, providers: { tavily: !!tavily, brave: !!brave, serper: !!serper } });

  // Tavily is the primary provider; a failing key falls through to the next.
  const providers: Array<{ name: string; run: () => Promise<SearchResult[]> }> = [];
  if (tavily) providers.push({ name: "Tavily", run: () => tavilySearch(tavily, query, limit, deep) });
  if (brave) providers.push({ name: "Brave Search", run: () => braveSearch(brave, query, limit) });
  if (serper)
    providers.push({ name: "Google (Serper)", run: () => serperSearch(serper, query, limit) });

  for (const provider of providers) {
    try {
      const results = await provider.run();
      if (results.length) {
        // Source Quality Filter: Prioritize authoritative sources if results are returned
        const authoritative = results.filter(r => {
          try {
            const hostname = new URL(r.url).hostname;
            return /\.(gov|edu|org)$/.test(hostname) || 
                   /wikipedia\.org|reuters\.com|apnews\.com|bbc\.com|nytimes\.com|bloomberg\.com/.test(hostname);
          } catch {
            return false;
          }
        });
        const finalResults = authoritative.length > 0 ? [...authoritative, ...results].slice(0, limit) : results;
        return { results: finalResults, provider: provider.name, limited: false };
      }
    } catch (error) {
      console.warn(`[search-web] ${provider.name} unavailable`);
    }
  }

  const fallback = await fallbackSearch(query, limit);
  console.log(`[search-web] using fallback (DuckDuckGo + Wikipedia), count=${fallback.length}`);
  
  return {
    results: fallback,
    provider: "DuckDuckGo + Wikipedia",
    limited: true,
  };
}

/** Operation id the admin prices under Admin → Token & generation pricing. */
export const WEB_SEARCH_OPERATION = "web.search";

/**
 * Charged web search. The per-search cost is ONLY what the administrator set
 * (any value from 0.00000 up). When no active rule exists the search runs and
 * is recorded as unpriced — nothing is invented. Credits are taken only when
 * the search actually returned results.
 */
export async function searchWebCharged(input: {
  uid: string | null;
  query: string;
  limit?: number;
  feature: string;
  requestId?: string;
  deep?: boolean;
}): Promise<SearchResponse & { creditsCharged: number; priced: boolean }> {
  const uid = input.uid;
  if (!uid || uid === "GUEST") throw new Error("Sign in to use web search.");
  const operation = input.deep ? "web.research" : WEB_SEARCH_OPERATION;
  const res = await searchWeb(input.query, input.limit ?? 5, input.deep === true);

  // Bill unique returned websites, not the number of Tavily API requests or
  // duplicate URLs from the same hostname. Default 0.6 credits per unique site; administrators can change it.
  const uniqueSites = new Set<string>();
  for (const result of res.results) {
    try {
      const hostname = new URL(result.url).hostname.toLowerCase().replace(/^www\./, "");
      if (hostname) uniqueSites.add(hostname);
    } catch {
      // Invalid result URLs are not billable websites.
    }
  }
  const websiteCount = uniqueSites.size;
  if (websiteCount === 0) return { ...res, creditsCharged: 0, priced: true };

  let credits = 0;
  let ruleVersion = "unpriced";
  try {
    const { chargeForGeneration } = await import("./token-pricing.server");
    const rule = await chargeForGeneration(operation, websiteCount);
    credits = rule.credits;
    ruleVersion = rule.ruleVersion;
  } catch {
    throw new Error("Web search pricing is unavailable or disabled.");
  }

  const { planIncludesUsage } = await import("./usage-billing.server");
  if (await planIncludesUsage(uid, operation)) credits = 0;

  if (credits > 0) {
    const { getBalance, spendCredits } = await import("./credits.server");
    const bal = await getBalance(uid);
    if (bal && typeof bal.total === "number" && bal.total < credits) {
      throw new Error(`Not enough credits for web search (costs ${credits}).`);
    }
    await spendCredits({
      uid,
      feature: input.feature,
      credits,
      type: "usage",
      note: `Web search (${res.provider}; ${websiteCount} unique websites)`,
      metadata: { operation, ruleVersion, websiteCount, provider: res.provider },
      requestId: input.requestId ? `${input.requestId}-search-${Date.now()}` : undefined,
    });
  }
  return { ...res, creditsCharged: credits, priced: true };
}
