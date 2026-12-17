/* Homebase Media hub: For You, Coming up, Library and Downloads, plus search across everything, with sheets for
   requesting (straight to Sonarr/Radarr) and managing titles down to single episodes.
   Built on the /api/media/* and /api/downloads Pages Functions; For You and "play on TV" come from tvbot
   through /api/tv/*. Everything is rendered with textContent, never innerHTML. */
(() => {
  const { $, el, icon, store, toast, openSheet, closeSheet, sheetOpen, skeleton, rail, api, errorText, gate, TVS, TV_SUFFIX } = Hub;
  const VIEWS = ["foryou", "upcoming", "library", "attention", "downloads", "autopilot"];
  let view = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : store.get("hb_media_view", "foryou");
  if (!VIEWS.includes(view)) view = "foryou";
  let services = [], library = [], forYou = null, forYouBusy = false, forYouError = "", recent = null, calendar = null, calendarAt = 0, downloads = null, health = {}, healthLoaded = false, healthError = "", mediaConfigError = "";
  let fyType = store.get("hb_fy_type", "all"), fyGenre = "", cont = null, trending = null;
  let libFilter = store.get("hb_lib_filter", "all"), libSort = store.get("hb_lib_sort", "added"), upFilter = "all";
  let searching = false, searchTimer, searchSeq = 0, remoteResults = null, remoteError = "";
  let libCheck = null, libCheckError = "", libCheckAll = false;
  let upkeep = null, upkeepError = "", changesAll = false, upkeepBusy = "";  // the server's own checks, from Jarvis (app/upkeep.py)
  let dlTimer = null, spotTimer = null, healthTimer = null, flashDownload = "", dlShape = "", showDismissedDownloads = false;
  const dismissedDownloadHistory = new Set();
  try { for (const id of JSON.parse(localStorage.getItem("hb_dismissed_download_history") || "[]")) dismissedDownloadHistory.add(String(id)); } catch {}

  // ---------- formatting ----------
  const tmdb = (path, w = "w342") => path ? `https://image.tmdb.org/t/p/${w}${path}` : "";
  const bg = url => url ? `url("${String(url).replace(/["\\\n]/g, "")}")` : "";
  const typeName = t => t === "tv" ? "Series" : "Film";
  const size = b => { b = Number(b) || 0; if (!b) return ""; const u = ["B", "KB", "MB", "GB", "TB"]; let i = 0; while (b >= 1024 && i < 4) { b /= 1024; i++; } return b.toFixed(b >= 100 || i < 2 ? 0 : 1) + " " + u[i]; };
  const dateText = (d, opts = { day: "numeric", month: "short", year: "numeric" }) => { const t = Date.parse(d); return t ? new Date(t).toLocaleDateString([], opts) : ""; };
  const timeText = d => { const t = Date.parse(d); return t ? new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : ""; };
  const dayKey = t => { const d = new Date(t); return d.getFullYear() + "-" + d.getMonth() + "-" + d.getDate(); };
  function dayLabel(t) {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((new Date(t).setHours(0, 0, 0, 0) - today) / 86400000);
    return diff === 0 ? "Today" : diff === 1 ? "Tomorrow" : diff === -1 ? "Yesterday" : new Date(t).toLocaleDateString([], { weekday: "long" });
  }
  const code = (s, e) => "S" + String(s).padStart(2, "0") + "E" + String(e).padStart(2, "0");
  const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

  // which library entry (if any) is this title?
  function inLibrary(item) {
    const type = item.mediaType;
    return library.find(l => l.mediaType === type && ((item.tmdbId && l.tmdbId === Number(item.tmdbId)) || (type === "tv" && item.tvdbId && l.tvdbId === Number(item.tvdbId)))) || null;
  }
  const svc = key => services.find(s => s.key === key);
  const missingOf = l => l.mediaType === "tv" ? Math.max(0, l.episodeCount - l.episodeFileCount) : (l.sizeOnDisk ? 0 : 1);
  function mostCommon(values) { const c = {}; let best = null; for (const v of values) { if (v == null || v === "") continue; c[v] = (c[v] || 0) + 1; if (best == null || c[v] > c[best]) best = v; } return best; }

  // ---------- small UI pieces ----------
  function button(label, cls, onClick, iconName) {
    const b = el("button", "hub-btn " + (cls || "")); b.type = "button";
    if (iconName) b.append(icon(iconName));
    if (label) b.append(el("span", null, label));
    b.onclick = onClick; return b;
  }
  function iconButton(name, label, cls, onClick) { const b = el("button", "hub-icon-btn " + (cls || "")); b.type = "button"; b.title = label; b.setAttribute("aria-label", label); b.append(icon(name)); b.onclick = onClick; return b; }
  // two taps to confirm anything destructive
  function armed(b, confirmLabel, onConfirm) {
    let timer = null; const original = b.title, label = b.querySelector("span")?.textContent;
    const reset = () => { timer = null; b.classList.remove("armed"); b.title = original; const s = b.querySelector("span"); if (s) s.textContent = label; };
    b.onclick = async () => {
      if (!timer) { b.classList.add("armed"); b.title = confirmLabel; const s = b.querySelector("span"); if (s) s.textContent = confirmLabel; timer = setTimeout(reset, 4000); return; }
      clearTimeout(timer); reset(); b.disabled = true; await onConfirm(); b.disabled = false;
    };
    return b;
  }
  const note = (title, text) => { const n = el("div", "hub-note"); if (title) n.append(el("b", null, title)); if (text) n.append(document.createTextNode(text)); return n; };
  function sectionHead(kicker, title, aside) {
    const h = el("div", "hub-section-head"), left = el("div");
    left.append(el("div", "kicker", kicker)); if (title) left.append(el("h3", null, title));
    h.append(left); if (aside) h.append(typeof aside === "string" ? el("span", "aside", aside) : aside); return h;
  }
  function section(kicker, title, aside) { const s = el("section", "hub-section"); s.append(sectionHead(kicker, title, aside)); return s; }
  // posters load as they come near the screen, not all at once (a big grid on a phone runs out of memory)
  const lazy = "IntersectionObserver" in window ? new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) { e.target.style.backgroundImage = bg(e.target.dataset.bg); lazy.unobserve(e.target); }
  }, { rootMargin: "600px 400px" }) : null;
  function lazyBg(node, url) { if (!lazy) { node.style.backgroundImage = bg(url); return; } node.dataset.bg = url; lazy.observe(node); }
  function tile({ poster, title, sub, badge, badgeClass, rating, progress, onClick }, i = 0) {
    const t = el("button", "hub-tile"); t.type = "button"; t.style.setProperty("--i", i);
    const art = el("div", "art" + (poster ? "" : " empty"), poster ? null : title); if (poster) lazyBg(art, poster);
    if (badge) art.append(el("span", "hub-badge " + (badgeClass || ""), badge));
    if (rating) { const r = el("span", "rating"); r.append(icon("star"), document.createTextNode(Number(rating).toFixed(1))); art.append(r); }
    if (progress != null) { const p = el("div", "hub-progress"), bar = el("i"); bar.style.width = Math.max(2, Math.min(100, progress)) + "%"; p.append(bar); art.append(p); }
    t.append(art, el("div", "t", title), el("div", "s", sub || "")); t.onclick = onClick; return t;
  }
  function grid(items, toTile) { const g = el("div", "hub-grid"); items.forEach((x, i) => g.append(toTile(x, i))); return g; }
  function stat(k, v, d, cls) { const s = el("div", "hub-stat " + (cls || "")), val = el("div", "v"); if (Array.isArray(v)) val.append(document.createTextNode(v[0]), el("small", null, v[1] || "")); else val.textContent = v; s.append(el("div", "k", k), val, el("div", "d", d || "")); return s; }
  function pill(text, cls, iconName) { const p = el("span", "hub-pill " + (cls || "")); if (iconName) p.append(icon(iconName)); p.append(document.createTextNode(text)); return p; }
  function libraryTile(l, i) {
    const tv = l.mediaType === "tv", miss = missingOf(l);
    return tile({ poster: l.posterUrl, title: l.title, sub: tv ? `${l.episodeFileCount} of ${l.episodeCount} episodes` : [l.year, l.sizeOnDisk ? size(l.sizeOnDisk) : "Not downloaded"].filter(Boolean).join(" · "),
      badge: miss && (l.monitored || !tv) ? (tv ? miss + " missing" : "Missing") : null, badgeClass: "missing",
      progress: tv && l.episodeCount && l.episodeFileCount < l.episodeCount ? 100 * l.episodeFileCount / l.episodeCount : null, onClick: () => openLibraryItem(l) }, i);
  }

  // ---------- loading ----------
  async function loadBasics() {
    const [cfg, lib] = await Promise.all([api("/api/media/config"), api("/api/media/library")]);
    mediaConfigError = cfg.ok ? "" : errorText(cfg, "Couldn't reach Sonarr and Radarr.");
    services = cfg.ok ? cfg.data.services || [] : services;
    library = lib.ok ? lib.data.items || [] : library;
    const ready = services.filter(s => s.connected).length, status = $("arrStatus");
    status.className = "hub-status " + (cfg.ok && ready === services.length ? "ok" : "warn");
    status.lastChild.textContent = cfg.ok ? (ready === services.length ? "Sonarr & Radarr online" : `${ready} of ${services.length} connected`) : "Media services offline";
    $("arrConnectionLabel").textContent = cfg.ok ? `${ready} of ${services.length} Sonarr/Radarr connected` : errorText(cfg, "Couldn't reach Sonarr and Radarr.");
    updateAttentionCount();
  }
  async function loadHealth() {
    const r = await api("/api/health");
    if (r.ok) { health = r.data.services || {}; healthError = ""; }
    else healthError = errorText(r, "Couldn't check app health.");
    healthLoaded = true; updateAttentionCount();
    if (view === "attention" && !searching) drawAttention();
  }
  const operationalHealth = s => s?.state || (!s ? "checking" : s.up ? "online" : "unreachable");
  const healthLabel = s => ({ online: "Online", login_required: "Reachable · sign-in required", redirected: "Reachable · redirected", auth_failed: "API key rejected", not_configured: "Not configured", degraded: "Degraded", unreachable: "Unreachable", checking: "Checking" })[operationalHealth(s)] || "Unknown";
  const appBroken = s => ["degraded", "unreachable", "auth_failed", "not_configured"].includes(operationalHealth(s));
  function attentionItems() {
    return {
      blockedDownloads: visibleDownloadItems().filter(i => i.lifecycle === "failed" || i.lifecycle === "blocked"),
      // a blocked download already listed with its own buttons isn't repeated under Autopilot
      needsYou: (autopilot?.lastRun?.needsYou || []).filter(n => !(n.downloadId && visibleDownloadItems().some(i => (i.lifecycle === "failed" || i.lifecycle === "blocked") && i.downloadId === n.downloadId))),
      serviceIssues: mediaConfigError ? [{ name: "Sonarr/Radarr connection", error: mediaConfigError }] : services.filter(s => !s.connected),
      externalIssues: Object.entries(health).filter(([, s]) => appBroken(s))
    };
  }
  function updateAttentionCount() {
    const { blockedDownloads = [], needsYou = [], serviceIssues = [], externalIssues = [] } = attentionItems();
    const badge = $("attentionCount");
    if (badge) { const count = blockedDownloads.length + needsYou.length + serviceIssues.length + externalIssues.length + serverProblems().length; badge.textContent = count || ""; badge.classList.toggle("warn", count > 0); }
  }
  function visibleDownloadItems() {
    return (downloads?.items || []).filter(item => item.lifecycle !== "failed" || showDismissedDownloads || !dismissedDownloadHistory.has(String(item.id)));
  }
  function saveDismissedDownloadHistory() {
    try { localStorage.setItem("hb_dismissed_download_history", JSON.stringify([...dismissedDownloadHistory])); } catch {}
  }
  function setDownloadHistoryDismissed(item, dismissed) {
    const id = String(item.id || "");
    if (!id) return;
    if (dismissed) dismissedDownloadHistory.add(id); else dismissedDownloadHistory.delete(id);
    saveDismissedDownloadHistory();
    toast(dismissed ? "Failed entry hidden from Homebase on this device." : "Failed entry restored to Homebase.", dismissed ? {} : {});
    drawDownloads();
  }
  function downloadShape(items) {
    return (items || []).map(i => [i.id || i.name, i.lifecycle, i.stage || "", /paused/i.test(i.status || "")].join(":")).sort().join("|");
  }
  function patchDownloadsInPlace() {
    const v = $("view"), stats = v.querySelector(".hub-stats");
    if (!stats || !downloads || downloads.error) return drawDownloads();
    const items = visibleDownloadItems();
    const values = downloadStats(items).map(x => [x[1], x[2]]), failed = items.filter(i => i.lifecycle === "failed" || i.lifecycle === "blocked");
    [...stats.children].forEach((card, index) => {
      if (!values[index]) return;
      const value = card.querySelector(".v"), detail = card.querySelector(".d");
      if (value) value.textContent = values[index][0];
      if (detail) detail.textContent = values[index][1];
      card.classList.toggle("warn", index === 3 && failed.length > 0);
    });
    const rows = new Map([...v.querySelectorAll(".hub-dl")].map(row => [row.dataset.id, row]));
    for (const item of items) {
      const row = rows.get(String(item.id || item.name));
      if (!row) continue;
      const pausedItem = /paused/i.test(item.status || ""), pct = Math.round(Number(item.progress) || 0);
      const status = row.querySelector(".dl-status"), etaNode = row.querySelector(".dl-eta");
      if (status) status.textContent = item.lifecycle === "importing" ? item.status || "Importing" : pausedItem ? "Paused · " + pct + "%" : pct + "%";
      const eta = item.lifecycle === "downloading" && !pausedItem && item.etaSeconds > 0
        ? (item.etaSeconds >= 3600 ? Math.floor(item.etaSeconds / 3600) + "h " + Math.round(item.etaSeconds % 3600 / 60) + "m left" : Math.max(1, Math.round(item.etaSeconds / 60)) + " min left") : "";
      if (etaNode) { etaNode.textContent = eta; etaNode.hidden = !eta; }
      const step = row.querySelector(".hub-stages span.now");
      if (step && item.lifecycle === "downloading") step.style.setProperty("--p", pct + "%");
    }
  }
  async function refreshDownloads() {
    const r = await api("/api/downloads");
    if (r.ok) downloads = r.data; else if (!downloads) downloads = { items: [], error: errorText(r, "Couldn't load the download queue.") };
    const items = downloads.items || [];
    const active = items.filter(i => i.lifecycle === "downloading" || i.lifecycle === "importing").length;
    $("dlCount").textContent = active || "";
    updateAttentionCount();
    if (view === "downloads" && !searching) {
      const nextShape = downloadShape(items);
      // background refreshes never replay the fade-in; only switching tabs animates
      if (nextShape !== dlShape || !$("view").querySelector(".hub-stats")) { $("view").classList.add("quiet"); drawDownloads(); }
      else patchDownloadsInPlace();
    }
    if (view === "attention" && !searching) drawAttention();
  }

  // ---------- views and tabs ----------
  function moveIndicator() {
    const on = document.querySelector("#tabs button.on"), ind = document.querySelector("#tabs .ind");
    ind.style.opacity = on ? "1" : "0"; if (!on) return;
    ind.style.width = on.offsetWidth + "px"; ind.style.transform = `translateX(${on.offsetLeft}px)`;
  }
  addEventListener("resize", moveIndicator);
  document.fonts?.ready.then(moveIndicator);
  function setView(v) {
    view = v; store.set("hb_media_view", v);
    // after any sheet's history entry has been popped, so the hash lands on the right entry
    setTimeout(() => { try { history.replaceState(history.state, "", "#" + view); } catch {} }, 150);
    if (searching) { $("q").value = ""; $("searchBox").classList.remove("has-text"); searching = false; }
    document.querySelectorAll("#tabs button").forEach(b => { const on = b.dataset.view === v; b.classList.toggle("on", on); b.setAttribute("aria-selected", on); });
    moveIndicator();
    document.querySelector("#tabs button.on")?.scrollIntoView({ block: "nearest", inline: "center" });
    clearInterval(dlTimer); dlTimer = setInterval(() => { if (!document.hidden) refreshDownloads(); }, v === "downloads" ? 5000 : 20000);
    clearInterval(healthTimer); if (v === "attention") healthTimer = setInterval(() => { if (!document.hidden) loadHealth(); }, 60000);
    if (v === "autopilot" || v === "downloads" || v === "attention") loadAutopilot().then(() => { if (view === "autopilot") apRedraw(); else if (view === "downloads" && !searching) drawDownloads(); else if (view === "attention" && !searching) drawAttention(); });
    if (v === "attention") { loadHealth(); loadLibraryCheck(); loadUpkeep(); if (!downloads) refreshDownloads(); }
    draw();
  }
  document.querySelectorAll("#tabs button").forEach(b => b.onclick = () => setView(b.dataset.view));
  function draw() {
    clearInterval(spotTimer); $("view").classList.remove("quiet");
    if (searching) return drawSearch();
    if (view === "foryou") return drawForYou();
    if (view === "upcoming") return drawUpcoming();
    if (view === "library") return drawLibrary();
    if (view === "attention") return drawAttention();
    if (view === "autopilot") return drawAutopilot();
    return drawDownloads();
  }
  const fresh = () => { const v = $("view"); v.replaceChildren(); return v; };

  // ---------- For You ----------
  async function drawForYou() {
    const v = fresh();
    if (!forYou || !recent) {
      v.append(el("div", "hub-skel spot")); const s = section("LOADING", "Picking things you'll like"); s.append(skeleton("rail", 8)); v.append(s);
      const [fy, rc] = await Promise.all([forYou ? null : api("/api/tv/api/foryou"), recent ? null : api("/api/media/recent")]);
      if (fy) { forYou = fy.ok && Array.isArray(fy.data) ? fy.data : []; forYouError = fy.ok ? "" : (fy.data?.code === "tv_setup_required" || fy.data?.code === "binding_missing" ? "For You needs the private connection to tvbot, which isn't set up in Cloudflare yet." : errorText(fy, "Couldn't load your recommendations.")); }
      if (rc) recent = rc.ok ? rc.data.items || [] : [];
      if (view !== "foryou" || searching) return;
      fresh();
    }
    loadForYouExtras();
    const all = forYou.map(f => ({ mediaType: f.type, tmdbId: Number(f.tmdb), title: f.title, year: Number(f.year) || null, overview: f.overview, posterUrl: tmdb(f.poster),
      backdropUrl: tmdb(f.backdrop, "w1280"), rating: Number(f.rating) || 0, because: f.because || [], genres: f.genres || [], fromForYou: true })).filter(p => !inLibrary(p));
    const filtered = fyType !== "all" || Boolean(fyGenre);
    const picks = all.filter(p => (fyType === "all" || p.mediaType === fyType) && (!fyGenre || p.genres.includes(fyGenre)));
    v.append(forYouBar());
    if (all.length) v.append(forYouFilters(all));

    if (picks.length) v.append(spotlight(picks.filter(p => p.backdropUrl).slice(0, 5)));
    else v.append(note(forYouError ? "Recommendations aren't available" : filtered ? "Nothing matches that" : "Nothing new to suggest", forYouError || (filtered ? "Try another filter." : "Watch a few things and check back. Picks come from what you've watched lately.")));

    if (!filtered) {
      // what you were in the middle of, and the next episode of what you follow: tap to play on the living room TV
      const seenShow = new Set(), watching = (cont || []).filter(c => { const k = c.name; if (seenShow.has(k)) return false; seenShow.add(k); return true; });
      if (watching.length) {
        const s = section("CONTINUE WATCHING", "Pick up where you left off", "tap to play on the Living Room TV");
        s.append(rail(watching.slice(0, 20).map((c, i) => tile({ poster: `/api/tv/img/${encodeURIComponent(c.poster)}?h=420`, title: c.name, sub: c.sub, progress: c.progress > 0 ? c.progress : null, onClick: () => playContinue(c) }, i))));
        v.append(s);
      }
      const fresh7 = newEpisodes();
      if (fresh7.length) {
        const s = section("NEW EPISODES", "From the shows you follow", plural(fresh7.length, "episode"));
        s.append(rail(fresh7.map((c, i) => tile({ poster: c.posterUrl, title: c.title, sub: [c.code, c.when].filter(Boolean).join(" · "), badge: c.hasFile ? "New" : c.aired ? "Aired" : "Soon", badgeClass: c.hasFile ? "new" : "",
          onClick: () => openLibraryItem(library.find(l => l.serviceKey === c.serviceKey && l.id === c.id) || { serviceKey: c.serviceKey, id: c.id, title: c.title, mediaType: "tv", posterUrl: c.posterUrl, fanartUrl: c.fanartUrl }, { season: Number(c.code.slice(1, 3)) }) }, i))));
        v.append(s);
      }
      const landed = [], seen = new Set();
      for (const r of recent || []) { const k = r.serviceKey + r.title; if (seen.has(k)) continue; seen.add(k); landed.push(r); }
      if (landed.length) {
        const s = section("JUST LANDED", "Recently downloaded", plural(landed.length, "title"));
        s.append(rail(landed.slice(0, 24).map((r, i) => {
          const mine = library.find(l => l.serviceKey === r.serviceKey && l.title === r.title);
          return tile({ poster: r.posterUrl || mine?.posterUrl, title: r.title, sub: r.episodeLabel || dateText(r.date, { day: "numeric", month: "short" }), badge: "New", badgeClass: "new",
            onClick: () => mine ? openLibraryItem(mine) : setView("library") }, i);
        })));
        v.append(s);
      }
    }
    // a row for any show or film with at least three picks, then everything else in one grid, each saying why
    const groups = new Map();
    for (const p of picks) { const k = p.because[0] || ""; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
    // every "because you watched" row holds the same number of picks: as many as the fifth-biggest group can fill (4 to 8), the rest go to the grid below
    const sizes = [...groups].filter(([seed]) => seed).map(([, list]) => list.length).sort((x, y) => y - x);
    const per = Math.max(4, Math.min(8, sizes[Math.min(4, sizes.length - 1)] || 4)), extra = []; let rows = 0;
    for (const [seed, list] of groups) {
      if (!seed || list.length < per || rows >= 5) { extra.push(...list); continue; }
      rows++;
      const s = section("BECAUSE YOU WATCHED", seed, plural(per, "pick"));
      s.append(rail(list.slice(0, per).map((p, i) => pickTile(p, i, false)))); v.append(s);
      extra.push(...list.slice(per));
    }
    // what everyone is watching, without what you have, were picked or hid
    const have = new Set(all.map(p => p.mediaType + p.tmdbId));
    const hot = (trending || []).map(t => ({ mediaType: t.type, tmdbId: Number(t.tmdb), title: t.title, year: Number(t.year) || null, overview: t.overview, posterUrl: tmdb(t.poster), backdropUrl: "",
      rating: Number(t.rating) || 0, because: [], genres: [] })).filter(p => (fyType === "all" || p.mediaType === fyType) && !have.has(p.mediaType + p.tmdbId) && !inLibrary(p) && p.posterUrl).slice(0, 14);
    if (extra.length) {
      const s = section("PICKED FOR YOU", "More you might like", plural(extra.length, "pick")), PAGE = 18, g = grid(extra.slice(0, PAGE), (p, i) => pickTile(p, i, true)); s.append(g);
      if (extra.length > PAGE) {
        const more = button("Show " + (extra.length - PAGE) + " more", "small ghost", () => { extra.slice(PAGE).forEach((p, i) => g.append(pickTile(p, i, true))); more.remove(); }, "plus");
        more.style.margin = "14px auto 0"; more.style.display = "flex"; s.append(more);
      }
      v.append(s);
    }
    if (hot.length && !fyGenre) { const s = section("TRENDING NOW", "What everyone's watching", plural(hot.length, "title")); s.append(rail(hot.map((p, i) => pickTile(p, i, false)))); v.append(s); }
  }
  // continue watching, trending and the calendar load after the page draws, then it redraws once
  let extrasAt = 0, extrasBusy = false;
  async function loadForYouExtras() {
    if (extrasBusy || Date.now() - extrasAt < 5 * 60000) return;
    extrasBusy = true;
    const [a, b, t, c] = await Promise.all([api("/api/tv/api/library?kind=continue"), api("/api/tv/api/library?kind=nextup"), api("/api/tv/api/discover"),
      calendar && Date.now() - calendarAt < 5 * 60000 ? null : api("/api/media/calendar?days=21")]);
    cont = [...(a.ok && Array.isArray(a.data) ? a.data : []), ...(b.ok && Array.isArray(b.data) ? b.data : [])];
    trending = t.ok && Array.isArray(t.data) ? t.data : [];
    if (c && c.ok) { calendar = c.data.items || []; calendarAt = Date.now(); }
    extrasAt = Date.now(); extrasBusy = false;
    if (view === "foryou" && !searching && !sheetOpen() && scrollY < 120) draw();
  }
  // episodes of your shows that came out in the last week (downloaded first), and those out in the next three days
  function newEpisodes() {
    const now = Date.now(), list = [];
    for (const c of calendar || []) {
      if (c.mediaType !== "tv" || c.serviceKey === "sonarr-mum" || !c.code) continue;
      const t = Date.parse(c.date); if (!t) continue;
      const aired = t <= now;
      if (aired && now - t > 7 * 86400000) continue;
      if (!aired && t - now > 3 * 86400000) continue;
      list.push({ ...c, aired, t, when: aired ? (c.hasFile ? "out " + dayLabel(t).toLowerCase() : "not downloaded yet") : dayLabel(t).toLowerCase() });
    }
    return list.sort((a, b) => (b.hasFile - a.hasFile) || (a.aired === b.aired ? (a.aired ? b.t - a.t : a.t - b.t) : a.aired ? -1 : 1)).slice(0, 16);
  }
  async function playContinue(c) {
    const m = /S(\d+) · E(\d+)/.exec(c.sub || ""), what = c.name + (m ? ` season ${m[1]} episode ${m[2]}` : "");
    const r = await api("/api/tv/cmd", { method: "POST", body: { text: "play " + what + TV_SUFFIX["living room"] } });
    toast(r.ok ? r.data.text || "Playing on the Living Room TV." : errorText(r, "The TV didn't answer."), r.ok ? { action: { label: "Open remote", onClick: () => { location.href = "/remote/"; } } } : "error");
  }
  function forYouFilters(all) {
    const tools = el("div", "hub-toolbar"), chips = el("div", "hub-chips");
    const add = (label, on, fn) => { const c = el("button", "hub-chip" + (on ? " on" : ""), label); c.type = "button"; c.onclick = fn; chips.append(c); };
    for (const [k, l] of [["all", "Everything"], ["tv", "Shows"], ["movie", "Films"]]) add(l, fyType === k, () => { fyType = k; fyGenre = ""; store.set("hb_fy_type", k); draw(); });
    const counts = new Map();
    for (const p of all) if (fyType === "all" || p.mediaType === fyType) for (const g of p.genres) counts.set(g, (counts.get(g) || 0) + 1);
    for (const [g] of [...counts].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 8)) add(g, fyGenre === g, () => { fyGenre = fyGenre === g ? "" : g; draw(); });
    tools.append(chips); return tools;
  }
  function forYouBar() {
    const bar = el("div", "fy-bar"), left = el("div", "fy-hint", "Open a pick to hide it or mark it watched. Refresh swaps in new ideas.");
    const refresh = button("Refresh picks", "small", async () => {
      if (forYouBusy) return; forYouBusy = true; refresh.disabled = true; refresh.classList.add("busy"); refresh.lastChild.textContent = "Finding new picks…";
      const r = await api("/api/tv/api/foryou?shuffle=1");
      forYouBusy = false;
      if (!r.ok || !Array.isArray(r.data)) { toast(errorText(r, "Couldn't refresh your picks."), "error"); refresh.disabled = false; refresh.classList.remove("busy"); refresh.lastChild.textContent = "Refresh picks"; return; }
      forYou = r.data; forYouError = ""; if (view === "foryou" && !searching) { draw(); scrollTo({ top: 0, behavior: "smooth" }); }
    }, "refresh");
    const manage = button("Hidden & watched", "small ghost", openForYouMarks, "list");
    const right = el("div", "fy-btns"); right.append(manage, refresh); bar.append(left, right); return bar;
  }
  // send a verdict on one pick to tvbot, then drop it from the page
  async function markPick(p, action, done) {
    const r = await api("/api/tv/api/feedback", { method: "POST", body: { action, tmdb: String(p.tmdbId), type: p.mediaType, title: p.title } });
    if (!r.ok) { toast(errorText(r, "Couldn't save that."), "error"); return false; }
    if (forYou) forYou = forYou.filter(f => Number(f.tmdb) !== Number(p.tmdbId));
    done?.(); if (view === "foryou" && !searching) draw();
    toast(action === "watched" ? `Marked ${p.title} as watched. Picks will lean on it.` : `Won't recommend ${p.title} again.`, { action: { label: "Undo", onClick: async () => {
      await api("/api/tv/api/feedback", { method: "POST", body: { action: "undo", tmdb: String(p.tmdbId), type: p.mediaType, title: p.title } });
      forYou = null; if (view === "foryou" && !searching) draw();
    } } });
    return true;
  }
  async function openForYouMarks() {
    let box;
    openSheet(body => { body.append(el("div", "sh-content")); box = body.firstChild; box.append(el("div", "kicker", "FOR YOU"), el("h2", null, "Hidden & watched"), skeleton("list", 3)); });
    const r = await api("/api/tv/api/feedback");
    if (!box.isConnected) return;
    box.replaceChildren(el("div", "kicker", "FOR YOU"), el("h2", null, "Hidden & watched"));
    if (!r.ok) { box.append(note("Couldn't load your list", errorText(r, "tvbot didn't answer."))); return; }
    const groups = [["Marked as watched", "These shape your picks.", r.data.watched || []], ["Never recommend", "Hidden from For You.", r.data.hidden || []]];
    if (!groups.some(g => g[2].length)) box.append(note("Nothing yet", "Open a pick in For You to hide it or mark it as watched."));
    for (const [title, sub, list] of groups) {
      if (!list.length) continue;
      const s = sheetSection(title.toUpperCase(), el("span", "aside", sub)); s.classList.add("fy-marks");
      for (const m of list) {
        const row = el("div", "fy-mark"); row.append(el("span", null, m.title || (m.type + " " + m.tmdb)));
        row.append(button("Undo", "small ghost", async e => {
          const b = e.currentTarget; b.disabled = true;
          const x = await api("/api/tv/api/feedback", { method: "POST", body: { action: "undo", tmdb: m.tmdb, type: m.type, title: m.title } });
          if (!x.ok) { b.disabled = false; toast(errorText(x, "Couldn't undo that."), "error"); return; }
          row.remove(); forYou = null; if (view === "foryou" && !searching) draw();
        }));
        s.append(row);
      }
      box.append(s);
    }
  }
  // a pick that's already coming down (in the download queue under its name)
  const flat = t => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  const isDownloading = p => { const n = flat(p.title); return n.length > 3 && (downloads?.items || []).some(d => ["downloading", "importing"].includes(d.lifecycle) && (flat(d.label || d.name).includes(n))); };
  const pickTile = (p, i, why) => tile({ poster: p.posterUrl, title: p.title, badge: isDownloading(p) ? "Downloading" : null, badgeClass: "new", sub: why && p.because[0] ? "Because you watched " + p.because[0] : [p.year, typeName(p.mediaType)].filter(Boolean).join(" · "),
    rating: p.rating >= 6 ? p.rating : null, onClick: () => openRequest(p) }, i);
  function spotlight(items) {
    if (!items.length) return el("div");
    const box = el("section", "hub-spot"), layers = [el("div", "bg"), el("div", "bg")], inner = el("div", "in"), dots = el("div", "dots");
    box.append(...layers, inner, dots);
    let at = -1, layer = 0;
    const show = n => {
      at = (n + items.length) % items.length; const p = items[at];
      layer ^= 1; layers[layer].style.backgroundImage = bg(p.backdropUrl); layers[layer].classList.add("on"); layers[layer ^ 1].classList.remove("on");
      const meta = el("div", "meta"); [p.year, typeName(p.mediaType)].filter(Boolean).forEach(x => meta.append(el("span", null, String(x))));
      if (p.rating) { const st = el("span", "star"); st.append(icon("star"), document.createTextNode(p.rating.toFixed(1))); meta.append(st); }
      const acts = el("div", "acts");
      acts.append(button(p.mediaType === "tv" ? "Request show" : "Request film", "primary", () => openRequest(p), "plus"), button("More info", "", () => openRequest(p), "info"));
      inner.replaceChildren(el("div", "why", p.because[0] ? "Because you watched " + p.because[0] : "Picked for you"), el("h2", null, p.title), meta, el("p", null, p.overview || ""), acts);
      inner.classList.remove("swap"); void inner.offsetWidth; inner.classList.add("swap");
      dots.querySelectorAll("button").forEach((d, i) => d.classList.toggle("on", i === at));
    };
    const restart = () => { clearInterval(spotTimer); if (items.length > 1) spotTimer = setInterval(() => { if (!document.hidden && !sheetOpen() && !box.matches(":hover")) show(at + 1); }, 8000); };
    items.forEach((p, i) => { const d = el("button"); d.type = "button"; d.setAttribute("aria-label", "Show " + p.title); d.onclick = () => { show(i); restart(); }; dots.append(d); });
    if (items.length < 2) dots.hidden = true;
    // swipe between picks on phones
    let sx = null; box.addEventListener("touchstart", e => { sx = e.touches[0].clientX; }, { passive: true });
    box.addEventListener("touchend", e => { if (sx == null) return; const dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50) { show(at + (dx < 0 ? 1 : -1)); restart(); } });
    show(0); restart(); return box;
  }

  // ---------- Coming up ----------
  async function drawUpcoming() {
    const v = fresh();
    if (!calendar || Date.now() - calendarAt > 5 * 60000) {
      v.append(skeleton("list", 6));
      const r = await api("/api/media/calendar?days=21");
      calendar = r.ok ? r.data.items || [] : []; calendarAt = r.ok ? Date.now() : 0;
      if (view !== "upcoming" || searching) return;
      fresh(); if (!r.ok) { v.append(note("Couldn't load the calendar", errorText(r, "Sonarr and Radarr didn't answer."))); return; }
    }
    const tools = el("div", "hub-toolbar"), chips = el("div", "hub-chips");
    for (const [k, label] of [["all", "Everything"], ["tv", "Episodes"], ["movie", "Films"]]) {
      const c = el("button", "hub-chip" + (upFilter === k ? " on" : ""), label); c.type = "button"; c.onclick = () => { upFilter = k; drawUpcoming(); }; chips.append(c);
    }
    const items = calendar.filter(c => upFilter === "all" || c.mediaType === upFilter);
    tools.append(chips, el("div", "right", plural(items.length, "release") + " in the next 3 weeks")); v.append(tools);
    if (!items.length) { v.append(note("Nothing coming up", "New episodes of the shows you follow and films you're waiting for will show here.")); return; }
    const days = new Map();
    for (const c of items) { const t = Date.parse(c.date); const k = dayKey(t); if (!days.has(k)) days.set(k, { t, list: [] }); days.get(k).list.push(c); }
    for (const { t, list } of days.values()) {
      const s = section(dayLabel(t).toUpperCase(), new Date(t).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }), plural(list.length, "release"));
      const g = el("div", "hub-cal");
      for (const c of list) g.append(calendarItem(c));
      s.append(g); v.append(s);
    }
  }
  function calendarItem(c) {
    const b = el("button", "hub-cal-item"); b.type = "button";
    const th = el("div", "th"); th.style.backgroundImage = bg(c.fanartUrl || c.posterUrl);
    const info = el("div", "info"), when = el("div", "when"), past = Date.parse(c.date) < Date.now();
    if (c.hasFile) { const tag = el("span", "hub-tag good"); tag.append(icon("check"), document.createTextNode("Downloaded")); when.append(tag); }
    else if (past && c.mediaType === "tv") when.append(el("span", "hub-tag warn", "Aired · not downloaded yet"));
    else when.append(el("span", "hub-tag accent", c.mediaType === "tv" ? timeText(c.date) : c.episodeTitle));
    if (c.network) when.append(el("span", "s", c.network));
    info.append(el("div", "t", c.title), el("div", "s", c.mediaType === "tv" ? [c.code, c.episodeTitle].filter(Boolean).join(" · ") : c.episodeTitle), when);
    b.append(th, info);
    b.onclick = () => openLibraryItem(library.find(l => l.serviceKey === c.serviceKey && l.id === c.id) || { serviceKey: c.serviceKey, id: c.id, title: c.title, mediaType: c.mediaType, posterUrl: c.posterUrl, fanartUrl: c.fanartUrl },
      c.mediaType === "tv" ? { season: Number(c.code.slice(1, 3)) } : {});
    return b;
  }

  // ---------- Library ----------
  function drawLibrary() {
    const v = fresh();
    if (!library.length) { v.append(note("Your library is empty", services.some(s => s.connected) ? "Search above to add your first show or film." : "Sonarr and Radarr aren't connected to Homebase.")); return; }
    const shows = library.filter(l => l.mediaType === "tv"), films = library.filter(l => l.mediaType === "movie");
    const missingEps = shows.filter(l => l.monitored).reduce((n, l) => n + missingOf(l), 0), missingFilms = films.filter(l => l.monitored && !l.sizeOnDisk).length;
    const onDisk = size(library.reduce((n, l) => n + (l.sizeOnDisk || 0), 0)) || "0 B";
    const stats = el("div", "hub-stats");
    stats.append(stat("Shows", String(shows.length), plural(shows.reduce((n, l) => n + l.episodeFileCount, 0), "episode") + " on disk"),
      stat("Films", String(films.length), films.filter(l => l.sizeOnDisk).length + " downloaded"),
      stat("Missing", String(missingEps + missingFilms), [missingEps && plural(missingEps, "episode"), missingFilms && plural(missingFilms, "film")].filter(Boolean).join(" · ") || "All caught up", missingEps + missingFilms ? "warn" : ""),
      stat("On disk", onDisk.split(" "), "Across " + plural(services.filter(s => s.connected).length, "service")));
    v.append(stats);

    const tools = el("div", "hub-toolbar"), chips = el("div", "hub-chips");
    const tvServices = services.filter(s => s.connected && s.type === "tv");
    const filters = [["all", "All"], ["tv", "Shows"], ["movie", "Films"], ["missing", "Missing"], ...(tvServices.length > 1 ? tvServices.map(s => [s.key, s.name]) : [])];
    for (const [k, label] of filters) { const c = el("button", "hub-chip" + (libFilter === k ? " on" : ""), label); c.type = "button"; c.onclick = () => { libFilter = k; store.set("hb_lib_filter", k); drawLibrary(); }; chips.append(c); }
    const sort = el("select", "hub-select"); sort.setAttribute("aria-label", "Sort");
    for (const [k, label] of [["added", "Recently added"], ["title", "A–Z"], ["year", "Newest first"], ["size", "Biggest first"], ["missing", "Most missing"]]) { const o = el("option", null, label); o.value = k; sort.append(o); }
    sort.value = libSort; sort.onchange = () => { libSort = sort.value; store.set("hb_lib_sort", libSort); drawLibrary(); };
    const items = library.filter(l => libFilter === "all" || l.mediaType === libFilter || l.serviceKey === libFilter || (libFilter === "missing" && missingOf(l) && (l.monitored || l.mediaType === "movie")));
    const cmp = { added: (a, b) => Date.parse(b.added || 0) - Date.parse(a.added || 0), title: (a, b) => a.title.localeCompare(b.title), year: (a, b) => (b.year || 0) - (a.year || 0),
      size: (a, b) => (b.sizeOnDisk || 0) - (a.sizeOnDisk || 0), missing: (a, b) => missingOf(b) - missingOf(a) }[libSort] || (() => 0);
    items.sort(cmp);
    const right = el("div", "right"); right.append(el("span", null, plural(items.length, "title")), sort);
    tools.append(chips, right); v.append(tools);
    v.append(items.length ? grid(items.slice(0, 800), libraryTile) : note("Nothing here", libFilter === "missing" ? "Everything you follow is downloaded." : "Try another filter."));
  }

  // ---------- Downloads ----------
  // the four numbers along the top: [label, value, detail, class]
  function downloadStats(items) {
    const downloading = items.filter(i => i.lifecycle === "downloading"), paused = downloading.filter(i => /paused/i.test(i.status || "")).length;
    const importing = items.filter(i => i.lifecycle === "importing").length, done = items.filter(i => i.lifecycle === "imported").length;
    const attention = items.filter(i => i.lifecycle === "failed" || i.lifecycle === "blocked").length;
    return [["Downloading", String(downloading.length - paused), paused ? plural(paused, "paused") : downloading.length ? Math.round(downloading.reduce((n, i) => n + (Number(i.progress) || 0), 0) / downloading.length) + "% average" : "Queue is empty"],
      ["Importing", String(importing), importing ? "Sonarr/Radarr moving files" : "Nothing waiting"],
      ["Finished", String(done), "Recently imported"],
      ["Attention", String(attention), attention ? "Blocked imports or failures" : "No problems", attention ? "warn" : ""]];
  }
  // Grabbed → Downloading → Importing → Imported, like Sonarr's Activity queue
  const STAGES = ["Grabbed", "Downloading", "Importing", "Imported"];
  function stageTrack(i) {
    const at = i.lifecycle === "imported" ? 3 : i.stage === "imported" ? 3 : i.lifecycle === "importing" || i.lifecycle === "blocked" ? 2 : 1;
    const track = el("div", "hub-stages" + (i.lifecycle === "blocked" ? " blocked" : ""));
    STAGES.forEach((label, n) => track.append(el("span", n < at || (n === at && i.lifecycle === "imported") ? "done" : n === at ? "now" : "", label)));
    // the Downloading step fills up as the download progresses
    if (at === 1) track.children[1].style.setProperty("--p", Math.round(Number(i.progress) || 0) + "%");
    return track;
  }
  function drawDownloads() {
    const v = fresh();
    if (!downloads) { v.append(skeleton("list", 4)); return; }
    if (downloads.error) { v.append(note("Couldn't load downloads", downloads.error)); return; }
    const items = visibleDownloadItems();
    dlShape = downloadShape(items);
    const waiting = i => (/queued/i.test(i.status || "") ? 1 : 0), place = i => (i.queuePos > 0 ? i.queuePos : 1e6);
    const active = items.filter(i => i.lifecycle === "downloading" || i.lifecycle === "importing").sort((a, b) => waiting(a) - waiting(b) || place(a) - place(b)), done = items.filter(i => i.lifecycle === "imported"), failed = items.filter(i => i.lifecycle === "failed" || i.lifecycle === "blocked");
    const stats = el("div", "hub-stats");
    stats.append(...downloadStats(items).map(([k, v, d, cls]) => stat(k, v, d, cls)));
    v.append(stats);
    const strip = autopilotStrip(); if (strip) v.append(strip);
    if (!items.length) { v.append(note("Nothing downloading", "Request something from For You or search, and it'll show up here.")); return; }
    for (const [kicker, title, list] of [["IN PROGRESS", "Downloading", active], ["NEEDS ATTENTION", "Blocked or failed", failed], ["DONE", "Recently finished", done]]) {
      const hiddenFailed = (downloads.items || []).filter(item => item.lifecycle === "failed" && dismissedDownloadHistory.has(String(item.id))).length;
      if (!list.length && !(kicker === "NEEDS ATTENTION" && hiddenFailed)) continue;
      const aside = kicker === "NEEDS ATTENTION" && hiddenFailed
        ? button(showDismissedDownloads ? "Hide dismissed" : "Show dismissed (" + hiddenFailed + ")", "small", () => { showDismissedDownloads = !showDismissedDownloads; drawDownloads(); })
        : plural(list.length, "item");
      const s = section(kicker, title, aside), box = el("div", "hub-list");
      for (const i of list) box.append(downloadRow(i));
      s.append(box); v.append(s);
    }
    if (flashDownload) {
      const words = flashDownload.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").slice(0, 3);
      const row = [...v.querySelectorAll(".hub-dl")].find(r => words.every(w => r.dataset.name.includes(w)));
      if (row) { flashDownload = ""; row.classList.add("hub-flash"); row.scrollIntoView({ behavior: "smooth", block: "center" }); }
    }
  }
  // ---------- subtitle and quality check (tvbot reads every episode's streams from Jellyfin, cached an hour) ----------
  async function loadLibraryCheck(refresh) {
    const r = await api("/api/tv/api/librarycheck" + (refresh ? "?refresh=1" : ""));
    if (r.ok) { libCheck = r.data; libCheckError = ""; } else libCheckError = errorText(r, "Couldn't check the library.");
    if (view === "attention" && !searching) drawAttention();
  }
  // ---------- the server: after a restart, app settings, drives, updates, what changed (Jarvis, app/upkeep.py) ----------
  async function loadUpkeep() {
    const r = await api("/api/jarvis/upkeep");
    if (r.ok) { upkeep = r.data; upkeepError = ""; } else upkeepError = errorText(r, "Couldn't reach Jarvis's server checks.");
    if (view === "attention" && !searching) drawAttention();
  }
  function serverProblems() {
    if (!upkeep) return [];
    return [...((upkeep.reboot && upkeep.reboot.items) || []).map(i => ({ ...i, kind: "reboot" })),
      ...upkeep.settings.filter(f => f.level !== "info").map(f => ({ ...f, kind: "settings" })),
      ...upkeep.drives.disks.filter(d => !d.ok).map(d => ({ id: "disk:" + d.disk, what: d.name + ": " + d.problems.join(", "), kind: "drive" }))];
  }
  async function upkeepAction(body, label) {
    upkeepBusy = label; drawAttention();
    const r = await api("/api/jarvis/upkeep", { method: "POST", body });
    upkeepBusy = "";
    if (!r.ok || r.data.ok === false) toast((r.data && (r.data.text || r.data.error)) || "That didn't work.", "warn");
    else if (r.data.text) toast(r.data.text);
    await loadUpkeep();
  }
  const fmtWhen = at => { const d = new Date(at * 1000), days = Math.floor((Date.now() - d) / 864e5);
    return (days < 1 && d.getDate() === new Date().getDate() ? "Today" : days < 2 ? "Yesterday" : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })) + " " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
  function serverSection() {
    const s = section("SERVER", "Server checks", upkeep && upkeep.settings_at ? "Settings checked " + ago(new Date(upkeep.settings_at * 1000).toISOString()) : "");
    if (upkeepError) { s.append(note("Couldn't check the server", upkeepError)); return s; }
    if (!upkeep) { s.append(skeleton("list", 2)); return s; }
    const problems = serverProblems(), list = el("div", "hub-list");
    for (const p of problems) {
      const row = el("div", "ap-row warn"), info = el("div", "info"), ic = el("span", "ap-ic warn"), acts = el("div", "acts");
      info.append(el("div", "nm", p.what), el("div", "sub", p.kind === "reboot" ? "Since the server restarted " + fmtWhen(upkeep.reboot.at) : p.kind === "drive" ? "From the drive's own health readings" : "From the app's own connection test or warnings"));
      if (p.kind === "reboot" && p.fix) acts.append(button(upkeepBusy === p.id ? "Starting…" : p.fix === "minecraft" ? "Start Minecraft" : "Start it", "small primary", () => upkeepAction({ action: "fix", id: p.id }, p.id), "play"));
      ic.append(icon("info")); row.append(ic, info, acts); list.append(row);
    }
    if (problems.length) s.append(list);
    // drives, the media drive's forecast, updates
    const stats = el("div", "hub-stats"), media = upkeep.drives.media, up = upkeep.updates || {};
    for (const d of upkeep.drives.disks) stats.append(stat(d.name, d.ok ? "Healthy" : "Check", (d.temp != null ? d.temp + "°C" : "") + (d.life_left != null ? " · " + d.life_left + "% life left" : "") + (d.hours ? " · " + Math.round(d.hours / 8766 * 10) / 10 + " years on" : ""), d.ok ? "" : "warn"));
    if (media && media.free) {
      const months = media.full_in_days ? Math.round(media.full_in_days / 30.4) : null;
      stats.append(stat("Media drive space", [media.free, " free of " + media.size], months ? "Full in about " + (months >= 24 ? Math.round(months / 12) + " years" : months + " months") + " at " + media.per_day + " GB a day" : media.per_day != null && media.per_day <= 0 ? "Not filling up lately" : "Still measuring the rate", months && months < 3 ? "warn" : ""));
    }
    stats.append(stat("System updates", upkeep.restart_needed ? "Restart needed" : String(up.count ?? "?"), upkeep.restart_needed ? "To finish installing updates" : up.count ? (up.security ? up.security + " security · " : "") + "waiting" : "Up to date", upkeep.restart_needed ? "warn" : ""));
    s.append(stats);
    const infos = upkeep.settings.filter(f => f.level === "info");
    if (infos.length) { const l = el("div", "hub-list"); infos.forEach(f => { const r = el("div", "hub-dl"), i = el("div", "info"); i.append(el("div", "nm", f.what)); r.append(icon("download"), i); l.append(r); }); s.append(l); }
    if (!problems.length) s.append(note("Nothing needs you", "Everything that was running before the last restart is back, every app passes its connection tests and the drives are healthy."));
    s.append(button(upkeepBusy === "check" ? "Testing every app…" : "Run the settings check now", "small", () => upkeepAction({ action: "check" }, "check"), "refresh"));
    return s;
  }
  function changesSection() {
    const rows = (upkeep && upkeep.changes) || [];
    const s = section("SERVER", "Recent changes", rows.length ? "Last 14 days" : "");
    if (!upkeep) return s;
    if (!rows.length) { s.append(note("Nothing yet", "Restarts, app updates, package updates and anything Jarvis restarts will show here. The history started on 3 December.")); return s; }
    const ICON = { reboot: "restart", update: "download", packages: "download", container: "list", jarvis: "star" }, list = el("div", "hub-list");
    for (const c of changesAll ? rows : rows.slice(0, 8)) {
      const r = el("div", "hub-dl"), info = el("div", "info");
      info.append(el("div", "nm", c.what), el("div", "sub", fmtWhen(c.at)));
      r.append(icon(ICON[c.kind] || "info"), info); list.append(r);
    }
    s.append(list);
    if (rows.length > 8) s.append(button(changesAll ? "Show fewer" : "Show all " + rows.length, "small", () => { changesAll = !changesAll; drawAttention(); }, "list"));
    return s;
  }
  const looseTitle = t => String(t || "").toLowerCase().replace(/^(the|a|an) /, "").replace(/[^a-z0-9]+/g, "");
  const libraryMatch = (type, name, year) => library.find(l => l.mediaType === type && looseTitle(l.title) === looseTitle(name) && (!year || !l.year || Math.abs(l.year - year) <= 1));
  function libraryCheckSection() {
    const s = section("LIBRARY", "Subtitles and quality", libCheck ? "Checked " + ago(new Date(libCheck.at * 1000).toISOString()) : "");
    if (libCheckError) { s.append(note("Couldn't check the library", libCheckError)); return s; }
    if (!libCheck) { s.append(skeleton("list", 2)); return s; }
    const sum = kind => libCheck.libraries.filter(l => l.kind === kind).reduce((a, l) => ({ total: a.total + l.total, noEnglish: a.noEnglish + l.noEnglish, sd: a.sd + l.sd, hd720: a.hd720 + l.hd720 }), { total: 0, noEnglish: 0, sd: 0, hd720: 0 });
    const tv = sum("tv"), mv = sum("movie"), stats = el("div", "hub-stats");
    stats.append(stat("Episodes without English subs", [String(tv.noEnglish), " of " + tv.total], tv.noEnglish ? Math.round(tv.noEnglish / tv.total * 100) + "% of episodes" : "All covered", tv.noEnglish ? "warn" : ""),
      stat("Films without English subs", [String(mv.noEnglish), " of " + mv.total], mv.noEnglish ? Math.round(mv.noEnglish / mv.total * 100) + "% of films" : "All covered", mv.noEnglish ? "warn" : ""),
      stat("Episodes below HD", String(tv.sd), tv.hd720 ? tv.hd720 + " more at 720p" : "Everything is 720p or better", tv.sd ? "warn" : ""),
      stat("Films below 1080p", String(mv.sd + mv.hd720), mv.sd ? mv.sd + " below 720p" : "None below 720p"));
    s.append(stats);
    const rows = [
      ...libCheck.shows.map(x => ({ type: "tv", name: x.name, year: null, why: [x.noEnglish && x.noEnglish + " of " + x.episodes + " episodes without English subtitles", x.sd && x.sd + " below 720p", x.hd720 && x.hd720 + " at 720p"].filter(Boolean).join(" · "), bad: x.noEnglish + x.sd * 2 })),
      ...libCheck.films.map(x => ({ type: "movie", name: x.name, year: x.year, why: [x.noEnglish && "No English subtitles", x.height && x.height < 1000 && x.height + "p"].filter(Boolean).join(" · "), bad: (x.noEnglish ? 1 : 0) + (x.height < 700 ? 2 : 0) }))
    ].sort((a, b) => b.bad - a.bad || a.name.localeCompare(b.name));
    const list = el("div", "hub-list");
    for (const row of libCheckAll ? rows : rows.slice(0, 8)) {
      const mine = libraryMatch(row.type, row.name, row.year), line = el(mine ? "button" : "div", "hub-dl lc-row"), info = el("div", "info");
      info.append(el("div", "nm", row.name + (row.year ? " (" + row.year + ")" : "")), el("div", "sub", (row.type === "tv" ? "Show · " : "Film · ") + row.why));
      line.append(icon(row.type === "tv" ? "tv" : "play"), info);
      if (mine) { line.type = "button"; line.onclick = () => openLibraryItem(mine); line.append(icon("chevR")); }
      list.append(line);
    }
    s.append(list);
    if (rows.length > 8) s.append(button(libCheckAll ? "Show fewer" : "Show all " + rows.length, "small", () => { libCheckAll = !libCheckAll; drawAttention(); }, "list"));
    return s;
  }
  function drawAttention() {
    const v = fresh(), data = attentionItems();
    const { blockedDownloads, needsYou, serviceIssues, externalIssues } = data;
    const total = blockedDownloads.length + needsYou.length + serviceIssues.length + externalIssues.length + serverProblems().length;
    v.append(sectionHead("OPERATIONS", "Needs attention", total ? plural(total, "item") + (total === 1 ? " needs" : " need") + " a next step" : "Everything looks clear"));
    if (!downloads || (!autopilot && !autopilotError) || !healthLoaded) {
      v.append(note("Checking your services", "Homebase is checking download activity, Sonarr/Radarr and published app endpoints."));
      return;
    }
    if (autopilotError) v.append(note("Autopilot could not be checked", autopilotError + " Check the private service connection, then retry."));
    if (healthError) v.append(note("App health could not be checked", healthError + " Use Refresh all checks to try again."));
    if (downloads?.error) v.append(note("Download queue could not be checked", downloads.error + " Check the downloader connection, then retry."));
    if (blockedDownloads.length) {
      const s = section("DOWNLOADS", "Failed or blocked", plural(blockedDownloads.length, "item")), list = el("div", "hub-list");
      blockedDownloads.forEach(item => list.append(downloadRow(item))); s.append(list); v.append(s);
    }
    if (needsYou.length) {
      const s = section("AUTOPILOT", "Needs your help", plural(needsYou.length, "item")), list = el("div", "hub-list");
      for (const item of needsYou) {
        const row = el("div", "ap-row warn"), info = el("div", "info"), ic = el("span", "ap-ic warn"), acts = el("div", "acts");
        info.append(el("div", "nm", item.title || "Download needs attention"), el("div", "why", item.reason || "Autopilot could not safely resolve this."));
        if (item.detail) info.append(el("div", "sub", (item.service ? item.service + " says: " : "") + item.detail));
        if (item.serviceKey && item.queueId) {
          if (item.downloadId) acts.append(button("Fix import", "small primary", () => openImport({ ...item, label: item.title }), "list"));
          acts.append(...queueFixButtons(item.serviceKey, item.queueId));
        } else if (item.service === "qBittorrent") {
          const open = el("a", "hub-btn small", "Open qBittorrent"); open.href = "https://qb.danielvault.uk"; open.target = "_blank"; open.rel = "noopener noreferrer"; acts.append(open);
        } else acts.append(button("Open Autopilot", "small", () => setView("autopilot"), "chevR"));
        ic.append(icon("info")); row.append(ic, info, acts); list.append(row);
      }
      s.append(list); v.append(s);
    }
    if (serviceIssues.length) {
      const s = section("MEDIA SERVICES", "Sonarr and Radarr", plural(serviceIssues.length, "service")), list = el("div", "hub-list");
      for (const service of serviceIssues) {
        const row = el("div", "hub-dl"), info = el("div", "info");
        info.append(el("div", "nm", service.name), el("div", "sub", service.error || service.message || "Homebase couldn't connect. Check the service URL and protected API key, then retry."));
        row.append(icon("info"), info, button("Retry", "small", () => loadBasics().then(() => { if (view === "attention") drawAttention(); }), "refresh")); list.append(row);
      }
      s.append(list); v.append(s);
    }
    v.append(serverSection());
    v.append(libraryCheckSection());
    v.append(changesSection());
    // every app in one simple grid: connected (it answered, even with a sign-in page) or a problem, problems first
    const apps = Object.entries(health).sort(([a, x], [b, y]) => appBroken(y) - appBroken(x) || a.localeCompare(b));
    if (apps.length) {
      const ok = apps.filter(([, h]) => !appBroken(h)).length;
      const s = section("APPS", "Connections", ok === apps.length ? "All " + apps.length + " connected" : ok + " of " + apps.length + " connected"), grid = el("div", "hub-conns");
      for (const [name, h] of apps) {
        const bad = appBroken(h), tile = el("div", "hub-conn" + (bad ? " bad" : ""));
        tile.title = healthLabel(h) + (h.status ? " · HTTP " + h.status : "") + (h.ms ? " · " + h.ms + " ms" : "");
        tile.append(el("i"), el("b", null, name), el("small", null, bad ? healthLabel(h) : "Connected"));
        grid.append(tile);
      }
      s.append(grid); v.append(s);
    }
    if (!total && !healthError && !downloads?.error) v.append(note("No action needed", "No failed downloads, blocked imports, disconnected media services or unreachable apps were found."));
    v.append(button("Refresh all checks", "small", async () => {
      healthLoaded = false; healthError = "";
      await Promise.all([refreshDownloads(), loadAutopilot(), loadHealth(), loadBasics(), loadLibraryCheck(true), loadUpkeep()]);
      if (view === "attention") drawAttention();
    }, "refresh"));
  }
  function downloadRow(i) {
    const row = el("div", "hub-dl" + (i.lifecycle === "failed" || i.lifecycle === "blocked" ? " failed" : ""));
    row.dataset.id = String(i.id || i.name);
    row.dataset.name = String(i.name || "").toLowerCase().replace(/[^a-z0-9]+/g, " ");
    const src = /sab/i.test(i.source) ? ["sab", "SAB"] : /qbit|torrent/i.test(i.source) ? ["qb", "qB"] : ["arr", (i.source || "?").slice(0, 2)];
    const paused = /paused/i.test(i.status || ""), pct = Math.round(Number(i.progress) || 0), info = el("div", "info");
    info.append(el("div", "nm", i.label || String(i.name || "Download").replace(/[._]+/g, " ")));
    if (i.label) info.append(el("div", "rel", i.name));
    const sub = el("div", "sub");
    const status = i.lifecycle === "failed" ? "Failed" : i.lifecycle === "blocked" ? "Import blocked" : i.lifecycle === "imported" ? "Imported " + dateText(i.eventDate, { day: "numeric", month: "short" }) : i.lifecycle === "importing" ? i.status || "Importing" : paused ? "Paused · " + pct + "%" : pct + "%";
    const eta = i.lifecycle === "downloading" && !paused && i.etaSeconds > 0 ? (i.etaSeconds >= 3600 ? Math.floor(i.etaSeconds / 3600) + "h " + Math.round(i.etaSeconds % 3600 / 60) + "m left" : Math.max(1, Math.round(i.etaSeconds / 60)) + " min left") : "";
    sub.append(el("span", "dl-status", status));
    if (i.lifecycle === "downloading" && i.queuePos > 0 && /queued/i.test(i.status || "")) sub.append(el("span", null, "#" + i.queuePos + " in line"));
    const etaSpan = el("span", "dl-eta", eta); etaSpan.hidden = !eta; sub.append(etaSpan);
    [i.category, i.service, i.source].filter(Boolean).forEach(x => sub.append(el("span", null, x)));
    info.append(sub);
    if (i.lifecycle !== "failed") info.append(stageTrack(i));
    if (i.eventDetail && i.lifecycle !== "imported") { const why = el("div", "why", i.reason || i.eventDetail); if (i.reason && i.reason !== i.eventDetail) why.title = i.eventDetail; info.append(why); }
    row.append(el("div", "src " + src[0], src[1]), info);
    const acts = el("div", "acts");
    if (i.lifecycle === "downloading") {
      // not first in its downloader's line: one tap puts it at the front
      if (i.queuePos > 1 && !paused && (src[0] === "sab" || src[0] === "qb")) acts.append(iconButton("up", "Move to top of the queue", "", () => downloadAction(i, "top")));
      acts.append(iconButton(paused ? "play" : "pause", paused ? "Resume" : "Pause", "", () => downloadAction(i, paused ? "resume" : "pause")));
      // a bad or slow release (a torrent when Usenet has it): delete it, never pick it again, and search for a different one
      if (i.serviceKey && i.queueId && src[0] === "qb") acts.append(armed(iconButton("refresh", "Swap this torrent for a Usenet copy"), "Tap again to swap for Usenet", () => queueFix(i.serviceKey, i.queueId, "usenet")));
      else if (i.serviceKey && i.queueId && src[0] === "sab") acts.append(armed(iconButton("refresh", "Delete and find another release"), "Tap again to delete and search again", () => queueFix(i.serviceKey, i.queueId, "research")));
      acts.append(armed(iconButton("trash", "Remove", "danger"), "Tap again to remove", () => downloadAction(i, "remove")));
    }
    // a blocked import, or one Sonarr/Radarr is waiting on: open their manual import right here
    if ((i.lifecycle === "blocked" || i.lifecycle === "importing") && i.serviceKey && i.downloadId) acts.append(button("Fix import", "small" + (i.lifecycle === "blocked" ? " primary" : ""), () => openImport(i), "list"));
    if (i.lifecycle === "blocked" && i.serviceKey && i.queueId) acts.append(...queueFixButtons(i.serviceKey, i.queueId));
    if (i.lifecycle === "failed") {
      acts.append(button("Replace", "small", () => downloadAction(i, "replace"), "refresh"));
      const dismissed = dismissedDownloadHistory.has(String(i.id));
      const hide = button(dismissed ? "Restore" : "Dismiss", "small", () => setDownloadHistoryDismissed(i, !dismissed), dismissed ? "refresh" : "close");
      hide.title = dismissed ? "Restore this failed entry in Homebase" : "Hide this failed entry from Homebase on this device";
      acts.append(armed(hide, dismissed ? "Tap again to restore" : "Tap again to dismiss", () => setDownloadHistoryDismissed(i, !dismissed)));
    }
    if (acts.childNodes.length) row.append(acts);
    return row;
  }
  // ---------- manual import: match each file to the right show/episode or film, then import or remove ----------
  const episodeCache = new Map();
  async function episodesOf(serviceKey, seriesId) {
    const key = serviceKey + ":" + seriesId;
    if (!episodeCache.has(key)) {
      const r = await api(`/api/media/details?serviceKey=${encodeURIComponent(serviceKey)}&id=${seriesId}`);
      episodeCache.set(key, r.ok ? (r.data.item.episodes || []).sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber) : []);
    }
    return episodeCache.get(key);
  }
  async function openImport(item) {
    let content;
    const title = item.label || String(item.name || "Download").replace(/[._]+/g, " ");
    openSheet(body => {
      content = el("div", "sh-content"); content.style.paddingTop = "26px";
      content.append(el("div", "kicker", "FIX IMPORT · " + (item.service || "")), el("h2", "imp-title", title));
      if (item.reason || item.eventDetail) content.append(el("div", "hub-banner imp-why", item.reason || item.eventDetail));
      content.append(skeleton("list", 2)); body.append(content);
    });
    const r = await api(`/api/media/import?serviceKey=${encodeURIComponent(item.serviceKey)}&downloadId=${encodeURIComponent(item.downloadId)}`);
    if (!content.isConnected) return;
    content.querySelector(".hub-list")?.remove();
    if (!r.ok) { content.append(note("Couldn't read this download", errorText(r, "Sonarr/Radarr didn't answer."))); return; }
    const tv = r.data.mediaType === "tv", files = r.data.files || [];
    const own = library.filter(l => l.serviceKey === item.serviceKey).sort((a, b) => a.title.localeCompare(b.title));
    const picks = [];
    const sec = sheetSection(files.length ? "FILES IN THIS DOWNLOAD" : "NOTHING TO IMPORT", el("span", "aside", plural(files.length, "file")));
    sec.style.marginTop = "18px"; content.append(sec);
    if (!files.length) sec.append(note("No files found", "The download may still be moving, or it was already imported. You can remove it from the queue below."));
    for (const f of files) {
      const rejected = f.rejections.filter(x => !/not an upgrade|already/i.test(x));
      // start unticked only for real samples (named "sample", or flagged exactly "Sample"), not "unable to determine if…"
      const sample = /(^|[^a-z])sample([^a-z]|$)/i.test(f.name.split("/").pop()) || rejected.some(x => /^sample\.?$/i.test(x.trim()));
      const pick = { path: f.path, on: !sample, seriesId: f.seriesId, episodeIds: f.episodes?.map(e => e.id) || [], movieId: f.movieId };
      picks.push(pick);
      const box = el("div", "imp-file"), head = el("label", "imp-head"), cb = el("input"); cb.type = "checkbox"; cb.checked = pick.on; cb.onchange = () => { pick.on = cb.checked; box.classList.toggle("off", !cb.checked); };
      const txt = el("div", "imp-txt"); txt.append(el("div", "nm", f.name));
      const p = el("div", "hub-pills"); [f.quality && pill(f.quality), f.size && pill(size(f.size)), f.releaseGroup && pill(f.releaseGroup)].filter(Boolean).forEach(x => p.append(x)); txt.append(p);
      for (const why of f.rejections) txt.append(el("div", "why", why));
      head.append(cb, txt); box.append(head); box.classList.toggle("off", !pick.on);
      const fields = el("div", "hub-fields");
      if (tv) {
        const shows = own.filter(l => l.mediaType === "tv");
        const epField = el("div");
        const drawEpisodes = async () => {
          epField.replaceChildren(); if (!pick.seriesId) return;
          const eps = await episodesOf(item.serviceKey, pick.seriesId);
          if (!eps.some(e => pick.episodeIds.includes(e.id))) pick.episodeIds = [];
          const opts = [["", "Pick the episode…"], ...eps.map(e => [String(e.id), `S${String(e.seasonNumber).padStart(2, "0")}E${String(e.episodeNumber).padStart(2, "0")} · ${e.title || "Episode " + e.episodeNumber}`])];
          epField.append(select(pick.episodeIds.length > 1 ? `Episodes (${pick.episodeIds.length} detected)` : "Episode", opts, String(pick.episodeIds[0] || ""), v => { pick.episodeIds = v ? [Number(v)] : []; }));
        };
        fields.append(select("Show", [["", "Pick the show…"], ...shows.map(l => [String(l.id), l.title])], String(pick.seriesId || ""), v => { pick.seriesId = Number(v) || null; pick.episodeIds = []; drawEpisodes(); }), epField);
        drawEpisodes();
      } else {
        const films = own.filter(l => l.mediaType === "movie");
        fields.append(select("Film", [["", "Pick the film…"], ...films.map(l => [String(l.id), l.title + (l.year ? ` (${l.year})` : "")])], String(pick.movieId || ""), v => { pick.movieId = Number(v) || null; }));
      }
      box.append(fields); sec.append(box);
    }

    const foot = el("div", "sh-foot"), bl = el("label", "imp-bl"), blc = el("input"); blc.type = "checkbox"; blc.checked = true;
    bl.append(blc, el("span", null, "Blocklist this release when removing"));
    const remove = armed(button("Remove", "danger", null, "trash"), "Tap again to remove", async () => {
      const x = await api("/api/media/import", { method: "POST", body: { action: "remove", serviceKey: item.serviceKey, queueId: item.queueId, blocklist: blc.checked } });
      toast(x.ok ? x.data.message : errorText(x, "Couldn't remove it."), x.ok ? {} : "error");
      if (x.ok) { closeSheet(); setTimeout(refreshDownloads, 1500); }
    });
    const go = button("Import", "primary", async () => {
      const chosen = picks.filter(p => p.on);
      if (!chosen.length) { toast("Tick at least one file to import.", "error"); return; }
      if (chosen.some(p => tv ? !p.seriesId || !p.episodeIds.length : !p.movieId)) { toast(tv ? "Pick the show and episode for each ticked file." : "Pick the film for each ticked file.", "error"); return; }
      go.disabled = true; go.lastChild.textContent = "Importing…";
      const x = await api("/api/media/import", { method: "POST", body: { action: "import", serviceKey: item.serviceKey, downloadId: item.downloadId, files: chosen.map(p => tv ? { path: p.path, seriesId: p.seriesId, episodeIds: p.episodeIds } : { path: p.path, movieId: p.movieId }) } });
      toast(x.ok ? x.data.message : errorText(x, "The import didn't go through."), x.ok ? {} : "error");
      if (x.ok) { closeSheet(); setTimeout(refreshDownloads, 3000); } else { go.disabled = false; go.lastChild.textContent = "Import"; }
    }, "download");
    if (!files.length) go.disabled = true;
    foot.append(bl, el("span", "spacer"), item.queueId ? remove : el("span"), go); foot.querySelector(".spacer").style.flex = "1";
    content.append(foot);
  }

  async function downloadAction(item, action) {
    const r = await api("/api/downloads", { method: "POST", body: { action, source: item.source, id: item.id, name: item.name, torrentHash: item.torrentHash, nzoId: item.nzoId } });
    toast(r.ok ? (action === "top" && r.data?.message) || { top: "Moved to the top.", pause: "Paused.", resume: "Resumed.", remove: "Removed from the queue.", replace: "Looking for a different release." }[action] : errorText(r, "That didn't work."), r.ok ? {} : "error");
    refreshDownloads();
  }
  // one-tap fixes for a download stuck in a Sonarr/Radarr queue (Autopilot's "fix" action)
  async function queueFix(serviceKey, queueId, fix) {
    const r = await api("/api/autopilot", { method: "POST", body: { action: "fix", fix, serviceKey, queueId } });
    toast(r.ok ? r.data.message : errorText(r, "That didn't work."), r.ok ? {} : "error");
    if (r.ok && autopilot?.lastRun?.needsYou) autopilot.lastRun.needsYou = autopilot.lastRun.needsYou.filter(n => !(n.serviceKey === serviceKey && n.queueId === queueId));
    await refreshDownloads();
    if (view === "attention") drawAttention();
  }
  const queueFixButtons = (serviceKey, queueId) => [
    armed(button("Find another", "small", null, "search"), "Tap again: blocklist and search", () => queueFix(serviceKey, queueId, "research")),
    armed(button("Remove", "small danger", null, "trash"), "Tap again to remove", () => queueFix(serviceKey, queueId, "remove"))
  ];
  function goToDownloads(name) { flashDownload = name || ""; closeSheet(); setView("downloads"); refreshDownloads(); scrollTo({ top: 0, behavior: "smooth" }); }
  const viewDownloads = { label: "View downloads", onClick: () => goToDownloads() };

  // ---------- Autopilot: self-healing downloads and the storage planner ----------
  // /api/autopilot (rules, last check, log) and /api/storage (drives, forecast, suggestions). Suggestions are
  // never acted on by themselves: Daniel ticks them, sees the total, and confirms in a sheet.
  let autopilot = null, autopilotError = "", storage = null, storageError = "", storageAt = 0, apBusy = false;
  const apSelected = new Map();
  const ago = d => { const t = Date.parse(d); if (!t) return ""; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : dateText(d, { day: "numeric", month: "short" }); };
  const RULE_ICON = { stalled: "refresh", importBlocked: "download", autoImport: "download", retryFailed: "refresh", research: "search", upgrade: "star" };
  async function loadAutopilot() {
    const r = await api("/api/autopilot");
    if (r.ok) { autopilot = r.data; autopilotError = ""; } else autopilotError = errorText(r, "Couldn't reach Autopilot.");
    const needs = autopilot?.lastRun?.needsYou?.length || 0;
    $("apCount").textContent = needs || ""; $("apCount").classList.toggle("warn", needs > 0);
    updateAttentionCount();
  }
  async function loadStorage(force) {
    if (!force && storage && Date.now() - storageAt < 300000) return;
    const r = await api("/api/storage");
    if (r.ok) { storage = r.data; storageError = ""; storageAt = Date.now(); } else storageError = errorText(r, "Couldn't read storage.");
  }
  function apRedraw() { if (view === "autopilot" && !searching) { $("view").classList.add("quiet"); drawAutopilot(); } }

  function apSwitch(on, label, onChange) {
    const b = el("button", "ap-switch" + (on ? " on" : "")); b.type = "button"; b.setAttribute("role", "switch"); b.setAttribute("aria-checked", on); b.setAttribute("aria-label", label);
    b.append(el("i")); b.onclick = () => onChange(!b.classList.contains("on")); return b;
  }
  async function setRule(key, on) {
    const rules = { [key]: on };
    autopilot.settings.rules[key] = on; apRedraw();
    const r = await api("/api/autopilot", { method: "POST", body: { action: "settings", rules } });
    if (r.ok) autopilot = r.data; else { autopilot.settings.rules[key] = !on; toast(errorText(r, "Couldn't save that."), "error"); }
    apRedraw();
  }
  async function runAutopilotNow() {
    if (apBusy) return; apBusy = true; apRedraw();
    const r = await api("/api/autopilot", { method: "POST", body: { action: "run" } });
    apBusy = false;
    if (r.ok) { autopilot = r.data; const n = autopilot.lastRun?.fixed || 0, needs = autopilot.lastRun?.needsYou?.length || 0;
      toast(n ? "Autopilot fixed " + plural(n, "thing") + "." : needs ? "Nothing it could fix by itself; " + needs + " need you." : "All clear. Nothing needed fixing.");
      if (n) refreshDownloads();
    } else toast(errorText(r, "Autopilot couldn't finish."), "error");
    await loadAutopilot(); apRedraw();
  }

  function drawAutopilot() {
    const v = fresh();
    if (!autopilot && !autopilotError) { v.append(skeleton("list", 3)); loadAutopilot().then(apRedraw); }
    else v.append(autopilotPanel());
    v.append(storagePanel());
    if (!storage && !storageError) loadStorage().then(apRedraw);
    v.append(apSelectionBar());
  }

  function autopilotPanel() {
    const box = el("div");
    if (autopilotError && !autopilot) { box.append(note("Autopilot isn't reachable", autopilotError)); return box; }
    const { rules, settings, log, lastRun } = autopilot;
    const ruleKeys = Object.keys(rules), onCount = ruleKeys.filter(k => settings.rules[k]).length;
    const weekAgo = Date.now() - 7 * 86400000, fixedWeek = log.filter(e => Date.parse(e.at) > weekAgo && e.rule !== "research").length;
    const searched = log.filter(e => Date.parse(e.at) > weekAgo && e.rule === "research").length, needs = lastRun?.needsYou || [];

    const hero = el("div", "ap-hero" + (onCount ? " on" : ""));
    const pulse = el("span", "ap-pulse"); pulse.append(icon(onCount ? "check" : "pause"));
    const text = el("div", "t");
    text.append(el("div", "kicker", "AUTOPILOT"), el("h3", null, onCount ? onCount === ruleKeys.length ? "Looking after your downloads" : `${onCount} of ${ruleKeys.length} fixes switched on` : "Autopilot is paused"));
    text.append(el("p", null, lastRun ? "Checks every 15 minutes. Last check " + ago(lastRun.at) + (lastRun.trigger === "manual" ? " (by you)" : "") + "." : "Checks every 15 minutes. It hasn't run yet."));
    const run = button(apBusy ? "Checking…" : "Check now", "primary", runAutopilotNow, "refresh"); run.disabled = apBusy;
    hero.append(pulse, text, run); box.append(hero);

    const stats = el("div", "hub-stats");
    stats.append(stat("Fixed", String(fixedWeek), "In the last 7 days"), stat("Needs you", String(needs.length), needs.length ? "Couldn't be fixed safely" : "Nothing waiting", needs.length ? "warn" : ""),
      stat("Re-searching", String(lastRun?.waiting || 0), searched ? plural(searched, "search") + " this week" : "Missing episodes and films"),
      stat("Checked", String(lastRun?.checked ?? "–"), "Downloads in the queue"));
    box.append(stats);

    if (needs.length) {
      const s = section("NEEDS YOU", "Autopilot couldn't fix these", plural(needs.length, "item")), list = el("div", "hub-list");
      for (const n of needs) {
        const row = el("div", "ap-row warn"), info = el("div", "info");
        info.append(el("div", "nm", n.title), el("div", "why", n.reason));
        if (n.detail) { const d = el("div", "sub", n.service + " says: " + n.detail); info.append(d); } else if (n.service) info.append(el("div", "sub", n.service));
        const ic = el("span", "ap-ic warn"); ic.append(icon("info")); row.append(ic, info); list.append(row);
      }
      s.append(list); box.append(s);
    }
    if (lastRun?.notes?.length) box.append(Object.assign(el("div", "ap-notes"), { textContent: "Couldn't check everything last time: " + lastRun.notes.join(" · ") }));

    const rs = section("RULES", "What it fixes by itself", onCount + " on"), rlist = el("div", "ap-rules");
    for (const key of ruleKeys) {
      const row = el("div", "ap-rule"), info = el("div", "info"), ic = el("span", "ap-ic"); ic.append(icon(RULE_ICON[key] || "check"));
      info.append(el("div", "nm", rules[key].title), el("div", "sub", rules[key].detail));
      if (key === "stalled") {  // how long a torrent may sit without progress before it's replaced
        const pick = el("select", "hub-select ap-stall"); pick.setAttribute("aria-label", "Replace a stalled torrent after");
        for (const m of [15, 30, 60, 120, 240]) { const o = el("option", null, "Replace after " + (m < 60 ? m + " min" : m / 60 + (m === 60 ? " hour" : " hours"))); o.value = m; pick.append(o); }
        pick.value = String(settings.stallMinutes || 30);
        pick.onchange = async () => {
          const r = await api("/api/autopilot", { method: "POST", body: { action: "settings", stallMinutes: Number(pick.value) } });
          if (r.ok) { autopilot = r.data; toast("Stalled torrents are replaced after " + pick.selectedOptions[0].text.replace("Replace after ", "") + "."); } else toast(errorText(r, "Couldn't save that."), "error");
        };
        pick.style.marginTop = "8px"; info.append(pick);
      }
      row.append(ic, info, apSwitch(Boolean(settings.rules[key]), rules[key].title, on => setRule(key, on))); rlist.append(row);
    }
    rs.append(rlist); box.append(rs);

    const ls = section("LOG", "What it did", log.length ? plural(log.length, "action") : "");
    if (!log.length) ls.append(note("Nothing yet", "Fixes and re-searches will be listed here with the reason for each."));
    else {
      const list = el("div", "ap-log");
      for (const e of log.slice(0, 30)) {
        const row = el("div", "ap-entry " + e.rule), ic = el("span", "ap-ic"); ic.append(icon(RULE_ICON[e.rule] || "check"));
        const info = el("div", "info"); info.append(el("div", "nm", e.title), el("div", "sub", e.detail));
        const when = el("div", "when"); when.append(el("span", null, ago(e.at)), el("small", null, e.service || ""));
        row.append(ic, info, when); list.append(row);
      }
      ls.append(list);
    }
    box.append(ls);
    return box;
  }

  const GROUPS = [["watched", "WATCHED", "Finished by everyone who can see it"], ["unstarted", "NOT STARTED", "Nobody's started these in months"],
    ["duplicates", "DUPLICATES", "In more than one Sonarr"], ["oversized", "OVERSIZED", "Unusually large files"]];
  function storagePanel() {
    const box = el("div", "ap-storage");
    const s = section("STORAGE", "Storage planner", storage ? "Updated " + ago(storage.updatedAt) : "");
    box.append(s);
    if (storageError && !storage) { s.append(note("Couldn't read storage", storageError)); return box; }
    if (!storage) { s.append(skeleton("list", 2)); return box; }
    const drives = el("div", "ap-drives"), f = storage.forecast;
    for (const d of storage.drives) {
      const pct = d.total ? 100 * d.used / d.total : 0, card = el("div", "ap-drive " + d.kind + (pct >= 90 ? " full" : pct >= 80 ? " high" : ""));
      const head = el("div", "head"); head.append(el("b", null, d.name), el("span", null, size(d.free) + " free"));
      const bar = el("div", "bar"), fill = el("i"); fill.style.width = pct.toFixed(1) + "%"; bar.append(fill);
      const foot = el("div", "foot");
      foot.append(el("span", null, size(d.used) + " of " + size(d.total) + " used · " + Math.round(pct) + "%"));
      if (d.kind === "media" && f.perDay > 0) foot.append(el("span", "fc", f.daysLeft > 730 ? "Room for years at this pace" : "Full in about " + (f.daysLeft >= 60 ? Math.round(f.daysLeft / 30) + " months" : f.daysLeft >= 14 ? Math.round(f.daysLeft / 7) + " weeks" : plural(f.daysLeft, "day"))));
      card.append(head, bar, foot, el("div", "note", d.note)); drives.append(card);
    }
    s.append(drives);
    if (f.perDay > 0) s.append(el("p", "ap-pace", `About ${size(f.perDay)} a day comes in (${size(f.importedBytes)} across ${plural(f.imports, "import")} in the last ${f.windowDays} days).`));

    if (storage.watchData !== "ok") s.append(Object.assign(el("div", "ap-notes"), { textContent: "Couldn't read Jellyfin's watch history from tvbot, so watched and unstarted suggestions are missing." }));
    const any = GROUPS.some(([k]) => storage.groups[k]?.length);
    const sg = section("SUGGESTIONS", "What could go", "Never removed automatically");
    if (!any) sg.append(note("Nothing to suggest", "No finished, forgotten, duplicate or oversized titles right now."));
    for (const [key, kicker, title] of GROUPS) {
      const list = storage.groups[key] || [];
      if (!list.length) continue;
      const total = list.reduce((n, x) => n + x.size, 0);
      const g = el("div", "ap-group"), gh = el("div", "ap-group-head");
      const all = list.every(x => apSelected.has(x.key));
      const title2 = el("div"); title2.append(el("div", "kicker", kicker), el("b", null, title));
      const pickAll = button(all ? "Clear" : "Select all", "small", () => { for (const x of list) all ? apSelected.delete(x.key) : apSelected.set(x.key, x); apRedraw(); });
      gh.append(title2, el("span", "tot", plural(list.length, "title") + " · " + size(total)), pickAll);
      const rows = el("div", "ap-sugs");
      for (const x of list) rows.append(suggestionRow(x));
      g.append(gh, rows); sg.append(g);
    }
    box.append(sg);
    return box;
  }
  function suggestionRow(x) {
    const on = apSelected.has(x.key), row = el("label", "ap-sug" + (on ? " on" : ""));
    const cb = el("input"); cb.type = "checkbox"; cb.checked = on;
    cb.onchange = () => { cb.checked ? apSelected.set(x.key, x) : apSelected.delete(x.key); row.classList.toggle("on", cb.checked); updateSelectionBar(); };
    const poster = el("span", "po"); if (x.posterUrl) poster.style.backgroundImage = bg(x.posterUrl);
    const info = el("span", "info"); info.append(el("span", "nm", x.title + (x.year ? " (" + x.year + ")" : "")), el("span", "sub", x.reason));
    const meta = el("span", "meta"); meta.append(el("b", null, size(x.size)), el("small", null, (x.mediaType === "tv" ? "Series" : "Film") + " · " + x.serviceName));
    row.append(cb, el("span", "box"), poster, info, meta);
    return row;
  }
  function apSelectionBar() {
    const bar = el("div", "ap-selbar"); bar.id = "apSelBar";
    const t = el("span", "t"), go = button("Review and remove", "danger", openRemoveSheet, "trash"), clear = button("Clear", "small", () => { apSelected.clear(); apRedraw(); });
    bar.append(t, clear, go); requestAnimationFrame(updateSelectionBar); return bar;
  }
  function updateSelectionBar() {
    const bar = $("apSelBar"); if (!bar) return;
    const n = apSelected.size, total = [...apSelected.values()].reduce((s, x) => s + x.size, 0);
    bar.classList.toggle("show", n > 0);
    bar.querySelector(".t").textContent = n ? `${plural(n, "title")} selected · frees ${size(total)}` : "";
  }
  function openRemoveSheet() {
    const items = [...apSelected.values()], total = items.reduce((s, x) => s + x.size, 0);
    if (!items.length) return;
    openSheet(body => {
      const wrap = el("div", "ap-confirm");
      wrap.append(el("div", "kicker", "STORAGE PLANNER"), el("h2", null, `Remove ${plural(items.length, "title")}?`),
        el("p", null, `This removes them from Sonarr/Radarr and deletes their files, freeing about ${size(total)}. It can't be undone; you'd have to request them again.`));
      const list = el("div", "ap-confirm-list");
      for (const x of items) { const r = el("div"); r.append(el("span", null, x.title + (x.year ? " (" + x.year + ")" : "")), el("b", null, size(x.size))); list.append(r); }
      const acts = el("div", "ap-confirm-acts");
      const go = armed(button("Remove and delete files", "danger", null, "trash"), "Tap again to delete " + size(total), async () => {
        const r = await api("/api/storage", { method: "POST", body: { action: "delete", confirm: true, items: items.map(x => ({ serviceKey: x.serviceKey, id: x.id, title: x.title })) } });
        if (r.ok || r.data?.removed?.length) {
          const removed = r.data.removed || [];
          toast(`Removed ${plural(removed.length, "title")}.` + (r.data.failed?.length ? " Couldn't remove: " + r.data.failed.join(", ") : ""), r.data.failed?.length ? "error" : {});
          apSelected.clear(); closeSheet(); await loadStorage(true); loadBasics?.(); apRedraw();
        } else toast(errorText(r, "Couldn't remove those."), "error");
      });
      acts.append(go, button("Cancel", "", closeSheet));
      wrap.append(list, acts); body.append(wrap);
    });
  }

  // one line on Downloads: what Autopilot did lately, tap through to the Autopilot tab
  function autopilotStrip() {
    if (!autopilot) return null;
    const day = Date.now() - 86400000, fixed = autopilot.log.filter(e => Date.parse(e.at) > day && e.rule !== "research").length, needs = autopilot.lastRun?.needsYou?.length || 0;
    const on = Object.values(autopilot.settings.rules).some(Boolean);
    const b = el("button", "ap-strip" + (needs ? " warn" : "")); b.type = "button";
    const ic = el("span", "ap-ic"); ic.append(icon(needs ? "info" : on ? "check" : "pause"));
    b.append(ic, el("span", "t", !on ? "Autopilot is paused" : needs ? `Autopilot: ${plural(needs, "download")} need${needs === 1 ? "s" : ""} you` : fixed ? `Autopilot fixed ${plural(fixed, "download")} today` : "Autopilot is watching the queue"),
      el("span", "s", autopilot.lastRun ? "Checked " + ago(autopilot.lastRun.at) : ""), icon("chevR"));
    b.onclick = () => { setView("autopilot"); scrollTo({ top: 0, behavior: "smooth" }); };
    return b;
  }

  // ---------- search: your library first, then everything you could add ----------
  const norm = s => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
  $("q").addEventListener("input", () => {
    clearTimeout(searchTimer);
    const q = $("q").value.trim(); $("searchBox").classList.toggle("has-text", Boolean(q));
    if (q.length < 2) { if (searching) { searching = false; setView(view); } return; }
    if (!searching) { searching = true; document.querySelectorAll("#tabs button").forEach(b => { b.classList.remove("on"); b.setAttribute("aria-selected", "false"); }); moveIndicator(); }
    remoteResults = null; drawSearch();
    searchTimer = setTimeout(() => runSearch(q), 350);
  });
  $("qClear").onclick = () => { $("q").value = ""; $("q").dispatchEvent(new Event("input")); $("q").focus(); };
  $("q").addEventListener("keydown", e => { if (e.key === "Escape" && $("q").value) { e.stopPropagation(); $("qClear").click(); } });
  document.addEventListener("keydown", e => {
    if (e.key === "/" && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "") && !sheetOpen()) { e.preventDefault(); $("q").focus(); }
  });
  async function runSearch(q) {
    const seq = ++searchSeq;
    const r = await api("/api/media/search?q=" + encodeURIComponent(q));
    if (seq !== searchSeq || !searching) return;
    remoteResults = r.ok ? r.data.results || [] : []; remoteError = r.ok ? "" : errorText(r, "Search failed.");
    drawSearch();
  }
  function drawSearch() {
    const v = fresh(), q = norm($("q").value);
    const mine = library.filter(l => norm(l.title).includes(q)).sort((a, b) => (norm(b.title).startsWith(q) - norm(a.title).startsWith(q)) || Date.parse(b.added || 0) - Date.parse(a.added || 0));
    if (mine.length) { const s = section("IN YOUR LIBRARY", "Already yours", plural(mine.length, "match")); s.append(grid(mine.slice(0, 24), libraryTile)); v.append(s); }
    const s = section("ADD TO YOUR LIBRARY", "Request it");
    if (remoteResults == null) s.append(skeleton("grid", 6));
    else {
      const others = remoteResults.filter(r => !inLibrary(r));
      if (remoteError) s.append(note("Search didn't work", remoteError));
      else if (!others.length) s.append(note(mine.length ? "That's everything" : "No matches", mine.length ? "Everything matching is already in your library." : "Try a different spelling, or the year it came out."));
      else s.append(grid(others, (r, i) => tile({ poster: r.posterUrl, title: r.title, sub: [r.year, typeName(r.mediaType)].filter(Boolean).join(" · "), onClick: () => openRequest(r) }, i)));
    }
    v.append(s);
  }

  // ---------- sheets ----------
  function sheetHeader(body, { backdrop, poster, kicker, title, pills = [] }) {
    const wrap = el("div", "sh-banner-wrap"), banner = el("div", "sh-banner" + (backdrop ? "" : " blur"));
    banner.style.backgroundImage = bg(backdrop || poster); wrap.append(banner);
    const head = el("div", "sh-head"), art = el("div", "sh-poster"), txt = el("div", "sh-title");
    if (poster) art.style.backgroundImage = bg(poster);
    txt.append(el("div", "kicker", kicker), el("h2", null, title));
    const p = el("div", "hub-pills"); pills.filter(Boolean).forEach(x => p.append(x)); txt.append(p);
    head.append(art, txt);
    const content = el("div", "sh-content");
    body.append(wrap, head, content); return { content, pills: p };
  }
  function overview(text) { const p = el("p", "sh-overview", text || "No description yet."); p.onclick = () => p.classList.toggle("open"); return p; }
  function sheetSection(kicker, aside) { const s = el("div", "sh-section"); if (aside) { const h = el("div", "sh-section-head"); h.append(el("div", "kicker", kicker), aside); s.append(h); } else s.append(el("div", "kicker", kicker)); return s; }
  function select(label, options, value, onChange) {
    const f = el("label", "hub-field"), s = el("select");
    for (const [v, text] of options) { const o = el("option", null, text); o.value = v; s.append(o); }
    s.value = String(value); s.onchange = () => onChange(s.value); f.append(el("span", null, label), s); return f;
  }

  // request: not in your library yet
  const WHAT = [["all", "Every episode", "Everything that's aired, plus new ones"], ["latestSeason", "Latest season", "Just the newest season"],
    ["firstSeason", "First season", "Try it from the start"], ["future", "New episodes only", "From the next one that airs"], ["none", "I'll choose", "Add it, then pick episodes yourself"]];
  function openRequest(item) {
    const mine = inLibrary(item); if (mine) return openLibraryItem(mine);
    openSheet(body => {
      const tv = item.mediaType === "tv", choices = services.filter(s => s.connected && s.type === item.mediaType);
      const { content } = sheetHeader(body, { backdrop: item.backdropUrl || item.fanartUrl, poster: item.posterUrl, kicker: tv ? "SERIES" : "FILM", title: item.title,
        pills: [item.year && pill(String(item.year)), item.rating && pill(item.rating.toFixed(1), "", "star"), ...(item.genres || []).slice(0, 2).map(g => pill(g)), pill("Not in your library", "warn")] });
      if (item.because?.length) { const k = el("div", "kicker", "Because you watched " + item.because.join(", ")); k.style.marginBottom = "8px"; content.append(k); }
      content.append(overview(item.overview));
      if (item.fromForYou) {
        const acts = el("div", "fy-verdict");
        acts.append(button("Already watched", "small", () => markPick(item, "watched", closeSheet), "check"), button("Don't recommend again", "small ghost", () => markPick(item, "hide", closeSheet), "close"));
        content.append(acts);
      }
      if (!choices.length) { const n = note(tv ? "No Sonarr is connected" : "Radarr isn't connected", "Homebase can't add this until it's back."); n.style.marginTop = "16px"; content.append(n); return; }

      const pick = { serviceKey: (tv ? choices.find(s => s.key === "sonarr-daniel") : null)?.key || choices[0].key, monitorType: "all" };
      const defaults = key => {
        const s = svc(key), mineHere = library.filter(l => l.serviceKey === key), trim = p => String(p || "").replace(/\/+$/, "");
        const common = mostCommon(mineHere.map(l => trim(l.rootFolderPath)));
        pick.rootFolderPath = (s.rootFolders || []).find(f => trim(f.path) === common)?.path || s.rootFolders?.[0]?.path || "";
        const q = Number(mostCommon(mineHere.map(l => l.qualityProfileId)));
        pick.qualityProfileId = (s.qualityProfiles || []).some(p => p.id === q) ? q : s.qualityProfiles?.[0]?.id || 0;
      };
      defaults(pick.serviceKey);
      const foot = el("div", "sh-foot"), hint = el("div", "hint");
      const paintHint = () => { const s = svc(pick.serviceKey); hint.textContent = [s.name, pick.rootFolderPath, s.qualityProfiles?.find(q => q.id === pick.qualityProfileId)?.name].filter(Boolean).join(" · "); };
      if (tv) {
        const sec = sheetSection("WHAT TO GET"), opts = el("div", "hub-options");
        for (const [k, t, d] of WHAT) {
          const o = el("button", "hub-option" + (pick.monitorType === k ? " on" : "")); o.type = "button"; o.append(el("span", "t", t), el("span", "d", d));
          o.onclick = () => { pick.monitorType = k; opts.querySelectorAll(".hub-option").forEach(x => x.classList.toggle("on", x === o)); go.lastChild.textContent = k === "none" ? "Add show" : "Request show"; }; opts.append(o);
        }
        sec.append(opts); content.append(sec);
      }
      const more = el("details", "hub-more"), fields = el("div"); more.append(el("summary", null, "Where it goes and what quality"), fields);
      const fill = () => {
        fields.replaceChildren(); const s = svc(pick.serviceKey), row = el("div", "hub-fields");
        if (choices.length > 1) row.append(select(tv ? "Sonarr" : "Radarr", choices.map(c => [c.key, c.name]), pick.serviceKey, v => { pick.serviceKey = v; defaults(v); fill(); paintHint(); }));
        row.append(select("Folder", (s.rootFolders || []).map(f => [f.path, f.path + (f.freeSpace ? " · " + size(f.freeSpace) + " free" : "")]), pick.rootFolderPath, v => { pick.rootFolderPath = v; paintHint(); }));
        row.append(select("Quality", (s.qualityProfiles || []).map(q => [q.id, q.name]), pick.qualityProfileId, v => { pick.qualityProfileId = Number(v); paintHint(); }));
        fields.append(row);
      };
      fill(); content.append(more);

      const go = button(tv ? "Request show" : "Request film", "primary", async () => {
        go.disabled = true; go.lastChild.textContent = "Adding…";
        const searchOnAdd = pick.monitorType !== "none";
        const r = await api("/api/media/add", { method: "POST", body: { serviceKey: pick.serviceKey, mediaType: item.mediaType, tmdbId: item.tmdbId || 0, tvdbId: item.tvdbId || 0,
          rootFolderPath: pick.rootFolderPath, qualityProfileId: pick.qualityProfileId, monitored: true, searchOnAdd, monitorType: pick.monitorType, seasonFolder: true } });
        const already = r.status === 409 && r.data.code === "already_in_library";
        if (!r.ok && !already) { toast(errorText(r, "That request didn't go through."), "error"); go.disabled = false; go.lastChild.textContent = "Try again"; return; }
        if (forYou) forYou = forYou.filter(f => Number(f.tmdb) !== Number(item.tmdbId));
        await loadBasics();
        const m = library.find(l => l.serviceKey === pick.serviceKey && l.id === (r.data.item?.id || r.data.itemId)) || inLibrary(item);
        draw();
        const msg = already ? "It was already in your library." : !searchOnAdd ? `Added to ${svc(pick.serviceKey).name}. Pick the episodes you want below.`
          : `Added to ${svc(pick.serviceKey).name} and searching for ${tv ? "episodes" : "it"} now.`;
        // carry straight on to managing it
        if (m) openLibraryItem(m, { banner: msg, bannerAction: searchOnAdd && !already });
        else { closeSheet(); toast(msg, { action: viewDownloads }); }
      }, "plus");
      paintHint(); foot.append(hint, go); content.append(foot);
    });
  }

  // manage: what you already have
  async function openLibraryItem(lib, opts = {}) {
    let content, pillBox;
    openSheet(body => {
      ({ content, pills: pillBox } = sheetHeader(body, { backdrop: lib.fanartUrl, poster: lib.posterUrl, kicker: lib.mediaType === "tv" ? "SERIES · IN YOUR LIBRARY" : "FILM · IN YOUR LIBRARY", title: lib.title }));
      if (opts.banner) content.append(successBanner(opts.banner, opts.bannerAction));
      content.append(skeleton("list", 4));
    });
    const r = await api(`/api/media/details?serviceKey=${encodeURIComponent(lib.serviceKey)}&id=${lib.id}`);
    if (!content.isConnected) return;  // they moved on
    content.querySelector(".hub-list")?.remove();
    if (!r.ok) { content.append(note("Couldn't load this title", errorText(r, "Sonarr or Radarr didn't answer."))); return; }
    const d = r.data.item, tv = d.mediaType === "tv", s = svc(d.serviceKey);
    const quality = s?.qualityProfiles?.find(q => q.id === d.qualityProfileId)?.name;
    pillBox.replaceChildren(...[d.year && pill(String(d.year)), d.network && pill(d.network), pill(d.serviceName), quality && pill(quality),
      d.sizeOnDisk ? pill(size(d.sizeOnDisk)) : null, tv && d.status ? pill(d.status === "ended" ? "Ended" : "Continuing") : null,
      tv ? null : pill(d.hasFile ? "Downloaded" : "Not downloaded", d.hasFile ? "good" : "warn")].filter(Boolean));
    const block = el("div", "hub-sheet-body swap"); content.append(block);
    block.append(overview(d.overview));
    if (tv && d.episodeCount) {
      const prog = el("div", "sh-progress"), line = el("div", "hub-bar-line" + (d.episodeFileCount >= d.episodeCount ? " good" : "")), b = el("i");
      b.style.width = (100 * d.episodeFileCount / d.episodeCount) + "%"; line.append(b);
      prog.append(line, el("span", null, `${d.episodeFileCount} of ${plural(d.episodeCount, "episode")}`)); block.append(prog);
    }

    // actions: play on a TV, then the management buttons, then remove on its own
    const acts = el("div", "sh-actions"), split = el("div", "hub-split");
    // Play goes to the device you're holding unless you pick a TV for this title
    let tvKey = "here";
    const tvPick = el("select"); tvPick.setAttribute("aria-label", "Where to play");
    for (const [k, n] of [["here", "This device"], ...Object.entries(TVS).map(([k, n]) => [k, n.replace(" TV", "")])]) { const o = el("option", null, n); o.value = k; tvPick.append(o); }
    tvPick.value = tvKey;
    tvPick.onchange = () => { tvKey = tvPick.value; play.lastChild.textContent = tvKey === "here" ? (tv ? "Play" : "Play film") : "Play on " + TVS[tvKey].replace(" TV", ""); if (tvKey !== "here") store.set("jr_tv", tvKey); };
    const playable = tv ? d.episodeFileCount > 0 : d.hasFile;
    const play = button(tv ? "Play" : "Play film", "primary", () => playOnTv(d, null, () => tvKey), "play");
    play.disabled = !playable; if (!playable) play.title = "Nothing downloaded yet";
    split.append(play, tvPick); acts.append(split);
    acts.append(button(tv ? "Search missing" : "Search", "", () => act({ serviceKey: d.serviceKey, id: d.id, action: "search" }, tv ? "Searching for missing episodes." : "Searching for the film.", true), "search"));
    const refresh = iconButton("refresh", "Rescan files and metadata", "", () => act({ serviceKey: d.serviceKey, id: d.id, action: "refresh" }, "Rescanning files and metadata."));
    refresh.classList.add("tall");
    let monitored = d.monitored;
    const mon = button(monitored ? "Monitored" : "Not monitored", "", async () => {
      if (await act({ serviceKey: d.serviceKey, id: d.id, action: "monitor", value: !monitored }, !monitored ? "Now monitored: new episodes download automatically." : "No longer monitored.")) {
        monitored = !monitored; mon.replaceChildren(icon(monitored ? "bell" : "bellOff"), el("span", null, monitored ? "Monitored" : "Not monitored"));
        const l = library.find(x => x.serviceKey === d.serviceKey && x.id === d.id); if (l) l.monitored = monitored;
      }
    }, monitored ? "bell" : "bellOff");
    acts.append(mon, refresh);
    block.append(acts);
    // removing lives at the very bottom, apart from everything else
    const removeZone = el("div", "sh-section sh-danger"), txt = el("div");
    txt.append(el("b", null, tv ? "Remove this show" : "Remove this film"), el("span", null, "Deletes it from " + d.serviceName + " along with its files on disk."));
    removeZone.append(txt, armed(button("Remove", "danger small", null, "trash"), "Tap again to delete", async () => {
      if (await act({ serviceKey: d.serviceKey, id: d.id, action: tv ? "removeSeries" : "removeMovie", confirmed: true }, "Removed " + d.title + " and its files.")) { closeSheet(); await loadBasics(); draw(); }
    }));
    const finish = () => block.append(removeZone);

    if (!tv) {
      const files = d.files || []; if (!files.length) return finish();
      const sec = sheetSection("FILE");
      for (const f of files) { const p = el("div", "hub-pills"); [f.quality, f.mediaInfo?.resolution, f.mediaInfo?.videoCodec, f.mediaInfo?.audioCodec, size(f.size)].filter(Boolean).forEach(x => p.append(pill(x))); sec.append(p, el("div", "sh-path", f.relativePath || "")); }
      block.append(sec); finish(); return;
    }
    // seasons and episodes
    const seasons = (d.seasons || []).filter(x => d.episodes.some(e => e.seasonNumber === x.seasonNumber)).sort((a, b) => (a.seasonNumber || 99) - (b.seasonNumber || 99));
    if (!seasons.length) return finish();
    const aired = e => !e.airDate || Date.parse(e.airDate) <= Date.now();
    let season = opts.season != null && seasons.some(x => x.seasonNumber === opts.season) ? opts.season
      : (seasons.find(x => x.seasonNumber > 0 && d.episodes.some(e => e.seasonNumber === x.seasonNumber && !e.hasFile && e.monitored && aired(e))) || seasons.filter(x => x.seasonNumber > 0).pop() || seasons[0]).seasonNumber;
    const chips = el("div", "hub-chips"), sec = sheetSection("EPISODES", chips), list = el("div");
    const drawSeason = () => {
      chips.querySelectorAll(".hub-chip").forEach(c => c.classList.toggle("on", Number(c.dataset.s) === season));
      list.replaceChildren(); list.className = ""; void list.offsetWidth; list.className = "hub-sheet-body swap";
      const eps = d.episodes.filter(e => e.seasonNumber === season).sort((a, b) => a.episodeNumber - b.episodeNumber);
      const missing = eps.filter(e => aired(e) && !e.hasFile && !e.download), have = eps.filter(e => e.hasFile).length;
      const queued = eps.filter(e => !e.hasFile && e.download);
      const downloading = queued.filter(e => ["Downloading", "Importing"].includes(e.download.state)).length;
      const waiting = queued.length - downloading;
      const head = el("div", "sh-progress"), line = el("div", "hub-bar-line" + (missing.length ? "" : " good")), b = el("i");
      b.style.width = (eps.length ? 100 * have / eps.length : 0) + "%"; line.append(b);
      const summary = `${have} of ${eps.length} downloaded` + (downloading ? ` · ${downloading} downloading` : "") + (waiting ? ` · ${waiting} queued` : "");
      head.append(line, el("span", null, summary));
      if (missing.length) head.append(button(`Get ${missing.length} missing`, "small", () => act({ serviceKey: d.serviceKey, id: d.id, action: "requestSeason", seasonNumber: season }, `Looking for ${plural(missing.length, "episode")}.`, true), "download"));
      head.style.margin = "0 0 6px"; list.append(head);
      for (const e of eps) list.append(episodeRow(d, e, () => tvKey));
    };
    for (const x of seasons) { const c = el("button", "hub-chip", x.seasonNumber === 0 ? "Specials" : "Season " + x.seasonNumber); c.type = "button"; c.dataset.s = x.seasonNumber; c.onclick = () => { season = x.seasonNumber; drawSeason(); }; chips.append(c); }
    sec.append(list); block.append(sec); drawSeason(); finish();

    // while anything in this show is downloading, follow it live from qBittorrent/SABnzbd (Sonarr's own
    // queue only catches up about once a minute): poll every 3s, count the ETA down every second, and
    // reload the episodes once a download has been imported
    const downloadingNow = () => d.episodes.some(e => !e.hasFile && e.download);
    if (!downloadingNow()) return;
    const seen = new Set(); let reloading = false;
    const alive = () => list.isConnected && sheetOpen();
    const paint = () => list.querySelectorAll(".hub-ep[data-ep]").forEach(row => {
      const e = d.episodes.find(x => String(x.id) === row.dataset.ep); if (!e || e.hasFile || !e.download) return;
      row.querySelector(".sub").textContent = episodeSub(e);
      const fill = row.querySelector(".episode-download-progress i"); if (fill) fill.style.width = Math.max(0, Math.min(100, Number(e.download.progress) || 0)) + "%";
    });
    const sync = async () => {
      if (!alive()) return stop();
      await refreshDownloads();
      const live = new Map((downloads?.items || []).filter(i => i.downloadId).map(i => [String(i.downloadId).toLowerCase(), i]));
      let finished = false;
      for (const e of d.episodes) {
        if (e.hasFile || !e.download?.downloadId) continue;
        const it = live.get(e.download.downloadId);
        if (!it) { if (seen.has(e.id)) finished = true; continue; }
        seen.add(e.id);
        const paused = /paused/i.test(it.status || "");
        e.download.state = it.lifecycle === "importing" ? "Importing" : it.lifecycle === "blocked" ? "Needs attention" : it.lifecycle === "imported" ? "Imported" : paused ? "Paused" : "Downloading";
        e.download.progress = it.lifecycle === "downloading" ? Number(it.progress) || 0 : 100;
        e.download.etaSec = it.lifecycle === "downloading" && !paused && it.etaSeconds > 0 ? it.etaSeconds : null;
        if (it.lifecycle === "imported") finished = true;
      }
      if (!alive()) return stop();
      paint();
      if (finished && !reloading) {
        reloading = true;
        const fresh = await api(`/api/media/details?serviceKey=${encodeURIComponent(d.serviceKey)}&id=${d.id}`);
        reloading = false;
        if (fresh.ok && alive()) { d.episodes = fresh.data.item.episodes; d.episodeFileCount = fresh.data.item.episodeFileCount; seen.clear(); drawSeason(); }
      }
      if (!downloadingNow()) stop();
    };
    const tick = () => { if (!alive()) return stop(); for (const e of d.episodes) if (e.download?.etaSec > 0) e.download.etaSec--; paint(); };
    const pollTimer = setInterval(sync, 3000), tickTimer = setInterval(tick, 1000);
    function stop() { clearInterval(pollTimer); clearInterval(tickTimer); }
    sync();
    requestAnimationFrame(() => { const on = chips.querySelector(".hub-chip.on"); if (on) chips.scrollLeft = on.offsetLeft - chips.clientWidth / 2 + on.offsetWidth / 2; });
  }
  function successBanner(text, withDownloads) {
    const b = el("div", "hub-banner"); b.append(icon("check"), el("span", null, text));
    if (withDownloads) b.append(button("Follow in Downloads", "small", () => goToDownloads()));
    b.style.margin = "0 0 16px"; return b;
  }
  async function act(body, okText, showDownloads) {
    const r = await api("/api/media/manage", { method: "POST", body });
    toast(r.ok ? okText : errorText(r, "That didn't work."), r.ok ? (showDownloads ? { action: viewDownloads } : {}) : "error");
    if (r.ok && showDownloads) setTimeout(refreshDownloads, 4000);
    return r.ok;
  }
  // tvbot finds the title in Jellyfin by its TVDB/TMDB id, falling back to the name
  const playRef = d => d.mediaType === "tv" ? (d.tvdbId ? "tvdb:" + d.tvdbId : d.tmdbId ? "tmdb:" + d.tmdbId : d.title) : (d.tmdbId ? "tmdb:" + d.tmdbId : d.title);
  const JELLYFIN = "https://jellyfin.danielvault.uk";
  // play a title (or one episode) on this device via Jellyfin, or on a TV via tvbot
  async function playOnTv(d, e, getTarget) {
    const key = getTarget(), what = playRef(d) + (e ? ` season ${e.seasonNumber} episode ${e.episodeNumber}` : "");
    if (key === "here") {
      // tvbot waits on the server for Jellyfin to open on this device, then tells it to play (the browser
      // can't do the waiting: a phone pauses it as soon as the Jellyfin app comes to the front)
      const phone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      const win = phone ? null : window.open("", "_blank");  // opened during the tap so it isn't blocked
      if (!phone) {
        // on a computer the browser won't start a video nobody clicked, so open the title's page and
        // let you press Jellyfin's own Play button
        const found = await api("/api/tv/api/locate?ref=" + encodeURIComponent(playRef(d)) + (e ? `&season=${e.seasonNumber}&episode=${e.episodeNumber}` : ""));
        if (!found.ok || !found.data.id) { win?.close(); toast(errorText(found, "Couldn't find that in Jellyfin."), "error"); return; }
        const url = `${JELLYFIN}/web/#/details?id=${encodeURIComponent(found.data.id)}&serverId=${encodeURIComponent(found.data.serverId || "")}`;
        if (win) win.location.href = url; else location.href = url;
        toast("Opened " + (found.data.name || d.title) + " in Jellyfin.");
        return;
      }
      const ask = { ref: playRef(d), season: e?.seasonNumber ?? null, episode: e?.episodeNumber ?? null, kind: phone ? "app" : "web",
        device: /iPad/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "ipad" : /iPhone|iPod/.test(navigator.userAgent) ? "iphone" : /Android/.test(navigator.userAgent) ? "android" : "" };
      const r = await api("/api/tv/api/playhere", { method: "POST", body: ask });
      const reply = r.data?.reply;
      if (!r.ok || reply?.status !== "armed") { toast(typeof reply === "string" ? reply : errorText(r, "Couldn't find that in Jellyfin."), "error"); return; }
      toast("Opening Jellyfin to play " + reply.name + "…");
      location.href = "org.jellyfin.expo://";  // the Jellyfin iOS app; tvbot starts playback once it connects
      return;
    }
    const r = await api("/api/tv/cmd", { method: "POST", body: { text: "play " + what + TV_SUFFIX[key] } });
    toast(r.ok ? r.data.text || "Playing on " + TVS[key] + "." : errorText(r, "The TV didn't answer."), r.ok ? { action: { label: "Open remote", onClick: () => { location.href = "/remote/"; } } } : "error");
  }

  // "hh:mm:ss" / "d.hh:mm:ss" from Sonarr's queue, as seconds
  const etaFrom = t => { const m = String(t || "").match(/^(?:(\d+)\.)?(\d+):(\d+):(\d+)$/); return m ? ((+m[1] || 0) * 86400) + (+m[2]) * 3600 + (+m[3]) * 60 + (+m[4]) : null; };
  const etaText = s => s == null || s < 0 ? "" : s >= 3600 ? Math.floor(s / 3600) + "h " + Math.floor(s % 3600 / 60) + "m left" : Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") + " left";
  function episodeSub(e) {
    const future = Boolean(e.airDate) && Date.parse(e.airDate) > Date.now(), dl = !e.hasFile && e.download;
    if (dl && dl.etaSec === undefined) dl.etaSec = etaFrom(dl.eta);
    const queueLabel = dl ? [dl.state || "Grabbed", Number.isFinite(Number(dl.progress)) && dl.state !== "Importing" ? Math.round(Number(dl.progress)) + "%" : "", dl.state === "Downloading" ? etaText(dl.etaSec) : ""].filter(Boolean).join(" · ") : "";
    return [future ? "Airs " + dateText(e.airDate, { weekday: "short", day: "numeric", month: "short" }) : dateText(e.airDate), e.runtime ? e.runtime + " min" : "",
      e.hasFile ? [e.file?.quality, size(e.file?.size)].filter(Boolean).join(" · ") : queueLabel || (future ? "" : e.monitored ? "Wanted" : "Not monitored")].filter(Boolean).join(" · ");
  }
  function episodeRow(d, e, getTv) {
    const row = el("div", "hub-ep"), info = el("div", "info"), acts = el("div", "acts");
    row.dataset.ep = e.id;
    const future = Boolean(e.airDate) && Date.parse(e.airDate) > Date.now();
    const queued = !e.hasFile && e.download;
    const queueState = queued ? String(e.download.state || "Grabbed") : "";
    const dotClass = e.hasFile ? "have" : queued && ["Downloading", "Importing"].includes(queueState) ? "downloading" : queued ? "queued" : future ? "soon" : e.monitored ? "want" : "";
    const name = el("div", "nm"); name.append(el("i", "hub-dot " + dotClass), el("span", null, e.title || "Episode " + e.episodeNumber));
    info.append(name, el("div", "sub", episodeSub(e)));
    if (queued && Number.isFinite(Number(e.download.progress))) {
      const progressLine = el("div", "hub-bar-line episode-download-progress"), progressFill = el("i");
      progressFill.style.width = Math.max(0, Math.min(100, Number(e.download.progress))) + "%";
      progressLine.append(progressFill); info.append(progressLine);
    }
    info.onclick = () => { const m = row.querySelector(".more"); if (m) m.remove(); else if (e.overview) row.append(el("div", "more", e.overview)); };
    const busy = async fn => { row.classList.add("busy"); await fn(); row.classList.remove("busy"); };
    if (e.hasFile) acts.append(iconButton("play", "Play", "go", () => playOnTv(d, e, getTv)));
    else if (!future && !queued) {
      const get = iconButton("download", "Get this episode", "", () => busy(async () => {
        if (await act({ serviceKey: d.serviceKey, id: d.id, action: "requestEpisode", episodeId: e.id }, `Looking for ${code(e.seasonNumber, e.episodeNumber)}.`, true)) { e.monitored = true; get.classList.add("done"); get.replaceChildren(icon("check")); }
      }));
      acts.append(get);
    }
    if (!future) acts.append(iconButton("list", "Choose a release", "", () => openReleases(d, e)));
    if (e.hasFile) acts.append(armed(iconButton("trash", "Delete this file", "danger"), "Tap again to delete the file", () => busy(async () => {
      if (await act({ serviceKey: d.serviceKey, id: d.id, action: "removeEpisode", confirmed: true, episodeId: e.id, episodeFileEpisodeIds: e.file?.episodeIds?.length ? e.file.episodeIds : [e.id] }, "Deleted the file.")) {
        e.hasFile = false; row.replaceWith(episodeRow(d, e, getTv));
      }
    })));
    row.append(el("div", "n", "E" + String(e.episodeNumber).padStart(2, "0")), info, acts);
    return row;
  }
  async function openReleases(d, e) {
    const back = () => openLibraryItem(library.find(l => l.serviceKey === d.serviceKey && l.id === d.id) || d, { season: e.seasonNumber });
    let content;
    openSheet(body => {
      ({ content } = sheetHeader(body, { backdrop: d.fanartUrl, poster: d.posterUrl, kicker: code(e.seasonNumber, e.episodeNumber) + " · CHOOSE A RELEASE", title: e.title || d.title, pills: [pill(d.title)] }));
      const top = el("div", "sh-actions"); top.style.marginTop = "0"; top.append(button("Back to " + d.title, "small ghost", back, "chevL")); content.append(top, skeleton("list", 5));
    });
    const r = await api(`/api/media/releases?serviceKey=${encodeURIComponent(d.serviceKey)}&seriesId=${d.id}&episodeId=${e.id}`);
    if (!content.isConnected) return;
    content.querySelector(".hub-list")?.remove();
    if (!r.ok) { content.append(note("Couldn't search for releases", errorText(r, "The indexers didn't answer."))); return; }
    const rel = (r.data.releases || []).sort((a, b) => (b.approved - a.approved) || ((b.score || 0) - (a.score || 0)) || ((b.seeders || 0) - (a.seeders || 0)));
    const good = rel.filter(x => !x.rejected), bad = rel.filter(x => x.rejected);
    const box = el("div", "hub-sheet-body swap"); content.append(box);
    if (!rel.length) { box.append(note("No releases found", "Nothing on your indexers matches this episode yet.")); return; }
    const sec = sheetSection(good.length ? "BEST MATCHES FIRST" : "NONE PASS YOUR QUALITY RULES", el("span", "aside", plural(rel.length, "release")));
    sec.style.cssText = "margin-top:8px;padding-top:0;border-top:0"; box.append(sec);
    const row = x => {
      const item = el("div", "hub-release" + (x.rejected ? " rejected" : "")), info = el("div");
      const p = el("div", "hub-pills"); [x.quality && pill(x.quality, x.approved ? "good" : ""), x.size && pill(size(x.size)), x.protocol === "torrent" && x.seeders != null ? pill(x.seeders + " seeders") : x.protocol && pill(x.protocol), x.indexer && pill(x.indexer),
        x.publishDate && pill(dateText(x.publishDate, { day: "numeric", month: "short" }))].filter(Boolean).forEach(y => p.append(y));
      info.append(el("div", "nm", x.title), p);
      if (x.rejected && x.rejections?.length) info.append(el("div", "why", x.rejections.join(" · ")));
      const grab = button("Grab", "small" + (x.approved ? " primary" : ""), async () => {
        grab.disabled = true; grab.lastChild.textContent = "Grabbing…";
        const g = await api("/api/media/releases", { method: "POST", body: { serviceKey: d.serviceKey, seriesId: d.id, episodeId: e.id, guid: x.guid, title: x.title, indexerId: x.indexerId } });
        if (!g.ok) { toast(errorText(g, "Couldn't grab that release."), "error"); grab.disabled = false; grab.lastChild.textContent = "Grab"; return; }
        toast("Sent to the downloader.");
        setTimeout(() => goToDownloads(x.title), 350);  // carry on to the queue, where it'll be highlighted
      }, "download");
      item.append(info, grab); return item;
    };
    good.slice(0, 50).forEach(x => sec.append(row(x)));
    if (bad.length) {
      const more = el("details", "hub-more"); more.append(el("summary", null, `${plural(bad.length, "release")} that don't match your quality rules`));
      bad.slice(0, 50).forEach(x => more.append(row(x))); sec.append(more);
    }
  }

  // the tab bar only gets its frosted background once it's stuck to the top
  const sentinel = el("div"); $("hubContent").prepend(sentinel);
  new IntersectionObserver(([e]) => document.querySelector(".hub-bar").classList.toggle("stuck", !e.isIntersecting)).observe(sentinel);

  // ---------- start ----------
  gate({ message: "Sign in to search, request and manage your media.", async onReady() {
    const v = fresh(); v.append(el("div", "hub-skel spot"), skeleton("rail", 8));
    await loadBasics(); refreshDownloads(); loadAutopilot(); setView(view);
  } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && view === "downloads") refreshDownloads(); });
})();
