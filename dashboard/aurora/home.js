/* Homebase Aurora: the new Home. Same live data as the old Overview (Glances, health, TVs, downloads, Autopilot, Jellyfin, Minecraft, drives),
   drawn as a living scene: the mood of the background follows the time of day and what the server is doing.
   Everything is built with textContent / DOM nodes, never innerHTML from data. */
(() => {
  const { $, el, api, gate, TVS, TV_SUFFIX } = Hub;
  const cfg = window.HOMEBASE_CONFIG || { services: [] };
  const NS = "http://www.w3.org/2000/svg";
  const GB = 1073741824;
  const LINK = { down: 75, up: 18 };   // Daniel's broadband in Mbit/s, for the network bars
  const size = b => { b = Number(b) || 0; return b >= 1024 * GB ? (b / 1024 / GB).toFixed(1) + " TB" : b >= GB ? Math.round(b / GB) + " GB" : Math.round(b / 1048576) + " MB"; };
  const pct = n => n == null || !Number.isFinite(Number(n)) ? null : Math.round(Number(n));
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const clock = d => new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ICON = {
    play: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm-2 14.5v-9l7 4.5-7 4.5z", tv: "M3 5h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7l1 2h2v1H8v-1h2l1-2H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
    down: "M5 20h14v-2H5zM19 9h-4V3H9v6H5l7 7z", user: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm0 2c-4 0-8 2-8 5v2h16v-2c0-3-4-5-8-5z",
    cube: "M12 2l9 5v10l-9 5-9-5V7l9-5zm0 2.3L5.5 7.9 12 11.5l6.5-3.6L12 4.3zM5 9.6v6.8l6 3.3v-6.8L5 9.6zm14 0l-6 3.3v6.8l6-3.3V9.6z",
    spark: "M12 2l2.4 6.6L21 11l-6.6 2.4L12 20l-2.4-6.6L3 11l6.6-2.4L12 2z", cal: "M7 2v2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2V2h-2v2H9V2H7zm-2 8h14v10H5V10z",
    page: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z", remote: "M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm5 4a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm0 6l-3 3 3 3 3-3-3-3z",
    chart: "M5 20V10h3v10H5zm5.5 0V4h3v16h-3zM16 20v-7h3v7h-3z", app: "M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z",
    pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z", back30: "M12 5V1L7 6l5 5V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z", fwd30: "M12 5V1l5 5-5 5V7a6 6 0 1 0 6 6h2a8 8 0 1 1-8-8z",
    warn: "M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z", flag: "M5 3v18h2v-7h5l1 2h6V5h-5l-1-2H5z", close: "M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z",
    up: "M5 4h14v2H5zM5 15h4v5h6v-5h4l-7-8-7 8z"
  };
  const svg = (name, cls) => { const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "i" + (cls ? " " + cls : "")); p.setAttribute("d", ICON[name] || ICON.app); s.append(p); return s; };
  const FRIENDLY = { "crafty-container": "Minecraft (Crafty)", jellyfin: "Jellyfin", "splendid_vanessa-main_app-1": "Sonarr (Mum)", "beautiful_armin-main_app-1": "Sonarr (Extra)", sonarr: "Sonarr", radarr: "Radarr", qbittorrent: "qBittorrent", gluetun: "VPN (gluetun)",
    sabnzbd: "SABnzbd", "big-bear-seerr": "Seerr", jarvis: "Jarvis", tvbot: "TV bot", glances: "Glances", prowlarr: "Prowlarr", "pitwall-web": "Pitwall", flaresolverr: "FlareSolverr", cloudflared: "Cloudflare tunnel", bazarr: "Bazarr", immich_server: "Immich", immich_redis: "Immich (cache)", immich_postgres: "Immich (database)" };
  const nice = n => FRIENDLY[n] || String(n).replace(/[_-]+/g, " ");

  const S = { metrics: null, drives: null, health: {}, tvs: [], tvAt: 0, pick: null, tonight: [], dl: [], stuck: 0, needs: [], mc: null, sessions: [], heavy: 0, fixes: [], f1: null, net: { down: [], up: [], downBps: 0, upBps: 0, ok: false }, loaded: false, authed: false };

  // ---------- haptics, and a small toast of our own ----------
  function haptic(ms = 8) {
    try { if (navigator.vibrate) { navigator.vibrate(ms); return; } } catch {}
    try { const l = document.createElement("label"), i = document.createElement("input"); i.type = "checkbox"; i.setAttribute("switch", ""); l.style.cssText = "position:fixed;left:-99px;top:-99px;opacity:0"; l.setAttribute("aria-hidden", "true"); l.append(i); document.body.append(l); l.click(); l.remove(); } catch {}   // iPhone: a switch's tick
  }
  let toastT; function say(text) { let t = $("auToast"); if (!t) { t = el("div", "au-toast"); t.id = "auToast"; t.setAttribute("role", "status"); document.body.append(t); } t.textContent = text; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 2600); }

  // ---------- the clock and the greeting ----------
  function tick() {
    const now = new Date(), h = now.getHours();
    $("auClock").textContent = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
    $("auDate").textContent = now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
    $("auHello").textContent = (h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening") + ", Daniel";
  }
  tick(); setInterval(() => { if (!document.hidden) tick(); }, 10000);

  // ---------- mood: the background follows the hour and what's going on ----------
  const TOD = h => h < 5 || h >= 21 ? [255, 215, 300] : h < 9 ? [18, 335, 210] : h < 17 ? [205, 168, 262] : [285, 322, 28];
  function mood() {
    const bad = S.needs.length || Object.values(S.health).some(x => x && x.up === false), watching = S.tvs.some(t => t.p && !t.p.paused);
    const kind = bad ? "alert" : watching ? "watching" : S.dl.length ? "downloading" : S.mc && S.mc.running && S.mc.online ? "minecraft" : "calm";
    const [a, b, c] = TOD(new Date().getHours()), st = document.body.style;
    st.setProperty("--h1", a); st.setProperty("--h2", kind === "downloading" ? 192 : kind === "minecraft" ? 148 : b); st.setProperty("--h3", kind === "alert" ? 352 : c);
    document.body.dataset.mood = kind; document.body.classList.toggle("theatre", watching);
  }

  // ---------- small helpers ----------
  const tweens = new WeakMap();
  function tween(node, to, suffix) {
    const from = tweens.get(node) ?? 0; tweens.set(node, to);
    const write = v => { node.textContent = Math.round(v); if (suffix) node.append(el("small", null, suffix)); };
    if (reduced || from === to) { write(to); return; }
    const t0 = performance.now(), dur = 900;
    (function step(t) { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); write(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); })(t0);
  }
  const chip = (text, tone) => { const c = el("span", "au-chip" + (tone ? " " + tone : "")); c.append(el("i"), document.createTextNode(text)); return c; };
  function link(href, cls) { const a = el("a", cls); a.href = href; return a; }
  const develop = node => { if (!reduced && node) { node.classList.remove("dev"); void node.offsetWidth; node.classList.add("dev"); } };
  let sparkId = 0;
  /* A smooth line with a soft fill under it. points: numbers, or {t, v}; max: the top of the scale. */
  function spark(points, { max = 100, w = 600, h = 120, color = "var(--ok)" } = {}) {
    const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", `0 0 ${w} ${h}`); s.setAttribute("preserveAspectRatio", "none"); s.setAttribute("class", "au-spark");
    const vals = points.map(p => typeof p === "number" ? p : p.v); if (vals.length < 2) return s;
    const top = Math.max(max, ...vals, 1), x = i => i / (vals.length - 1) * w, y = v => h - 4 - (v / top) * (h - 10);
    const id = "sg" + ++sparkId, defs = document.createElementNS(NS, "defs"), g = document.createElementNS(NS, "linearGradient");
    g.setAttribute("id", id); g.setAttribute("x1", 0); g.setAttribute("y1", 0); g.setAttribute("x2", 0); g.setAttribute("y2", 1);
    for (const [o, a] of [[0, .45], [1, 0]]) { const st = document.createElementNS(NS, "stop"); st.setAttribute("offset", o); st.setAttribute("stop-color", color); st.setAttribute("stop-opacity", a); g.append(st); }
    defs.append(g); s.append(defs);
    let d = `M0 ${y(vals[0])}`; for (let i = 1; i < vals.length; i++) { const cx = (x(i - 1) + x(i)) / 2; d += ` C${cx} ${y(vals[i - 1])} ${cx} ${y(vals[i])} ${x(i)} ${y(vals[i])}`; }
    const area = document.createElementNS(NS, "path"), line = document.createElementNS(NS, "path");
    area.setAttribute("d", d + ` L${w} ${h} L0 ${h} Z`); area.setAttribute("fill", `url(#${id})`); line.setAttribute("d", d); line.setAttribute("fill", "none"); line.setAttribute("stroke", color); line.setAttribute("stroke-width", 2.5); line.setAttribute("stroke-linecap", "round"); line.setAttribute("vector-effect", "non-scaling-stroke");
    s.append(area, line); return s;
  }

  // ---------- chips (the one-line summary) ----------
  const until = ms => ms < 3600e3 ? Math.max(1, Math.round(ms / 60e3)) + " min" : ms < 48 * 3600e3 ? Math.floor(ms / 3600e3) + "h " + Math.round(ms % 3600e3 / 60e3) + "m" : new Date(Date.now() + ms).toLocaleDateString([], { weekday: "short" }) + " " + clock(Date.now() + ms);
  function paintChips() {
    const box = $("auChips"); box.replaceChildren();
    const playing = S.tvs.filter(t => t.p).length;
    if (S.loaded) {
      box.append(chip(playing ? plural(playing, "TV") + " playing" : "TVs quiet", playing ? "ok" : ""));
      if (S.tonight.length) box.append(chip(plural(S.tonight.length, "new episode") + " tonight", "ok"));
      box.append(chip(S.dl.length ? plural(S.dl.length, "download") + " in progress" : "Downloads quiet", S.dl.length ? "warn" : ""));
      if (S.mc) box.append(chip(S.mc.running ? "Minecraft: " + (S.mc.online ? S.mc.online + " playing" : "online") : "Minecraft off", S.mc.running && S.mc.online ? "ok" : ""));
      if (S.heavy) box.append(chip(S.heavy === 1 ? "Transcoding video in software" : S.heavy + " software transcodes", "warn"));
      if (S.f1) box.append(chip("F1 " + S.f1.name + (S.f1.live ? " is live" : " in " + until(S.f1.start - Date.now())), S.f1.live ? "bad" : "warn"));
    }
    const down = Object.values(S.health).filter(h => h && h.up === false).length;
    if (S.needs.length) box.append(chip(plural(S.needs.length, "thing") + " need" + (S.needs.length === 1 ? "s" : "") + " you", "bad"));
    if (Object.keys(S.health).length) box.append(chip(down ? plural(down, "app") + " down" : "All apps up", down ? "bad" : "ok"));
  }

  // ---------- the scene: what's on right now, or what's coming tonight ----------
  // The banner picture: ask for the real 1080p backdrop (the default is a small portrait poster, which looked awful stretched wide), then fall back.
  function setArt(art, urls) {
    const key = urls.join("|");
    if (art.dataset.key === key) return;
    art.dataset.key = key; art.classList.remove("ready", "portrait"); art.style.backgroundImage = "";
    (function next(i) {
      if (i >= urls.length) return;
      const im = new Image();
      im.onload = () => { if (art.dataset.key !== key) return; art.style.backgroundImage = `url("${urls[i]}")`; art.classList.toggle("portrait", im.naturalHeight > im.naturalWidth); requestAnimationFrame(() => art.classList.add("ready")); };
      im.onerror = () => next(i + 1); im.src = urls[i];
    })(0);
  }
  const posNow = t => t.p ? Math.min(t.p.runtime || Infinity, t.p.position + (t.p.paused ? 0 : (Date.now() - S.tvAt) / 1000)) : 0;
  const left = s => Math.max(1, Math.round(s / 60)) + " min left";
  let sceneRefs = null;
  function onTv() { return S.tvs.find(t => t.key === S.pick && t.p) || S.tvs.find(t => t.p) || null; }
  async function tvCmd(on, what) {
    haptic(); const p = on.p;
    if (what === "pp") {
      p.position = posNow(on); S.tvAt = Date.now(); p.paused = !p.paused; paintScene();
      const r = await api("/api/tv/cmd", { method: "POST", body: { text: (p.paused ? "pause" : "resume") + (TV_SUFFIX[on.key] || "") } });
      if (!r.ok) say("The TV didn't answer."); setTimeout(refreshTvs, 900);
    } else {
      const to = Math.max(0, Math.min((p.runtime || 1e9) - 5, posNow(on) + what));
      p.position = to; S.tvAt = Date.now(); paintScene();
      const r = await api("/api/tv/api/seek", { method: "POST", body: { tv: on.key, position: to } });
      if (!r.ok) say("The TV didn't answer."); setTimeout(refreshTvs, 1200);
    }
  }
  async function seekTo(on, frac) { haptic(); const p = on.p, to = Math.max(0, Math.min(p.runtime - 5, frac * p.runtime)); p.position = to; S.tvAt = Date.now(); paintScene(); const r = await api("/api/tv/api/seek", { method: "POST", body: { tv: on.key, position: to } }); if (!r.ok) say("The TV didn't answer."); setTimeout(refreshTvs, 1200); }
  function ib(icon, label, fn, big) { const b = el("button", "au-ib" + (big ? " big" : "")); b.type = "button"; b.title = label; b.setAttribute("aria-label", label); b.append(svg(icon)); b.onclick = fn; return b; }
  function tvSwitcher(on) {
    const box = el("div", "au-tvs"); box.setAttribute("role", "group"); box.setAttribute("aria-label", "Choose a TV");
    for (const t of S.tvs) {
      const b = el("button", "au-tvb" + (on && t.key === on.key ? " on" : "")); b.type = "button";
      b.append(el("i", t.p ? (t.p.paused ? "pa" : "pl") : t.online ? "on" : ""), document.createTextNode(t.name.replace(/ TV$/, "")));
      b.onclick = () => { haptic(4); if (t.p) { S.pick = t.key; paintScene(); } else say(t.name + (t.online ? " has nothing playing." : " is off.")); };
      box.append(b);
    }
    return box;
  }
  function paintScene() {
    const body = $("auSceneBody"), art = $("auArt"); body.replaceChildren(); sceneRefs = null;
    const on = onTv();
    const k = el("div", "k"), h = el("h1"), p = el("p");
    if (S.authed && !S.loaded) {   // waiting for the first answers
      art.classList.remove("ready"); body.append(el("div", "au-skel w1"), el("div", "au-skel w2"), el("div", "au-skel w3")); return;
    }
    if (on) {
      const x = on.p;
      const big = encodeURIComponent(x.backdrop || x.thumb), own = encodeURIComponent(x.thumb);
      setArt(art, [`/api/tv/img/${big}?type=Backdrop&h=1080`, `/api/tv/img/${own}?type=Thumb&h=1080`, `/api/tv/img/${own}?type=Primary&h=900`]);
      k.textContent = (x.paused ? "Paused" : "Now playing") + " · " + on.name; h.textContent = x.title || "Playing"; p.textContent = x.subtitle || "";
      body.append(k, h, p);
      let fill = null;
      if (x.runtime > 0) {
        const t = el("div", "track"), i = el("i"); t.append(i); fill = i; t.title = "Click to jump"; t.setAttribute("role", "slider"); t.setAttribute("aria-label", "Playback position");
        t.onclick = e => { const r = t.getBoundingClientRect(); seekTo(on, (e.clientX - r.left) / r.width); }; body.append(t);
      }
      const row = el("div", "au-ctl"), main = ib(x.paused ? "play" : "pause", x.paused ? "Resume" : "Pause", () => tvCmd(on, "pp"), true);
      row.append(ib("back30", "Back 30 seconds", () => tvCmd(on, -30)), main, ib("fwd30", "Forward 30 seconds", () => tvCmd(on, 30)));
      const r = link("/remote/", "au-btn"); r.append(svg("remote"), document.createTextNode("Remote")); row.append(r, tvSwitcher(on)); body.append(row);
      sceneRefs = { fill, sub: p, on }; tickScene();
    } else if (S.tonight.length) {
      const e = S.tonight[0];
      setArt(art, [e.fanartUrl, e.posterUrl].filter(Boolean).map(u => String(u).replace(/["\\]/g, "")));
      k.textContent = "Tonight"; h.textContent = plural(S.tonight.length, "new episode");
      p.textContent = S.tonight.slice(0, 3).map(x => x.title).join(" · ");
      body.append(k, h, p);
      const tiles = el("div", "au-tiles");
      for (const x of S.tonight.slice(0, 5)) {
        const t = el("div", "au-tile"), im = el("div", "im"); if (x.fanartUrl || x.posterUrl) im.style.backgroundImage = `url("${String(x.fanartUrl || x.posterUrl).replace(/["\\]/g, "")}")`;
        t.append(im, el("b", null, x.title), el("small", null, [x.code, x.hasFile ? "ready to watch" : clock(x.date)].filter(Boolean).join(" · "))); tiles.append(t);
      }
      body.append(tiles);
      if (S.tvs.length) { const row = el("div", "au-ctl"); row.append(tvSwitcher(null)); body.append(row); }
    } else {
      setArt(art, []);
      k.textContent = S.loaded ? "All quiet" : "Homebase"; h.textContent = S.loaded ? "Nothing needs you." : "Sign in to wake it up";
      p.textContent = S.loaded ? "The TVs are idle, nothing is downloading and the server is calm. Pick something to watch." : "Your TVs, downloads and the game server show up here.";
      body.append(k, h, p);
      if (S.loaded) { const a = el("div", "acts"), m = link("/media/", "au-btn pri"); m.append(svg("play"), document.createTextNode("Browse the library")); a.append(m); body.append(a); }
    }
    if (S.loaded && !paintScene.done) { paintScene.done = true; develop(body); }
  }
  // the bar and time left move on their own between updates
  function tickScene() {
    if (!sceneRefs) return; const { on, fill, sub } = sceneRefs, x = on.p, pos = posNow(on);
    if (fill && x.runtime > 0) fill.style.width = Math.min(100, pos / x.runtime * 100).toFixed(2) + "%";
    sub.textContent = [x.subtitle, x.runtime > 0 ? left(x.runtime - pos) : ""].filter(Boolean).join(" · ");
  }
  setInterval(() => { if (!document.hidden) tickScene(); }, 1000);

  // ---------- the server: four rings, each opens its story ----------
  const rings = {}, TITLES = { cpu: "Processor", mem: "Memory", media: "Media drive", sys: "System disk" };
  function makeRing(key, label) {
    const card = el("div", "au-card au-vital lift"), r = el("div", "au-ring"), s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", "0 0 120 120");
    for (const cls of ["t", "v"]) { const c = document.createElementNS(NS, "circle"); c.setAttribute("class", cls); c.setAttribute("cx", 60); c.setAttribute("cy", 60); c.setAttribute("r", 52); s.append(c); }
    const n = el("div", "n", "–"), sub = el("small", null, "");
    r.append(s, n); card.append(r, el("b", null, label), sub); card.tabIndex = 0; card.setAttribute("role", "button"); card.setAttribute("aria-label", label + ": show detail");
    card.onclick = () => openRing(key); card.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openRing(key); } };
    rings[key] = { card, v: s.querySelector(".v"), n, sub, p: null, text: "" }; return card;
  }
  function setRing(key, p, sub, warnAt = 70, badAt = 90) {
    const r = rings[key]; if (!r) return;
    r.p = p; r.text = sub || "";
    if (p == null) { r.n.textContent = "–"; r.sub.textContent = sub || ""; return; }
    r.v.style.strokeDashoffset = 327 * (1 - Math.max(2, Math.min(100, p)) / 100);
    r.v.setAttribute("class", "v" + (p >= badAt ? " bad" : p >= warnAt ? " warn" : ""));
    tween(r.n, p, "%"); r.sub.textContent = sub || "";
  }
  function paintVitals() {
    const m = S.metrics || {}, media = S.drives?.find(d => d.kind === "media"), system = S.drives?.find(d => d.kind === "system");
    setRing("cpu", pct(m.cpuPercent), S.metrics ? "right now" : "Monitoring not answering");
    setRing("mem", pct(m.memoryPercent), m.memoryUsedBytes ? size(m.memoryUsedBytes) + " of " + size(m.memoryTotalBytes) : "");
    if (media) { const p = Math.round(100 * media.used / media.total), d = S.drives.forecast?.daysLeft; setRing("media", p, size(media.free) + " free" + (d ? ` · full in ~${d > 365 ? "a year+" : d > 60 ? Math.round(d / 30) + " months" : d + " days"}` : ""), 80, 92); }
    else setRing("media", null, "Sign in to see it");
    const sys = system ? Math.round(100 * system.used / system.total) : pct(m.diskPercent);
    setRing("sys", sys, system ? size(system.free) + " free" : m.diskTotalBytes ? size(m.diskTotalBytes - m.diskUsedBytes) + " free" : "", 80, 92);
    $("auUpdated").textContent = "Updated " + clock(Date.now());
  }
  const vbox = $("auVitals");
  [["cpu", "Processor"], ["mem", "Memory"], ["media", "Media drive"], ["sys", "System disk"]].forEach(([k, l]) => vbox.append(makeRing(k, l)));

  // a ring's story: the last hour or day as a line, and what is using it
  let sheet = null;
  function closeSheet() { if (!sheet) return; const s = sheet; sheet = null; removeEventListener("keydown", sheetKeys, true); s.classList.add("out"); setTimeout(() => s.remove(), 220); }
  const sheetKeys = e => { if (e.key === "Escape") { e.preventDefault(); closeSheet(); } };
  async function openRing(key) {
    if (sheet) return; haptic();
    const r = rings[key], root = el("div", "au-sheet"), panel = el("div", "panel"), head = el("div", "hd");
    const x = el("button", "au-ib"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.append(svg("close")); x.onclick = closeSheet;
    head.append(el("h3", null, TITLES[key]), x); panel.append(head);
    const big = el("div", "big"); big.textContent = r.p == null ? "–" : r.p + "%"; big.append(el("small", null, r.text)); panel.append(big);
    root.append(panel); root.addEventListener("pointerdown", e => { if (e.target === root) closeSheet(); }); document.body.append(root); sheet = root; addEventListener("keydown", sheetKeys, true); x.focus();
    if (key === "media" || key === "sys") {
      const d = S.drives?.find(q => q.kind === key);
      const rows = el("div", "rows");
      if (d) { rows.append(srow("Used", size(d.used), 100 * d.used / d.total), srow("Free", size(d.free), 100 * d.free / d.total), srow("Size", size(d.total), 100)); if (key === "media" && S.drives.forecast?.daysLeft) rows.append(el("p", "note", `At the recent pace of downloads this drive is full in about ${S.drives.forecast.daysLeft > 365 ? "a year or more" : S.drives.forecast.daysLeft > 60 ? Math.round(S.drives.forecast.daysLeft / 30) + " months" : S.drives.forecast.daysLeft + " days"}.`)); }
      else rows.append(el("p", "note", "Sign in to see the drive."));
      panel.append(rows); return;
    }
    const chart = el("div", "chart wait"), rows = el("div", "rows"), tabs = el("div", "tabs");
    panel.append(tabs, chart, el("h4", null, "Using the most " + (key === "cpu" ? "processor" : "memory")), rows);
    const res = await api("/api/metrics/detail?what=" + key);
    if (!sheet) return;
    chart.classList.remove("wait");
    if (!res.ok) { chart.append(el("p", "note", res.status === 401 ? "Sign in to see the history." : "Couldn't read the history: " + (res.data?.error || "try again"))); return; }
    const pts = res.data.points || [];
    const draw = hours => {
      chart.replaceChildren(); tabs.querySelectorAll("button").forEach(b => b.classList.toggle("on", +b.dataset.h === hours));
      const from = Date.now() - hours * 3600e3, use = pts.filter(p => p.t >= from);
      if (use.length < 2) { chart.append(el("p", "note", "Not enough readings yet. The server takes one every 5 minutes, so this fills in over the next hour.")); return; }
      const peak = Math.max(...use.map(p => p.v)), avg = use.reduce((a, p) => a + p.v, 0) / use.length;
      chart.append(spark(use, { max: key === "cpu" ? 60 : 100, color: peak >= 90 ? "var(--bad)" : peak >= 70 ? "var(--warn)" : "var(--ok)" }));
      const ax = el("div", "ax"); ax.append(el("span", null, hours === 1 ? "1 hour ago" : "24 hours ago"), el("span", null, `average ${Math.round(avg)}% · highest ${Math.round(peak)}%`), el("span", null, "now")); chart.append(ax);
    };
    for (const hrs of [1, 24]) { const b = el("button", null, hrs === 1 ? "1 hour" : "24 hours"); b.type = "button"; b.dataset.h = hrs; b.onclick = () => { haptic(4); draw(hrs); }; tabs.append(b); }
    draw(pts.filter(p => p.t >= Date.now() - 3600e3).length >= 3 ? 1 : 24);
    const maxV = Math.max(...(res.data.top || []).map(t => key === "cpu" ? t.cpu : t.memBytes), 1);
    for (const t of res.data.top || []) rows.append(srow(nice(t.name), key === "cpu" ? t.cpu.toFixed(1) + "%" : size(t.memBytes), 100 * (key === "cpu" ? t.cpu : t.memBytes) / maxV));
    if (!(res.data.top || []).length) rows.append(el("p", "note", "No container detail right now."));
  }
  function srow(name, value, p) { const r = el("div", "row"), b = el("div", "b"), i = el("i"); i.style.width = Math.max(2, Math.min(100, p)) + "%"; b.append(i); r.append(el("span", null, name), el("em", null, value), b); return r; }

  // ---------- the network card: live download and upload ----------
  const mbit = bps => bps * 8 / 1e6;
  function netCol(label, kind) {
    const col = el("div", "col"), head = el("div", "hd"), val = el("div", "v", "–"), bar = el("div", "bar"), fill = el("i"), foot = el("small");
    head.append(svg(kind === "down" ? "down" : "up"), document.createTextNode(label)); bar.append(fill); const chart = el("div", "chart");
    col.append(head, val, bar, chart, foot); return { col, val, fill, foot, chart, kind };
  }
  const net = { down: netCol("Download", "down"), up: netCol("Upload", "up") };
  { const card = $("auNet"); card.append(net.down.col, net.up.col); }
  function paintNet() {
    const n = S.net; $("auNet").classList.toggle("off", !n.ok);
    for (const k of ["down", "up"]) {
      const c = net[k], v = mbit(k === "down" ? n.downBps : n.upBps), line = LINK[k], p = Math.min(100, v / line * 100), hist = n[k];
      c.val.textContent = n.ok ? (v >= 10 ? v.toFixed(0) : v.toFixed(1)) : "–"; if (n.ok) c.val.append(el("small", null, " Mbit/s"));
      c.fill.style.width = (n.ok ? Math.max(1.5, p) : 0) + "%"; c.fill.className = p >= 85 ? "bad" : p >= 60 ? "warn" : "";
      c.foot.textContent = n.ok ? `${Math.round(p)}% of your ${line} Mbit/s line` + (k === "up" && p >= 85 ? " · remote viewers may buffer" : "") : "Sign in for live speeds";
      c.chart.replaceChildren(); if (hist.length > 2) c.chart.append(spark(hist, { max: Math.max(line * .25, 2), h: 64, color: p >= 85 ? "var(--bad)" : "hsl(var(--h2) 95% 62%)" }));
    }
  }
  async function loadNet() {
    const r = await api("/api/metrics/detail?what=net");
    if (!r.ok) { S.net.ok = false; paintNet(); return; }
    S.net.ok = true; S.net.downBps = r.data.downBps; S.net.upBps = r.data.upBps;
    for (const [k, b] of [["down", r.data.downBps], ["up", r.data.upBps]]) { S.net[k].push(mbit(b)); if (S.net[k].length > 60) S.net[k].shift(); }
    paintNet();
  }

  // ---------- needs you ----------
  function paintNeeds() {
    const sec = $("auNeedsSec"), box = $("auNeeds"); box.replaceChildren();
    const items = [...S.needs];
    for (const [name, h] of Object.entries(S.health)) if (h && h.up === false) items.push({ title: name + " isn't answering", reason: "Open it to check", href: (cfg.services.find(s => s.name === name) || {}).url || "#" });
    sec.hidden = !items.length;
    for (const x of items.slice(0, 6)) { const a = link(x.href || "/media/#attention", "au-card au-need"); a.append(el("i", "dot")); const t = el("div"); t.append(el("b", null, x.title), el("small", null, x.reason || "")); a.append(t); box.append(a); }
  }

  // ---------- happening now: a rail of live cards ----------
  function live(icon, label, title, sub, href, extra, cls) {
    const a = link(href, "au-card au-live" + (cls ? " " + cls : "")), h = el("div", "h"); h.append(svg(icon), document.createTextNode(label));
    a.append(h, el("b", null, title)); if (sub) a.append(el("small", null, sub)); if (extra) a.append(extra); return a;
  }
  const f1Line = f => [f.place, f.live ? "Live now" : "Starts in " + until(f.start - Date.now())].filter(Boolean).join(" · ");
  function f1Card() {
    const f = S.f1; if (!f) return null;
    const a = live("flag", "Formula 1", f.name, f1Line(f), "/pitwall/", null, "f1" + (f.live ? " liveon" : ""));
    a.dataset.f1 = "1"; return a;
  }
  function paintLive() {
    const box = $("auLive"); box.replaceChildren(); let n = 0;
    if (S.authed && !S.loaded) { for (let i = 0; i < 4; i++) box.append(el("div", "au-card au-live au-skel")); return; }
    const f = f1Card(); if (f) { n++; box.append(f); }
    const first = onTv();
    for (const t of S.tvs) if (t.p && t !== first) { n++; box.append(live("tv", t.name, t.p.title || "Playing", (t.p.paused ? "Paused · " : "") + (t.p.subtitle || ""), "/remote/")); }
    for (const d of S.dl.slice(0, 5)) { n++; const b = el("div", "bar"), i = el("i"); i.style.width = Math.max(2, Math.min(100, d.progress || 0)) + "%"; b.append(i);
      box.append(live("down", "Downloading", d.label, Math.round(d.progress || 0) + "%" + (d.eta ? " · " + d.eta : ""), "/media/#downloads", b)); }
    for (const s of S.sessions.slice(0, 4)) {
      n++; const m = { DirectPlay: "Direct play", DirectStream: "Direct stream", Transcode: "Transcoding" }[s.method] || s.method || "";
      const t = s.transcode, heavy = t && (t.what || []).includes("video") && !t.hw;
      box.append(live(heavy ? "warn" : "play", s.user || "Jellyfin", [s.title, s.subtitle].filter(Boolean).join(" · ") || "Watching", [heavy ? "Converting video in software, heavy on the CPU" : m, s.device || s.client].filter(Boolean).join(" · "), "/remote/", null, heavy ? "heavy" : ""));
    }
    if (S.mc && S.mc.running) { n++; const heads = el("div", "au-heads");
      for (const name of (S.mc.players || []).slice(0, 8)) { const im = el("img"); im.alt = name; im.title = name; im.loading = "lazy"; im.src = "https://mc-heads.net/avatar/" + encodeURIComponent(name) + "/48"; heads.append(im); }
      box.append(live("cube", "Minecraft", S.mc.online ? `${S.mc.online} of ${S.mc.max} playing` : "Online, nobody on", "Version " + (S.mc.version || "?"), "/minecraft/", S.mc.online ? heads : null)); }
    for (const f2 of S.fixes.slice(0, 3)) { n++; box.append(live("spark", "Autopilot", f2.title, f2.detail, "/media/#autopilot")); }
    if (!n) { const q = el("div", "au-card au-quiet", S.loaded ? "Nothing is happening right now. Enjoy the calm." : "Loading…"); box.append(q); }
    $("auLiveNote").textContent = S.loaded ? "Updated " + clock(Date.now()) : "";
    if (S.loaded && !paintLive.done) { paintLive.done = true; develop(box); }
  }
  setInterval(() => { if (document.hidden || !S.f1) return; const c = document.querySelector('[data-f1="1"] small'); if (c) c.textContent = f1Line(S.f1); }, 30000);

  // ---------- apps ----------
  const TONES = { purple: ["#b3a3ff", "#7a63ff"], blue: ["#8fcdff", "#3b82f6"], green: ["#7ef2c2", "#1fb57a"], orange: ["#ffd592", "#ff9a3c"] };
  function paintApps() {
    const box = $("auApps"); box.replaceChildren(); let up = 0, checked = 0;
    for (const s of cfg.services || []) {
      const h = S.health[s.name], local = !h && /^http:\/\/(192\.168|10\.|localhost)/.test(s.url || "");
      if (h) { checked++; if (h.up) up++; }
      const a = link(s.url || "#", "au-app"); a.target = "_blank"; a.rel = "noopener noreferrer"; a.title = (s.desc || s.name) + (h ? (h.up ? " · online" : " · not answering") : local ? " · home network only" : "");
      const ic = el("div", "ic", s.icon || s.name[0]), t = TONES[s.tone] || ["#c4b5ff", "#7c5cff"]; ic.style.background = `linear-gradient(135deg, ${t[0]}, ${t[1]})`;
      const st = el("i", "st " + (h ? (h.up ? (h.state === "degraded" ? "paused" : "up") : "down") : ""));
      a.append(ic, el("span", null, s.name), st); box.append(a);
    }
    $("auAppsUp").textContent = checked ? `${up} of ${checked} available` : "";
  }

  // ---------- data ----------
  async function loadMetrics() { try { const r = await fetch("/api/metrics", { cache: "no-store" }); S.metrics = r.ok ? await r.json() : null; } catch { S.metrics = null; } paintVitals(); }
  async function loadHealth() { try { const r = await fetch("/api/health", { cache: "no-store" }); if (r.ok) S.health = (await r.json()).services || {}; } catch {} paintApps(); paintChips(); paintNeeds(); mood(); }
  async function refreshTvs() {
    const keys = Object.keys(TVS), tv = await Promise.all(keys.map(k => api("/api/tv/api/status?tv=" + encodeURIComponent(k))));
    S.tvs = keys.map((k, i) => ({ key: k, name: TVS[k], online: !!(tv[i].ok && tv[i].data.online), p: tv[i].ok && tv[i].data.playing ? tv[i].data.playing : null })); S.tvAt = Date.now();
    paintScene(); paintChips(); mood();
  }
  async function loadPrivate() {
    const keys = Object.keys(TVS);
    const [tv, dl, ap, cal, mc, se, st] = await Promise.all([
      Promise.all(keys.map(k => api("/api/tv/api/status?tv=" + encodeURIComponent(k)))), api("/api/downloads"), api("/api/autopilot"), api("/api/media/calendar?days=1"),
      api("/api/tv/api/minecraft"), api("/api/tv/api/sessions"), api("/api/storage?summary=1")]);
    S.tvs = keys.map((k, i) => ({ key: k, name: TVS[k], online: !!(tv[i].ok && tv[i].data.online), p: tv[i].ok && tv[i].data.playing ? tv[i].data.playing : null })); S.tvAt = Date.now();
    const items = dl.ok ? dl.data.items || [] : [];
    S.dl = items.filter(i => i.lifecycle === "downloading" || i.lifecycle === "importing").map(i => ({ label: i.label || String(i.name || "").replace(/[._]+/g, " "), progress: Number(i.progress) || 0, eta: i.eta || "" }));
    // not the ones already cleared from the Media page (the bin hides failed history entries, "Not now" hides a card for a day)
    const J = (k, d) => { try { return JSON.parse(Hub.store.get(k, "") || "") ?? d; } catch { return d; } }, cleared = J("mn_hidefail", {}), later = J("mn_dismiss", {});
    S.stuck = items.filter(i => (i.lifecycle === "blocked" || i.lifecycle === "failed") && !(String(i.id || "").startsWith("arr-") && cleared[i.id]) && !(later["d" + (i.id || i.name)] > Date.now())).length;
    S.needs = []; if (S.stuck) S.needs.push({ title: plural(S.stuck, "download") + " stuck", reason: "Open Downloads to fix", href: "/media/#downloads" });
    if (ap.ok) {
      for (const n of (ap.data.lastRun?.needsYou || []).slice(0, 4)) S.needs.push({ title: n.title || "Needs a look", reason: n.reason || "", href: "/media/#attention" });
      const since = Date.now() - 36 * 3600 * 1000;
      S.fixes = (ap.data.log || []).filter(l => Date.parse(l.at) > since).slice(0, 3).map(l => ({ title: l.title, detail: l.detail }));
    }
    const today = new Date().toDateString();
    const seenEp = new Set(); // the same episode can be in two Sonarr instances: show it once
    S.tonight = cal.ok ? (cal.data.items || []).filter(i => i.mediaType === "tv" && new Date(i.date).toDateString() === today).filter(i => { const k = String(i.title).toLowerCase().trim() + "|" + i.code; if (seenEp.has(k)) return false; seenEp.add(k); return true; }) : [];
    S.mc = mc.ok ? mc.data : null; S.sessions = se.ok ? se.data.sessions || [] : [];
    S.heavy = S.sessions.filter(s => s.transcode && (s.transcode.what || []).includes("video") && !s.transcode.hw).length;
    if (st.ok) { S.drives = st.data.drives || []; S.drives.forecast = st.data.forecast; }
    S.loaded = true; paintScene(); paintChips(); paintNeeds(); paintLive(); paintVitals(); mood();
  }
  // the next F1 session, when it is near (OpenF1 through Pitwall); only a weekend's worth is shown
  async function loadF1() {
    const year = new Date().getFullYear(); let list = [];
    for (const y of [year, year + 1]) {
      const r = await api("/api/pitwall/of1/v1/sessions?year=" + y);
      if (r.ok && Array.isArray(r.data)) list = list.concat(r.data);
      if (list.some(s => Date.parse(s.date_end) > Date.now())) break;
    }
    const now = Date.now(), next = list.map(s => ({ name: s.session_name || "Session", place: [s.country_name, s.circuit_short_name].filter(Boolean).join(" · "), start: Date.parse(s.date_start), end: Date.parse(s.date_end) }))
      .filter(s => s.end > now).sort((a, b) => a.start - b.start)[0];
    S.f1 = next && next.start - now < 5 * 24 * 3600e3 ? { ...next, live: next.start <= now } : null;
    paintLive(); paintChips();
  }

  // ---------- the glow that follows the pointer ----------
  let raf = 0;
  document.addEventListener("pointermove", e => {
    const c = e.target.closest && e.target.closest(".au-card"); if (!c || raf) return;
    raf = requestAnimationFrame(() => { raf = 0; const r = c.getBoundingClientRect(); c.style.setProperty("--mx", e.clientX - r.left + "px"); c.style.setProperty("--my", e.clientY - r.top + "px"); });
  }, { passive: true });

  // ---------- pull down to refresh (phones) ----------
  async function refreshAll() {
    haptic(12); const jobs = [loadMetrics(), loadHealth()]; if (S.authed) jobs.push(loadPrivate(), loadNet(), loadF1());
    await Promise.all(jobs); say("Updated");
  }
  { let y0 = null, pull = 0; const ptr = el("div", "au-ptr"); ptr.append(el("i")); ptr.setAttribute("aria-hidden", "true"); document.body.append(ptr);
    addEventListener("touchstart", e => { y0 = scrollY <= 0 && e.touches.length === 1 && !pal && !sheet ? e.touches[0].clientY : null; pull = 0; }, { passive: true });
    addEventListener("touchmove", e => { if (y0 == null) return; pull = Math.max(0, e.touches[0].clientY - y0); const k = Math.min(1, pull / 110); ptr.style.opacity = k; ptr.style.transform = `translate(-50%, ${Math.min(pull * .45, 64)}px) rotate(${pull * 2.2}deg) scale(${.6 + k * .4})`; ptr.classList.toggle("go", pull > 90); }, { passive: true });
    addEventListener("touchend", () => { if (y0 != null && pull > 90) refreshAll(); y0 = null; pull = 0; ptr.style.opacity = 0; ptr.style.transform = "translate(-50%, 0) scale(.6)"; ptr.classList.remove("go"); }, { passive: true });
  }

  // ---------- jump to anything ----------
  const PAGES = [["Home", "/", "page"], ["Classic home", "/classic/", "page"], ["Media hub", "/media/", "play"], ["Downloads", "/media/#downloads", "down"], ["Coming up", "/media/#upcoming", "cal"], ["Needs attention", "/media/#attention", "spark"],
    ["Autopilot", "/media/#autopilot", "spark"], ["TV remote", "/remote/", "remote"], ["Minecraft", "/minecraft/", "cube"], ["Weekly report", "/report/", "chart"], ["Jarvis", "/jarvis/", "spark"], ["Screen Player", "/screen/", "tv"], ["Pitwall (F1)", "/pitwall/", "flag"]];
  let pal = null;
  function openPalette() {
    if (pal) return; haptic(6);
    const items = [...PAGES.map(([t, h, i]) => ({ t, h, i, k: "Page" })), ...(cfg.services || []).filter(s => s.url).map(s => ({ t: s.name, h: s.url, i: "app", k: "App", ext: true }))];
    pal = el("div", "au-pal"); const box = el("div"), inp = el("input"), list = el("ul"); inp.placeholder = "Jump to a page or an app…"; inp.setAttribute("aria-label", "Jump to"); inp.autocomplete = "off";
    box.append(inp, list); pal.append(box); document.body.append(pal);
    let shown = [], sel = 0;
    const go = it => { if (!it) return; close(); if (it.ext) window.open(it.h, "_blank", "noopener,noreferrer"); else location.href = it.h; };
    const draw = () => {
      const q = inp.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      shown = items.filter(i => q.every(w => i.t.toLowerCase().includes(w))).sort((a, b) => (b.t.toLowerCase().startsWith(q[0] || "") ? 1 : 0) - (a.t.toLowerCase().startsWith(q[0] || "") ? 1 : 0)).slice(0, 9);
      sel = Math.min(sel, Math.max(0, shown.length - 1)); list.replaceChildren();
      shown.forEach((it, n) => { const li = el("li"); li.setAttribute("role", "option"); li.setAttribute("aria-selected", String(n === sel)); li.append(svg(it.i), document.createTextNode(it.t), el("small", null, it.k)); li.onclick = () => go(it); li.onmouseenter = () => { sel = n; [...list.children].forEach((c, j) => c.setAttribute("aria-selected", String(j === n))); }; list.append(li); });
      if (!shown.length) list.append(el("li", null, "Nothing matches"));
    };
    const close = () => { pal?.remove(); pal = null; removeEventListener("keydown", keys, true); };
    const keys = e => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowDown") { e.preventDefault(); sel = (sel + 1) % Math.max(1, shown.length); draw(); }
      else if (e.key === "ArrowUp") { e.preventDefault(); sel = (sel - 1 + shown.length) % Math.max(1, shown.length); draw(); }
      else if (e.key === "Enter") { e.preventDefault(); go(shown[sel]); }
    };
    pal.addEventListener("pointerdown", e => { if (e.target === pal) close(); });
    inp.addEventListener("input", () => { sel = 0; draw(); }); addEventListener("keydown", keys, true); draw(); inp.focus();
  }
  $("auCmd").addEventListener("click", openPalette);
  addEventListener("keydown", e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "");
    if ((e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); openPalette(); }
  });

  // ---------- go ----------
  document.addEventListener("visibilitychange", () => document.body.classList.toggle("still", document.hidden));
  paintScene(); paintChips(); paintLive(); paintVitals(); paintApps(); paintNet(); mood();
  loadMetrics(); loadHealth();
  gate({ message: "Sign in to see your TVs, downloads, tonight's episodes and the Minecraft server.", onReady() {
    S.authed = true; paintScene(); paintLive();
    loadHealth(); loadPrivate(); loadNet(); loadF1();
    setInterval(() => { if (!document.hidden) loadPrivate(); }, 20000);
    setInterval(() => { if (!document.hidden) loadNet(); }, 5000);
    setInterval(() => { if (!document.hidden) loadF1(); }, 15 * 60000);
  } });
  setInterval(() => { if (!document.hidden) loadMetrics(); }, 15000);
  setInterval(() => { if (!document.hidden) loadHealth(); }, 120000);
})();
