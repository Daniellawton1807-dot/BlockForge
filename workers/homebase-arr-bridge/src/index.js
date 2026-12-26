import { push } from "./push.js";
const SERVICES = Object.freeze({
  "sonarr-daniel": { binding: "VPC_SONARR_DANIEL", port: 8989, kind: "arr" },
  "sonarr-mum": { binding: "VPC_SONARR_MUM", port: 8990, kind: "arr" },
  "sonarr-extra": { binding: "VPC_SONARR_EXTRA", port: 8991, kind: "arr" },
  "radarr": { binding: "VPC_RADARR", port: 7878, kind: "arr" },
  // tvbot: the TV remote (Fire TVs over adb, the Apple TV over AirPlay) on the server
  "tvbot": { binding: "VPC_TVBOT", port: 8765, kind: "tvbot" }
});

const ALLOWED_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const SAFE_PATHS = Object.freeze({
  arr: new RegExp("^api/v3/[A-Za-z0-9_./?=&%:+-]+$"),
  // tvbot's remote endpoints, the plain-English command endpoint and its poster proxy
  tvbot: new RegExp("^(api/(status|foryou|locate|playhere|key|type|seek|volume|sleep|track|apps|appicon|openapp|activity|watchdata|sessions|feedback|discover|library|mumfilms|sharefilm|minecraft|minecraft/(?:mods|mod|modzip|upload|history|players|backups|delmod|restoremod)|librarycheck)|cmd|img/[A-Za-z0-9]{1,64})(\\?[A-Za-z0-9_.=&%:+-]*)?$")
});
const AUTH_HEADERS = Object.freeze({ arr: "x-api-key", tvbot: "x-tv-token" });
const MAX_BODY_BYTES = 1024 * 1024;

function json(body, status, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extraHeaders }
  });
}

// Minecraft-only sign-ins (Daniel's friends, for Homebase's Minecraft page): the names and passwords live only in this Worker's
// secret MC_LOGINS (JSON [{"user":"…","pass":"…"}]), never in the public repo. Wrong guesses are limited per address in KV.
const MC_FAIL_LIMIT = 8, MC_FAIL_WINDOW = 900;
async function mcLogin(request, env) {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  let body; try { body = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
  return mcCheck(body, env);
}
async function mcCheck(body, env) {
  const ip = String(body?.ip || "unknown").slice(0, 64), key = "mcfail:" + ip;
  const fails = env.AUTOPILOT ? Number(await env.AUTOPILOT.get(key)) || 0 : 0;
  if (fails >= MC_FAIL_LIMIT) return json({ ok: false, limited: true }, 429);
  let logins = []; try { logins = JSON.parse(env.MC_LOGINS || "[]"); } catch {}
  const same = (a, b) => { const x = new TextEncoder().encode(String(a)), y = new TextEncoder().encode(String(b)); let d = x.length ^ y.length; for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] || 0) ^ (y[i] || 0); return d === 0; };
  const name = v => String(v || "").trim().toLowerCase();   // capitals or a stray space in the name don't matter; the password must be exact
  const hit = logins.find(l => same(name(l.user), name(body?.username)) & same(l.pass, body?.password || ""));
  if (!hit) {
    if (env.AUTOPILOT) await env.AUTOPILOT.put(key, String(fails + 1), { expirationTtl: MC_FAIL_WINDOW });
    return json({ ok: false }, 401);
  }
  return json({ ok: true, user: String(hit.user) }, 200);
}

// The Screen Player's "sign in with your Homebase login" (Daniel, 2026-12-20): a friend's Minecraft-page login (checked as mcLogin does,
// with the same limit on wrong guesses) opens their own Jellyfin account, whose password only this Worker holds (secret SCREEN_JELLYFIN,
// {"<homebase user, lower case>": {"user": "<jellyfin name>", "pass": "…"}}). Answers the Jellyfin sign-in as the page would have had it.
async function screenLogin(request, env) {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);
  let body; try { body = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
  let who;
  if (body?.sessionUser) who = String(body.sessionUser).trim().toLowerCase();   // Pages has already checked this browser's signed Minecraft-page cookie (2026-12-26); no public route reaches this Worker
  else {
    const checked = await mcCheck(body, env);
    if (checked.status !== 200) return checked;
    who = String((await checked.json()).user || "").trim().toLowerCase();
  }
  let map = {}; try { map = JSON.parse(env.SCREEN_JELLYFIN || "{}"); } catch {}
  const acct = map[who];
  if (!acct) return json({ ok: false, error: "That login doesn't have a Screen Player account yet." }, 403);
  const device = /^[A-Za-z0-9-]{6,80}$/.test(String(body.device || "")) ? body.device : "wdscreen-homebase";
  let r;
  try {
    r = await fetch("https://jellyfin.danielvault.uk/Users/AuthenticateByName", { method: "POST", headers: { "content-type": "application/json", "user-agent": "Mozilla/5.0 Homebase",
      authorization: `MediaBrowser Client="WebDisplays Screen", Device="Minecraft screen", DeviceId="${device}", Version="1.0"` }, body: JSON.stringify({ Username: acct.user, Pw: acct.pass }) });
  } catch { return json({ ok: false, error: "Jellyfin isn't answering right now." }, 502); }
  if (!r.ok) return json({ ok: false, error: "Jellyfin wouldn't sign that account in (" + r.status + ")." }, 502);
  const d = await r.json();
  return json({ ok: true, token: d.AccessToken, userId: d.User?.Id, name: d.User?.Name }, 200);
}

// Autopilot: the Worker keeps its settings and log in KV and wakes Homebase on a schedule.
// This Worker has no public route (workers_dev = false), so only the Pages service binding reaches fetch().
const AUTOPILOT_STATE_KEY = "state";
async function autopilot(request, env, path) {
  if (!env.AUTOPILOT) return json({ error: "Autopilot storage is not bound." }, 503);
  if (path === "state" && request.method === "GET") {
    return new Response(await env.AUTOPILOT.get(AUTOPILOT_STATE_KEY) || "{}", { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  }
  if (path === "state" && request.method === "PUT") {
    const text = await request.text();
    if (text.length > 512 * 1024) return json({ error: "Autopilot state is too large." }, 413);
    try { JSON.parse(text); } catch { return json({ error: "Autopilot state must be JSON." }, 400); }
    await env.AUTOPILOT.put(AUTOPILOT_STATE_KEY, text);
    return json({ ok: true }, 200);
  }
  if (path === "metrics" && request.method === "GET") {
    return new Response(await env.AUTOPILOT.get(METRICS_KEY) || '{"points":[]}', { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  }
  if (path === "metrics-daily" && request.method === "GET") {
    let doc = {}; try { doc = JSON.parse(await env.AUTOPILOT.get(METRICS_KEY) || "{}"); } catch {}
    const body = Array.isArray(doc.days) ? JSON.stringify({ days: doc.days }) : (await env.AUTOPILOT.get(DAILY_KEY) || '{"days":[]}');
    return new Response(body, { headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  }
  if (path === "verify" && request.method === "POST") {
    // Homebase asks whether a scheduled run's token is the one this Worker sent, or whether a call from Jarvis carries Jarvis's token
    const jarvisCall = request.headers.has("x-jarvis-token");
    const given = new TextEncoder().encode(request.headers.get(jarvisCall ? "x-jarvis-token" : "x-autopilot-token") || "");
    const want = new TextEncoder().encode(String((jarvisCall ? env.JARVIS_TOKEN : env.AUTOPILOT_TOKEN) || ""));
    let same = want.length > 0 && given.length === want.length;
    for (let i = 0; i < want.length; i++) same = same && given[i] === want[i];
    return json({ ok: same }, same ? 200 : 403);
  }
  return json({ error: "That autopilot operation is not supported." }, 400);
}

// Server readings every 5 minutes (from the same Glances Homebase reads), kept as one rolling day in KV so the Home rings can show history
// even when nobody has the page open. 288 points of ~150 bytes; one KV write per sample.
const METRICS_KEY = "metrics-history", METRICS_POINTS = 288;
async function sampleMetrics(env) {
  if (!env.AUTOPILOT) return;
  if (!env.VPC_GLANCES) return;
  const get = async path => {
    const r = await env.VPC_GLANCES.fetch(new Request("http://192.168.8.150:61208/api/4/" + path, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) }));
    if (!r.ok) throw new Error("Glances " + path + " HTTP " + r.status);
    return r.json();
  };
  try {
    const [cpu, mem, net, cont] = await Promise.all([get("cpu"), get("mem"), get("network"), get("containers")]);
    let eth = {};
    try {   // Glances runs in its own network namespace; Jarvis shares the host's, so it reads the real card
      const r = await jarvis(new Request("https://bridge/netrate"), env, "netrate"), j = r.ok ? await r.json() : null;
      if (j) eth = { bytes_recv_rate_per_sec: j.downBps, bytes_sent_rate_per_sec: j.upBps };
    } catch {}
    const top = (Array.isArray(cont) ? cont : []).map(c => ({ n: String(c.name || "").slice(0, 60), c: Math.round(((c.cpu && c.cpu.total) ?? c.cpu_percent ?? 0) * 10) / 10, m: Math.round(Number(c.memory_usage || (c.memory && c.memory.usage) || 0)) }))
      .sort((a, b) => b.c - a.c).slice(0, 3);
    const point = { t: Date.now(), cpu: Math.round(Number(cpu.total) * 10) / 10, mem: Math.round(Number(mem.percent) * 10) / 10, down: Math.round(eth.bytes_recv_rate_per_sec || 0), up: Math.round(eth.bytes_sent_rate_per_sec || 0), top };
    // one document, one write per sample (the free plan allows 1,000 KV writes a day): the 24 h of points and the per-day rollups together
    let doc = {}; try { doc = JSON.parse(await env.AUTOPILOT.get(METRICS_KEY) || "{}"); } catch {}
    if (!Array.isArray(doc.days)) { try { const old = JSON.parse(await env.AUTOPILOT.get(DAILY_KEY) || "{}"); doc.days = old.days || []; doc.lastUptime = old.lastUptime ?? null; } catch { doc.days = []; } }   // adopt the earlier separate key once
    let points = Array.isArray(doc.points) ? doc.points : [];
    points.push(point); if (points.length > METRICS_POINTS) points = points.slice(-METRICS_POINTS);
    rollDaily(doc, point, await uptimeSeconds(get));
    await env.AUTOPILOT.put(METRICS_KEY, JSON.stringify({ points, days: doc.days, lastUptime: doc.lastUptime }));
    console.log("metrics sampled: " + points.length + " points, down " + point.down + " B/s, up " + point.up + " B/s");
  } catch (error) { console.log("metrics sample failed: " + error.message); }
}

// One line per day for the weekly report (peaks and averages of the same readings, kept 40 days), plus restarts seen (uptime going backwards).
const DAILY_KEY = "metrics-daily", DAILY_DAYS = 40;
async function uptimeSeconds(get) {
  try {
    const text = String(await get("uptime")), m = /(?:(\d+) days?, )?(\d+):(\d+):(\d+)/.exec(text);
    return m ? ((Number(m[1]) || 0) * 86400 + Number(m[2]) * 3600 + Number(m[3]) * 60 + Number(m[4])) : null;
  } catch { return null; }
}
function rollDaily(doc, point, uptime) {
  const days = doc.days, day = new Date(point.t).toISOString().slice(0, 10);
  let d = days.find(x => x.d === day);
  if (!d) { d = { d: day, n: 0, cpuSum: 0, cpuMax: 0, memSum: 0, memMax: 0, downMax: 0, upMax: 0, boots: 0 }; days.push(d); }
  d.n++; d.cpuSum += point.cpu; d.memSum += point.mem; d.cpuMax = Math.max(d.cpuMax, point.cpu); d.memMax = Math.max(d.memMax, point.mem);
  d.downMax = Math.max(d.downMax, point.down || 0); d.upMax = Math.max(d.upMax, point.up || 0);
  if (uptime != null && doc.lastUptime != null && uptime < doc.lastUptime) d.boots++;
  doc.days = days.slice(-DAILY_DAYS); doc.lastUptime = uptime ?? doc.lastUptime ?? null;
}

// Glances detail for the signed-in Home page (the Pages Function has already checked the sign-in): only these two readings.
async function glances(request, env, path) {
  if (!env.VPC_GLANCES) return json({ error: "Glances is not bound." }, 503);
  if (request.method !== "GET" || !/^api\/4\/(network|containers)$/.test(path)) return json({ error: "Not available." }, 404);
  try {
    const r = await env.VPC_GLANCES.fetch(new Request("http://192.168.8.150:61208/" + path, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8000) }));
    return new Response(r.body, { status: r.status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  } catch { return json({ error: "Glances is unavailable." }, 503); }
}

// Jarvis: the Pages Function has already checked the Homebase sign-in. Only this Worker holds JARVIS_TOKEN.
const JARVIS_PATHS = new RegExp("^(state|events|today|brain|settings|control|pin|chat|confirm|stt|vision|tts|upkeep|throttle|twin|photos|netrate|streamer/play|attach|claude/jobs|tts/[a-f0-9]{40}|img/[A-Za-z0-9]{1,64}|claude/file/[\\w-]{8,40}/[A-Za-z0-9._~%()!'*-]{1,600})$");
const JARVIS_ATTACH_MAX = 95 * 1024 * 1024;  // one file for Jarvis from the page, streamed through (2026-12-18)
async function jarvis(request, env, path) {
  const method = request.method.toUpperCase();
  if (!["GET", "POST"].includes(method)) return json({ error: "Method not allowed." }, 405);
  if (!JARVIS_PATHS.test(path)) return json({ error: "Not available." }, 404);
  if (!env.JARVIS_TOKEN || !env.VPC_JARVIS) return json({ error: "Jarvis is not set up on the bridge." }, 503);
  let body;
  if (method === "POST" && path === "attach") {
    const size = Number(request.headers.get("content-length") || 0);
    if (!size || size > JARVIS_ATTACH_MAX) return json({ error: "Files can be up to 95 MB." }, 413);
    body = request.body;
  } else {
    body = method === "POST" ? await request.arrayBuffer() : undefined;
    const bodyLimit = path === "stt" ? 1048576 : path === "vision" ? 786432 : 16384;
    if (body && body.byteLength > bodyLimit) return json({ error: "Request body is too large." }, 413);
  }
  const headers = new Headers({
    "x-jarvis-token": env.JARVIS_TOKEN,
    "x-jarvis-session": request.headers.get("x-jarvis-session") || "",
    "x-jarvis-device": /^[A-Za-z0-9-]{8,64}$/.test(request.headers.get("x-jarvis-device") || "") ? request.headers.get("x-jarvis-device") : "",
    "accept": request.headers.get("accept") || "application/json"
  });
  if (body) headers.set("content-type", path === "vision" ? "image/jpeg" : request.headers.get("content-type") || "application/json");
  if (path === "attach") {
    headers.set("x-file-name", (request.headers.get("x-file-name") || "file").slice(0, 400));
    headers.set("content-length", request.headers.get("content-length"));
  }
  if (path === "vision") {
    const question = request.headers.get("x-jarvis-question");
    const model = request.headers.get("x-jarvis-model");
    if (question) headers.set("x-jarvis-question", question.slice(0, 1000));
    if (model && /^(haiku|sonnet|opus)$/.test(model)) headers.set("x-jarvis-model", model);
  }
  if (request.headers.get("range")) headers.set("range", request.headers.get("range"));  // Safari's audio player
  let upstream;
  try {
    upstream = await env.VPC_JARVIS.fetch(new Request("http://192.168.8.150:8770/api/" + path, { method, headers, body }));
  } catch {
    return json({ error: "Jarvis is unavailable." }, 503);
  }
  const out = new Headers({ "cache-control": upstream.headers.get("cache-control") || "no-store" });
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

// The Remote page's live connection (2026-12-19): one WebSocket for as long as the remote is open, so a press skips a fresh request through
// Pages each time. Messages {id, tv, keys: [...]} are sent to tvbot's /api/key one after another, in order (a burst that piles up while one
// is going is merged into one call), and answered {id, ok, reply, ms}. {id, ping: true} is answered at once, for the latency readout.
// Pages has already checked the Homebase sign-in and passes tvbot's token; it never reaches the browser.
const REMOTE_KEYS = /^(up|down|left|right|ok|back|home|menu|playpause|rewind|forward|volup|voldown|mute|power)$/;
async function remoteSocket(request, env) {
  if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") return json({ error: "Expected a WebSocket." }, 426);
  const token = request.headers.get("x-tv-token") || "";
  if (!token || token.length > 512 || !env.VPC_TVBOT) return json({ error: "The remote isn't set up on the bridge." }, 503);
  const { 0: client, 1: server } = new WebSocketPair();
  server.accept();
  let queue = [], busy = false;
  const send = o => { try { server.send(JSON.stringify(o)); } catch {} };
  async function drain() {
    if (busy) return;
    busy = true;
    while (queue.length) {
      const tv = queue[0].tv, batch = [];
      while (queue.length && queue[0].tv === tv && batch.reduce((n, m) => n + m.keys.length, 0) + queue[0].keys.length <= 20) batch.push(queue.shift());
      const started = Date.now();
      let ok = false, reply = "";
      try {
        const r = await env.VPC_TVBOT.fetch(new Request("http://192.168.8.150:8765/api/key", { method: "POST",
          headers: { "x-tv-token": token, "content-type": "application/json" }, body: JSON.stringify({ tv, keys: batch.flatMap(m => m.keys) }) }));
        const text = await r.text();
        try { reply = JSON.parse(text).reply ?? text; } catch { reply = text; }
        ok = r.ok;
      } catch { reply = "The TV remote couldn't be reached."; }
      for (const m of batch) send({ id: m.id, ok, reply: String(reply).slice(0, 300), ms: Date.now() - started });
    }
    busy = false;
  }
  server.addEventListener("message", e => {
    let m; try { m = JSON.parse(typeof e.data === "string" ? e.data : ""); } catch { return; }
    if (!m || typeof m !== "object") return;
    if (m.ping) return send({ id: m.id, pong: true });
    const keys = Array.isArray(m.keys) ? m.keys.slice(0, 20).map(String) : [];
    if (!keys.length || !keys.every(k => REMOTE_KEYS.test(k)) || typeof m.tv !== "string" || m.tv.length > 40) return send({ id: m.id, ok: false, reply: "Unknown button." });
    queue.push({ id: m.id, tv: m.tv, keys });
    drain();
  });
  server.addEventListener("close", () => { queue = []; });
  return new Response(null, { status: 101, webSocket: client });
}

// Pitwall Web (F1 multi-viewer, ~/f1/web on the server). The Pages Function has already checked the Homebase sign-in.
// Only this Worker holds PITWALL_TOKEN. Streams the live-timing feed and the device bus (server-sent events).
const PITWALL_PATH = /^[A-Za-z0-9._~\/-]{0,300}$/;
async function pitwall(request, env, url) {
  const method = request.method.toUpperCase(), path = url.pathname.replace(/^\/+/, "");
  if (!["GET", "POST"].includes(method)) return json({ error: "Method not allowed." }, 405);
  if (!PITWALL_PATH.test(path) || path.includes("..")) return json({ error: "Not available." }, 404);
  if (!env.PITWALL_TOKEN || !env.VPC_PITWALL) return json({ error: "Pitwall is not set up on the bridge." }, 503);
  const body = method === "POST" ? await request.arrayBuffer() : undefined;
  if (body && body.byteLength > 600000) return json({ error: "Request body is too large." }, 413);
  const headers = new Headers({ "x-pitwall-token": env.PITWALL_TOKEN, "accept": request.headers.get("accept") || "*/*" });
  for (const name of ["content-type", "x-poll"]) { const v = request.headers.get(name); if (v) headers.set(name, v); }
  let upstream;
  try {
    upstream = await env.VPC_PITWALL.fetch(new Request("http://192.168.8.150:8774/" + path + url.search, { method, headers, body }));
  } catch {
    return json({ error: "Pitwall is unavailable." }, 503);
  }
  const out = new Headers({ "cache-control": upstream.headers.get("cache-control") || "no-store" });
  for (const name of ["content-type", "content-length", "retry-after"]) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: out });
}

// Pitwall "session starting" notifications: ask the Pitwall server what is due (it marks them sent), push them to Homebase's phones.
async function pitwallNotify(env) {
  if (!env.PITWALL_TOKEN || !env.VPC_PITWALL) return;
  try {
    const r = await env.VPC_PITWALL.fetch(new Request("http://192.168.8.150:8774/notify/due", { headers: { "x-pitwall-token": env.PITWALL_TOKEN } }));
    if (!r.ok) { console.log("pitwall notify: HTTP " + r.status); return; }
    for (const m of ((await r.json()).due || []).slice(0, 3))
      await push(new Request("https://bridge/push/send", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(m) }), env, "push/send");
  } catch (error) { console.log("pitwall notify failed: " + error.message); }
}

export default {
  async scheduled(event, env, ctx) {
    if (event.cron === "*/5 * * * *") { ctx.waitUntil(Promise.all([pitwallNotify(env), sampleMetrics(env)])); return; }
    if (!env.AUTOPILOT_TOKEN) return;
    const base = String(env.HOMEBASE_URL || "https://dashboard.danielvault.uk").replace(/\/+$/, "");
    ctx.waitUntil(fetch(base + "/api/autopilot/run", {
      method: "POST",
      headers: { "x-autopilot-token": env.AUTOPILOT_TOKEN, "content-type": "application/json" },
      body: "{}"
    }).then(async r => { if (!r.ok) console.log("autopilot run: HTTP " + r.status + " " + (await r.text()).slice(0, 300)); })
      .catch(error => console.log("autopilot run failed: " + error.message)));
  },

  async fetch(request, env) {
    const method = request.method.toUpperCase();
    if (request.headers.get("x-homebase-service") === "push") {
      return push(request, env, new URL(request.url).pathname.replace(/^\/+/, ""));
    }
    if (request.headers.get("x-homebase-service") === "jarvis") {
      return jarvis(request, env, new URL(request.url).pathname.replace(/^\/+/, ""));
    }
    if (request.headers.get("x-homebase-service") === "pitwall") {
      return pitwall(request, env, new URL(request.url));
    }
    if (request.headers.get("x-homebase-service") === "mclogin") {
      return mcLogin(request, env);
    }
    if (request.headers.get("x-homebase-service") === "screenlogin") {
      return screenLogin(request, env);
    }
    if (request.headers.get("x-homebase-service") === "glances") {
      return glances(request, env, new URL(request.url).pathname.replace(/^\/+/, ""));
    }
    if (request.headers.get("x-homebase-service") === "autopilot") {
      return autopilot(request, env, new URL(request.url).pathname.replace(/^\/+/, ""));
    }
    if (request.headers.get("x-homebase-service") === "tvbot" && new URL(request.url).pathname === "/ws") return remoteSocket(request, env);
    if (!ALLOWED_METHODS.has(method)) return json({ error: "Method not allowed." }, 405, { allow: [...ALLOWED_METHODS].join(", ") });

    const serviceKey = request.headers.get("x-homebase-service") || "";
    const service = SERVICES[serviceKey];
    if (!service) return json({ error: "Unknown media service." }, 404);
    if (service.kind === "tvbot" && !["GET", "POST"].includes(method)) return json({ error: "Method not allowed." }, 405);

    const url = new URL(request.url);
    let path = url.pathname;
    while (path.startsWith("/")) path = path.slice(1);
    const pathAndQuery = path + url.search;
    if (!SAFE_PATHS[service.kind].test(pathAndQuery) || pathAndQuery.includes("..") || /%2e/i.test(pathAndQuery)) {
      return json({ error: "That media operation is not supported." }, 400);
    }

    const authHeader = AUTH_HEADERS[service.kind];
    const secret = request.headers.get(authHeader) || "";
    if (!secret || secret.length > 512) return json({ error: "API key is missing." }, 401);

    const binding = env[service.binding];
    if (!binding || typeof binding.fetch !== "function") return json({ error: "Private service binding is unavailable." }, 503);

    // A mod file for the Minecraft server (up to 100 MB): streamed straight through with its length, never held in memory
    if (service.kind === "tvbot" && method === "POST" && path === "api/minecraft/upload") {
      const len = Number(request.headers.get("content-length"));
      if (!Number.isSafeInteger(len) || len <= 0 || len > 100 * 1024 * 1024) return json({ error: "That file is too big." }, 413);
      const secret = request.headers.get(AUTH_HEADERS.tvbot) || "";
      if (!secret || secret.length > 512) return json({ error: "API key is missing." }, 401);
      const { readable, writable } = new FixedLengthStream(len);
      request.body.pipeTo(writable).catch(() => {});
      const h = new Headers({ "x-tv-token": secret, "content-type": "application/java-archive", "content-length": String(len) });
      for (const k of ["x-mod-name", "x-homebase-user"]) { const v = request.headers.get(k); if (v) h.set(k, v.slice(0, 400)); }
      let up;
      try { up = await env[service.binding].fetch(new Request("http://192.168.8.150:" + service.port + "/" + pathAndQuery, { method: "POST", headers: h, body: readable })); }
      catch { return json({ error: "Private media service is unavailable." }, 503); }
      return new Response(up.body, { status: up.status, headers: { "content-type": up.headers.get("content-type") || "application/json", "cache-control": "no-store" } });
    }

    let body;
    if (method !== "GET") {
      const contentLength = Number(request.headers.get("content-length"));
      if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) return json({ error: "Request body is too large." }, 413);
      try {
        body = await request.arrayBuffer();
      } catch {
        return json({ error: "Request body could not be read." }, 400);
      }
      if (body.byteLength > MAX_BODY_BYTES) return json({ error: "Request body is too large." }, 413);
    }

    const headers = new Headers({ [authHeader]: secret, "accept": request.headers.get("accept") || "application/json" });
    const contentType = request.headers.get("content-type");
    if (contentType) headers.set("content-type", contentType);

    let upstream;
    try {
      const upstreamRequest = new Request("http://192.168.8.150:" + service.port + "/" + pathAndQuery, {
        method,
        headers,
        body
      });
      upstream = await binding.fetch(upstreamRequest);
    } catch {
      return json({ error: "Private media service is unavailable." }, 503);
    }

    const responseHeaders = new Headers({ "cache-control": "no-store" });
    const upstreamType = upstream.headers.get("content-type");
    if (upstreamType) responseHeaders.set("content-type", upstreamType);
    if (service.kind === "tvbot" && (path.startsWith("img/") || path === "api/appicon")) responseHeaders.set("cache-control", "private, max-age=86400");
    if (service.kind === "tvbot" && /^api\/minecraft\/(mod|modzip)$/.test(path)) {
      // Minecraft mod downloads: keep the file name and size so the browser saves it properly
      for (const h of ["content-disposition", "content-length"]) { const v = upstream.headers.get(h); if (v) responseHeaders.set(h, v); }
    }
    return new Response(upstream.status === 204 ? null : upstream.body, {
      status: upstream.status,
      headers: responseHeaders
    });
  }
};
