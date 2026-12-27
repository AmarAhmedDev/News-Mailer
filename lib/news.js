import Parser from "rss-parser";

const parser = new Parser();
const entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const TRACKING_PARAMS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid", "ref"];

export function clean(text = "") {
  return text
    .replace(/<[^>]+>/g, " ")
    .replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, n) => {
      const code = parseInt(n, hex ? 16 : 10);
      return code <= 0x10ffff ? String.fromCodePoint(code) : m;
    })
    .replace(/&(\w+);/g, (m, n) => entities[n] ?? m)
    .replace(/(https?:\/\/|www\.)\S+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function safeHttpUrl(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function normalizeUrlForDedup(raw) {
  const safe = safeHttpUrl(raw);
  if (!safe) return raw;
  const u = new URL(safe);
  for (const p of TRACKING_PARAMS) u.searchParams.delete(p);
  u.hash = "";
  return u.toString().replace(/\/+$/, "");
}

function titleTokens(title) {
  return new Set(
    title.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length >= 3),
  );
}

function isSimilarTitle(a, b) {
  const ta = titleTokens(a);
  const tb = titleTokens(b);
  if (ta.size < 3 || tb.size < 3) return false;
  let overlap = 0;
  for (const w of ta) if (tb.has(w)) overlap++;
  const union = ta.size + tb.size - overlap;
  return union > 0 && overlap / union >= 0.72;
}

// Keywords are comma separated. Matches whole words only.
export function matches(keywords, text) {
  const list = (keywords || "").split(",").map((k) => k.trim()).filter(Boolean);
  if (!list.length) return true;
  return list.some((k) => {
    const safe = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?<![\\p{L}\\p{N}])${safe}(?![\\p{L}\\p{N}])`, "iu").test(text);
  });
}

function extractFeedLinksFromHtml(html, baseUrl) {
  const found = [];
  const tagRegex = /<link\b[^>]*>/gi;
  let match;
  while ((match = tagRegex.exec(html)) !== null) {
    const tag = match[0];
    if (!/rel\s*=\s*["'][^"']*alternate[^"']*["']/i.test(tag)) continue;
    if (!/type\s*=\s*["']application\/(rss|atom)\+xml["']/i.test(tag)) continue;
    const hrefMatch = tag.match(/href\s*=\s*["']([^"']+)["']/i);
    if (!hrefMatch) continue;
    try {
      const resolved = new URL(hrefMatch[1], baseUrl).toString();
      if (safeHttpUrl(resolved)) found.push(resolved);
    } catch {}
  }
  return [...new Set(found)];
}

async function fetchFeedText(url) {
  const r = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
    headers: { "User-Agent": "news-mailer/2.0", Accept: "application/rss+xml, application/atom+xml, text/xml, text/html" },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return { text: await r.text(), contentType: r.headers.get("content-type") || "" };
}

/**
 * Validates an RSS/Atom URL, or auto-discovers an RSS/Atom feed if given a normal website URL.
 */
export async function inspectFeed(inputUrl) {
  const valid = safeHttpUrl(inputUrl);
  if (!valid) throw new Error("Enter a valid http:// or https:// URL.");

  const { text, contentType } = await fetchFeedText(valid);
  let feedUrl = valid;
  let discoveredFrom = null;
  let feed;

  try {
    feed = await parser.parseString(text);
  } catch (parseErr) {
    const looksHtml = contentType.includes("html") || /<html[\s>]/i.test(text.slice(0, 500));
    if (!looksHtml) throw new Error(`Invalid feed: ${parseErr.message}`);
    const candidates = extractFeedLinksFromHtml(text, valid);
    if (!candidates.length) throw new Error("No RSS/Atom feed link found on that webpage.");
    feedUrl = candidates[0];
    discoveredFrom = valid;
    const res = await fetchFeedText(feedUrl);
    feed = await parser.parseString(res.text);
  }

  const items = feed.items || [];
  const latest = items[0];
  return {
    ok: true,
    feedUrl,
    discoveredFrom,
    title: clean(feed.title || new URL(feedUrl).hostname),
    itemCount: items.length,
    latestTitle: latest ? clean(latest.title || "Untitled") : null,
    latestDate: latest?.isoDate || latest?.pubDate || null,
  };
}

export async function fetchNews(job, options = {}) {
  const limit = Number(options.limit ?? job.maxItems ?? 8);
  const maxAgeMs = Number(options.maxAgeHours ?? job.maxAgeHours ?? 48) * 3600e3;
  const ignoreSent = Boolean(options.ignoreSent);
  const errors = [];
  const seenKeys = new Set(ignoreSent ? [] : job.sent || []);
  const seenLinks = new Set();

  const results = await Promise.all((job.sources || []).map(async (source) => {
    try {
      const { text } = await fetchFeedText(source);
      return { source, feed: await parser.parseString(text) };
    } catch (e) {
      errors.push(`${source}: ${e.message}`);
      return null;
    }
  }));

  const rawItems = [];
  let scanned = 0;
  let matched = 0;

  for (const result of results.filter(Boolean)) {
    const repo = result.source.match(/github\.com\/[^/]+\/([^/]+)\/releases/)?.[1];
    for (const it of result.feed.items || []) {
      scanned++;
      const date = Date.parse(it.isoDate || it.pubDate || "");
      const key = it.link || it.guid;
      if (!key || seenKeys.has(key) || !date || Date.now() - date > maxAgeMs) continue;

      const title = clean(it.title || "Untitled");
      const text = clean(it["content:encoded"] || it.content || it.summary || "").slice(0, 3000);
      // Every release of a chosen tool is relevant; other feeds are filtered by keyword.
      if (!repo && !matches(job.keywords, `${title} ${text}`)) continue;

      matched++;
      const link = safeHttpUrl(it.link || it.guid);
      const normLink = link ? normalizeUrlForDedup(link) : key;
      if (seenLinks.has(normLink)) continue;

      seenKeys.add(key);
      seenLinks.add(normLink);
      rawItems.push({
        key,
        link,
        date,
        text,
        title: repo ? `${repo} ${title}` : title,
        source: repo ? "GitHub release" : clean(result.feed.title || new URL(result.source).hostname),
      });
    }
  }

  rawItems.sort((a, b) => b.date - a.date);

  const deduped = [];
  for (const item of rawItems) {
    if (deduped.some((existing) => isSimilarTitle(existing.title, item.title))) continue;
    deduped.push(item);
    if (deduped.length >= limit) break;
  }

  return {
    items: deduped,
    errors,
    stats: {
      feedsOk: results.filter(Boolean).length,
      feedsFailed: errors.length,
      scanned,
      matched,
      deduped: deduped.length,
    },
  };
}
