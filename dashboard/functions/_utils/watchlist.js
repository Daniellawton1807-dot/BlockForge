/* "Tell me when it's ready": titles Daniel (or the Media hub's bell) is waiting for. Each Autopilot run checks them in Sonarr/Radarr; the moment one has a file
   he gets a phone notification that opens its page, and it comes off the list. */
import { arrCall } from "./arr.js";
import { bridgePush } from "../api/push.js";

export const MAX_WATCH = 40, MAX_CHECK = 12;
export const HUB = "/media/next/";   // where the Media hub lives; the notification opens a title page there
const code = (s, e) => "S" + String(s).padStart(2, "0") + "E" + String(e).padStart(2, "0");

export const cleanWatch = body => {
  const id = Number(body?.id), serviceKey = String(body?.serviceKey || "");
  if (!Number.isSafeInteger(id) || id <= 0 || !/^[a-z0-9-]{3,30}$/.test(serviceKey)) return null;
  return { key: serviceKey + ":" + id, serviceKey, id, mediaType: body.mediaType === "movie" ? "movie" : "tv", title: String(body.title || "Something").slice(0, 120), since: new Date().toISOString() };
};

export async function checkWatchlist(env, state, services, log, notes) {
  const list = Array.isArray(state.watch) ? state.watch : []; if (!list.length) return;
  const keep = [];
  for (const [i, w] of list.entries()) {
    if (i >= MAX_CHECK) { keep.push(w); continue; }
    const service = services.find(s => s.key === w.serviceKey);
    if (!service) { keep.push(w); continue; }
    try {
      let ready = null;
      if (w.mediaType === "movie") { const m = await arrCall(env, service, "api/v3/movie/" + w.id); if (m?.hasFile) ready = "It's ready to watch."; }
      else { const eps = await arrCall(env, service, "api/v3/episode?seriesId=" + w.id), e = (Array.isArray(eps) ? eps : []).filter(x => x.hasFile && x.seasonNumber > 0).sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber)[0]; if (e) ready = code(e.seasonNumber, e.episodeNumber) + " is ready to watch."; }
      if (!ready) { keep.push(w); continue; }
      let sent = 0;
      try { sent = (await bridgePush(env, "push/send", { type: "ready", tag: "watch-" + w.key, url: HUB + "#title/" + w.serviceKey + "/" + w.id, title: w.title, body: ready })).sent || 0; } catch (error) { notes.push("Watchlist notification: " + error.message); }
      log("watchlist", w.title, ready + (sent ? " Sent to " + sent + (sent === 1 ? " device." : " devices.") : " (no device is set up for notifications)."), service);
    } catch (error) { notes.push(service.name + ": " + error.message); keep.push(w); }
  }
  state.watch = keep;
}
