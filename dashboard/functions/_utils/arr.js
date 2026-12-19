const ARR_BRIDGE_BINDING = "ARR_BRIDGE";

const ARR_SERVICES = [
  { key: "sonarr-daniel", name: "Sonarr", type: "tv", apiKey: "SONARR_DANIEL_API_KEY" },
  { key: "sonarr-mum", name: "Sonarr Mum", type: "tv", apiKey: "SONARR_MUM_API_KEY" },
  { key: "sonarr-extra", name: "Sonarr Extra", type: "tv", apiKey: "SONARR_EXTRA_API_KEY" },
  { key: "radarr", name: "Radarr", type: "movie", apiKey: "RADARR_API_KEY" }
];

export class ArrError extends Error {
  constructor(code, message, status = 502, upstreamStatus = 0) {
    super(message);
    this.name = "ArrError";
    this.code = code;
    this.status = status;
    this.upstreamStatus = upstreamStatus;
  }
}

export function arrService(key) {
  return ARR_SERVICES.find(service => service.key === key) || null;
}

export function arrServiceStatus(env, service) {
  const bridge = env[ARR_BRIDGE_BINDING];
  const apiKey = String(env[service.apiKey] || "").trim();
  if (!bridge || typeof bridge.fetch !== "function") {
    return { key: service.key, name: service.name, type: service.type, configured: false, code: "binding_missing", message: "Private ARR bridge binding " + ARR_BRIDGE_BINDING + " is not configured." };
  }
  if (!apiKey) {
    return { key: service.key, name: service.name, type: service.type, configured: false, code: "api_key_missing", message: "Protected Pages secret " + service.apiKey + " is not configured." };
  }
  return { key: service.key, name: service.name, type: service.type, configured: true };
}

export async function arrCall(env, service, path, options = {}) {
  const status = arrServiceStatus(env, service);
  if (!status.configured) throw new ArrError(status.code, status.message, 503);
  const normalizedPath = String(path || "").replace(/^\/+/, "");
  if (!/^api\/v3\/[A-Za-z0-9_./?=&%:+-]+$/.test(normalizedPath) || normalizedPath.includes("..")) {
    throw new ArrError("invalid_upstream_path", "That media operation is not supported.", 400);
  }

  const method = String(options.method || "GET").toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    throw new ArrError("invalid_upstream_method", "That media operation is not supported.", 400);
  }

  const headers = new Headers(options.headers || {});
  headers.set("X-Homebase-Service", service.key);
  headers.set("X-Api-Key", String(env[service.apiKey]));
  headers.set("Accept", "application/json");

  let request;
  try {
    request = new Request("https://homebase-arr-bridge/" + normalizedPath, {
      method,
      headers,
      body: method === "GET" || method === "HEAD" ? undefined : options.body
    });
  } catch {
    throw new ArrError("invalid_request", "That media operation could not be prepared.", 400);
  }

  let response;
  try {
    response = await env[ARR_BRIDGE_BINDING].fetch(request);
  } catch {
    throw new ArrError("service_unavailable", "Homebase couldn't reach " + service.name + " through the private bridge. Check that the service and ARR bridge are online, then retry.");
  }
  if (!response.ok) {
    const authFailed = response.status === 401 || response.status === 403;
    const code = authFailed ? "arr_auth_failed" : "arr_request_failed";
    const message = authFailed
      ? service.name + " rejected Homebase's API key (HTTP " + response.status + "). Check the protected Pages secret for this instance, save it, and retry."
      : service.name + " returned HTTP " + response.status + " for this action. Check its activity and service logs, then retry.";
    throw new ArrError(code, message, 502, response.status);
  }
  if (response.status === 204) return null;
  // Sonarr and Radarr answer a successful DELETE with 200, no content type and an empty body (checked 2026-12-19): that's success,
  // not a broken service. It used to be read as "non-JSON", so every delete said HTTP 502 although it had worked.
  const raw = await response.text();
  if (!raw.trim()) return null;
  const contentType = response.headers.get("content-type") || "";
  if (!/application\/json/i.test(contentType)) {
    throw new ArrError("invalid_upstream_response", service.name + " answered with a non-JSON page. Check its URL or reverse-proxy configuration, then retry.");
  }
  try {
    return JSON.parse(raw);
  } catch {
    throw new ArrError("invalid_upstream_response", service.name + " answered with invalid JSON. Check its service logs, then retry.");
  }
}

export async function readArrOptions(env, service) {
  const [rootFolders, qualityProfiles, library] = await Promise.all([
    arrCall(env, service, "api/v3/rootfolder"),
    arrCall(env, service, "api/v3/qualityprofile"),
    arrCall(env, service, service.type === "tv" ? "api/v3/series" : "api/v3/movie?excludeLocalCovers=true")
  ]);
  return {
    rootFolders: Array.isArray(rootFolders) ? rootFolders.map(folder => ({
      id: Number(folder.id),
      path: String(folder.path || ""),
      freeSpace: Number.isFinite(Number(folder.freeSpace)) ? Number(folder.freeSpace) : null
    })).filter(folder => folder.path) : [],
    qualityProfiles: Array.isArray(qualityProfiles) ? qualityProfiles.map(profile => ({
      id: Number(profile.id),
      name: String(profile.name || "")
    })).filter(profile => Number.isSafeInteger(profile.id) && profile.id > 0 && profile.name) : [],
    library: Array.isArray(library) ? library.map(item => normalizeLibraryItem(service, item)).filter(Boolean).slice(0, 2000) : []
  };
}

export function imageUrl(item, coverType) {
  const image = Array.isArray(item?.images) ? item.images.find(candidate => String(candidate.coverType || "").toLowerCase() === coverType) : null;
  const value = String(image?.remoteUrl || image?.url || "");
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !["image.tmdb.org", "artworks.thetvdb.com", "www.thetvdb.com"].includes(url.hostname)) return "";
    // Sonarr/Radarr hand out full-size originals (TMDB posters are ~2000x3000, 1.5 MB). A phone showing a
    // grid of those runs out of memory and Safari kills the page, so ask for the sizes the cards need.
    if (url.hostname === "image.tmdb.org") url.pathname = url.pathname.replace(/^\/t\/p\/original\//, coverType === "poster" ? "/t/p/w342/" : "/t/p/w1280/");
    else if (coverType === "poster" && /^\/banners\/v4\/.+\/posters\/[^/]+(?<!_t)\.jpg$/.test(url.pathname)) url.pathname = url.pathname.replace(/\.jpg$/, "_t.jpg");
    return url.href;
  } catch {
    return "";
  }
}

const posterUrl = item => imageUrl(item, "poster");
const fanartUrl = item => imageUrl(item, "fanart");

export function normalizeLookup(service, item) {
  const mediaType = service.type === "tv" ? "tv" : "movie";
  const title = String(item.title || item.sortTitle || "Untitled").slice(0, 180);
  const year = Number(item.year) || Number(String(item.firstAired || item.releaseDate || "").slice(0, 4)) || null;
  const tmdbId = Number(item.tmdbId) > 0 ? Number(item.tmdbId) : null;
  const tvdbId = Number(item.tvdbId) > 0 ? Number(item.tvdbId) : null;
  const itemId = mediaType === "tv" ? tvdbId || tmdbId : tmdbId;
  if (!itemId) return null;
  return {
    mediaType,
    id: itemId,
    tmdbId,
    tvdbId,
    title,
    year,
    overview: String(item.overview || "").slice(0, 700),
    posterUrl: posterUrl(item),
    fanartUrl: fanartUrl(item),
    genres: Array.isArray(item.genres) ? item.genres.map(value => String(value).slice(0, 50)).slice(0, 6) : [],
    sourceServices: [service.key]
  };
}

export function normalizeLibraryItem(service, item) {
  const mediaType = service.type === "tv" ? "tv" : "movie";
  const id = Number(item.id);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return {
    serviceKey: service.key,
    serviceName: service.name,
    mediaType,
    id,
    tmdbId: Number(item.tmdbId) > 0 ? Number(item.tmdbId) : null,
    tvdbId: Number(item.tvdbId) > 0 ? Number(item.tvdbId) : null,
    title: String(item.title || "Untitled").slice(0, 180),
    added: String(item.added || item.addedAt || item.addedDate || ""),
    year: Number(item.year) || null,
    monitored: Boolean(item.monitored),
    status: String(item.status || "").slice(0, 40),
    rootFolderPath: String(item.rootFolderPath || ""),
    qualityProfileId: Number(item.qualityProfileId) || null,
    sizeOnDisk: Number(item.statistics?.sizeOnDisk || item.sizeOnDisk || 0),
    posterUrl: posterUrl(item),
    fanartUrl: fanartUrl(item),
    episodeFileCount: Number(item.statistics?.episodeFileCount || 0),
    episodeCount: Number(item.statistics?.episodeCount || 0),
    genres: (Array.isArray(item.genres) ? item.genres : []).slice(0, 5).map(g => String(g).slice(0, 30)),
    runtime: Number(item.runtime) || 0,
    path: String(item.path || "").slice(0, 400)
  };
}

export function arrServices() {
  return ARR_SERVICES;
}

// A newly added show is searched for episode by episode, in order, rather than as a season pack: episode 1 is
// watchable within minutes and the next ones are there by the time it ends. Best effort; Autopilot searches again later.
export async function searchEpisodesOneByOne(env, service, seriesId) {
  if (!Number.isSafeInteger(Number(seriesId)) || Number(seriesId) <= 0) return 0;
  try {
    const episodes = await arrCall(env, service, "api/v3/episode?seriesId=" + Number(seriesId));
    const now = new Date().toISOString();
    const wanted = (Array.isArray(episodes) ? episodes : [])
      .filter(e => e.monitored && !e.hasFile && e.seasonNumber > 0 && (e.airDateUtc || "9") <= now)
      .sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber);
    if (!wanted.length) return 0;
    await arrCall(env, service, "api/v3/command", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "EpisodeSearch", episodeIds: wanted.map(e => e.id) }) });
    return wanted.length;
  } catch { return 0; }
}
