// The page's settings from config.json (written at build time from the private
// repo). Until it loads, and in a build without the private repo, the defaults
// apply. Components read `place.timezone` and update when it arrives.

const DEFAULT_TIMEZONE = "America/New_York";

export const place = $state({ timezone: DEFAULT_TIMEZONE });

export async function loadJson(path) {
  try {
    const response = await fetch(path, { cache: "no-cache" });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function loadConfig() {
  const loaded = await loadJson("config.json");
  const timezone = loaded?.location?.timezone;
  if (typeof timezone === "string") {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: timezone });
      place.timezone = timezone;
    } catch {
      // Unknown timezone: keep the default.
    }
  }
}
