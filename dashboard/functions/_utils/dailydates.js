/* Daily shows named by date. Some uploaders call an episode "EastEnders 26th Nov 2026 1080 (Deep71)", with a "th" after the day, which Sonarr can't
   read: it takes it for season 20 and rejects the release as "Unknown Series". Autopilot reads the date itself, matches it to the episode that aired
   that day and tells Sonarr which episode it is (the same as "override" in Interactive Search). */

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const MB = 1000 * 1000;
export const WINDOW_DAYS = 14;                       // only episodes that aired in the last two weeks
export const RETRY_AFTER = [3, 6, 24, 72].map(h => h * 3600 * 1000);   // when nothing readable turned up: wait 3 h, 6 h, a day, 3 days
export const MAX_PER_RUN = 4;

export const norm = text => String(text || "").toLowerCase().replace(/\((?:19|20)\d\d\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim();

/* "<Show> 26th Nov 2026 ..." -> "2026-11-26". The date must come straight after the show's name ("EastEnders Revealed 26th Nov" is another programme),
   as a day with st/nd/rd/th, a month name or abbreviation, and a year. */
export function dateFromName(title, showTitle) {
  const words = norm(showTitle).split(" ").filter(Boolean);
  if (!words.length) return null;
  const sep = "[\\s._-]+", escaped = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const m = new RegExp("^\\s*(?:the" + sep + ")?" + escaped.join(sep) + "(?:" + sep + "\\(?(?:uk|us)\\)?)?" + sep + "(\\d{1,2})(?:st|nd|rd|th)" + sep + "([A-Za-z]{3,9})\\.?,?" + sep + "((?:19|20)\\d\\d)\\b", "i").exec(String(title || ""));
  if (!m) return null;
  const month = MONTHS[m[2].slice(0, 3).toLowerCase()], day = Number(m[1]), year = Number(m[3]);
  if (!month || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null;   // 31st Nov and the like
  return d.toISOString().slice(0, 10);
}

const resolution = title => /2160|4k/i.test(title) ? 2 : /1080/.test(title) ? 3 : /720/.test(title) ? 1 : 0;   // 1080 first: it is what the library keeps; 4K is not wanted for a soap
export const qualityFor = title => resolution(title) === 3 ? { id: 3, name: "WEBDL-1080p" } : resolution(title) === 1 ? { id: 5, name: "WEBDL-720p" } : { id: 3, name: "WEBDL-1080p" };

/* From a search's releases, the best one for each wanted episode (by air date): readable date, rejected only as "Unknown Series", a sensible size. */
export function pickReleases(releases, show, wanted) {
  const byDate = new Map(wanted.map(episode => [episode.airDate, episode]));
  const best = new Map();
  for (const release of Array.isArray(releases) ? releases : []) {
    const date = dateFromName(release.title, show.title);
    const episode = date && byDate.get(date);
    if (!episode || !release.guid || release.indexerId == null) continue;
    const rejections = Array.isArray(release.rejections) ? release.rejections : [];
    if (rejections.some(r => !/unknown series/i.test(String(r)))) continue;                    // blocklisted, wrong language and so on: leave it
    if (/\bsample\b/i.test(release.title) || release.size < 150 * MB || release.size > 4000 * MB) continue;
    if (resolution(release.title) === 2) continue;
    const score = resolution(release.title) * 1000 + Math.min(Number(release.seeders) || 0, 500) + (release.protocol === "usenet" ? 200 : 0);
    const have = best.get(episode.id);
    if (!have || score > have.score) best.set(episode.id, { episode, release, score });
  }
  return [...best.values()].sort((a, b) => a.episode.airDate.localeCompare(b.episode.airDate));
}

/* What to send Sonarr to grab it as that episode. */
export function grabBody(show, pick) {
  const q = qualityFor(pick.release.title);
  return { guid: pick.release.guid, indexerId: pick.release.indexerId, shouldOverride: true, seriesId: show.id, episodeIds: [pick.episode.id],
    quality: { quality: { id: q.id, name: q.name }, revision: { version: 1, real: 0, isRepack: false } }, languages: [{ id: 1, name: "English" }] };
}

/* Episodes still worth looking for: monitored, aired in the window (not later than today), no file, not queued, and not tried too recently. */
export function wantedEpisodes(episodes, { today, now, queuedIds, tried }) {
  const from = new Date(Date.parse(today + "T00:00:00Z") - WINDOW_DAYS * 86400000).toISOString().slice(0, 10);
  return (Array.isArray(episodes) ? episodes : []).filter(e => e.monitored && !e.hasFile && e.airDate && e.airDate >= from && e.airDate <= today && !queuedIds.has(e.id) && !((tried[e.id] || {}).next > now));
}
