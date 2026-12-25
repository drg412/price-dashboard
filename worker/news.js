// Team news adapter: Bing News' public RSS search, which covers any team by
// name. (ESPN has no per-team news feed; its team filter returns league-wide
// stories.) This is the only file that knows this feed's format.
//
// Google News was the source until 2026-12-24. Its links go through
// news.google.com, which can refuse a visitor's whole network ("your computer
// or network may be sending automated queries"). Bing's links carry the
// article's own address, so a headline opens the article directly.
//
// getTeamNews() resolves to:
//   [{ headline, url, source, published }]
// and fails if the feed has nothing about the team.

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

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

// The article's address, from a link like
// "http://www.bing.com/news/apiclick.aspx?…&url=https%3a%2f%2f…"; "" if none.
function articleUrl(link) {
  try {
    const target = new URL(new URL(link).searchParams.get("url") ?? "");
    return target.protocol === "https:" ? target.href : "";
  } catch {
    return "";
  }
}

// How far Pacific time is behind GMT at a given moment: 8 hours, 7 in summer.
function pacificLag(time) {
  const zone = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    timeZoneName: "longOffset",
  })
    .formatToParts(time)
    .find((part) => part.type === "timeZoneName").value; // "GMT-08:00"
  return -Number(/GMT([+-]\d+)/.exec(zone)[1]) * HOUR;
}

export async function getTeamNews(teamName, limit = 5) {
  const query = new URLSearchParams({
    q: teamName,
    format: "rss",
    setlang: "en-US",
    cc: "US",
    qft: 'sortbydate="1"',
  });
  const response = await fetch(`https://www.bing.com/news/search?${query}`, {
    headers: { Accept: "application/rss+xml, application/xml" },
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw new Error(`News feed responded ${response.status}`);
  }
  const xml = await response.text();

  // The search also returns general stories about the city; keep those that
  // name the team ("Penguins", "Sox").
  const nickname = teamName.split(" ").at(-1).toLowerCase();
  const seen = new Set();
  const items = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const headline = tag(item, "title");
    const url = articleUrl(tag(item, "link"));
    const about = `${headline} ${tag(item, "description")}`.toLowerCase();
    const key = headline.toLowerCase();
    if (!headline || !url || seen.has(key) || !about.includes(nickname)) {
      continue;
    }
    seen.add(key);
    const time = Date.parse(tag(item, "pubDate"));
    items.push({
      headline,
      url,
      source: tag(item, "News:Source") || "News",
      time: Number.isFinite(time) ? time : null,
    });
  }
  if (items.length === 0) {
    throw new Error("No team news in the feed");
  }

  // Bing labels its times GMT but gives them in Pacific time. If correcting
  // that puts a story in the future, Bing has fixed it: use them as given.
  const correct = (time) => time + pacificLag(time);
  const latest = Date.now() + 5 * MINUTE;
  const mislabeled = items.every(({ time }) => time === null || correct(time) < latest);
  for (const item of items) {
    if (item.time !== null && mislabeled) {
      item.time = correct(item.time);
    }
  }

  return items
    .sort((a, b) => (b.time ?? 0) - (a.time ?? 0))
    .slice(0, limit)
    .map(({ time, ...item }) => ({
      ...item,
      published: time === null ? null : new Date(time).toISOString(),
    }));
}
