// Date and time wording shared by the sports sections and the game view.

// Today's date in the given timezone, independent of the device's own.
export function todayIn(timezone, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type) => Number(parts.find((p) => p.type === type).value);
  return { year: get("year"), month: get("month"), day: get("day") };
}

// "8:20 PM"
export function timeOfDay(iso, timezone) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

// "Today 8:20 PM", "Thu, Nov 19, 7:00 PM", or just the date when the start
// time is not yet known.
export function gameTime(game, timezone) {
  const when = new Date(game.date);
  const sameDay = (a, b) => a.year === b.year && a.month === b.month && a.day === b.day;
  const isToday = sameDay(todayIn(timezone, when), todayIn(timezone));
  const day = isToday
    ? "Today"
    : new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        weekday: "short",
        month: "short",
        day: "numeric",
      }).format(when);
  if (!game.timeValid) {
    return day;
  }
  const time = timeOfDay(game.date, timezone);
  return isToday ? `${day} ${time}` : `${day}, ${time}`;
}

// "Dec 20"
// "Sun, Dec 27".
export function weekdayDate(iso, timezone) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(new Date(iso));
}

export function shortDay(iso, timezone) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    month: "short",
    day: "numeric",
  }).format(new Date(iso));
}

export function timeAgo(isoTime) {
  const then = Date.parse(isoTime);
  if (!Number.isFinite(then)) {
    return "Never";
  }
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 1) {
    return "Just now";
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 48) {
    return `${hours} h ago`;
  }
  return `${Math.round(hours / 24)} days ago`;
}

// A video's length: "0:59", "12:05".
export function videoLength(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;
}

// The small line under a headline: "ESPN · 3 h ago".
export function newsMeta(item) {
  return [item.source, item.published ? timeAgo(item.published) : ""].filter(Boolean).join(" · ");
}
