/* Homebase Aurora: the new Home. Same live data as the old Overview (Glances, health, TVs, downloads, Autopilot, Jellyfin, Minecraft, drives),
   drawn as a living scene: the mood of the background follows the time of day and what the server is doing.
   Everything is built with textContent / DOM nodes, never innerHTML from data. */
(() => {
  const { $, el, api, gate, TVS } = Hub;
  const cfg = window.HOMEBASE_CONFIG || { services: [] };
  const NS = "http://www.w3.org/2000/svg";
  const GB = 1073741824;
  const size = b => { b = Number(b) || 0; return b >= 1024 * GB ? (b / 1024 / GB).toFixed(1) + " TB" : Math.round(b / GB) + " GB"; };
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
    chart: "M5 20V10h3v10H5zm5.5 0V4h3v16h-3zM16 20v-7h3v7h-3z", app: "M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z"
  };
  const svg = (name, cls) => { const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "i" + (cls ? " " + cls : "")); p.setAttribute("d", ICON[name] || ICON.app); s.append(p); return s; };

  const S = { metrics: null, drives: null, health: {}, tvs: [], tonight: [], dl: [], stuck: 0, needs: [], mc: null, sessions: [], fixes: [], loaded: false };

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
    const write = v => { node.textContent = Math.round(v); if (suffix) { const s = el("small", null, suffix); node.append(s); } };
    if (reduced || from === to) { write(to); return; }
    const t0 = performance.now(), dur = 900;
    (function step(t) { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); write(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); })(t0);
  }
  const chip = (text, tone) => { const c = el("span", "au-chip" + (tone ? " " + tone : "")); c.append(el("i"), document.createTextNode(text)); return c; };
  function link(href, cls) { const a = el("a", cls); a.href = href; return a; }

  // ---------- chips (the one-line summary) ----------
  function paintChips() {
    const box = $("auChips"); box.replaceChildren();
    const playing = S.tvs.filter(t => t.p).length;
    if (S.loaded) {
      box.append(chip(playing ? plural(playing, "TV") + " playing" : "TVs quiet", playing ? "ok" : ""));
      if (S.tonight.length) box.append(chip(plural(S.tonight.length, "new episode") + " tonight", "ok"));
      box.append(chip(S.dl.length ? plural(S.dl.length, "download") + " in progress" : "Downloads quiet", S.dl.length ? "warn" : ""));
      if (S.mc) box.append(chip(S.mc.running ? "Minecraft: " + (S.mc.online ? S.mc.online + " playing" : "online") : "Minecraft off", S.mc.running && S.mc.online ? "ok" : ""));
    }
    const down = Object.values(S.health).filter(h => h && h.up === false).length;
    if (S.needs.length) box.append(chip(plural(S.needs.length, "thing") + " need" + (S.needs.length === 1 ? "s" : "") + " you", "bad"));
    if (Object.keys(S.health).length) box.append(chip(down ? plural(down, "app") + " down" : "All apps up", down ? "bad" : "ok"));
  }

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

  // ---------- the scene: what's on right now, or what's coming tonight ----------
  function paintScene() {
    const body = $("auSceneBody"), art = $("auArt"); body.replaceChildren();
    const on = S.tvs.find(t => t.p);
    const k = el("div", "k"), h = el("h1"), p = el("p");
    if (on) {
      const x = on.p;
      const big = encodeURIComponent(x.backdrop || x.thumb), own = encodeURIComponent(x.thumb);
      setArt(art, [`/api/tv/img/${big}?type=Backdrop&h=1080`, `/api/tv/img/${own}?type=Thumb&h=1080`, `/api/tv/img/${own}?type=Primary&h=900`]);
      k.textContent = (x.paused ? "Paused" : "Now playing") + " · " + on.name; h.textContent = x.title || "Playing";
      const left = x.runtime > 0 ? Math.max(1, Math.round((x.runtime - x.position) / 60)) + " min left" : "";
      p.textContent = [x.subtitle, left].filter(Boolean).join(" · ");
      body.append(k, h, p);
      if (x.runtime > 0) { const t = el("div", "track"), i = el("i"); i.style.width = Math.min(100, Math.round(x.position / x.runtime * 100)) + "%"; t.append(i); body.append(t); }
      const a = el("div", "acts"), r = link("/remote/", "au-btn pri"); r.append(svg("remote"), document.createTextNode("Open the remote")); a.append(r); body.append(a);
    } else if (S.tonight.length) {
      const e = S.tonight[0];
      setArt(art, [e.fanartUrl, e.posterUrl].filter(Boolean).map(u => String(u).replace(/["\\]/g, "")));
      k.textContent = "Tonight"; h.textContent = plural(S.tonight.length, "new episode");
      p.textContent = S.tonight.slice(0, 3).map(x => x.title).join(" · ");
      body.append(k, h, p);
      const tiles = el("div", "au-tiles");
      for (const x of S.tonight.slice(0, 4)) {
        const t = el("div", "au-tile"), im = el("div", "im"); if (x.fanartUrl || x.posterUrl) im.style.backgroundImage = `url("${String(x.fanartUrl || x.posterUrl).replace(/["\\]/g, "")}")`;
        t.append(im, el("b", null, x.title), el("small", null, [x.code, x.hasFile ? "ready to watch" : clock(x.date)].filter(Boolean).join(" · "))); tiles.append(t);
      }
      body.append(tiles);
    } else {
      setArt(art, []);
      k.textContent = S.loaded ? "All quiet" : "Homebase"; h.textContent = S.loaded ? "Nothing needs you." : "Sign in to wake it up";
      p.textContent = S.loaded ? "The TVs are idle, nothing is downloading and the server is calm. Pick something to watch." : "Your TVs, downloads and the game server show up here.";
      body.append(k, h, p);
      if (S.loaded) { const a = el("div", "acts"), m = link("/media/", "au-btn pri"); m.append(svg("play"), document.createTextNode("Browse the library")); a.append(m); body.append(a); }
    }
  }

  // ---------- the server: four rings ----------
  const rings = {};
  function makeRing(key, label) {
    const card = el("div", "au-card au-vital lift"), r = el("div", "au-ring"), s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", "0 0 120 120");
    for (const cls of ["t", "v"]) { const c = document.createElementNS(NS, "circle"); c.setAttribute("class", cls); c.setAttribute("cx", 60); c.setAttribute("cy", 60); c.setAttribute("r", 52); s.append(c); }
    const n = el("div", "n", "–"), sub = el("small", null, "");
    r.append(s, n); card.append(r, el("b", null, label), sub); rings[key] = { card, v: s.querySelector(".v"), n, sub }; return card;
  }
  function setRing(key, p, text, sub, warnAt = 70, badAt = 90) {
    const r = rings[key]; if (!r) return;
    if (p == null) { r.n.textContent = "–"; r.sub.textContent = sub || ""; return; }
    r.v.style.strokeDashoffset = 327 * (1 - Math.max(2, Math.min(100, p)) / 100);
    r.v.setAttribute("class", "v" + (p >= badAt ? " bad" : p >= warnAt ? " warn" : ""));
    tween(r.n, p, "%"); r.sub.textContent = sub || "";
  }
  function paintVitals() {
    const m = S.metrics || {}, media = S.drives?.find(d => d.kind === "media"), system = S.drives?.find(d => d.kind === "system");
    setRing("cpu", pct(m.cpuPercent), null, S.metrics ? "right now" : "Monitoring not answering");
    setRing("mem", pct(m.memoryPercent), null, m.memoryUsedBytes ? size(m.memoryUsedBytes) + " of " + size(m.memoryTotalBytes) : "");
    if (media) { const p = Math.round(100 * media.used / media.total), d = S.drives.forecast?.daysLeft; setRing("media", p, null, size(media.free) + " free" + (d ? ` · full in ~${d > 365 ? "a year+" : d > 60 ? Math.round(d / 30) + " months" : d + " days"}` : ""), 80, 92); }
    else setRing("media", null, null, "Sign in to see it");
    const sys = system ? Math.round(100 * system.used / system.total) : pct(m.diskPercent);
    setRing("sys", sys, null, system ? size(system.free) + " free" : m.diskTotalBytes ? size(m.diskTotalBytes - m.diskUsedBytes) + " free" : "", 80, 92);
    $("auUpdated").textContent = "Updated " + clock(Date.now());
  }
  const vbox = $("auVitals");
  [["cpu", "Processor"], ["mem", "Memory"], ["media", "Media drive"], ["sys", "System disk"]].forEach(([k, l]) => vbox.append(makeRing(k, l)));

  // ---------- needs you ----------
  function paintNeeds() {
    const sec = $("auNeedsSec"), box = $("auNeeds"); box.replaceChildren();
    const items = [...S.needs];
    for (const [name, h] of Object.entries(S.health)) if (h && h.up === false) items.push({ title: name + " isn't answering", reason: "Open it to check", href: (cfg.services.find(s => s.name === name) || {}).url || "#" });
    sec.hidden = !items.length;
    for (const x of items.slice(0, 6)) { const a = link(x.href || "/media/#attention", "au-card au-need"); a.append(el("i", "dot")); const t = el("div"); t.append(el("b", null, x.title), el("small", null, x.reason || "")); a.append(t); box.append(a); }
  }

  // ---------- happening now: a rail of live cards ----------
  function live(icon, label, title, sub, href, extra) {
    const a = link(href, "au-card au-live"), h = el("div", "h"); h.append(svg(icon), document.createTextNode(label));
    a.append(h, el("b", null, title)); if (sub) a.append(el("small", null, sub)); if (extra) a.append(extra); return a;
  }
  function paintLive() {
    const box = $("auLive"); box.replaceChildren(); let n = 0;
    for (const t of S.tvs) if (t.p && S.tvs.find(x => x.p) !== t) { n++; box.append(live("tv", t.name, t.p.title || "Playing", (t.p.paused ? "Paused · " : "") + (t.p.subtitle || ""), "/remote/")); }
    for (const d of S.dl.slice(0, 5)) { n++; const b = el("div", "bar"), i = el("i"); i.style.width = Math.max(2, Math.min(100, d.progress || 0)) + "%"; b.append(i);
      box.append(live("down", "Downloading", d.label, Math.round(d.progress || 0) + "%" + (d.eta ? " · " + d.eta : ""), "/media/#downloads", b)); }
    for (const s of S.sessions.slice(0, 4)) { n++; const m = { DirectPlay: "Direct play", DirectStream: "Direct stream", Transcode: "Transcoding" }[s.method] || s.method || "";
      box.append(live("play", s.user || "Jellyfin", [s.title, s.subtitle].filter(Boolean).join(" · ") || "Watching", [m, s.device || s.client].filter(Boolean).join(" · "), "/remote/")); }
    if (S.mc && S.mc.running) { n++; const heads = el("div", "au-heads");
      for (const name of (S.mc.players || []).slice(0, 8)) { const im = el("img"); im.alt = name; im.title = name; im.loading = "lazy"; im.src = "https://mc-heads.net/avatar/" + encodeURIComponent(name) + "/48"; heads.append(im); }
      box.append(live("cube", "Minecraft", S.mc.online ? `${S.mc.online} of ${S.mc.max} playing` : "Online, nobody on", "Version " + (S.mc.version || "?"), "/minecraft/", S.mc.online ? heads : null)); }
    for (const f of S.fixes.slice(0, 3)) { n++; box.append(live("spark", "Autopilot", f.title, f.detail, "/media/#autopilot")); }
    if (!n) { const q = el("div", "au-card au-quiet", S.loaded ? "Nothing is happening right now. Enjoy the calm." : "Loading…"); box.append(q); }
    $("auLiveNote").textContent = S.loaded ? "Updated " + clock(Date.now()) : "";
  }

  // ---------- apps ----------
  const TONES = { purple: ["#b3a3ff", "#7a63ff"], blue: ["#8fcdff", "#3b82f6"], green: ["#7ef2c2", "#1fb57a"], orange: ["#ffd592", "#ff9a3c"] };
  function paintApps() {
    const box = $("auApps"); box.replaceChildren(); let up = 0, checked = 0;
    for (const s of cfg.services || []) {
      const h = S.health[s.name], local = !h && /^http:\/\/(192\.168|10\.|localhost)/.test(s.url || "");
      if (h) { checked++; if (h.up) up++; }
      const a = link(s.url || "#", "au-app"); a.target = "_blank"; a.rel = "noopener"; a.title = (s.desc || s.name) + (h ? (h.up ? " · online" : " · not answering") : local ? " · home network only" : "");
      const ic = el("div", "ic", s.icon || s.name[0]), t = TONES[s.tone] || ["#c4b5ff", "#7c5cff"]; ic.style.background = `linear-gradient(135deg, ${t[0]}, ${t[1]})`;
      const st = el("i", "st " + (h ? (h.up ? (h.state === "degraded" ? "paused" : "up") : "down") : ""));
      a.append(ic, el("span", null, s.name), st); box.append(a);
    }
    $("auAppsUp").textContent = checked ? `${up} of ${checked} available` : "";
  }

  // ---------- data ----------
  async function loadMetrics() { try { const r = await fetch("/api/metrics", { cache: "no-store" }); S.metrics = r.ok ? await r.json() : null; } catch { S.metrics = null; } paintVitals(); }
  async function loadHealth() { try { const r = await fetch("/api/health", { cache: "no-store" }); if (r.ok) S.health = (await r.json()).services || {}; } catch {} paintApps(); paintChips(); paintNeeds(); mood(); }
  async function loadPrivate() {
    const keys = Object.keys(TVS);
    const [tv, dl, ap, cal, mc, se, st] = await Promise.all([
      Promise.all(keys.map(k => api("/api/tv/api/status?tv=" + encodeURIComponent(k)))), api("/api/downloads"), api("/api/autopilot"), api("/api/media/calendar?days=1"),
      api("/api/tv/api/minecraft"), api("/api/tv/api/sessions"), api("/api/storage?summary=1")]);
    S.tvs = keys.map((k, i) => ({ name: TVS[k], p: tv[i].ok && tv[i].data.playing ? tv[i].data.playing : null }));
    const items = dl.ok ? dl.data.items || [] : [];
    S.dl = items.filter(i => i.lifecycle === "downloading" || i.lifecycle === "importing").map(i => ({ label: i.label || String(i.name || "").replace(/[._]+/g, " "), progress: Number(i.progress) || 0, eta: i.eta || "" }));
    S.stuck = items.filter(i => i.lifecycle === "blocked" || i.lifecycle === "failed").length;
    S.needs = []; if (S.stuck) S.needs.push({ title: plural(S.stuck, "download") + " stuck", reason: "Open Downloads to fix", href: "/media/#downloads" });
    if (ap.ok) {
      for (const n of (ap.data.lastRun?.needsYou || []).slice(0, 4)) S.needs.push({ title: n.title || "Needs a look", reason: n.reason || "", href: "/media/#attention" });
      const since = Date.now() - 36 * 3600 * 1000;
      S.fixes = (ap.data.log || []).filter(l => Date.parse(l.at) > since).slice(0, 3).map(l => ({ title: l.title, detail: l.detail }));
    }
    const today = new Date().toDateString();
    S.tonight = cal.ok ? (cal.data.items || []).filter(i => i.mediaType === "tv" && new Date(i.date).toDateString() === today) : [];
    S.mc = mc.ok ? mc.data : null; S.sessions = se.ok ? se.data.sessions || [] : [];
    if (st.ok) { S.drives = st.data.drives || []; S.drives.forecast = st.data.forecast; }
    S.loaded = true; paintScene(); paintChips(); paintNeeds(); paintLive(); paintVitals(); mood();
  }

  // ---------- the glow that follows the pointer ----------
  let raf = 0;
  document.addEventListener("pointermove", e => {
    const c = e.target.closest && e.target.closest(".au-card"); if (!c || raf) return;
    raf = requestAnimationFrame(() => { raf = 0; const r = c.getBoundingClientRect(); c.style.setProperty("--mx", e.clientX - r.left + "px"); c.style.setProperty("--my", e.clientY - r.top + "px"); });
  }, { passive: true });

  // ---------- jump to anything ----------
  const PAGES = [["Home", "/aurora/", "page"], ["Media hub", "/media/", "play"], ["Downloads", "/media/#downloads", "down"], ["Coming up", "/media/#upcoming", "cal"], ["Needs attention", "/media/#attention", "spark"],
    ["Autopilot", "/media/#autopilot", "spark"], ["TV remote", "/remote/", "remote"], ["Minecraft", "/minecraft/", "cube"], ["Weekly report", "/report/", "chart"], ["Jarvis", "/jarvis/", "spark"], ["Screen Player", "/screen/", "tv"], ["Pitwall (F1)", "/pitwall/", "tv"]];
  let pal = null;
  function openPalette() {
    if (pal) return;
    const items = [...PAGES.map(([t, h, i]) => ({ t, h, i, k: "Page" })), ...(cfg.services || []).filter(s => s.url).map(s => ({ t: s.name, h: s.url, i: "app", k: "App", ext: true }))];
    pal = el("div", "au-pal"); const box = el("div"), inp = el("input"), list = el("ul"); inp.placeholder = "Jump to a page or an app…"; inp.setAttribute("aria-label", "Jump to"); inp.autocomplete = "off";
    box.append(inp, list); pal.append(box); document.body.append(pal);
    let shown = [], sel = 0;
    const go = it => { if (!it) return; close(); if (it.ext) window.open(it.h, "_blank", "noopener"); else location.href = it.h; };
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
  paintScene(); paintChips(); paintLive(); paintVitals(); paintApps(); mood();
  loadMetrics(); loadHealth();
  gate({ message: "Sign in to see your TVs, downloads, tonight's episodes and the Minecraft server.", onReady() {
    loadHealth(); loadPrivate(); setInterval(() => { if (!document.hidden) loadPrivate(); }, 20000);
  } });
  setInterval(() => { if (!document.hidden) loadMetrics(); }, 15000);
  setInterval(() => { if (!document.hidden) loadHealth(); }, 120000);
})();
