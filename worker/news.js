// Team news adapter: Google News' public RSS search, which covers any team
// by name. (ESPN has no per-team news feed; its team filter returns
// league-wide stories.) This is the only file that knows this feed's format.
//
// getTeamNews() resolves to:
//   [{ headline, url, source, published }]

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text) {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, code) => {
      if (code[0] !== "#") {
        return ENTITIES[code.toLowerCase()] ?? match;
      }
      const point =
        code[1].toLowerCase() === "x"
          ? parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10);
      return Number.isInteger(point) && point > 0 && point <= 0x10ffff
        ? String.fromCodePoint(point)
        : "";
    })
    .trim();
}

function tag(xml, name) {
  const match = new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`).exec(xml);
  return match ? decode(match[1]) : "";
}

export async function getTeamNews(teamName, limit = 5) {
  const query = encodeURIComponent(`"${teamName}" when:14d`);
  const response = await fetch(
    `https://news.google.com/rss/search?q=${query}&hl=en-US&gl=US&ceid=US:en`,
    {
      headers: { Accept: "application/rss+xml, application/xml" },
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!response.ok) {
    throw new Error(`News feed responded ${response.status}`);
  }
  const xml = await response.text();

  const seen = new Set();
  const items = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const source = tag(item, "source");
    let headline = tag(item, "title");
    // Titles arrive as "Headline - Source".
    if (source && headline.endsWith(` - ${source}`)) {
      headline = headline.slice(0, -source.length - 3).trim();
    }
    const url = tag(item, "link");
    const time = Date.parse(tag(item, "pubDate"));
    const key = headline.toLowerCase();
    if (!headline || !url.startsWith("https://") || seen.has(key)) {
      continue;
    }
    seen.add(key);
    items.push({
      headline,
      url,
      source: source || "News",
      published: Number.isFinite(time) ? new Date(time).toISOString() : null,
    });
  }

  // The feed is ordered by relevance; show the newest first.
  const time = (item) => Date.parse(item.published) || 0;
  return items.sort((a, b) => time(b) - time(a)).slice(0, limit);
}
