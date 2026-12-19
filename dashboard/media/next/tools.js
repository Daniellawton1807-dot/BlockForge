/* Aurora Media hub: the heavier tools, brought across from the current hub (/media/): episodes and releases, fixing a stuck import, Autopilot's rules, the storage planner,
   the server and library checks, and "hide / already watched" on picks. Uses the same APIs, drawn in the new look. DOM nodes only, never innerHTML from data. */
(() => {
  const M = window.MN; if (!M) return;
  const { S, el, api, say, haptic, svg, plural, size, pill, head, mountSheet, closeSheet, tvMenu, playOn, playRef, section, note, ib, store } = M;
  const ago = iso => { const t = Date.parse(iso); if (!t) return ""; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : new Date(iso).toLocaleDateString([], { day: "numeric", month: "short" }); };
  const code = (s, e) => "S" + String(s).padStart(2, "0") + "E" + String(e).padStart(2, "0");
  const when = (iso, o) => iso ? new Date(iso).toLocaleDateString([], o || { day: "numeric", month: "short", year: "numeric" }) : "";
  const stat = (k, v, d, cls) => { const s = el("div", "mn-stat" + (cls ? " " + cls : "")), val = el("div", "v"); if (Array.isArray(v)) { val.append(document.createTextNode(v[0])); val.append(el("small", null, v[1])); } else val.textContent = v; s.append(el("div", "k", k), val, el("div", "d", d || "")); return s; };
  const btn = (label, cls, fn, icon) => { const b = el("button", "au-btn" + (cls ? " " + cls : "")); b.type = "button"; if (icon) b.append(svg(icon)); b.append(document.createTextNode(label)); if (fn) b.onclick = fn; return b; };
  const sub = (text, ...more) => { const h = el("div", "mn-sub", text); h.append(el("span", "sp"), ...more); return h; };
  function armed(b, confirmLabel, onConfirm) {   // a dangerous button: first tap arms it, second tap does it
    let timer = null; const label = b.textContent;
    b.onclick = async () => { if (!timer) { b.classList.add("armed"); b.textContent = confirmLabel; timer = setTimeout(() => { timer = null; b.classList.remove("armed"); b.textContent = label; }, 4000); return; }
      clearTimeout(timer); timer = null; b.classList.remove("armed"); b.textContent = label; b.disabled = true; await onConfirm(); b.disabled = false; };
    return b;
  }
  const manage = async (body, ok) => { const r = await api("/api/media/manage", { method: "POST", body }); say(r.ok ? ok : (r.data?.error || "That didn't work."), r.ok ? "" : "error"); return r.ok; };

  // ---------- a title's page: episodes, files, remove ----------
  function etaText(s) { return s == null || s <= 0 ? "" : s >= 3600 ? Math.floor(s / 3600) + "h " + Math.floor(s % 3600 / 60) + "m left" : Math.max(1, Math.round(s / 60)) + " min left"; }
  function details(d, l, body) {
    const tv = d.mediaType === "tv";
    if (!tv) {
      const files = d.files || [];
      if (files.length) { body.append(sub("The file")); for (const f of files) { const p = el("div", "mn-pills"); [f.quality, f.mediaInfo?.resolution, f.mediaInfo?.videoCodec, f.mediaInfo?.audioCodec, size(f.size)].filter(Boolean).forEach(x => p.append(pill(x))); body.append(p, el("div", "cnt", f.path || "")); } }
    } else episodes(d, l, body);
    const z = el("div", "mn-danger"), t = el("div"); t.append(el("b", null, tv ? "Remove this show" : "Remove this film"), el("span", null, "Deletes it from " + (d.serviceName || "the library") + " along with its files on disk."));
    // Deleting a big title can outlast the gateway, which then answers 502 even though Radarr/Sonarr finished the job:
    // on any failure, reload the library and treat the title being gone as success.
    const same = x => String(x.serviceKey) === String(d.serviceKey) && Number(x.id) === Number(d.id);
    // returns true (gone), false (still there on a good reading) or null (never got a good reading)
    const gone = async () => { let seen = null; for (let n = 0; n < 8; n++) { if (n) await new Promise(r => setTimeout(r, 4000)); const lib = await M.api("/api/media/library"); if (!lib.ok) continue; M.S.library = lib.data.items || []; seen = M.S.library.some(same) ? false : true; if (seen) return true; } return seen; };
    z.append(t, armed(btn("Remove", "danger"), "Tap again to delete", async () => {
      const r = await api("/api/media/manage", { method: "POST", body: { serviceKey: d.serviceKey, id: d.id, action: tv ? "removeSeries" : "removeMovie", confirmed: true } });
      let done = r.ok; if (!done) { say("Finishing the removal…"); const g = await gone(); done = g === true || (g === null && r.status >= 500); if (done && g !== true) M.S.library = M.S.library.filter(x => !same(x)); }
      if (done) { say("Removed " + d.title + " and its files."); closeSheet(); M.render(); M.loadBasics().then(() => M.render()); }
      else say(r.data?.error || "That didn't work.", "error");
    }));
    body.append(z);
  }
  function episodes(d, l, body) {
    const eps = (d.episodes || []).slice(), seasons = (d.seasons || []).filter(x => eps.some(e => e.seasonNumber === x.seasonNumber)).sort((a, b) => (a.seasonNumber || 99) - (b.seasonNumber || 99));
    if (!seasons.length) return;
    const aired = e => !e.airDate || Date.parse(e.airDate) <= Date.now();
    let season = (seasons.find(x => x.seasonNumber > 0 && eps.some(e => e.seasonNumber === x.seasonNumber && !e.hasFile && e.monitored && aired(e))) || seasons.filter(x => x.seasonNumber > 0).pop() || seasons[0]).seasonNumber;
    const chips = el("div", "mn-seasons"), box = el("div"); body.append(sub("Episodes"), chips, box);
    const draw = () => {
      chips.querySelectorAll(".mn-chip").forEach(c => c.classList.toggle("on", Number(c.dataset.s) === season)); box.replaceChildren();
      const list = eps.filter(e => e.seasonNumber === season).sort((a, b) => a.episodeNumber - b.episodeNumber), have = list.filter(e => e.hasFile).length, missing = list.filter(e => aired(e) && !e.hasFile && !e.download);
      const bar = el("div", "bar"), i = el("i"); i.style.width = (list.length ? 100 * have / list.length : 0) + "%"; bar.append(i);
      const top = el("div", "cnt"); top.textContent = `${have} of ${list.length} downloaded` + (list.some(e => e.download) ? ` · ${list.filter(e => !e.hasFile && e.download).length} on the way` : "");
      box.append(bar, top);
      if (missing.length) { const g = btn(`Get ${missing.length} missing`, "", async () => { g.disabled = true; await manage({ serviceKey: d.serviceKey, id: d.id, action: "requestSeason", seasonNumber: season }, `Looking for ${plural(missing.length, "episode")}.`); setTimeout(M.loadDownloads, 3000); }, "download"); g.style.marginBottom = "10px"; box.append(g); }
      const rows = el("div", "mn-eps"); for (const e of list) rows.append(epRow(d, l, e)); box.append(rows);
    };
    for (const x of seasons) { const c = el("button", "mn-chip", x.seasonNumber === 0 ? "Specials" : "Season " + x.seasonNumber); c.type = "button"; c.dataset.s = x.seasonNumber; c.onclick = () => { season = x.seasonNumber; draw(); }; chips.append(c); }
    draw();
    // while something in this show is on its way, follow it live and refresh the list once it lands
    if (!eps.some(e => !e.hasFile && e.download)) return;
    const timer = setInterval(async () => {
      if (!box.isConnected || !M.sheetOpen()) { clearInterval(timer); return; }
      await M.loadDownloads(); const live = new Map((S.downloads?.items || []).filter(x => x.downloadId).map(x => [String(x.downloadId).toLowerCase(), x])); let landed = false;
      for (const e of eps) { if (e.hasFile || !e.download?.downloadId) continue; const it = live.get(String(e.download.downloadId).toLowerCase()); if (!it) { landed = true; continue; } e.download.progress = it.lifecycle === "downloading" ? Number(it.progress) || 0 : 100; e.download.state = it.lifecycle === "importing" ? "Importing" : "Downloading"; e.download.etaSec = it.etaSeconds > 0 ? it.etaSeconds : null; }
      if (landed) { const f = await api(`/api/media/details?serviceKey=${encodeURIComponent(d.serviceKey)}&id=${d.id}`); if (f.ok && box.isConnected) { eps.splice(0, eps.length, ...(f.data.item.episodes || [])); } }
      if (box.isConnected) draw();
    }, 4000);
  }
  function epRow(d, l, e) {
    const future = Boolean(e.airDate) && Date.parse(e.airDate) > Date.now(), queued = !e.hasFile && e.download, row = el("div", "mn-epr");
    const nm = el("div", "nm"), dot = el("i", e.hasFile ? "have" : queued ? "dl" : future ? "soon" : e.monitored ? "want" : ""); nm.append(dot, el("span", null, e.title || "Episode " + e.episodeNumber));
    const dl = queued ? [e.download.state || "Grabbed", e.download.state !== "Importing" && Number.isFinite(Number(e.download.progress)) ? Math.round(Number(e.download.progress)) + "%" : "", etaText(e.download.etaSec)].filter(Boolean).join(" · ") : "";
    const info = el("div"); info.append(nm, el("div", "sb", [future ? "Airs " + when(e.airDate, { weekday: "short", day: "numeric", month: "short" }) : when(e.airDate), e.runtime ? e.runtime + " min" : "", e.hasFile ? [e.file?.quality, size(e.file?.size)].filter(Boolean).join(" · ") : dl || (future ? "" : e.monitored ? "Wanted" : "Not monitored")].filter(Boolean).join(" · ")));
    if (queued && Number.isFinite(Number(e.download.progress))) { const p = el("div", "pr"), i = el("i"); i.style.width = Math.max(0, Math.min(100, Number(e.download.progress))) + "%"; p.append(i); info.append(p); }
    const acts = el("div", "acts");
    if (e.hasFile) { const p = ib("play", "Play on a TV", () => tvMenu(p, "Play on", k => playOn(playRef(d) + ` season ${e.seasonNumber} episode ${e.episodeNumber}`, k))); acts.append(p); }
    else if (!future && !queued) { const g = ib("download", "Get this episode", async () => { if (await manage({ serviceKey: d.serviceKey, id: d.id, action: "requestEpisode", episodeId: e.id }, `Looking for ${code(e.seasonNumber, e.episodeNumber)}.`)) { e.monitored = true; g.replaceChildren(svg("check")); setTimeout(M.loadDownloads, 3000); } }); acts.append(g); }
    if (!future) acts.append(ib("list", "Choose a release", () => openReleases(d, l, e)));
    if (e.hasFile) {
      const del = ib("trash", "Delete this file (tap twice)", () => {}); let armedT = null;
      del.onclick = async ev => { ev.stopPropagation(); if (!armedT) { del.style.background = "var(--bad)"; armedT = setTimeout(() => { armedT = null; del.style.background = ""; }, 4000); say("Tap again to delete the file."); return; } clearTimeout(armedT); armedT = null; del.disabled = true;
        if (await manage({ serviceKey: d.serviceKey, id: d.id, action: "removeEpisode", confirmed: true, episodeId: e.id, episodeFileEpisodeIds: e.file?.episodeIds?.length ? e.file.episodeIds : [e.id] }, "Deleted the file.")) { e.hasFile = false; e.file = null; row.replaceWith(epRow(d, l, e)); } else del.disabled = false; };
      acts.append(del);
    }
    row.append(el("div", "n", "E" + String(e.episodeNumber).padStart(2, "0")), info, acts); return row;
  }

  // ---------- choose a release by hand ----------
  async function openReleases(d, l, e) {
    l = l || d; const film = !e;   // a film has no episodes: Radarr lists its releases straight off the film
    let body;
    mountSheet(null, panel => { ({ body } = head(panel, { backdrop: d.fanartUrl, poster: d.posterUrl, kicker: film ? "Choose a release" : code(e.seasonNumber, e.episodeNumber) + " · choose a release", title: film ? d.title : e.title || d.title, pills: film ? [] : [pill(d.title)] }));
      const back = btn("Back to " + d.title, "", () => M.openTitle(l, null), "chevL"); body.append(back, el("p", "cnt", "Searching your indexers…")); });
    const r = await api(`/api/media/releases?serviceKey=${encodeURIComponent(d.serviceKey)}&` + (film ? `movieId=${d.id}` : `seriesId=${d.id}&episodeId=${e.id}`));
    if (!body.isConnected) return; body.querySelector(".cnt")?.remove();
    if (!r.ok) { body.append(note("Couldn't search for releases", r.data?.error || "The indexers didn't answer.")); return; }
    const rel = (r.data.releases || []).sort((a, b) => (b.approved - a.approved) || ((b.score || 0) - (a.score || 0)) || ((b.seeders || 0) - (a.seeders || 0))), good = rel.filter(x => !x.rejected), bad = rel.filter(x => x.rejected);
    if (!rel.length) { body.append(note("No releases found", film ? "Nothing on your indexers matches this film yet." : "Nothing on your indexers matches this episode yet.")); return; }
    body.append(sub(good.length ? "Best matches first" : "None pass your quality rules", el("span", null, plural(rel.length, "release"))));
    const row = x => {
      const it = el("div", "mn-rel" + (x.rejected ? " bad" : "")), info = el("div"), p = el("div", "mn-pills");
      [x.quality && pill(x.quality, x.approved ? "good" : ""), x.size && pill(size(x.size)), x.protocol === "torrent" && x.seeders != null ? pill(x.seeders + " seeders") : x.protocol && pill(x.protocol), x.indexer && pill(x.indexer), x.publishDate && pill(when(x.publishDate, { day: "numeric", month: "short" }))].filter(Boolean).forEach(y => p.append(y));
      info.append(el("div", "nm", x.title), p); if (x.rejected && x.rejections?.length) info.append(el("div", "why", x.rejections.join(" · ")));
      const g = btn("Grab", x.approved ? "pri" : "", async () => { g.disabled = true; g.textContent = "Grabbing…"; const r2 = await api("/api/media/releases", { method: "POST", body: { serviceKey: d.serviceKey, ...(film ? { movieId: d.id } : { seriesId: d.id, episodeId: e.id }), guid: x.guid, title: x.title, indexerId: x.indexerId } });
        if (!r2.ok) { say(r2.data?.error || "Couldn't grab that release.", "error"); g.disabled = false; g.textContent = "Grab"; return; } say("Sent to the downloader."); closeSheet(); M.setView("downloads"); setTimeout(M.loadDownloads, 1500); });
      it.append(info, g); return it;
    };
    good.slice(0, 50).forEach(x => body.append(row(x)));
    if (bad.length) { const det = el("details"), sm = el("summary", null, `${plural(bad.length, "release")} that don't match your quality rules`); det.append(sm); bad.slice(0, 50).forEach(x => det.append(row(x))); body.append(det); }
  }

  // ---------- fix a stuck import ----------
  const epCache = new Map();
  async function episodesOf(serviceKey, seriesId) {
    const k = serviceKey + ":" + seriesId;
    if (!epCache.has(k)) { const r = await api(`/api/media/details?serviceKey=${encodeURIComponent(serviceKey)}&id=${seriesId}`); epCache.set(k, r.ok ? (r.data.item.episodes || []).sort((a, b) => a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber) : []); }
    return epCache.get(k);
  }
  const select = (label, opts, value, onChange) => { const f = el("label", null, label), s = el("select"); for (const [v, t] of opts) { const o = el("option", null, t); o.value = v; s.append(o); } s.value = String(value); s.onchange = () => onChange(s.value); f.append(s); return f; };
  async function openImport(item) {
    let body; const title = item.label || String(item.name || "Download").replace(/[._]+/g, " ");
    mountSheet(null, panel => { const c = el("div", "body"); c.style.paddingTop = "44px"; c.append(el("div", "cnt", "FIX IMPORT · " + (item.service || "")), el("h2", null, title)); if (item.reason || item.eventDetail) c.append(el("p", "ov", item.reason || item.eventDetail)); c.append(el("p", "cnt", "Reading the download…")); panel.append(c); body = c; });
    const r = await api(`/api/media/import?serviceKey=${encodeURIComponent(item.serviceKey)}&downloadId=${encodeURIComponent(item.downloadId)}`);
    if (!body.isConnected) return; body.querySelector("p.cnt")?.remove();
    if (!r.ok) { body.append(note("Couldn't read this download", r.data?.error || "Sonarr/Radarr didn't answer.")); return; }
    const tv = r.data.mediaType === "tv", files = r.data.files || [], own = S.library.filter(l => l.serviceKey === item.serviceKey).sort((a, b) => a.title.localeCompare(b.title)), picks = [];
    body.append(sub(files.length ? "Files in this download" : "Nothing to import", el("span", null, plural(files.length, "file"))));
    if (!files.length) body.append(note("No files found", "The download may still be moving, or it was already imported. You can remove it from the queue below."));
    for (const f of files) {
      const rejected = f.rejections.filter(x => !/not an upgrade|already/i.test(x)), sample = /(^|[^a-z])sample([^a-z]|$)/i.test(f.name.split("/").pop()) || rejected.some(x => /^sample\.?$/i.test(x.trim()));
      const pick = { path: f.path, on: !sample, seriesId: f.seriesId, episodeIds: f.episodes?.map(e => e.id) || [], movieId: f.movieId }; picks.push(pick);
      const box = el("div", "mn-file" + (pick.on ? "" : " off")), h = el("label", "h"), cb = el("input"); cb.type = "checkbox"; cb.checked = pick.on; cb.onchange = () => { pick.on = cb.checked; box.classList.toggle("off", !cb.checked); };
      const txt = el("div"); txt.append(el("div", "nm", f.name)); const p = el("div", "mn-pills"); [f.quality && pill(f.quality), f.size && pill(size(f.size)), f.releaseGroup && pill(f.releaseGroup)].filter(Boolean).forEach(x => p.append(x)); txt.append(p); for (const w of f.rejections) txt.append(el("div", "why", w));
      h.append(cb, txt); box.append(h); const fields = el("div", "mn-fields");
      if (tv) {
        const epField = el("div"), draw = async () => { epField.replaceChildren(); if (!pick.seriesId) return; const eps = await episodesOf(item.serviceKey, pick.seriesId); if (!eps.some(e => pick.episodeIds.includes(e.id))) pick.episodeIds = [];
          epField.append(select(pick.episodeIds.length > 1 ? `Episodes (${pick.episodeIds.length} detected)` : "Episode", [["", "Pick the episode…"], ...eps.map(e => [String(e.id), `${code(e.seasonNumber, e.episodeNumber)} · ${e.title || "Episode " + e.episodeNumber}`])], String(pick.episodeIds[0] || ""), v => { pick.episodeIds = v ? [Number(v)] : []; })); };
        fields.append(select("Show", [["", "Pick the show…"], ...own.filter(l => l.mediaType === "tv").map(l => [String(l.id), l.title])], String(pick.seriesId || ""), v => { pick.seriesId = Number(v) || null; pick.episodeIds = []; draw(); }), epField); draw();
      } else fields.append(select("Film", [["", "Pick the film…"], ...own.filter(l => l.mediaType === "movie").map(l => [String(l.id), l.title + (l.year ? ` (${l.year})` : "")])], String(pick.movieId || ""), v => { pick.movieId = Number(v) || null; }));
      box.append(fields); body.append(box);
    }
    const foot = el("div", "mn-acts"), bl = el("label", "cnt"), blc = el("input"); blc.type = "checkbox"; blc.checked = true; blc.style.marginRight = "8px"; bl.append(blc, document.createTextNode("Blocklist this release when removing"));
    const go = btn("Import", "pri", async () => {
      const chosen = picks.filter(p => p.on); if (!chosen.length) { say("Tick at least one file to import.", "error"); return; }
      if (chosen.some(p => tv ? !p.seriesId || !p.episodeIds.length : !p.movieId)) { say(tv ? "Pick the show and episode for each ticked file." : "Pick the film for each ticked file.", "error"); return; }
      go.disabled = true; go.textContent = "Importing…";
      const x = await api("/api/media/import", { method: "POST", body: { action: "import", serviceKey: item.serviceKey, downloadId: item.downloadId, files: chosen.map(p => tv ? { path: p.path, seriesId: p.seriesId, episodeIds: p.episodeIds } : { path: p.path, movieId: p.movieId }) } });
      say(x.ok ? (x.data.message || "Imported.") : (x.data?.error || "The import didn't go through."), x.ok ? "" : "error"); if (x.ok) { closeSheet(); setTimeout(M.loadDownloads, 3000); } else { go.disabled = false; go.textContent = "Import"; } });
    if (!files.length) go.disabled = true;
    const rm = item.queueId ? armed(btn("Remove", "danger"), "Tap again to remove", async () => { const x = await api("/api/media/import", { method: "POST", body: { action: "remove", serviceKey: item.serviceKey, queueId: item.queueId, blocklist: blc.checked } }); say(x.ok ? (x.data.message || "Removed.") : (x.data?.error || "Couldn't remove it."), x.ok ? "" : "error"); if (x.ok) { closeSheet(); setTimeout(M.loadDownloads, 1500); } }) : null;
    body.append(el("div", "mn-sub", ""), bl, foot); foot.append(go); if (rm) foot.append(rm);
  }

  // ---------- picks: hide, already watched ----------
  async function markPick(p, action, done) {
    const r = await api("/api/tv/api/feedback", { method: "POST", body: { action, tmdb: String(p.tmdbId), type: p.mediaType, title: p.title } });
    if (!r.ok) { say(r.data?.error || "Couldn't save that.", "error"); return false; }
    S.forYou = S.forYou.filter(f => Number(f.tmdb) !== Number(p.tmdbId)); done?.(); M.render();
    say(action === "watched" ? `Marked ${p.title} as watched. Picks will lean on it.` : `Won't recommend ${p.title} again.`); return true;
  }
  async function openMarks() {
    let body; mountSheet(null, panel => { const c = el("div", "body"); c.style.paddingTop = "44px"; c.append(el("div", "cnt", "FOR YOU"), el("h2", null, "Hidden & watched"), el("p", "cnt", "Loading…")); panel.append(c); body = c; });
    const r = await api("/api/tv/api/feedback"); if (!body.isConnected) return; body.querySelector("p.cnt")?.remove();
    if (!r.ok) { body.append(note("Couldn't load your list", r.data?.error || "tvbot didn't answer.")); return; }
    const groups = [["Marked as watched", "These shape your picks.", r.data.watched || []], ["Never recommend", "Hidden from your picks.", r.data.hidden || []]];
    if (!groups.some(g => g[2].length)) body.append(note("Nothing yet", "Open a pick to hide it or mark it as watched."));
    for (const [t, d, list] of groups) { if (!list.length) continue; body.append(sub(t, el("span", null, d)));
      for (const m of list) { const row = el("div", "mn-li"), i = el("div", "i"); i.append(el("b", null, m.title || (m.type + " " + m.tmdb)));
        const u = btn("Undo", "", async () => { u.disabled = true; const x = await api("/api/tv/api/feedback", { method: "POST", body: { action: "undo", tmdb: m.tmdb, type: m.type, title: m.title } }); if (!x.ok) { u.disabled = false; say("Couldn't undo that.", "error"); return; } row.remove(); }); row.append(i, u); body.append(row); } }
  }

  // ---------- Autopilot: rules, status, log; and the storage planner ----------
  let storage = null, storageErr = "", storageAt = 0, busy = false; const sel = new Map();
  async function loadStorage(force) { if (!force && storage && Date.now() - storageAt < 300000) return; const r = await api("/api/storage"); if (r.ok) { storage = r.data; storageErr = ""; storageAt = Date.now(); } else storageErr = r.data?.error || "Couldn't read storage."; }
  const RULE = { stalled: "Replace stalled downloads", importBlocked: "Clear stuck imports", retryFailed: "Retry failed downloads", autoImport: "Import stuck downloads", research: "Search again for missing", dailyDates: "Read daily shows named by date", upgrade: "Upgrade overnight" };
  const sw = (on, label, fn) => { const b = el("button", "mn-sw2" + (on ? " on" : "")); b.type = "button"; b.setAttribute("role", "switch"); b.setAttribute("aria-checked", on); b.setAttribute("aria-label", label); b.onclick = () => fn(!b.classList.contains("on")); return b; };
  async function setRule(key, on) { const ap = S.autopilot; ap.settings.rules[key] = on; M.render(); const r = await api("/api/autopilot", { method: "POST", body: { action: "settings", rules: { [key]: on } } }); if (r.ok) S.autopilot = r.data; else { ap.settings.rules[key] = !on; say(r.data?.error || "Couldn't save that.", "error"); } M.render(); }
  async function runNow() { if (busy) return; busy = true; M.render(); const r = await api("/api/autopilot", { method: "POST", body: { action: "run" } }); busy = false;
    if (r.ok) { S.autopilot = r.data; const n = r.data.lastRun?.fixed || 0, nd = r.data.lastRun?.needsYou?.length || 0; say(n ? "Autopilot fixed " + plural(n, "thing") + "." : nd ? "Nothing it could fix by itself; " + nd + " need you." : "All clear. Nothing needed fixing."); if (n) M.loadDownloads(); } else say(r.data?.error || "Autopilot couldn't finish.", "error"); M.render(); }
  const GROUPS = [["watched", "Watched", "Finished by everyone who can see it"], ["unstarted", "Not started", "Nobody's started these in months"], ["duplicates", "Duplicates", "In more than one Sonarr"], ["oversized", "Oversized", "Unusually large files"]];
  function drawAutopilot(v) {
    const ap = S.autopilot;
    if (!ap) { v.append(note("Autopilot isn't reachable", "Check the private service connection, then try again.")); return; }
    const { rules, settings, log, lastRun } = ap, keys = Object.keys(rules), on = keys.filter(k => settings.rules[k]).length, needs = lastRun?.needsYou || [], wk = Date.now() - 7 * 86400000;
    const hero = el("div", "mn-hero2"), tx = el("div", "tx"); tx.append(el("h3", null, on ? (on === keys.length ? "Looking after your downloads" : `${on} of ${keys.length} fixes switched on`) : "Autopilot is paused"), el("p", null, lastRun ? "Checks every 15 minutes. Last check " + ago(lastRun.at) + (lastRun.trigger === "manual" ? " (by you)" : "") + "." : "Checks every 15 minutes. It hasn't run yet."));
    hero.append(tx, btn(busy ? "Checking…" : "Check now", "pri", runNow, "again")); hero.querySelector("button").disabled = busy; v.append(hero);
    const st = el("div", "mn-stats"); st.append(stat("Fixed this week", String(log.filter(e => Date.parse(e.at) > wk && e.rule !== "research").length), "Downloads Autopilot rescued"), stat("Needs you", String(needs.length), needs.length ? "Couldn't be fixed safely" : "Nothing waiting", needs.length ? "warn" : ""), stat("Re-searching", String(lastRun?.waiting || 0), "Missing episodes and films"), stat("Checked", String(lastRun?.checked ?? "–"), "Downloads in the queue")); v.append(st);
    if (lastRun?.notes?.length) v.append(el("p", "mn-empty", "Couldn't check everything last time: " + lastRun.notes.join(" · ")));
    v.append(sub("What it fixes by itself", el("span", null, on + " on")));
    const rl = el("div"); for (const k of keys) { const r = el("div", "mn-rule"), i = el("div", "i"); i.append(el("b", null, rules[k].title), el("span", null, rules[k].detail));
      if (k === "stalled") { const pick = el("select"); pick.setAttribute("aria-label", "Replace a stalled torrent after"); for (const m of [15, 30, 60, 120, 240]) { const o = el("option", null, "Replace after " + (m < 60 ? m + " min" : m / 60 + (m === 60 ? " hour" : " hours"))); o.value = m; pick.append(o); } pick.value = String(settings.stallMinutes || 30);
        pick.onchange = async () => { const x = await api("/api/autopilot", { method: "POST", body: { action: "settings", stallMinutes: Number(pick.value) } }); if (x.ok) { S.autopilot = x.data; say("Stalled torrents are replaced after " + pick.selectedOptions[0].text.replace("Replace after ", "") + "."); } else say("Couldn't save that.", "error"); }; i.append(pick); }
      r.append(i, sw(Boolean(settings.rules[k]), rules[k].title, on2 => setRule(k, on2))); rl.append(r); } v.append(rl);
    v.append(sub("What it did", el("span", null, log.length ? plural(log.length, "action") : "")));
    if (!log.length) v.append(el("p", "mn-empty", "Nothing yet. Fixes and re-searches will be listed here with the reason for each."));
    else { const tl = el("div", "mn-time"); for (const e of log.slice(0, 30)) { const d = el("div", "e"); d.append(el("b", null, e.title), el("small", null, e.detail || ""), el("time", null, ago(e.at) + (e.service ? " · " + e.service : ""))); tl.append(d); } v.append(tl); }
    storagePanel(v);
  }
  function storagePanel(v) {
    v.append(sub("Storage planner", el("span", null, storage ? "Updated " + ago(storage.updatedAt) : "")));
    if (storageErr && !storage) { v.append(note("Couldn't read storage", storageErr)); return; }
    if (!storage) { v.append(el("p", "mn-empty", "Reading the drives…")); loadStorage().then(() => S.view === "autopilot" && M.render()); return; }
    const f = storage.forecast, dr = el("div", "mn-drives");
    for (const d of storage.drives) { const p = d.total ? 100 * d.used / d.total : 0, c = el("div", "mn-drive " + (p >= 90 ? "full" : p >= 80 ? "high" : "")), h = el("div", "h"); h.append(el("b", null, d.name), el("span", null, size(d.free) + " free")); const b = el("div", "b"), i = el("i"); i.style.width = p.toFixed(1) + "%"; b.append(i);
      const ft = el("div", "f"); ft.append(el("span", null, `${size(d.used)} of ${size(d.total)} used · ${Math.round(p)}%`)); if (d.kind === "media" && f.perDay > 0) ft.append(el("span", null, f.daysLeft > 730 ? "Room for years at this pace" : "Full in about " + (f.daysLeft >= 60 ? Math.round(f.daysLeft / 30) + " months" : f.daysLeft + " days"))); c.append(h, b, ft, el("div", "nt", d.note || "")); dr.append(c); }
    v.append(dr); if (f.perDay > 0) v.append(el("p", "mn-empty", `About ${size(f.perDay)} a day comes in (${size(f.importedBytes)} across ${plural(f.imports, "import")} in the last ${f.windowDays} days).`));
    if (storage.watchData !== "ok") v.append(el("p", "mn-empty", "Couldn't read Jellyfin's watch history, so watched and not-started suggestions are missing."));
    v.append(sub("What could go", el("span", null, "never removed automatically")));
    if (!GROUPS.some(([k]) => storage.groups[k]?.length)) v.append(note("Nothing to suggest", "No finished, forgotten, duplicate or oversized titles right now."));
    for (const [k, t, d] of GROUPS) { const list = storage.groups[k] || []; if (!list.length) continue; const total = list.reduce((n, x) => n + x.size, 0), g = el("div", "mn-grp"), all = list.every(x => sel.has(x.key));
      const gh = el("div", "mn-sub", t); gh.append(el("span", null, `${d} · ${plural(list.length, "title")} · ${size(total)}`), el("span", "sp"), btn(all ? "Clear" : "Select all", "", () => { for (const x of list) all ? sel.delete(x.key) : sel.set(x.key, x); M.render(); })); gh.style.marginTop = "0"; g.append(gh);
      for (const x of list) { const on = sel.has(x.key), row = el("label", "mn-sug" + (on ? " on" : "")), cb = el("input"); cb.type = "checkbox"; cb.checked = on; cb.onchange = () => { cb.checked ? sel.set(x.key, x) : sel.delete(x.key); row.classList.toggle("on", cb.checked); selBar(); };
        const po = el("span", "po"); if (x.posterUrl) po.style.backgroundImage = `url("${String(x.posterUrl).replace(/["\\\n]/g, "")}")`; const i = el("span"); i.append(el("span", "nm", x.title + (x.year ? " (" + x.year + ")" : "")), el("span", "sb", x.reason)); const m = el("span", "mt"); m.append(el("b", null, size(x.size)), el("small", null, (x.mediaType === "tv" ? "Series" : "Film") + " · " + x.serviceName)); row.append(cb, po, i, m); g.append(row); }
      v.append(g); }
    selBar();
  }
  function selBar() {
    let bar = document.getElementById("mnSel"); if (!bar) { bar = el("div", "mn-selbar"); bar.id = "mnSel"; document.body.append(bar); }
    const n = sel.size, total = [...sel.values()].reduce((s, x) => s + x.size, 0); bar.replaceChildren(); bar.classList.toggle("show", n > 0 && S.view === "autopilot");
    bar.append(el("span", "t", `${plural(n, "title")} selected · frees ${size(total)}`), btn("Clear", "", () => { sel.clear(); M.render(); }), btn("Review and remove", "danger", openRemove, "trash"));
  }
  function openRemove() {
    const items = [...sel.values()], total = items.reduce((s, x) => s + x.size, 0); if (!items.length) return;
    let body; mountSheet(null, panel => { const c = el("div", "body"); c.style.paddingTop = "44px"; c.append(el("div", "cnt", "STORAGE PLANNER"), el("h2", null, `Remove ${plural(items.length, "title")}?`), el("p", "ov", `This removes them from Sonarr/Radarr and deletes their files, freeing about ${size(total)}. It can't be undone; you'd have to request them again.`)); panel.append(c); body = c; });
    const list = el("div", "mn-list"); for (const x of items) { const r = el("div", "mn-li"), i = el("div", "i"); i.append(el("b", null, x.title + (x.year ? " (" + x.year + ")" : ""))); r.append(i, el("span", null, size(x.size))); list.append(r); } body.append(list);
    const acts = el("div", "mn-acts"); acts.append(armed(btn("Remove and delete files", "danger", null, "trash"), "Tap again to delete " + size(total), async () => {
      const r = await api("/api/storage", { method: "POST", body: { action: "delete", confirm: true, items: items.map(x => ({ serviceKey: x.serviceKey, id: x.id, title: x.title })) } });
      if (r.ok || r.data?.removed?.length) { const removed = r.data.removed || []; say(`Removed ${plural(removed.length, "title")}.` + (r.data.failed?.length ? " Couldn't remove: " + r.data.failed.join(", ") : ""), r.data.failed?.length ? "error" : ""); sel.clear(); closeSheet(); await loadStorage(true); M.loadBasics(); M.render(); } else say(r.data?.error || "Couldn't remove those.", "error"); }), btn("Cancel", "", () => closeSheet())); body.append(acts);
  }

  // ---------- Needs you: the server, the library, the apps ----------
  let upkeep = null, upErr = "", libCheck = null, libErr = "", health = {}, healthErr = "", upBusy = "";
  async function loadChecks(refresh) {
    const [u, c, h] = await Promise.all([api("/api/jarvis/upkeep"), api("/api/tv/api/librarycheck" + (refresh ? "?refresh=1" : "")), api("/api/health")]);
    if (u.ok) { upkeep = u.data; upErr = ""; } else upErr = u.data?.error || "Couldn't reach Jarvis's server checks.";
    if (c.ok) { libCheck = c.data; libErr = ""; } else libErr = c.data?.error || "Couldn't check the library.";
    if (h.ok) { health = h.data.services || {}; healthErr = ""; } else healthErr = h.data?.error || "Couldn't check the apps.";
  }
  const fmtWhen = at => { const d = new Date(at * 1000), days = Math.floor((Date.now() - d) / 864e5); return (days < 1 && d.getDate() === new Date().getDate() ? "Today" : days < 2 ? "Yesterday" : d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })) + " " + d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); };
  async function upAct(body, label) { upBusy = label; M.render(); const r = await api("/api/jarvis/upkeep", { method: "POST", body }); upBusy = ""; if (!r.ok || r.data.ok === false) say((r.data && (r.data.text || r.data.error)) || "That didn't work.", "error"); else if (r.data.text) say(r.data.text); await loadChecks(); M.render(); }
  const broken = s => ["degraded", "unreachable", "auth_failed", "not_configured"].includes(s?.state || (!s ? "checking" : s.up ? "online" : "unreachable"));
  const LBL = { online: "Online", login_required: "Reachable · sign-in required", redirected: "Reachable · redirected", auth_failed: "API key rejected", not_configured: "Not configured", degraded: "Degraded", unreachable: "Not reachable" };
  function needsExtras(v) {
    // services that aren't connected
    const down = S.services.filter(s => !s.connected); if (down.length) { v.append(sub("Media services")); const l = el("div", "mn-list"); for (const s of down) { const r = el("div", "mn-li warn"), i = el("div", "i"); i.append(el("b", null, s.name), el("small", null, s.error || s.message || "Homebase couldn't connect. Check the address and API key.")); r.append(i, btn("Retry", "", () => M.loadBasics().then(() => M.render()), "again")); l.append(r); } v.append(l); }
    // the server (Jarvis)
    v.append(sub("The server", el("span", null, upkeep?.settings_at ? "settings checked " + ago(new Date(upkeep.settings_at * 1000).toISOString()) : "")));
    if (upErr) v.append(note("Couldn't check the server", upErr)); else if (!upkeep) v.append(el("p", "mn-empty", "Checking…"));
    else {
      const problems = [...((upkeep.reboot && upkeep.reboot.items) || []).map(i => ({ ...i, kind: "reboot" })), ...upkeep.settings.filter(f => f.level !== "info").map(f => ({ ...f, kind: "settings" })), ...upkeep.drives.disks.filter(d => !d.ok).map(d => ({ id: "disk:" + d.disk, what: d.name + ": " + d.problems.join(", "), kind: "drive" }))];
      const list = el("div", "mn-list"); for (const p of problems) { const r = el("div", "mn-li warn"), i = el("div", "i"); i.append(el("b", null, p.what), el("small", null, p.kind === "reboot" ? "Since the server restarted " + fmtWhen(upkeep.reboot.at) : p.kind === "drive" ? "From the drive's own health readings" : "From the app's own connection test or warning")); r.append(i); if (p.kind === "reboot" && p.fix) r.append(btn(upBusy === p.id ? "Starting…" : p.fix === "minecraft" ? "Start Minecraft" : "Start it", "pri", () => upAct({ action: "fix", id: p.id }, p.id), "play")); list.append(r); }
      if (problems.length) v.append(list);
      const sg = el("div", "mn-stats"), media = upkeep.drives.media, up = upkeep.updates || {};
      for (const d of upkeep.drives.disks) sg.append(stat(d.name, d.ok ? "Healthy" : "Check", [d.temp != null ? d.temp + "°C" : "", d.life_left != null ? d.life_left + "% life left" : ""].filter(Boolean).join(" · "), d.ok ? "" : "warn"));
      if (media && media.free) { const mo = media.full_in_days ? Math.round(media.full_in_days / 30.4) : null; sg.append(stat("Media drive space", [media.free, " free of " + media.size], mo ? "Full in about " + (mo >= 24 ? Math.round(mo / 12) + " years" : mo + " months") : "")); }
      sg.append(stat("System updates", upkeep.restart_needed ? "Restart needed" : String(up.count ?? "?"), upkeep.restart_needed ? "To finish installing updates" : up.count ? (up.security ? up.security + " security · " : "") + "waiting" : "Up to date", upkeep.restart_needed ? "warn" : "")); v.append(sg);
      if (!problems.length) v.append(el("p", "mn-empty", "Nothing needs you: everything that was running before the last restart is back, and the drives are healthy."));
      v.append(btn(upBusy === "check" ? "Testing every app…" : "Run the settings check now", "", () => upAct({ action: "check" }, "check"), "again"));
    }
    // subtitles and quality
    v.append(sub("Subtitles and quality", el("span", null, libCheck ? "checked " + ago(new Date(libCheck.at * 1000).toISOString()) : "")));
    if (libErr) v.append(note("Couldn't check the library", libErr)); else if (!libCheck) v.append(el("p", "mn-empty", "Checking…"));
    else {
      const sum = k => libCheck.libraries.filter(l => l.kind === k).reduce((a, l) => ({ total: a.total + l.total, noEnglish: a.noEnglish + l.noEnglish, sd: a.sd + l.sd, hd720: a.hd720 + l.hd720 }), { total: 0, noEnglish: 0, sd: 0, hd720: 0 }), tv = sum("tv"), mv = sum("movie"), sg = el("div", "mn-stats");
      sg.append(stat("Episodes without English subs", [String(tv.noEnglish), " of " + tv.total], tv.noEnglish ? Math.round(tv.noEnglish / tv.total * 100) + "% of episodes" : "All covered", tv.noEnglish ? "warn" : ""), stat("Films without English subs", [String(mv.noEnglish), " of " + mv.total], mv.noEnglish ? Math.round(mv.noEnglish / mv.total * 100) + "% of films" : "All covered", mv.noEnglish ? "warn" : ""), stat("Episodes below HD", String(tv.sd), tv.hd720 ? tv.hd720 + " more at 720p" : "Everything is 720p or better", tv.sd ? "warn" : ""), stat("Films below 1080p", String(mv.sd + mv.hd720), mv.sd ? mv.sd + " below 720p" : "None below 720p")); v.append(sg);
      const loose = t => String(t || "").toLowerCase().replace(/^(the|a|an) /, "").replace(/[^a-z0-9]+/g, ""), match = (type, name, year) => S.library.find(l => l.mediaType === type && loose(l.title) === loose(name) && (!year || !l.year || Math.abs(l.year - year) <= 1));
      const rows = [...libCheck.shows.map(x => ({ type: "tv", name: x.name, year: null, why: [x.noEnglish && x.noEnglish + " of " + x.episodes + " episodes without English subtitles", x.sd && x.sd + " below 720p", x.hd720 && x.hd720 + " at 720p"].filter(Boolean).join(" · "), bad: (x.noEnglish || 0) + (x.sd || 0) * 2 })),
        ...libCheck.films.map(x => ({ type: "movie", name: x.name, year: x.year, why: [x.noEnglish && "No English subtitles", x.height && x.height < 1000 && x.height + "p"].filter(Boolean).join(" · "), bad: (x.noEnglish ? 1 : 0) + (x.height < 700 ? 2 : 0) }))].filter(r => r.why).sort((a, b) => b.bad - a.bad || a.name.localeCompare(b.name));
      const l = el("div", "mn-list"); for (const r of rows.slice(0, 8)) { const mine = match(r.type, r.name, r.year), row = el("div", "mn-li"), i = el("div", "i"); i.append(el("b", null, r.name + (r.year ? " (" + r.year + ")" : "")), el("small", null, (r.type === "tv" ? "Show · " : "Film · ") + r.why)); row.append(i); if (mine) { row.style.cursor = "pointer"; row.onclick = () => M.openTitle(mine, row); } l.append(row); } v.append(l);
    }
    // every app
    const apps = Object.entries(health).sort(([a, x], [b, y]) => broken(y) - broken(x) || a.localeCompare(b));
    v.append(sub("Connections", el("span", null, apps.length ? (apps.filter(([, h]) => !broken(h)).length === apps.length ? "all " + apps.length + " connected" : apps.filter(([, h]) => !broken(h)).length + " of " + apps.length + " connected") : "")));
    if (healthErr) v.append(note("Couldn't check the apps", healthErr));
    const grid = el("div", "mn-conns"); for (const [name, h] of apps) { const bad = broken(h), c = el("div", "mn-conn" + (bad ? " bad" : "")); c.title = (LBL[h.state] || (h.up ? "Online" : "Not reachable")) + (h.ms ? " · " + h.ms + " ms" : ""); const t = el("div"); t.append(el("b", null, name), el("small", null, bad ? (LBL[h.state] || "Not reachable") : "Connected")); c.append(el("i"), t); grid.append(c); } v.append(grid);
    v.append(btn("Refresh all checks", "", async () => { await Promise.all([M.loadDownloads(), M.loadAutopilot(), M.loadBasics(), loadChecks(true)]); M.render(); }, "again"));
  }

  // ---------- the bell: tell me when it's ready ----------
  async function watch(w, on) {
    const r = await api("/api/autopilot", { method: "POST", body: { action: "watch", op: on ? "add" : "remove", serviceKey: w.serviceKey, id: w.id, title: w.title, mediaType: w.mediaType } });
    if (!r.ok) { say(r.data?.error || "Couldn't save that.", "error"); return false; }
    S.autopilot = r.data; haptic(10);
    say(on ? (r.data.settings?.rules?.watchlist === false ? "Saved, but that Autopilot rule is switched off." : `I'll send you a notification when ${w.title} is ready.`) : "Okay, no notification for that one."); return true;
  }
  // ---------- a 1080p copy of a 4K film, made overnight on the server ----------
  function twinButton(l, acts) {
    const folder = String(l.path || "").replace(/\/+$/, "").split("/").pop();
    if (!folder) return;
    const b = btn("", "", null, "tv"), now = btn("Start now", "", null); now.hidden = true; let t = null, armed = 0;
    const find = () => (t?.running?.folder === folder ? "run" : (t?.queue || []).some(j => j.folder === folder) ? "queued" : "none");
    const paint = () => {
      const st = find(); b.disabled = !t;
      b.lastChild.textContent = !t ? "1080p copy…" : st === "run" ? `Making the 1080p copy… ${t.running.pct || 0}% (tap to cancel)` : st === "queued" ? "1080p copy waits for tonight (tap to remove)" : armed ? "Tap again: runs overnight, nothing is removed" : "Make a 1080p copy";
      b.classList.toggle("pri", st !== "none"); now.hidden = st !== "queued";
    };
    const act = async (action, say1) => { const r = await api("/api/jarvis/twin", { method: "POST", body: { action, folder, title: l.title } }); if (!r.ok) { say(r.data?.error || "Couldn't do that.", "error"); return; } say(say1); const g = await api("/api/jarvis/twin"); if (g.ok) t = g.data; paint(); };
    b.onclick = () => { const st = find(); if (st === "run") return act("remove", "Stopping the copy."); if (st === "queued") return act("remove", "Okay, no copy.");
      if (!armed) { armed = setTimeout(() => { armed = 0; paint(); }, 6000); haptic(8); paint(); return; } clearTimeout(armed); armed = 0; act("add", "Queued. It runs overnight, one film at a time, at low priority."); };
    now.onclick = () => act("now", "Starting it as soon as the server checks in (within 10 minutes).");
    api("/api/jarvis/twin").then(g => { t = g.ok ? g.data : null; if (t) paint(); else b.remove(); }); paint(); acts.append(b, now);
  }
  function sheetActions(l, acts) {
    if (l.mediaType === "movie") acts.append(btn(l.hasFile || l.sizeOnDisk ? "Find another version" : "Choose a release", "", () => openReleases(l, l, null), "list"));
    if (l.mediaType === "movie" && l.hasFile && M.isUHD?.(l)) twinButton(l, acts);
    const key = l.serviceKey + ":" + l.id;
    if (!M.canPlay(l)) {   // nothing to watch yet: offer the bell
      const on = () => (S.autopilot?.watch || []).some(w => w.key === key), b = btn("", "", null, "bell");
      const paint = () => { b.lastChild.textContent = on() ? "You'll be told when it's ready" : "Tell me when it's ready"; b.classList.toggle("pri", on()); };
      b.onclick = async () => { b.disabled = true; if (await watch({ serviceKey: l.serviceKey, id: l.id, title: l.title, mediaType: l.mediaType }, !on())) paint(); b.disabled = false; }; paint(); acts.append(b);
    }
  }

  M.tools = { openReleases, sheetActions, watch, details, openImport, markPick, openMarks, drawAutopilot, needsExtras, loadStorage, loadChecks, selBar };
})();
