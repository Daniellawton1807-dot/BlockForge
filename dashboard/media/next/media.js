/* Homebase Aurora: the Media hub (preview at /media/next/). Same data and actions as the current hub (/media/), redrawn:
   a poster wall, posters that grow into their page, spotlight search, a downloads "river", a swipe inbox for what needs you, and play-on-any-TV from every poster.
   The advanced tools (release picker, manual import, storage planner, Jarvis upkeep) stay in the current hub: "More tools" links there.
   Everything is built with DOM nodes / textContent, never innerHTML from data. */
(() => {
  const { $, el, api, gate, TVS, TV_SUFFIX, store } = Hub;
  const NS = "http://www.w3.org/2000/svg", GB = 1073741824;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const ICON = {
    play: "M8 5v14l11-7z", pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z", close: "M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z",
    top: "M5 4h14v2H5zM5 15h4v5h6v-5h4l-7-8-7 8z", trash: "M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z", again: "M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z",
    tv: "M3 5h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7l1 2h2v1H8v-1h2l1-2H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z", check: "M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z", plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z", download: "M5 20h14v-2H5zM19 9h-4V3H9v6H5l7 7z", list: "M3 13h2v-2H3zm0 4h2v-2H3zm0-8h2V7H3zm4 4h14v-2H7zm0 4h14v-2H7zM7 7v2h14V7z", info: "M11 7h2v2h-2zm0 4h2v6h-2zm1-9a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", bell: "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.1-1.6-5.6-4.5-6.3V4a1.5 1.5 0 0 0-3 0v.7C7.6 5.4 6 7.9 6 11v5l-2 2v1h16v-1l-2-2z", chevL: "M15.4 7.4 14 6l-6 6 6 6 1.4-1.4L10.8 12z", search: "M15.5 14h-.8l-.3-.3A6.5 6.5 0 1 0 14 15.5l.3.3v.8l5 5 1.5-1.5-5-5zm-6 0A4.5 4.5 0 1 1 14 9.5 4.5 4.5 0 0 1 9.5 14z"
  };
  const svg = n => { const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "i"); p.setAttribute("d", ICON[n] || ""); s.append(p); return s; };
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const size = b => { b = Number(b) || 0; if (!b) return ""; const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (b >= 1024 && i < 4) { b /= 1024; i++; } return b.toFixed(b >= 100 || i < 2 ? 0 : 1) + " " + u[i]; };
  const norm = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
  const tmdb = (path, w = "w342") => path ? `https://image.tmdb.org/t/p/${w}${path}` : "";
  const clock = d => new Date(d).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  function haptic(ms = 8) { try { if (navigator.vibrate) { navigator.vibrate(ms); return; } } catch {} try { const l = document.createElement("label"), i = document.createElement("input"); i.type = "checkbox"; i.setAttribute("switch", ""); l.style.cssText = "position:fixed;left:-99px;top:-99px;opacity:0"; l.setAttribute("aria-hidden", "true"); l.append(i); document.body.append(l); l.click(); l.remove(); } catch {} }
  let toastT; function say(text, tone) { let t = $("auToast"); if (!t) { t = el("div", "au-toast"); t.id = "auToast"; t.setAttribute("role", "status"); document.body.append(t); } t.textContent = text; t.style.borderColor = tone === "error" ? "rgba(255,93,115,.6)" : ""; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200); }
  function sayAct(text, label, fn) { let t = $("auToast"); if (!t) { t = el("div", "au-toast"); t.id = "auToast"; t.setAttribute("role", "status"); document.body.append(t); } t.replaceChildren(document.createTextNode(text + " "));
    const b = el("button", "act", label); b.type = "button"; b.onclick = () => { t.classList.remove("on"); fn(); }; t.append(b); t.classList.add("on", "has-act"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on", "has-act"), 7000); }
  const JSONS = (k, d) => { try { return JSON.parse(store.get(k, "") || "") ?? d; } catch { return d; } };

  const S = { services: [], library: [], downloads: null, autopilot: null, calendar: [], forYou: [], cont: [], trending: [], recent: [], view: "discover", err: "", lib: JSONS("mn_lib", { f: "all", sort: "added" }), dismissed: JSONS("mn_dismiss", {}) };
  const svc = key => S.services.find(s => s.key === key);
  const inLibrary = item => S.library.find(l => l.mediaType === item.mediaType && ((item.tmdbId && l.tmdbId === Number(item.tmdbId)) || (item.mediaType === "tv" && item.tvdbId && l.tvdbId === Number(item.tvdbId)))) || null;
  const playRef = d => d.mediaType === "tv" ? (d.tvdbId ? "tvdb:" + d.tvdbId : d.tmdbId ? "tmdb:" + d.tmdbId : d.title) : (d.tmdbId ? "tmdb:" + d.tmdbId : d.title);
  const canPlay = l => l.mediaType === "tv" ? l.episodeFileCount > 0 : (l.hasFile || l.sizeOnDisk > 0);

  // ---------- colour from the poster: its dominant hue tints the page while its sheet is open ----------
  const hueCache = new Map(), hashHue = t => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  function posterHue(url, title) {
    return new Promise(res => {
      if (!url) return res(hashHue(title)); if (hueCache.has(url)) return res(hueCache.get(url));
      const im = new Image(); im.crossOrigin = "anonymous";
      im.onload = () => { let hue = hashHue(title); try {
        const W = 24, H = 36, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data; let x = 0, y = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), v = mx, sat = mx ? (mx - mn) / mx : 0; if (sat < .25 || v < .2) continue;
          const dl = mx - mn, h = (mx === r ? ((gg - b) / dl) % 6 : mx === gg ? (b - r) / dl + 2 : (r - gg) / dl + 4) * 60, wt = sat * sat * v; x += Math.cos(h * Math.PI / 180) * wt; y += Math.sin(h * Math.PI / 180) * wt; w += wt; }
        if (w > 1.5) hue = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; } catch {} hueCache.set(url, hue); res(hue); };
      im.onerror = () => res(hashHue(title)); im.src = url;
    });
  }
  function tint(url, title) {
    posterHue(url, title).then(h => { if (!sheet) return; for (const n of [document.body, sheet]) { n.style.setProperty("--h1", h); n.style.setProperty("--h2", (h + 40) % 360); n.style.setProperty("--h3", (h + 300) % 360); } });
  }

  // ---------- pictures: load when near the screen, then fade in ----------
  const io = "IntersectionObserver" in window ? new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); fill(e.target); } }, { rootMargin: "500px" }) : null;
  function fill(node) { const u = node.dataset.src; if (!u) return; const im = new Image(); im.onload = () => { node.style.backgroundImage = `url("${u.replace(/["\\\n]/g, "")}")`; node.classList.add("in"); }; im.src = u; }
  const lazy = (node, url) => { if (!url) return; node.dataset.src = url; io ? io.observe(node) : fill(node); };
  function art(node, urls) {   // a banner: the first picture that exists, full size
    let i = 0; node.classList.remove("ready"); const key = urls.join("|"); node.dataset.key = key;
    (function next() { if (i >= urls.length) return; const u = urls[i++], im = new Image(); im.onload = () => { if (node.dataset.key !== key) return; node.style.backgroundImage = `url("${u.replace(/["\\\n]/g, "")}")`; requestAnimationFrame(() => node.classList.add("ready")); }; im.onerror = next; im.src = u; })();
  }

  // ---------- play on a TV ----------
  async function playOn(what, key) {
    haptic();
    if (key === "mc") {   // the Streamer tile in the Minecraft screens
      const j = await api("/api/jarvis/streamer/play", { method: "POST", body: { text: what } });
      say(j.data?.text || (j.ok ? "Playing on the Minecraft screen." : "Couldn't reach the Minecraft screen."), j.ok ? "" : "error"); return;
    }
    const r = await api("/api/tv/cmd", { method: "POST", body: { text: "play " + what + (TV_SUFFIX[key] || "") } });
    say(r.ok ? (r.data.text || "Playing on " + TVS[key] + ".") : (r.data?.error || "The TV didn't answer."), r.ok ? "" : "error");
  }
  let menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; removeEventListener("pointerdown", menuAway, true); removeEventListener("keydown", menuKeys, true); } }
  const menuAway = e => { if (menu && !menu.contains(e.target)) closeMenu(); }, menuKeys = e => { if (e.key === "Escape") { e.preventDefault(); closeMenu(); } };
  function tvMenu(anchor, title, pick) {
    closeMenu(); menu = el("div", "mn-menu"); menu.setAttribute("role", "menu"); menu.append(el("h4", null, title));
    for (const [k, n] of Object.entries(TVS)) { const b = el("button"); b.type = "button"; b.setAttribute("role", "menuitem"); b.append(svg("tv"), document.createTextNode(n)); b.onclick = () => { closeMenu(); pick(k); }; menu.append(b); }
    { const b = el("button"); b.type = "button"; b.setAttribute("role", "menuitem"); b.append(svg("tv"), document.createTextNode("Minecraft screen")); b.onclick = () => { closeMenu(); pick("mc"); }; menu.append(b); }
    document.body.append(menu);
    const r = anchor.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    menu.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2)) + "px"; menu.style.top = Math.max(10, r.top - h - 10 < 10 ? r.bottom + 10 : r.top - h - 10) + "px";
    addEventListener("pointerdown", menuAway, true); addEventListener("keydown", menuKeys, true); menu.querySelector("button").focus();
  }

  // ---------- a poster ----------
  function poster({ img, title, sub, badge, badgeCls, progress, open, play }) {
    const w = el("div", "mn-poster"), main = el("button", "open"); main.type = "button"; main.style.cssText = "all:unset;display:block;cursor:pointer;width:100%;box-sizing:border-box";
    const a = el("div", "art"), im = el("i", "img"); a.append(im); if (!img) a.append(el("div", "ph", title)); else lazy(im, img);
    if (badge) a.append(el("span", "bd " + (badgeCls || ""), badge));
    if (progress != null) { const p = el("div", "pr"), i = el("i"); i.style.width = Math.max(2, Math.min(100, progress)) + "%"; p.append(i); a.append(p); }
    main.append(a, el("div", "t", title), el("div", "s", sub || "")); main.setAttribute("aria-label", title + (sub ? ", " + sub : ""));
    main.onclick = () => open(w); w.append(main);
    if (play) { const q = el("button", "qp"); q.type = "button"; q.setAttribute("aria-label", "Play " + title + " on a TV"); q.append(svg("play")); q.onclick = e => { e.stopPropagation(); haptic(5); tvMenu(q, "Play on", k => play(k)); }; w.append(q); }
    w.addEventListener("pointermove", e => { const r = a.getBoundingClientRect(); a.style.setProperty("--mx", e.clientX - r.left + "px"); a.style.setProperty("--my", e.clientY - r.top + "px"); }, { passive: true });
    return w;
  }
  const libPoster = (l, extra = {}) => {
    const tv = l.mediaType === "tv", miss = tv ? Math.max(0, (l.episodeCount || 0) - (l.episodeFileCount || 0)) : (l.hasFile || l.sizeOnDisk) ? 0 : 1;
    return poster({ img: l.posterUrl, title: l.title, sub: tv ? `${l.episodeFileCount || 0} of ${l.episodeCount || 0} episodes` : [l.year, l.sizeOnDisk ? size(l.sizeOnDisk) : "Not downloaded"].filter(Boolean).join(" · "),
      badge: extra.badge || (miss && l.monitored ? (tv ? miss + " missing" : "Missing") : null), badgeCls: extra.badgeCls || "warn", progress: tv && l.episodeCount && l.episodeFileCount < l.episodeCount ? 100 * l.episodeFileCount / l.episodeCount : null,
      open: w => openTitle(l, w), play: canPlay(l) ? k => playOn(playRef(l), k) : null });
  };
  const rail = list => { const r = el("div", "mn-rail"); list.forEach(x => r.append(x)); return r; };
  const section = (title, aside, ...kids) => { const s = el("section", "mn-sec"), h = el("h2", null, title); if (aside) h.append(el("small", null, aside)); s.append(h, ...kids); return s; };
  const note = (t, d) => { const n = el("div", "mn-note"); n.append(el("b", null, t), document.createTextNode(d)); return n; };
  const skelRow = n => { const r = el("div", "mn-rail"); for (let i = 0; i < n; i++) { const s = el("div", "mn-skel"); s.style.flex = "0 0 clamp(138px, 13vw, 200px)"; r.append(s); } return r; };

  // ---------- layout: one poster size everywhere, so every row fills the page ----------
  function layout() {
    const w = ($("mnView") && $("mnView").clientWidth) || innerWidth, phone = w < 640, n = phone ? 3 : Math.max(3, Math.min(10, Math.floor((w + 16) / (172 + 16))));
    S.cols = n; S.phone = phone; const st = document.querySelector(".mn-wrap").style; st.setProperty("--mn-n", n); st.setProperty("--mn-rn", phone ? 2.6 : n); return n;
  }
  let lastN = 0, rz = 0; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { const o = lastN; layout(); if (o && S.cols !== o && !sheet && !find) render(); lastN = S.cols; }, 180); });

  // ---------- loading ----------
  async function loadBasics() {
    const [cfg, lib] = await Promise.all([api("/api/media/config"), api("/api/media/library")]);
    S.err = cfg.ok ? "" : (cfg.data?.error || "Couldn't reach Sonarr and Radarr.");
    if (cfg.ok) S.services = cfg.data.services || []; if (lib.ok) S.library = lib.data.items || [];
  }
  // A finished download must never slide back: once an item has shown 100% or "Importing", later readings that dip (a downloader
  // re-checking or unpacking, Sonarr briefly reporting sizes again) don't pull it back to a lower percentage or to "Downloading".
  const memo = new Map();
  function steady(list) {
    const now = Date.now();
    for (const i of list) {
      const key = String(i.downloadId || i.torrentHash || i.nzoId || i.id || i.name).toLowerCase(), m = memo.get(key) || { peak: 0, imp: false };
      if (i.lifecycle === "importing" || i.lifecycle === "blocked" || i.lifecycle === "imported") m.imp = true;
      else if (m.imp && i.lifecycle === "downloading" && !/paused|queued/i.test(i.status || "")) { i.lifecycle = "importing"; i.status = "Importing"; i.progress = 100; i.etaSeconds = null; }
      if (i.lifecycle === "downloading" || i.lifecycle === "importing") { m.peak = Math.max(m.peak, Number(i.progress) || 0); if (m.peak > (Number(i.progress) || 0) && !/paused|queued/i.test(i.status || "")) i.progress = m.peak; }
      m.at = now; memo.set(key, m);
    }
    for (const [k, m] of memo) if (now - m.at > 15 * 60e3) memo.delete(k);
    return list;
  }
  async function loadDownloads() { const r = await api("/api/downloads"); if (r.ok) { if (Array.isArray(r.data?.items)) steady(r.data.items); S.downloads = r.data; } else if (!S.downloads) S.downloads = { items: [], error: r.data?.error || "Couldn't load the queue." }; badges(); }
  async function loadAutopilot() { const r = await api("/api/autopilot"); if (r.ok) S.autopilot = r.data; badges(); }
  async function loadCalendar() { const r = await api("/api/media/calendar?days=21"); if (r.ok) S.calendar = r.data.items || []; }
  async function loadDiscover() {
    const [fy, rc, a, b, t] = await Promise.all([api("/api/tv/api/foryou"), api("/api/media/recent"), api("/api/tv/api/library?kind=continue"), api("/api/tv/api/library?kind=nextup"), api("/api/tv/api/discover")]);
    S.forYou = fy.ok && Array.isArray(fy.data) ? fy.data : []; S.recent = rc.ok ? rc.data.items || [] : [];
    S.cont = [...(a.ok && Array.isArray(a.data) ? a.data : []), ...(b.ok && Array.isArray(b.data) ? b.data : [])]; S.trending = t.ok && Array.isArray(t.data) ? t.data : [];
  }
  // failed entries from Sonarr/Radarr's history aren't downloader jobs, so there's nothing to delete: the bin just hides them
  const hiddenEv = JSONS("mn_hidefail", {});
  const isEvent = i => String(i?.id || "").startsWith("arr-");
  function clearEvent(i, then) { hiddenEv[i.id] = Date.now(); store.set("mn_hidefail", JSON.stringify(hiddenEv)); sayAct("Cleared from the list.", "Undo", () => { delete hiddenEv[i.id]; store.set("mn_hidefail", JSON.stringify(hiddenEv)); render(); }); if (then) then(); }
  const items = () => (S.downloads?.items || []).filter(i => !(isEvent(i) && hiddenEv[i.id]));
  const blocked = () => items().filter(i => i.lifecycle === "failed" || i.lifecycle === "blocked");
  const needs = () => {
    const out = [], seen = new Set();
    for (const n of S.autopilot?.lastRun?.needsYou || []) { const k = "n" + (n.serviceKey || "") + (n.queueId || n.title); seen.add(norm(n.title)); out.push({ key: k, kind: "ap", title: n.title || "Needs a look", why: n.reason || "", sub: n.detail ? (n.service ? n.service + " says: " : "") + n.detail : "", n }); }
    for (const d of blocked()) { if (seen.has(norm(d.label || d.name))) continue; out.push({ key: "d" + (d.id || d.name), kind: "dl", title: d.label || String(d.name || "Download").replace(/[._]+/g, " "), why: d.reason || d.eventDetail || (d.lifecycle === "failed" ? "The download failed." : "Import is blocked."), sub: "", d }); }
    return out.filter(x => !(S.dismissed[x.key] > Date.now()));
  };
  const TOD = h => h < 5 || h >= 21 ? [255, 215, 300] : h < 9 ? [18, 335, 210] : h < 17 ? [205, 168, 262] : [285, 322, 28];
  function mood() {
    const live = items().filter(i => i.lifecycle === "downloading" || i.lifecycle === "importing").length, bad = needs().length;
    const [a, b, c] = TOD(new Date().getHours()), st = document.body.style, kind = bad ? "alert" : live ? "downloading" : "calm";
    st.setProperty("--h1", a); st.setProperty("--h2", kind === "downloading" ? 192 : b); st.setProperty("--h3", kind === "alert" ? 352 : c); document.body.dataset.mood = kind;
  }
  function badges() {
    const dl = items().filter(i => i.lifecycle === "downloading" || i.lifecycle === "importing").length, nd = needs().length;
    $("mnDlN").hidden = !dl; $("mnDlN").textContent = dl; $("mnNeedN").hidden = !nd; $("mnNeedN").textContent = nd; mood();
  }

  // ---------- Discover ----------
  const newEpisodes = () => {
    const now = Date.now(), list = [];
    for (const c of S.calendar) {
      if (c.mediaType !== "tv" || c.serviceKey === "sonarr-mum" || !c.code) continue;
      const t = Date.parse(c.date); if (!t) continue; const aired = t <= now;
      if (aired && now - t > 7 * 86400000) continue; if (!aired && t - now > 3 * 86400000) continue;
      list.push({ ...c, aired, t });
    }
    return list.sort((a, b) => (b.hasFile - a.hasFile) || (a.aired === b.aired ? (a.aired ? b.t - a.t : a.t - b.t) : a.aired ? -1 : 1)).slice(0, 18);
  };
  const dayName = t => { const d = new Date(t), n = new Date(); return d.toDateString() === n.toDateString() ? "Today" : d.toDateString() === new Date(n.getTime() + 86400000).toDateString() ? "Tomorrow" : d.toLocaleDateString([], { weekday: "long" }); };
  function picks() {
    return S.forYou.map(f => ({ mediaType: f.type, tmdbId: Number(f.tmdb), title: f.title, year: Number(f.year) || null, overview: f.overview, posterUrl: tmdb(f.poster), backdropUrl: tmdb(f.backdrop, "w1280"), rating: Number(f.rating) || 0, because: f.because || [], genres: f.genres || [], fromForYou: true })).filter(p => !inLibrary(p) && p.posterUrl);
  }
  async function resume(c, key) { const m = /S(\d+) · E(\d+)/.exec(c.sub || ""); await playOn(c.name + (m ? ` season ${m[1]} episode ${m[2]}` : ""), key); }
  function drawDiscover(v) {
    const cont = []; const seen = new Set(); for (const c of S.cont) if (!seen.has(c.name)) { seen.add(c.name); cont.push(c); }
    const pk = picks(), hero = el("section", "mn-hero rise"), a = el("div", "art"), body = el("div");
    hero.append(a, body);
    if (cont[0]) {
      const c = cont[0]; art(a, [`/api/tv/img/${encodeURIComponent(c.backdrop || c.poster)}?type=Backdrop&h=1080`, `/api/tv/img/${encodeURIComponent(c.poster)}?type=Primary&h=900`]);
      body.append(el("div", "k", "Continue watching"), el("h2", null, c.name), el("p", null, c.sub || ""));
      if (c.progress > 0) { const t = el("div", "track"), i = el("i"); i.style.width = Math.min(100, c.progress) + "%"; t.append(i); body.append(t); }
      const acts = el("div", "mn-acts"); const go = el("button", "au-btn pri"); go.type = "button"; go.append(svg("play"), document.createTextNode("Resume on…")); go.onclick = () => tvMenu(go, "Resume on", k => resume(c, k)); acts.append(go); body.append(acts);
    } else if (pk.find(p => p.backdropUrl)) {
      const p = pk.find(x => x.backdropUrl); art(a, [p.backdropUrl]);
      body.append(el("div", "k", "Picked for you"), el("h2", null, p.title), el("p", null, p.because?.length ? "Because you watched " + p.because.slice(0, 2).join(" and ") : (p.overview || "").slice(0, 160)));
      const acts = el("div", "mn-acts"), go = el("button", "au-btn pri"); go.type = "button"; go.append(svg("plus"), document.createTextNode("See it")); go.onclick = () => openTitle(p, hero); acts.append(go); body.append(acts);
    } else { body.append(el("div", "k", "Media"), el("h2", null, "Find something to watch"), el("p", null, "Search above, or add things from your library.")); }
    v.append(hero);
    if (cont.length) v.append(section("Continue watching", "tap to pick a TV", rail(cont.slice(0, 20).map(c => poster({ img: `/api/tv/img/${encodeURIComponent(c.poster)}?h=420`, title: c.name, sub: c.sub, progress: c.progress > 0 ? c.progress : null,
      open: w => tvMenu(w.querySelector(".open"), "Resume on", k => resume(c, k)), play: k => resume(c, k) })))));
    const fresh = newEpisodes();
    if (fresh.length) v.append(section("New episodes", plural(fresh.length, "episode"), rail(fresh.map(c => poster({ img: c.posterUrl, title: c.title, sub: [c.code, c.aired ? (c.hasFile ? "ready to watch" : "not downloaded yet") : dayName(c.t).toLowerCase()].join(" · "), badge: c.hasFile ? "New" : c.aired ? "Aired" : "Soon", badgeCls: c.hasFile ? "new" : "",
      open: w => { const l = S.library.find(x => x.serviceKey === c.serviceKey && x.id === c.id); l ? openTitle(l, w) : say("That show isn't in your library yet."); }, play: c.hasFile ? k => playOn(c.title + " season " + (/S(\d+)/.exec(c.code) || [])[1] + " episode " + (/E(\d+)/.exec(c.code) || [])[1], k) : null })))));
    const landed = [], seenL = new Set(); for (const r of S.recent) { const k = r.serviceKey + r.title; if (!seenL.has(k)) { seenL.add(k); landed.push(r); } }
    if (landed.length) v.append(section("Just landed", plural(landed.length, "title"), rail(landed.slice(0, 24).map(r => { const mine = S.library.find(l => l.serviceKey === r.serviceKey && l.title === r.title);
      return poster({ img: r.posterUrl || mine?.posterUrl, title: r.title, sub: r.episodeLabel || "", badge: "New", badgeCls: "new", open: w => mine ? openTitle(mine, w) : say("Open it from the Library."), play: mine && canPlay(mine) ? k => playOn(playRef(mine), k) : null }); }))));
    // picks: a row per "because you watched", every row exactly as many posters as fit across the page (topped up from the rest), then everything else as a wall
    if (pk.length) {
      const bar = el("div", "mn-bar"); bar.append(el("span", null, "Open a pick to hide it or mark it watched."), el("span", "sp"));
      const marks = el("button", "au-btn", "Hidden & watched"); marks.type = "button"; marks.onclick = () => window.MN.tools?.openMarks();
      const shuffle = el("button", "au-btn", "Refresh picks"); shuffle.type = "button"; shuffle.onclick = async () => { shuffle.disabled = true; shuffle.textContent = "Finding new picks…"; const r = await api("/api/tv/api/foryou?shuffle=1"); if (r.ok && Array.isArray(r.data)) { S.forYou = r.data; render(); scrollTo({ top: 0, behavior: "smooth" }); } else { say("Couldn't refresh your picks.", "error"); shuffle.disabled = false; shuffle.textContent = "Refresh picks"; } };
      bar.append(marks, shuffle); v.append(bar);
    }
    const n = S.phone ? 10 : S.cols, groups = new Map(), used = new Set(), key = p => p.mediaType + p.tmdbId;
    for (const p of pk) { const k = p.because[0] || ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
    const seeds = [...groups].filter(([k, l]) => k && l.length >= 3).sort((x, y) => y[1].length - x[1].length);
    for (const [seed, list] of seeds) {
      if (used.size >= 5 * n) break;
      const row = list.filter(p => !used.has(key(p))).slice(0, n); if (row.length < 3) continue;
      for (const p of pk) { if (row.length >= n) break; if (!used.has(key(p)) && !row.includes(p)) row.push(p); }   // top up so every row has the same number
      row.forEach(p => used.add(key(p)));
      v.append(section("Because you watched " + seed, plural(row.length, "pick"), rail(row.map(p => pickPoster(p, seed)))));
    }
    const rest = pk.filter(p => !used.has(key(p)));
    if (rest.length) {
      const wall = el("div", "mn-wall"), PAGE = n * 3; let k = 0; const sec = section("More picks for you", plural(rest.length, "pick"), wall);
      const more = () => { rest.slice(k, k + PAGE).forEach(p => wall.append(pickPoster(p))); k += PAGE; if (k >= rest.length) mb.remove(); };
      const mb = el("div", "mn-more"), btn = el("button", "au-btn", "Show more picks"); btn.type = "button"; btn.onclick = more; mb.append(btn); sec.append(mb); more(); v.append(sec);
    }
    const have = new Set(pk.map(p => p.mediaType + p.tmdbId)), hot = S.trending.map(t => ({ mediaType: t.type, tmdbId: Number(t.tmdb), title: t.title, year: Number(t.year) || null, overview: t.overview, posterUrl: tmdb(t.poster), backdropUrl: "", rating: Number(t.rating) || 0, because: [], genres: [] })).filter(p => p.posterUrl && !have.has(p.mediaType + p.tmdbId) && !inLibrary(p)).slice(0, 16);
    if (hot.length) v.append(section("Trending now", "what everyone's watching", rail(hot.slice(0, S.phone ? 16 : S.cols).map(p => pickPoster(p)))));
    if (!cont.length && !fresh.length && !landed.length && !pk.length && !hot.length) v.append(note("Nothing here yet", "Watch a few things and check back, or search for something to request."));
  }
  const pickPoster = (p, seed) => poster({ img: p.posterUrl, title: p.title, sub: seed && p.because[0] && p.because[0] !== seed ? "Like " + p.because[0] : [p.year, p.mediaType === "tv" ? "Series" : "Film"].filter(Boolean).join(" · "), badge: p.rating ? "★ " + p.rating.toFixed(1) : null, open: w => openTitle(p, w) });

  // ---------- Library: the poster wall ----------
  const FILTERS = [["all", "All"], ["movie", "Films"], ["tv", "Shows"], ["unwatched", "Not watched yet"], ["half", "Half-watched"], ["4k", "4K"], ["short", "Under 45 min"], ["mum", "Mum's"], ["kids", "Kids"], ["missing", "Missing episodes"], ["empty", "Not downloaded"], ["week", "New this week"]];
  // what Daniel has watched, from Jellyfin through tvbot (loaded the first time a watch filter is used)
  async function loadWatch() {
    if (S.watch || S.watchBusy) return; S.watchBusy = true; const r = await api("/api/tv/api/watchdata"); S.watchBusy = false; const m = new Map();
    if (r.ok) for (const e of r.data.items || []) { const me = (e.viewers || []).find(v => /^daniel$/i.test(v.user)); if (!me) continue; if (e.tvdb) m.set("tv:" + e.tvdb, me); if (e.tmdb) m.set((e.type === "series" ? "tv:" : "movie:") + "t" + e.tmdb, me); }
    S.watch = m; S.watchOk = r.ok; if (S.view === "library" && !sheet && !find) render();
  }
  const watchOf = l => S.watch && (l.mediaType === "tv" ? (S.watch.get("tv:" + l.tvdbId) || S.watch.get("tv:t" + l.tmdbId)) : S.watch.get("movie:t" + l.tmdbId));
  const isUHD = l => /2160|4k|ultra/i.test(svc(l.serviceKey)?.qualityProfiles?.find(q => q.id === l.qualityProfileId)?.name || "");
  const matches = (l, f) => f === "all" || (f === "unwatched" && canPlay(l) && !watchOf(l)?.started) || (f === "half" && Boolean(watchOf(l)?.started) && !watchOf(l).played) || (f === "4k" && isUHD(l)) || (f === "short" && l.runtime > 0 && l.runtime < 45) || (f === "movie" && l.mediaType === "movie") || (f === "tv" && l.mediaType === "tv") || (f === "mum" && /mum/.test(l.serviceKey)) || (f === "kids" && /extra/.test(l.serviceKey))
    || (f === "missing" && l.mediaType === "tv" && l.monitored && (l.episodeCount || 0) > (l.episodeFileCount || 0)) || (f === "empty" && !canPlay(l)) || (f === "week" && Date.now() - Date.parse(l.added || 0) < 7 * 86400000);
  function drawLibrary(v) {
    if (/^(unwatched|half)$/.test(S.lib.f) && !S.watch) loadWatch();
    const bar = el("div", "mn-chips");
    for (const [k, t] of FILTERS) { const c = el("button", "mn-chip" + (S.lib.f === k ? " on" : ""), t); c.type = "button"; c.onclick = () => { S.lib.f = k; store.set("mn_lib", JSON.stringify(S.lib)); render(); }; bar.append(c); }
    const genreCount = new Map(); for (const l of S.library) for (const g of l.genres || []) genreCount.set(g, (genreCount.get(g) || 0) + 1);
    const gs = [...genreCount].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 14);
    if (gs.length) { const gsel = el("select", "mn-sort"); gsel.setAttribute("aria-label", "Genre"); gsel.style.marginLeft = "0"; for (const [g] of [["", 0], ...gs]) { const o = el("option", null, g || "Any genre"); o.value = g; gsel.append(o); } gsel.value = S.lib.genre || ""; gsel.onchange = () => { S.lib.genre = gsel.value; store.set("mn_lib", JSON.stringify(S.lib)); render(); }; bar.append(gsel); }
    const sort = el("select", "mn-sort"); sort.setAttribute("aria-label", "Sort"); for (const [k, t] of [["added", "Recently added"], ["az", "A to Z"], ["year", "Year, newest"], ["size", "Biggest first"]]) { const o = el("option", null, t); o.value = k; sort.append(o); }
    sort.value = S.lib.sort; sort.onchange = () => { S.lib.sort = sort.value; store.set("mn_lib", JSON.stringify(S.lib)); render(); }; bar.append(sort); v.append(bar);
    const list = S.library.filter(l => matches(l, S.lib.f) && (!S.lib.genre || (l.genres || []).includes(S.lib.genre))).sort((a, b) => S.lib.sort === "az" ? a.title.localeCompare(b.title) : S.lib.sort === "year" ? (b.year || 0) - (a.year || 0) : S.lib.sort === "size" ? (b.sizeOnDisk || 0) - (a.sizeOnDisk || 0) : Date.parse(b.added || 0) - Date.parse(a.added || 0));
    v.append(el("p", "mn-empty", plural(list.length, "title") + (S.lib.f === "all" && !S.lib.genre ? "" : " in this view") + (/^(unwatched|half)$/.test(S.lib.f) && !S.watch ? " · reading your watch history…" : S.watchOk === false && /^(unwatched|half)$/.test(S.lib.f) ? " · couldn't read your watch history" : "")));
    if (!list.length) { v.append(note("Nothing here", S.library.length ? "Try another filter." : "Your library is empty or Sonarr and Radarr aren't answering.")); return; }
    const wall = el("div", "mn-wall"), PAGE = S.cols * 8; let shown = 0; v.append(wall);
    const more = () => { list.slice(shown, shown + PAGE).forEach(l => wall.append(libPoster(l))); shown += PAGE; if (shown >= list.length) sentinel.remove(); };
    const sentinel = el("div", "mn-more"), btn = el("button", "au-btn", "Show more"); btn.type = "button"; btn.onclick = more; sentinel.append(btn);
    v.append(sentinel); more();
    if (io && shown < list.length) { const so = new IntersectionObserver(es => { if (es[0].isIntersecting && sentinel.isConnected) more(); else if (!sentinel.isConnected) so.disconnect(); }, { rootMargin: "800px" }); so.observe(sentinel); }
  }

  // ---------- Coming up ----------
  function drawUpcoming(v) {
    const days = [], now = new Date(); for (let i = 0; i < 14; i++) days.push(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
    const strip = el("div", "mn-days");
    for (const d of days) {
      const eps = S.calendar.filter(c => { const t = new Date(c.date); return t.toDateString() === d.toDateString(); }).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
      const col = el("div", "mn-day" + (d.toDateString() === now.toDateString() ? " today" : "")), h = el("h3"); h.append(document.createTextNode(d.toDateString() === now.toDateString() ? "Tonight" : d.toLocaleDateString([], { weekday: "long" })), el("small", null, d.toLocaleDateString([], { day: "numeric", month: "short" })));
      col.append(h);
      if (!eps.length) col.append(el("div", "mn-empty", "Nothing airs"));
      for (const c of eps.slice(0, 8)) {
        const b = el("button", "mn-ep"); b.type = "button"; const im = el("div", "im"); if (c.posterUrl) im.style.backgroundImage = `url("${String(c.posterUrl).replace(/["\\\n]/g, "")}")`;
        const t = el("div"); t.append(el("b", null, c.title), el("small", c.hasFile ? "ok" : null, [c.code, c.hasFile ? "ready to watch" : clock(c.date)].filter(Boolean).join(" · "))); b.append(im, t);
        b.onclick = () => { const l = S.library.find(x => x.serviceKey === c.serviceKey && x.id === c.id); l ? openTitle(l, b) : say("Not in your library."); }; col.append(b);
      }
      if (eps.length > 8) col.append(el("div", "mn-empty", "and " + (eps.length - 8) + " more"));
      strip.append(col);
    }
    v.append(section("The next two weeks", S.calendar.length ? plural(S.calendar.length, "release") : "", strip));
  }

  // ---------- Downloads: the river ----------
  async function dlAct(i, action) {
    const r = await api("/api/downloads", { method: "POST", body: { action, source: i.source, id: i.id, name: i.name, torrentHash: i.torrentHash, nzoId: i.nzoId } });
    say(r.ok ? ({ top: "Moved to the front.", pause: "Paused.", resume: "Resumed.", remove: "Removed.", replace: "Looking for a different release." }[action] || "Done.") : (r.data?.error || "That didn't work."), r.ok ? "" : "error"); await loadDownloads(); if (S.view === "downloads" || S.view === "needs") render();
  }
  const ib = (icon, label, fn) => { const b = el("button", "mn-ib"); b.type = "button"; b.title = label; b.setAttribute("aria-label", label); b.append(svg(icon)); b.onclick = e => { e.stopPropagation(); haptic(5); fn(); }; return b; };
  async function bulk(action) {
    const list = items().filter(i => /sab|qbit|torrent/i.test(i.source || "") && i.lifecycle === "downloading" && (action === "pause" ? !/paused/i.test(i.status || "") : /paused/i.test(i.status || ""))); if (!list.length) { say(action === "pause" ? "Nothing to pause." : "Nothing is paused."); return; }
    haptic(10); let n = 0; for (const i of list) { const r = await api("/api/downloads", { method: "POST", body: { action, source: i.source, id: i.id, name: i.name, torrentHash: i.torrentHash, nzoId: i.nzoId } }); if (r.ok) n++; }
    say(`${action === "pause" ? "Paused" : "Resumed"} ${plural(n, "download")}.`); await loadDownloads(); render();
  }
  const sparkSvg = vals => { const NSS = "http://www.w3.org/2000/svg", w = 300, h = 56, sv = document.createElementNS(NSS, "svg"); sv.setAttribute("viewBox", `0 0 ${w} ${h}`); sv.setAttribute("preserveAspectRatio", "none"); sv.setAttribute("class", "mn-spark"); if (vals.length < 2) return sv;
    const top = Math.max(2, ...vals), x = i => i / (vals.length - 1) * w, y = v => h - 3 - v / top * (h - 8); let d = `M0 ${y(vals[0])}`; for (let i = 1; i < vals.length; i++) d += ` L${x(i)} ${y(vals[i])}`;
    const a = document.createElementNS(NSS, "path"), l = document.createElementNS(NSS, "path"); a.setAttribute("d", d + ` L${w} ${h} L0 ${h} Z`); a.setAttribute("fill", "hsl(var(--h2) 95% 60% / .25)"); l.setAttribute("d", d); l.setAttribute("fill", "none"); l.setAttribute("stroke", "hsl(var(--h2) 95% 66%)"); l.setAttribute("stroke-width", 2); l.setAttribute("vector-effect", "non-scaling-stroke"); sv.append(a, l); return sv; };
  const queueLeft = live => { const e = live.filter(i => i.lifecycle === "downloading" && !/paused/i.test(i.status || "") && i.etaSeconds > 0).map(i => i.etaSeconds); if (!e.length) return ""; const s = Math.max(...e); return s >= 3600 ? Math.floor(s / 3600) + "h " + Math.round(s % 3600 / 60) + "m" : Math.max(1, Math.round(s / 60)) + " min"; };
  function throttleCard() {
    const t = S.throttle; if (!t || t.unavailable) return null;
    const c = el("div", "mn-ap"), s = el("div", "s"); s.append(el("b", null, "Slow downloads while someone is streaming"), el("small", null, t.enabled ? (t.active ? `Limited to ${t.limitMbit} Mbit/s right now: someone is watching from outside` : `Nobody is streaming from outside, so downloads run at full speed. When they do, the limit is ${t.limitMbit} Mbit/s.`) : "Off. Downloads can use all your upload when friends are watching."));
    const sel = el("select", "mn-sort"); sel.setAttribute("aria-label", "Download limit while streaming"); sel.style.marginLeft = "0"; for (const m of [2, 4, 6, 8, 12, 20]) { const o = el("option", null, `Limit to ${m} Mbit/s`); o.value = m; sel.append(o); } sel.value = String(t.limitMbit);
    const sw = el("button", "mn-sw2" + (t.enabled ? " on" : "")); sw.type = "button"; sw.setAttribute("role", "switch"); sw.setAttribute("aria-checked", t.enabled); sw.setAttribute("aria-label", "Slow downloads while someone is streaming");
    const save = async patch => { const r = await api("/api/jarvis/throttle", { method: "POST", body: { ...t, ...patch } }); if (r.ok) { S.throttle = r.data; say(r.data.enabled ? "Downloads will slow down while someone streams." : "Download limit switched off."); } else say(r.data?.error || "Couldn't save that.", "error"); render(); };
    sw.onclick = () => save({ enabled: !t.enabled }); sel.onchange = () => save({ limitMbit: Number(sel.value) }); c.append(s, sel, sw); return c;
  }
  async function loadThrottle() { const r = await api("/api/jarvis/throttle"); S.throttle = r.ok ? r.data : { unavailable: true }; }
  async function loadSpeed() { const r = await api("/api/metrics/detail?what=net"); if (!r.ok) return; (S.speed = S.speed || []).push(r.data.downBps * 8 / 1e6); if (S.speed.length > 60) S.speed.shift(); }
  function drawDownloads(v) {
    if (!S.downloads) { v.append(note("Loading the queue…", "")); return; }
    if (S.throttle === undefined) { S.throttle = null; loadThrottle().then(() => { if (S.view === "downloads" && !sheet && !find) render(); }); }
    { const act = items().filter(i => i.lifecycle === "downloading"), paused = act.filter(i => /paused/i.test(i.status || "")).length, left = queueLeft(items()), mb = S.speed?.length ? S.speed[S.speed.length - 1] : null;
      const card = el("div", "mn-ap"), s = el("div", "s"); s.append(el("b", null, act.length ? `${plural(act.length - paused, "download")} running${paused ? `, ${paused} paused` : ""}` : "Nothing downloading"), el("small", null, [left && `All done in about ${left}`, mb != null && `${mb >= 10 ? mb.toFixed(0) : mb.toFixed(1)} Mbit/s coming in to the server`].filter(Boolean).join(" · ") || "The queue is empty."));
      card.append(s); if (S.speed && S.speed.length > 2) card.append(sparkSvg(S.speed));
      const pa = el("button", "au-btn", "Pause all"), ra = el("button", "au-btn", "Resume all"); pa.type = ra.type = "button"; pa.onclick = () => bulk("pause"); ra.onclick = () => bulk("resume"); card.append(pa, ra); v.append(card); }
    { const th = throttleCard(); if (th) v.append(th); }
    if (S.downloads.error) v.append(note("Couldn't read the queue", S.downloads.error));
    const all = items(), live = all.filter(i => i.lifecycle === "downloading" || i.lifecycle === "importing" || i.lifecycle === "waiting"), bad = blocked(), done = all.filter(i => i.lifecycle === "imported").slice(0, 5);
    const river = el("div", "mn-river");
    if (!live.length && !bad.length) river.append(note("Nothing downloading", "New things you request will flow in here."));
    for (const i of [...live, ...bad]) {
      const paused = /paused/i.test(i.status || ""), pct = Math.round(Number(i.progress) || 0), isBad = i.lifecycle === "failed" || i.lifecycle === "blocked";
      const row = el("div", "mn-dl" + (isBad ? " bad" : "")), info = el("div");
      info.append(el("div", "nm", i.label || String(i.name || "Download").replace(/[._]+/g, " ")));
      const eta = i.lifecycle === "downloading" && !paused && i.etaSeconds > 0 ? (i.etaSeconds >= 3600 ? Math.floor(i.etaSeconds / 3600) + "h " + Math.round(i.etaSeconds % 3600 / 60) + "m left" : Math.max(1, Math.round(i.etaSeconds / 60)) + " min left") : "";
      const st = el("div", "st"); for (const t of [isBad ? (i.lifecycle === "failed" ? "Failed" : "Import blocked") : paused ? "Paused" : i.lifecycle === "importing" ? "Importing" : i.lifecycle === "waiting" ? "Waiting to import" : pct + "%", eta, i.service, i.source].filter(Boolean)) st.append(el("span", null, t)); info.append(st);
      const acts = el("div", "acts");
      if (i.lifecycle === "downloading") { if (i.queuePos > 1 && !paused) acts.append(ib("top", "Move to the front", () => dlAct(i, "top"))); acts.append(ib(paused ? "play" : "pause", paused ? "Resume" : "Pause", () => dlAct(i, paused ? "resume" : "pause"))); }
      if (i.serviceKey && i.queueId && (i.lifecycle === "blocked" || (i.lifecycle === "importing" && /waiting/i.test(i.status || "")))) {   // stuck needing a hand import: one tap, or pick the files
        const go = el("button", "au-btn sm pri", "Import now"); go.type = "button"; go.onclick = async e => { e.stopPropagation(); go.disabled = true; go.textContent = "Importing…"; haptic(8); const ok = await fixQueue(i, "import"); if (ok) { await loadDownloads(); render(); } else { go.disabled = false; go.textContent = "Import now"; } };
        const pick = el("button", "au-btn sm", "Choose files"); pick.type = "button"; pick.onclick = e => { e.stopPropagation(); window.MN.tools?.openImport({ ...i, label: String(i.name || "").replace(/[._]+/g, " ") }); };
        acts.append(go, pick);
      }
      const inArr = i.serviceKey && i.queueId && !i.torrentHash && !i.nzoId;   // only Sonarr/Radarr know this one (the downloader no longer has a job for it)
      if (isBad) acts.append(ib("again", "Find another release", async () => { if (inArr) { if (await fixQueue(i, "research")) render(); } else dlAct(i, "replace"); }));
      acts.append(ib("trash", "Remove from the queue", async () => { if (isEvent(i)) { clearEvent(i, render); return; } if (!confirm("Remove this from the queue?")) return; if (inArr) { row.style.opacity = ".4"; if (await fixQueue(i, "remove")) render(); else row.style.opacity = ""; } else { await dlAct(i, "remove"); render(); } }));
      row.append(info, acts);
      const flow = el("div", "mn-flow" + (paused ? " pause" : i.lifecycle === "importing" ? " done" : "")), bar = el("i"); bar.style.width = (isBad ? 100 : Math.max(2, pct)) + "%"; if (isBad) bar.style.background = "var(--bad)", bar.style.animation = "none"; flow.append(bar); row.append(flow);
      const l = el("div", "mn-lib"); l.append(el("span", null, isBad ? "stuck" : "downloading"), el("b", null, isBad ? "needs you" : "→ your library")); row.append(l); river.append(row);
    }
    v.append(section("In the river", live.length ? plural(live.length, "download") : "", river));
    if (done.length) { const d = el("div", "mn-river"); for (const i of done) { const row = el("div", "mn-dl"), info = el("div"); info.append(el("div", "nm", i.label || String(i.name || "").replace(/[._]+/g, " ")), el("div", "st", "Imported" + (i.eventDate ? " " + new Date(i.eventDate).toLocaleDateString([], { day: "numeric", month: "short" }) : ""))); row.append(info); d.append(row); } v.append(section("Recently landed", "", d)); }
  }

  // ---------- Needs you: swipe inbox ----------
  function save() { store.set("mn_dismiss", JSON.stringify(S.dismissed)); }
  async function fixQueue(n, fix) { const r = await api("/api/autopilot", { method: "POST", body: { action: "fix", fix, serviceKey: n.serviceKey, queueId: n.queueId } }); say(r.ok ? (r.data.message || "Done.") : (r.data?.error || "That didn't work."), r.ok ? "" : "error"); if (r.ok && S.autopilot?.lastRun?.needsYou) S.autopilot.lastRun.needsYou = S.autopilot.lastRun.needsYou.filter(x => !(x.serviceKey === n.serviceKey && x.queueId === n.queueId)); await loadDownloads(); return r.ok; }
  const findAnother = async it => { const q = it.kind === "ap" ? it.n : it.d; if (it.kind === "dl" && isEvent(it.d)) { clearEvent(it.d, () => vanish(1)); return; } if (q && q.serviceKey && q.queueId && (it.kind === "ap" || !(q.torrentHash || q.nzoId))) return fixQueue(q, "research"); if (it.kind === "ap") { say("Open the full tools to fix this one."); return false; } await dlAct(it.d, "replace"); return true; };
  function inboxCard(it) {
    const wrap = el("div", "mn-sw"), hr = el("div", "hint r"), hl = el("div", "hint l"), card = el("div", "card");
    hr.append(el("span", null, "Find another release")); hl.append(el("span", null, "Not now"));
    card.append(el("b", null, it.title), el("div", "why", it.why)); if (it.sub) card.append(el("div", "sub", it.sub));
    const acts = el("div", "acts"); const f = el("button", "au-btn", "Find another"); f.type = "button"; f.onclick = async () => { f.disabled = true; if (await findAnother(it)) vanish(1); else f.disabled = false; };
    const rm = el("button", "au-btn", "Remove"); rm.type = "button"; rm.onclick = async () => { if (!confirm("Remove this download?")) return; const q = it.kind === "ap" ? it.n : it.d; if (q && q.serviceKey && q.queueId && !(q.torrentHash || q.nzoId)) { if (await fixQueue(q, "remove")) vanish(1); } else if (it.kind === "dl") { await dlAct(it.d, "remove"); vanish(1); } };
    const later = el("button", "au-btn", "Not now"); later.type = "button"; later.onclick = () => vanish(-1);
    const qn = it.kind === "ap" ? it.n : it.d, canFix = qn && qn.downloadId && qn.serviceKey && qn.queueId;   // both kinds of card know which queue entry they are
    const fixImport = canFix ? Object.assign(el("button", "au-btn", "Choose files"), { type: "button", onclick: () => window.MN.tools?.openImport({ ...qn, label: it.title }) }) : null;
    const importNow = canFix ? Object.assign(el("button", "au-btn pri", "Import now"), { type: "button", onclick: async function () { this.disabled = true; this.textContent = "Importing…"; haptic(8); if (await fixQueue(qn, "import")) vanish(1); else { this.disabled = false; this.textContent = "Import now"; } } }) : null;
    if (!importNow) f.classList.add("pri");
    acts.append(...(importNow ? [importNow] : []), f, ...(fixImport ? [fixImport] : []), rm, later); card.append(acts); wrap.append(hl, hr, card);
    function vanish(dir) { card.style.transform = `translateX(${dir * 140}%)`; wrap.classList.add("gone"); haptic(8); if (dir < 0) { S.dismissed[it.key] = Date.now() + 24 * 3600e3; save(); sayAct("Hidden for a day.", "Undo", () => { delete S.dismissed[it.key]; save(); render(); }); } setTimeout(() => { wrap.remove(); badges(); if (!needs().length) render(); }, 360); }
    let x0 = null, dx = 0;
    card.addEventListener("pointerdown", e => { if (e.target.closest("button,a")) return; x0 = e.clientX; dx = 0; card.classList.add("drag"); card.setPointerCapture(e.pointerId); });
    card.addEventListener("pointermove", e => { if (x0 == null) return; dx = e.clientX - x0; card.style.transform = `translateX(${dx}px)`; hr.style.opacity = dx > 0 ? Math.min(1, dx / 110) : 0; hl.style.opacity = dx < 0 ? Math.min(1, -dx / 110) : 0; });
    const end = async () => { if (x0 == null) return; card.classList.remove("drag"); const d = dx; x0 = null; dx = 0; if (d > 110) { card.style.transform = ""; if (await findAnother(it)) vanish(1); } else if (d < -110) vanish(-1); else { card.style.transform = ""; hr.style.opacity = hl.style.opacity = 0; } };
    card.addEventListener("pointerup", end); card.addEventListener("pointercancel", end); hr.style.opacity = hl.style.opacity = 0;
    return wrap;
  }
  async function runAutopilot() { const r = await api("/api/autopilot", { method: "POST", body: { action: "run" } }); say(r.ok ? "Checked." : (r.data?.error || "Couldn't run it."), r.ok ? "" : "error"); await Promise.all([loadAutopilot(), loadDownloads()]); render(); }
  function drawNeeds(v) {
    const ap = S.autopilot, run = ap?.lastRun, strip = el("div", "mn-ap"), s = el("div", "s");
    s.append(el("b", null, run ? `Autopilot checked ${clock(run.at)}` : "Autopilot"), el("small", null, run ? `fixed ${run.fixed || 0}, watching ${run.checked || 0} downloads${run.waiting ? `, ${run.waiting} episodes waiting` : ""}` : "No run yet."));
    const chk = el("button", "au-btn", "Check now"); chk.type = "button"; chk.onclick = () => { chk.disabled = true; chk.textContent = "Checking…"; runAutopilot(); };
    const more = el("button", "au-btn", "Autopilot settings"); more.type = "button"; more.onclick = () => setView("autopilot"); strip.append(s, chk, more); v.append(strip);
    const list = needs(), inbox = el("div", "mn-inbox");
    if (list.length >= 2) { const all = el("button", "au-btn", `Find another for all ${list.length}`); all.type = "button"; let t = 0;
      all.onclick = async () => { if (!t) { all.textContent = `Tap again: find another for all ${list.length}`; all.classList.add("pri"); t = setTimeout(() => { t = 0; all.textContent = `Find another for all ${list.length}`; all.classList.remove("pri"); }, 4000); return; } clearTimeout(t); all.disabled = true; let n = 0; for (const it of list) { all.textContent = `Working… ${n}/${list.length}`; if (await findAnother(it)) n++; } say(`Asked for another release for ${plural(n, "download")}.`); await Promise.all([loadDownloads(), loadAutopilot()]); render(); };
      strip.append(all); }
    if (!list.length) { const c = el("div", "mn-clear"); c.append(el("b", null, "Nothing needs you"), el("span", null, "Autopilot is keeping up. Swipe cards right to find another release, left for not now.")); inbox.append(c); }
    else for (const it of list) inbox.append(inboxCard(it));
    v.append(section("Needs you", list.length ? plural(list.length, "item") : "", inbox));
    const log = (ap?.log || []).slice(0, 8);
    window.MN.tools?.needsExtras(v);
    if (log.length) { const tl = el("div", "mn-time"); for (const e of log) { const d = el("div", "e"); d.append(el("b", null, e.title || "Fixed something"), el("small", null, e.detail || ""), el("time", null, new Date(e.at).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" }))); tl.append(d); } v.append(section("What Autopilot did", "", tl)); }
  }

  // ---------- the title sheet: posters grow into it ----------
  let sheet = null, lastTile = null;
  function closeSheet(fromPop) {
    if (!sheet) return; if (!fromPop && history.state && history.state.mn) { history.back(); return; }
    const s = sheet, tile = lastTile && lastTile.isConnected ? lastTile.querySelector(".art") || lastTile : null, pic = s.querySelector(".pic");
    sheet = null; removeEventListener("keydown", sheetKeys, true); mood(); if (/^#title\//.test(location.hash)) { try { history.replaceState(history.state, "", "#" + S.view); } catch {} }
    if (!document.startViewTransition || reduced || !tile) { s.remove(); return; }
    pic.style.viewTransitionName = "hero";
    const t = document.startViewTransition(() => { pic.style.viewTransitionName = ""; s.remove(); tile.style.viewTransitionName = "hero"; });
    t.finished.finally(() => { tile.style.viewTransitionName = ""; });
  }
  const sheetKeys = e => { if (e.key === "Escape") { e.preventDefault(); closeSheet(); } };
  addEventListener("popstate", () => { if (sheet) closeSheet(true); });
  function mountSheet(from, build) {
    closeMenu(); if (sheet) { sheet.remove(); sheet = null; }
    lastTile = from && from.closest ? from.closest(".mn-poster") || from : from;
    const tile = lastTile && lastTile.querySelector ? lastTile.querySelector(".art") : null;
    const root = el("div", "mn-sheet"), panel = el("div", "panel"); root.append(panel);
    const x = el("button", "mn-ib x"); x.type = "button"; x.setAttribute("aria-label", "Close"); x.append(svg("close")); x.onclick = () => closeSheet(); panel.append(x);
    root.addEventListener("pointerdown", e => { if (e.target === root) closeSheet(); });
    const mount = () => { document.body.append(root); sheet = root; build(panel); const pic = panel.querySelector(".pic"); if (pic && document.startViewTransition && !reduced && tile) pic.style.viewTransitionName = "hero"; };
    try { history.pushState({ mn: 1 }, ""); } catch {}
    addEventListener("keydown", sheetKeys, true);
    if (document.startViewTransition && !reduced && tile) { tile.style.viewTransitionName = "hero"; const t = document.startViewTransition(() => { tile.style.viewTransitionName = ""; mount(); }); t.finished.finally(() => { const pic = root.querySelector(".pic"); if (pic) pic.style.viewTransitionName = ""; }); }
    else mount();
    setTimeout(() => x.focus(), 60);
  }
  const pill = (t, c) => el("span", "mn-pill" + (c ? " " + c : ""), t);
  function head(panel, { backdrop, poster, kicker, title, pills }) {
    const ban = el("div", "ban"); if (backdrop) ban.style.backgroundImage = `url("${String(backdrop).replace(/["\\\n]/g, "")}"), linear-gradient(135deg, hsl(var(--h1) 50% 24%), hsl(var(--h2) 50% 16%))`;
    const top = el("div", "top"), pic = el("div", "pic"), ti = el("div", "ti"), pl = el("div", "mn-pills"); if (poster) pic.style.backgroundImage = `url("${String(poster).replace(/["\\\n]/g, "")}")`;
    pills.filter(Boolean).forEach(p => pl.append(p)); ti.append(el("div", "k", kicker), el("h2", null, title), pl); top.append(pic, ti);
    const body = el("div", "body"); panel.append(ban, top, body); return { body, pl };
  }
  function openTitle(item, from) {
    if (!item.serviceKey) { const mine = inLibrary(item); if (mine) item = mine; }
    item.serviceKey ? openLibrary(item, from) : openRequest(item, from);
  }
  const code = x => "S" + String(x.s).padStart(2, "0") + "E" + String(x.e).padStart(2, "0");
  const nextFromCont = l => { const c = S.cont.find(x => norm(x.name) === norm(l.title)), m = c && /S(\d+) · E(\d+)/.exec(c.sub || ""); return m ? { s: +m[1], e: +m[2] } : null; };
  const nextFromEps = eps => { const have = (eps || []).filter(e => e.hasFile && e.seasonNumber > 0).sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber)[0]; return have ? { s: have.seasonNumber, e: have.episodeNumber } : null; };
  function openLibrary(l, from) {
    mountSheet(from, panel => {
      tint(l.posterUrl, l.title); try { history.replaceState(history.state, "", "#title/" + l.serviceKey + "/" + l.id); } catch {}
      const tv = l.mediaType === "tv", { body, pl } = head(panel, { backdrop: l.fanartUrl || l.backdropUrl, poster: l.posterUrl, kicker: tv ? "Series · in your library" : "Film · in your library", title: l.title, pills: [l.year && pill(String(l.year)), l.monitored ? pill("Monitored", "good") : pill("Not monitored", "warn")] });
      const ov = el("p", "ov", l.overview || "Loading the details…"); body.append(ov);
      if (tv && l.episodeCount) { const b = el("div", "bar"), i = el("i"); i.style.width = (100 * (l.episodeFileCount || 0) / l.episodeCount) + "%"; b.append(i); body.append(b, el("div", "cnt", `${l.episodeFileCount || 0} of ${plural(l.episodeCount, "episode")} downloaded`)); }
      const acts = el("div", "mn-acts"), play = el("button", "au-btn pri"); play.type = "button"; play.append(svg("play"), document.createTextNode("Play on…")); play.disabled = !canPlay(l); if (!canPlay(l)) play.title = "Nothing downloaded yet";
      let nx = tv ? nextFromCont(l) : null;
      const setNext = () => { play.lastChild.textContent = nx ? `Play ${code(nx)} on…` : "Play on…"; play.onclick = () => tvMenu(play, nx ? `Play ${code(nx)} on` : "Play on", k => playOn(playRef(l) + (nx ? ` season ${nx.s} episode ${nx.e}` : ""), k)); };
      setNext(); acts.append(play);
      const mon = el("button", "au-btn", l.monitored ? "Stop monitoring" : "Monitor"); mon.type = "button"; mon.onclick = async () => { const r = await api("/api/media/manage", { method: "POST", body: { serviceKey: l.serviceKey, id: l.id, action: "monitor", value: !l.monitored } }); if (r.ok) { l.monitored = !l.monitored; mon.textContent = l.monitored ? "Stop monitoring" : "Monitor"; say(l.monitored ? "Now monitored: new episodes download by themselves." : "No longer monitored."); } else say(r.data?.error || "That didn't work.", "error"); };
      const sr = el("button", "au-btn", tv ? "Search for missing" : "Search"); sr.type = "button"; sr.onclick = async () => { const r = await api("/api/media/manage", { method: "POST", body: { serviceKey: l.serviceKey, id: l.id, action: "search" } }); say(r.ok ? "Searching now." : (r.data?.error || "That didn't work."), r.ok ? "" : "error"); };
      const cp = el("button", "au-btn", "Copy link"); cp.type = "button"; cp.onclick = async () => { try { await navigator.clipboard.writeText(location.origin + location.pathname + "#title/" + l.serviceKey + "/" + l.id); say("Link copied. It opens this page."); } catch { say(location.href); } };
      acts.append(mon, sr, cp); window.MN.tools?.sheetActions?.(l, acts); body.append(acts);
      api(`/api/media/details?serviceKey=${encodeURIComponent(l.serviceKey)}&id=${l.id}`).then(r => {
        if (!r.ok || !sheet) { if (ov.isConnected && !l.overview) ov.textContent = "No description yet."; return; }
        const d = r.data.item, q = svc(d.serviceKey)?.qualityProfiles?.find(x => x.id === d.qualityProfileId)?.name;
        ov.textContent = d.overview || l.overview || "No description yet."; if (tv && !nx) { nx = nextFromEps(d.episodes); setNext(); } window.MN.tools?.details(d, l, body); [d.network && pill(d.network), q && pill(q), d.sizeOnDisk ? pill(size(d.sizeOnDisk)) : null, tv && d.status ? pill(d.status === "ended" ? "Ended" : "Continuing") : null].filter(Boolean).forEach(p => pl.append(p));
      });
    });
  }
  const WHAT = [["all", "Every episode", "Everything that's aired, plus new ones"], ["latestSeason", "Latest season", "Just the newest season"], ["firstSeason", "First season", "Try it from the start"], ["future", "New episodes only", "From the next one that airs"], ["none", "I'll choose", "Add it, then pick episodes yourself"]];
  const common = a => { const c = new Map(); for (const x of a) c.set(x, (c.get(x) || 0) + 1); return [...c].sort((p, q) => q[1] - p[1])[0]?.[0]; };
  function openRequest(item, from) {
    mountSheet(from, panel => {
      tint(item.posterUrl, item.title);
      const tv = item.mediaType === "tv", choices = S.services.filter(s => s.connected && s.type === item.mediaType);
      const { body } = head(panel, { backdrop: item.backdropUrl || item.fanartUrl, poster: item.posterUrl, kicker: tv ? "Series" : "Film", title: item.title, pills: [item.year && pill(String(item.year)), item.rating && pill("★ " + item.rating.toFixed(1)), ...(item.genres || []).slice(0, 2).map(g => pill(g)), pill("Not in your library", "warn")] });
      if (item.because?.length) body.append(el("div", "cnt", "Because you watched " + item.because.join(", ")));
      body.append(el("p", "ov", item.overview || "No description yet."));
      if (!choices.length) { body.append(note(tv ? "No Sonarr is connected" : "Radarr isn't connected", "Homebase can't add this until it's back.")); return; }
      const pick = { serviceKey: (tv ? choices.find(s => s.key === "sonarr-daniel") : null)?.key || choices[0].key, monitorType: "all" };
      const defaults = key => { const s = svc(key), mine = S.library.filter(l => l.serviceKey === key), trim = p => String(p || "").replace(/\/+$/, ""), c = common(mine.map(l => trim(l.rootFolderPath)));
        pick.rootFolderPath = (s.rootFolders || []).find(f => trim(f.path) === c)?.path || s.rootFolders?.[0]?.path || ""; const q = Number(common(mine.map(l => l.qualityProfileId))); pick.qualityProfileId = (s.qualityProfiles || []).some(p => p.id === q) ? q : s.qualityProfiles?.[0]?.id || 0; };
      defaults(pick.serviceKey);
      const go = el("button", "au-btn pri", tv ? "Request show" : "Request film");
      if (tv) { const opts = el("div", "mn-opts"); for (const [k, t, d] of WHAT) { const o = el("button", "mn-opt" + (pick.monitorType === k ? " on" : "")); o.type = "button"; o.append(el("b", null, t), el("small", null, d)); o.onclick = () => { pick.monitorType = k; opts.querySelectorAll(".mn-opt").forEach(x => x.classList.toggle("on", x === o)); go.textContent = k === "none" ? "Add show" : "Request show"; }; opts.append(o); } body.append(opts); }
      const more = el("details"), fields = el("div", "mn-fields"); more.append(el("summary", null, "Where it goes and what quality"), fields);
      const sel = (label, opts, value, onChange) => { const f = el("label", null, label), s = el("select"); for (const [v, t] of opts) { const o = el("option", null, t); o.value = v; s.append(o); } s.value = String(value); s.onchange = () => onChange(s.value); f.append(s); return f; };
      const fillF = () => { fields.replaceChildren(); const s = svc(pick.serviceKey); if (choices.length > 1) fields.append(sel(tv ? "Sonarr" : "Radarr", choices.map(c => [c.key, c.name]), pick.serviceKey, v => { pick.serviceKey = v; defaults(v); fillF(); }));
        fields.append(sel("Folder", (s.rootFolders || []).map(f => [f.path, f.path + (f.freeSpace ? " · " + size(f.freeSpace) + " free" : "")]), pick.rootFolderPath, v => { pick.rootFolderPath = v; }), sel("Quality", (s.qualityProfiles || []).map(q => [q.id, q.name]), pick.qualityProfileId, v => { pick.qualityProfileId = Number(v); })); };
      fillF(); body.append(more);
      go.type = "button";
      const submit = async (manual, btnEl) => {
        const label0 = btnEl.textContent; btnEl.disabled = true; btnEl.textContent = "Adding…";
        const r = await api("/api/media/add", { method: "POST", body: { serviceKey: pick.serviceKey, mediaType: item.mediaType, tmdbId: item.tmdbId || 0, tvdbId: item.tvdbId || 0, rootFolderPath: pick.rootFolderPath, qualityProfileId: pick.qualityProfileId, monitored: true, searchOnAdd: pick.monitorType !== "none" && !manual, monitorType: pick.monitorType, seasonFolder: true } });
        const already = r.status === 409 && r.data.code === "already_in_library";
        if (!r.ok && !already) { say(r.data?.error || "That request didn't go through.", "error"); btnEl.disabled = false; btnEl.textContent = label0; return; }
        haptic(12); const newId = r.data?.item?.id || r.data?.itemId;
        if (manual && newId) {   // "choose the release myself": added without a search, now pick the exact file
          S.forYou = S.forYou.filter(f => Number(f.tmdb) !== Number(item.tmdbId)); await loadBasics(); closeSheet(); render();
          const lib = S.library.find(x => x.serviceKey === pick.serviceKey && Number(x.id) === Number(newId)) || { serviceKey: pick.serviceKey, id: newId, title: item.title, mediaType: item.mediaType, posterUrl: item.posterUrl, fanartUrl: item.fanartUrl };
          window.MN.tools?.openReleases(lib); return;
        }
        if (already || !newId) say(already ? "That's already in your library." : "Requested. It'll show up in Downloads.");
        else sayAct("Requested. It'll show up in Downloads.", "Tell me when it's ready", () => window.MN.tools?.watch({ serviceKey: pick.serviceKey, id: newId, title: item.title, mediaType: item.mediaType }, true));
        S.forYou = S.forYou.filter(f => Number(f.tmdb) !== Number(item.tmdbId)); await loadBasics(); closeSheet(); render();
      };
      go.onclick = () => submit(false, go);
      const choose = tv ? null : Object.assign(el("button", "au-btn", "Request and choose the release"), { type: "button", onclick: () => submit(true, choose) });
      const acts = el("div", "mn-acts"); acts.append(go); if (choose) acts.append(choose);
      if (item.fromForYou) for (const [a, t] of [["watched", "Already watched"], ["hide", "Don't recommend again"]]) { const b = el("button", "au-btn", t); b.type = "button"; b.onclick = () => window.MN.tools?.markPick(item, a, () => closeSheet()); acts.append(b); }
      body.append(acts);
    });
  }

  // ---------- spotlight search ----------
  let find = null, searchSeq = 0;
  function openSearch() {
    if (find) return; closeMenu(); haptic(5);
    find = el("div", "mn-search"); find.style.setProperty("--mn-n", S.phone ? 3 : Math.min(S.cols, 7)); const box = el("div", "box"), inp = el("input"), res = el("div", "res"); inp.placeholder = "Search your library, or something new to request…"; inp.setAttribute("aria-label", "Search"); inp.autocomplete = "off";
    box.append(inp, res); find.append(box); document.body.append(find); inp.focus();
    const close = () => { find?.remove(); find = null; removeEventListener("keydown", keys, true); };
    const keys = e => { if (e.key === "Escape") { e.preventDefault(); close(); } };
    find.addEventListener("pointerdown", e => { if (e.target === find) close(); }); addEventListener("keydown", keys, true);
    let timer = 0;
    const draw = (q, remote) => {
      res.replaceChildren(); if (!q) { res.append(el("p", "mn-empty", "Type a name. Press Esc to close.")); return; }
      const mine = S.library.filter(l => norm(l.title).includes(norm(q))).sort((a, b) => (norm(b.title).startsWith(norm(q)) - norm(a.title).startsWith(norm(q))) || Date.parse(b.added || 0) - Date.parse(a.added || 0)).slice(0, 18);
      if (mine.length) { res.append(el("h3", null, "In your library")); const g = el("div", "mn-wall"); mine.forEach(l => { const p = libPoster(l); p.querySelector(".open").onclick = () => { close(); openTitle(l, p); }; g.append(p); }); res.append(g); }
      res.append(el("h3", null, "Request something new"));
      if (remote == null) { const g = el("div", "mn-wall"); for (let i = 0; i < 6; i++) g.append(el("div", "mn-skel")); res.append(g); return; }
      const others = remote.filter(r => !inLibrary(r));
      if (!others.length) { res.append(el("p", "mn-empty", mine.length ? "Everything matching is already in your library." : "No matches. Try the year, or another spelling.")); return; }
      const g = el("div", "mn-wall"); others.slice(0, 18).forEach(r => { const p = poster({ img: r.posterUrl, title: r.title, sub: [r.year, r.mediaType === "tv" ? "Series" : "Film"].filter(Boolean).join(" · "), open: w => { close(); openRequest(r, w); } }); g.append(p); }); res.append(g);
    };
    inp.addEventListener("input", () => { clearTimeout(timer); const q = inp.value.trim(); draw(q, q.length > 1 ? null : []); if (q.length > 1) timer = setTimeout(async () => { const seq = ++searchSeq, r = await api("/api/media/search?q=" + encodeURIComponent(q)); if (seq === searchSeq && find) draw(q, r.ok ? r.data.results || [] : []); }, 280); });
    draw("", []);
  }
  $("mnFind").onclick = openSearch; $("mnFindNav").onclick = openSearch;
  addEventListener("keydown", e => { if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "") && !sheet && !find) { e.preventDefault(); openSearch(); } });

  // ---------- tabs and drawing ----------
  const VIEWS = ["discover", "library", "upcoming", "downloads", "needs", "autopilot"];
  function render() {
    closeMenu(); const v = $("mnView"), keepY = scrollY; v.style.minHeight = v.offsetHeight + "px"; v.replaceChildren();   // hold the height so a refresh doesn't throw the scroll position to the top
    document.querySelectorAll("#mnTabs button").forEach(b => { const on = b.dataset.v === S.view; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    if (S.err) v.append(note("Sonarr and Radarr aren't answering", S.err));
    layout(); lastN = S.cols;
    document.getElementById("mnSel")?.classList.remove("show");
    ({ discover: drawDiscover, library: drawLibrary, upcoming: drawUpcoming, downloads: drawDownloads, needs: drawNeeds, autopilot: v2 => window.MN.tools ? window.MN.tools.drawAutopilot(v2) : v2.append(note("Loading…", "")) })[S.view](v);
    badges();
    if (scrollY !== keepY) scrollTo({ top: keepY }); requestAnimationFrame(() => { v.style.minHeight = ""; });
  }
  async function setView(k) {
    if (!VIEWS.includes(k)) k = "discover"; S.view = k; store.set("mn_view", k); try { history.replaceState(history.state, "", "#" + k); } catch {} render(); scrollTo({ top: 0 });
    if (k === "upcoming" && !S.calendar.length) { await loadCalendar(); if (S.view === k) render(); }
    if (k === "downloads" || k === "needs" || k === "autopilot") { await Promise.all([loadDownloads(), loadAutopilot(), k === "autopilot" ? window.MN.tools?.loadStorage() : null, k === "needs" ? window.MN.tools?.loadChecks() : null]); if (S.view === k) render(); }
  }
  document.querySelectorAll("#mnTabs button").forEach(b => b.onclick = () => { haptic(4); setView(b.dataset.v); });
  const openFromHash = () => { const m = /^#title\/([^/]+)\/(\d+)$/.exec(location.hash), l = m && S.library.find(x => x.serviceKey === m[1] && x.id === Number(m[2])); if (l) { if (!sheet) openTitle(l, null); } else if (m && S.library.length) say("That title isn't in your library."); };
  addEventListener("hashchange", () => { const k = location.hash.slice(1); if (VIEWS.includes(k) && k !== S.view) setView(k); else if (/^title\//.test(k)) openFromHash(); });

  async function start() {
    const first = location.hash.slice(1); S.view = VIEWS.includes(first) ? first : (store.get("mn_view", "discover") || "discover"); if (!VIEWS.includes(S.view)) S.view = "discover";
    layout(); const v = $("mnView"); v.append(skelRow(8)); // before the first answers
    await Promise.all([loadBasics(), loadDownloads(), loadAutopilot(), loadCalendar(), loadDiscover()]);
    render();
    openFromHash();
    setInterval(() => { if (!document.hidden) { (S.view === "downloads" ? loadSpeed() : Promise.resolve()).then(() => loadDownloads()).then(() => { if (S.view === "downloads" && !sheet && !find) render(); }); } }, 6000);
    setInterval(() => { if (!document.hidden) loadAutopilot(); }, 60000);
  }
  document.addEventListener("visibilitychange", () => document.body.classList.toggle("still", document.hidden));
  window.MN = { isUHD, S, el, api, say, haptic, svg, plural, size, norm, store, TVS, TV_SUFFIX, pill, head, mountSheet, closeSheet: () => closeSheet(), tvMenu, playOn, playRef, section, note, render: () => render(), loadBasics, loadDownloads, loadAutopilot, openTitle, ib, canPlay, setView, clock, sheetOpen: () => Boolean(sheet), tools: null };
  window.dispatchEvent(new Event("mn-ready"));
  gate({ message: "Sign in to see your library, downloads and what needs you.", onReady() { start(); } });
})();
