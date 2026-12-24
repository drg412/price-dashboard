// Choices the viewer makes on the page, remembered on this device.
//
// teamNews (temporary, while trying both layouts): out-of-season team news
// shown "toggle" (behind a News button on the team) or "ticker" (merged into
// the headlines strip).

const KEY = "grandview.teamNews";
const CHOICES = ["toggle", "ticker"];

function saved() {
  try {
    const value = localStorage.getItem(KEY);
    return CHOICES.includes(value) ? value : "toggle";
  } catch {
    return "toggle";
  }
}

export const prefs = $state({ teamNews: saved() });

export function setTeamNews(value) {
  prefs.teamNews = value;
  try {
    localStorage.setItem(KEY, value);
  } catch {
    // Private browsing: the choice lasts until the page closes.
  }
}
