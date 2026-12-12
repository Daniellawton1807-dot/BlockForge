import { json, loginConfigured, validSession } from "../_utils/downloads-auth.js";
import { arrCall, arrServiceStatus, arrServices } from "../_utils/arr.js";
import { RULES, loadState } from "../_utils/autopilot.js";
import { storageReport } from "./storage.js";
import { DAY, insights, summariseAdded, summariseHealth, summariseWatched } from "../_utils/report.js";

// The weekly report: what arrived, who watched what, what Autopilot fixed and where the disk is heading.
// Read-only; everything comes from Sonarr/Radarr history, Jellyfin watch data (via tvbot), Autopilot's log
// and the storage forecast.

// private reads through the bridge: tvbot (plays), the Worker's daily readings, Jarvis (photo backup status)
async function bridgeJson(env, service, path, extra = {}) {
  if (!env.ARR_BRIDGE) return null;
  try {
    const r = await env.ARR_BRIDGE.fetch(new Request("https://homebase-arr-bridge/" + path, { headers: { "x-homebase-service": service, accept: "application/json", ...extra } }));
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export async function onRequest({ request, env }) {
  if (request.method !== "GET") return json({ code: "method_not_allowed", error: "Method not allowed." }, 405, { allow: "GET" });
  if (!loginConfigured(env)) return json({ code: "login_setup_required", error: "Dashboard login has not been configured." }, 503);
  if (!await validSession(request, env)) return json({ code: "login_required", error: "Sign in to see the report." }, 401);

  const asked = Number(new URL(request.url).searchParams.get("days")), days = [7, 14, 30].includes(asked) ? asked : 7;
  const to = Date.now(), from = to - days * DAY, since = new Date(from - days * DAY).toISOString();
  const token = String(env.TVBOT_TOKEN || "").trim();
  const services = arrServices().filter(service => arrServiceStatus(env, service).configured);
  const [histories, state, storage, activity, daily, photos] = await Promise.all([
    Promise.all(services.map(s => arrCall(env, s, "api/v3/history/since?date=" + encodeURIComponent(since) + "&eventType=3&" + (s.type === "tv" ? "includeSeries=true" : "includeMovie=true")).catch(() => null))),
    loadState(env).catch(() => null),
    storageReport(env).catch(() => null),
    token ? bridgeJson(env, "tvbot", "api/activity?days=" + Math.min(62, days * 2), { "x-tv-token": token }) : null,
    bridgeJson(env, "autopilot", "metrics-daily"),
    bridgeJson(env, "jarvis", "photos")
  ]);

  const records = [];
  histories.forEach((h, n) => {
    const tv = services[n].type === "tv";
    for (const r of Array.isArray(h) ? h : []) records.push({ tv, id: tv ? r.episodeId : r.movieId, at: Date.parse(r.date), bytes: Number(r?.data?.size) || 0, title: String(r.series?.title || r.movie?.title || "").slice(0, 120) });
  });
  const added = summariseAdded(records, from, to, days);
  const watched = activity ? summariseWatched(activity.events || [], from, to, days) : null;

  const log = state?.log || [], fixes = log.filter(x => Date.parse(x.at) >= from);
  const prevFixes = log.filter(x => Date.parse(x.at) >= from - days * DAY && Date.parse(x.at) < from).length;
  const byRule = {};
  for (const f of fixes) byRule[f.rule] = (byRule[f.rule] || 0) + 1;

  const media = storage?.drives?.find(d => d.kind === "media") || null;
  const reclaim = (storage?.groups?.watched || []);
  const report = {
    days, from: new Date(from).toISOString(), to: new Date(to).toISOString(),
    added, watched,
    autopilot: {
      total: fixes.length, prevTotal: prevFixes,
      rules: Object.keys(byRule).map(rule => ({ rule, title: RULES[rule]?.title || rule, count: byRule[rule] })),
      recent: fixes.slice(0, 12).map(f => ({ at: f.at, rule: f.rule, title: f.title, detail: f.detail }))
    },
    disk: media ? {
      total: media.total, free: media.free, used: media.used, daysLeft: storage.forecast.daysLeft, perDay: storage.forecast.perDay,
      monthBytes: storage.forecast.importedBytes, reclaimBytes: reclaim.reduce((n, x) => n + x.size, 0), reclaimTitles: reclaim.length
    } : null,
    health: summariseHealth(daily?.days, from, to),
    photos: photos && typeof photos === "object" ? { images: photos.images, videos: photos.videos, week: photos.week, month: photos.month, lastUpload: photos.lastUpload, at: photos.at, copy: photos.copy } : null
  };
  Object.assign(report, insights(report));
  return json(report);
}
