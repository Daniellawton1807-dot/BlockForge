/* Homebase Aurora: the Minecraft page (preview at /minecraft/next/). Same tvbot/Crafty calls as the current page (/minecraft/), plus
   history, who played when, backups, messages/kicks and a warned restart. A Minecraft-only friend sees a read-mostly version.
   Built with DOM nodes and textContent only. */
(() => {
  const { $, el, api, gate, errorText, store } = Hub;
  const NS = "http://www.w3.org/2000/svg";
  const ICON = { play: "M8 5v14l11-7z", restart: "M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.73 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z", stop: "M6 6h12v12H6z", save: "M17 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7zm-5 16a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM15 9H5V5h10z", copy: "M16 1H4a2 2 0 0 0-2 2v14h2V3h12zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm0 16H8V7h11z", pencil: "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75zM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75z", bell: "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6v-5c0-3.1-1.6-5.6-4.5-6.3V4a1.5 1.5 0 0 0-3 0v.7C7.6 5.4 6 7.9 6 11v5l-2 2v1h16v-1z", download: "M5 20h14v-2H5zM19 9h-4V3H9v6H5l7 7z", x: "M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z", msg: "M20 2H4a2 2 0 0 0-2 2v18l4-4h14a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2z", trash: "M6 19a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V7H6zM19 4h-3.5l-1-1h-5l-1 1H5v2h14z", clock: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 11h-5V7h2v4h3z" };
  const svg = (n, cls = "i") => { const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", cls); p.setAttribute("d", ICON[n] || ""); s.append(p); return s; };
  const haptic = (ms = 8) => { try { navigator.vibrate?.(ms); } catch {} };
  let toastT; function say(text, tone) { let t = $("auToast"); if (!t) { t = el("div", "au-toast"); t.id = "auToast"; t.setAttribute("role", "status"); document.body.append(t); } t.textContent = text; t.style.borderColor = tone === "error" ? "var(--bad)" : ""; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3400); }

  function sayAct(text, label, fn) { let t = $("auToast"); if (!t) { t = el("div", "au-toast"); t.id = "auToast"; t.setAttribute("role", "status"); document.body.append(t); } t.replaceChildren(document.createTextNode(text + " ")); const b = el("button", "act", label); b.type = "button"; b.onclick = () => { t.classList.remove("on"); fn(); }; t.append(b); t.classList.add("on", "has-act"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on", "has-act"), 9000); }
  let S = null, owner = true, poll = null, busyUntil = 0, hist = null, people = null, backs = null, mods = null, lastLog = "", filter = "all", showAllMods = false;
  const gb = b => b ? (b / 1073741824).toFixed(1) + " GB" : "–";
  const mb = b => b >= 1073741824 ? (b / 1073741824).toFixed(1) + " GB" : b >= 1048576 ? (b / 1048576).toFixed(b >= 104857600 ? 0 : 1) + " MB" : Math.max(1, Math.round(b / 1024)) + " KB";
  const startedAt = s => { const t = Date.parse(String(s || "").replace(" ", "T") + "Z"); return t || 0; };
  const dur = sec => { sec = Math.max(0, Math.round(sec)); const m = Math.round(sec / 60), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${Math.max(1, m)} min`; };
  const ago = t => { const s = Date.now() / 1000 - t, d = Math.floor(s / 86400); if (s < 3600) return Math.max(1, Math.round(s / 60)) + " min ago"; if (s < 86400) return Math.round(s / 3600) + " h ago"; if (d < 2) return "yesterday"; if (d < 30) return d + " days ago"; return new Date(t * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short" }); };
  const hash = t => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const face = n => { const i = el("img", "face"); i.alt = ""; i.loading = "lazy"; i.src = "https://mc-heads.net/avatar/" + encodeURIComponent(n) + "/64"; return i; };
  function btn(label, cls, icon, fn) { const b = el("button", "au-btn " + (cls || "")); b.type = "button"; if (icon) b.append(svg(icon)); b.append(el("span", null, label)); b.onclick = fn; return b; }
  function confirmBtn(label, cls, icon, warn, fn) {
    let armed = null; const b = btn(label, cls, icon);
    b.onclick = () => { if (!armed) { b.classList.add("armed"); b.lastChild.textContent = warn(); haptic(8); armed = setTimeout(() => { armed = null; b.classList.remove("armed"); b.lastChild.textContent = label; }, 4000); return; } clearTimeout(armed); armed = null; b.classList.remove("armed"); b.lastChild.textContent = label; fn(); };
    return b;
  }
  let menuEl = null; function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; removeEventListener("pointerdown", away, true); } } const away = e => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); };
  function menu(anchor, title, items) {
    closeMenu(); menuEl = el("div", "mx-menu"); menuEl.append(el("h4", null, title));
    for (const it of items) { const b = el("button", null, it.label); b.type = "button"; b.onclick = () => { closeMenu(); it.fn(); }; menuEl.append(b); }
    document.body.append(menuEl); const r = anchor.getBoundingClientRect(), w = menuEl.offsetWidth, h = menuEl.offsetHeight;
    menuEl.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left)) + "px"; menuEl.style.top = Math.max(10, r.top - h - 10 < 10 ? r.bottom + 10 : r.top - h - 10) + "px"; addEventListener("pointerdown", away, true);
  }

  // ---------- server calls ----------
  async function refresh() {
    const r = await api("/api/tv/api/minecraft");
    if (!r.ok) { if (!S) { $("mxState").className = "state"; $("mxState").lastChild.textContent = errorText(r, "Couldn't reach the server."); } return; }
    S = r.data; draw();
  }
  async function act(action, extra = {}, quiet = false) {
    const r = await api("/api/tv/api/minecraft", { method: "POST", body: { action, ...extra } });
    if (!quiet || !r.ok) say(r.ok ? r.data.reply || "Done." : errorText(r, "Crafty didn't accept that."), r.ok ? "" : "error");
    if (r.ok && ["start", "stop", "restart"].includes(action)) busyUntil = Date.now() + 90000;
    setTimeout(refresh, 1500); setTimeout(refresh, 6000); return r.ok;
  }
  async function loadExtras() {
    const [h, p, b] = await Promise.all([api("/api/tv/api/minecraft/history"), api("/api/tv/api/minecraft/players"), api("/api/tv/api/minecraft/backups")]);
    if (h.ok) hist = h.data.points || []; if (p.ok) people = p.data.players || []; if (b.ok) backs = b.data; else $("mxBackups").replaceChildren(el("p", "empty", errorText(b, "Couldn't read the backups.")));
    drawVitals(); drawPlayers(); drawBackups();
  }

  // ---------- hero ----------
  function draw() {
    const s = S, busy = s.starting || s.updating || (Date.now() < busyUntil && !s.running);
    const hue = hash(s.name || "Minecraft"); const st = document.body.style; st.setProperty("--h1", hue); st.setProperty("--h2", (hue + 40) % 360); st.setProperty("--h3", (hue + 300) % 360);
    const state = $("mxState"); state.className = "state " + (s.running ? "on" : busy ? "busy" : "");
    state.lastChild.textContent = s.running ? "Online · up " + dur((Date.now() - startedAt(s.started)) / 1000) : busy ? "Starting…" : "Offline";
    $("mxName").textContent = s.name || "Minecraft";
    $("mxMotd").textContent = s.running ? [s.motd, s.version && "Minecraft " + s.version].filter(Boolean).join(" · ") : "The server is switched off. Start it to let players join.";
    const faces = $("mxFaces"); faces.replaceChildren(); for (const n of (s.players || []).slice(0, 6)) faces.append(face(n)); if (s.online > 6) faces.append(el("span", "more", "+" + (s.online - 6)));
    if (s.running && !(s.players || []).length && s.online) faces.append(el("span", "more", s.online + " playing"));
    drawJoin(); drawActions(busy); drawRestart(); drawVitals(); drawPlayers(); drawLog(); drawModNote();
    $("mxCmd").disabled = !s.running || !owner;
  }
  function drawJoin() {
    const j = $("mxJoin"), a = S.join; j.replaceChildren(); j.hidden = !a && !owner; if (j.hidden) return;
    if (a) { const code = el("code", null, a); const c = btn("Copy", "ghost sm", "copy", async () => { try { await navigator.clipboard.writeText(a); say("Address copied."); } catch { say(a); } }); j.append(el("span", "k", "Join with"), code, c); }
    else j.append(el("span", "k", "Join address not set"));
    if (owner) { const e = btn(a ? "" : "Set address", "ghost sm", "pencil", () => { const v = prompt("The address friends type in Minecraft (e.g. something.joinmc.link):", a || ""); if (v !== null) act("setjoin", { address: v }); }); e.setAttribute("aria-label", "Edit the join address"); j.append(e); }
  }
  const sigs = {}; const same = (k, v) => { v = JSON.stringify(v); if (sigs[k] === v) return true; sigs[k] = v; return false; };
  function drawActions(busy) {
    if (same("acts", [S.running, busy, S.online, Boolean(S.restartAt), owner])) return;
    const acts = $("mxActs"); acts.replaceChildren(); const s = S;
    if (!s.running) { const b = btn(busy ? "Starting…" : "Start server", "pri", "play", () => { haptic(10); act("start"); }); b.disabled = busy; acts.append(b); return; }
    if (!owner) return;
    const who = () => s.online ? `Tap again: kicks ${s.online} player${s.online > 1 ? "s" : ""}` : "Tap again to confirm";
    acts.append(btn("Warn & restart", "pri", "bell", () => {}), confirmBtn("Restart now", "", "restart", who, () => act("restart")), confirmBtn("Stop", "danger", "stop", who, () => act("stop")), btn("Back up now", "", "save", () => act("backup")));
    const wr = acts.firstChild; wr.disabled = Boolean(s.restartAt);
    wr.onclick = () => menu(wr, "Count down in game, then restart in", [5, 10, 15, 30].map(m => ({ label: m + " minutes", fn: () => act("warnrestart", { minutes: m }) })));
  }
  function drawRestart() {
    const b = $("mxRestart"); b.hidden = !S.restartAt; b.replaceChildren(); if (!S.restartAt) return;
    const left = Math.max(0, Math.round(S.restartAt - Date.now() / 1000)); b.append(svg("clock"), el("span", null, `Restarting in ${dur(left)}. Players have been warned in game.`));
    if (owner) b.append(btn("Cancel", "ghost sm", null, () => act("cancelrestart")));
  }

  // ---------- vitals: rings and 24-hour history ----------
  function ring(pct, label, value, sub, hist, key, fmt) {
    const w = el("div", "vital"), r = 34, c = 2 * Math.PI * r, s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", "0 0 84 84"); s.setAttribute("class", "ring");
    const bg = document.createElementNS(NS, "circle"), fg = document.createElementNS(NS, "circle");
    for (const [n, cls] of [[bg, "bg"], [fg, "fg"]]) { n.setAttribute("cx", 42); n.setAttribute("cy", 42); n.setAttribute("r", r); n.setAttribute("class", cls); s.append(n); }
    fg.setAttribute("stroke-dasharray", c); fg.setAttribute("stroke-dashoffset", c * (1 - Math.max(0, Math.min(1, pct / 100))));
    const body = el("div", "t"); body.append(el("div", "k", label), el("div", "v", value), el("div", "d", sub));
    const top = el("div", "row"); top.append(s, body); w.append(top);
    if (hist && hist.length > 2) w.append(spark(hist.map(p => p[key]), fmt));
    return w;
  }
  function spark(vals, fmt) {
    const W = 220, H = 40, max = Math.max(1, ...vals), s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", `0 0 ${W} ${H}`); s.setAttribute("preserveAspectRatio", "none"); s.setAttribute("class", "spark");
    const x = i => i / (vals.length - 1) * W, y = v => H - 3 - v / max * (H - 8); let d = `M0 ${y(vals[0])}`; for (let i = 1; i < vals.length; i++) d += ` L${x(i)} ${y(vals[i])}`;
    const a = document.createElementNS(NS, "path"), l = document.createElementNS(NS, "path"); a.setAttribute("d", d + ` L${W} ${H} L0 ${H} Z`); a.setAttribute("class", "area"); l.setAttribute("d", d); l.setAttribute("class", "line"); s.append(a, l);
    const t = document.createElementNS(NS, "title"); t.textContent = `Last 24 hours, peak ${fmt(max)}`; s.append(t); return s;
  }
  function drawVitals() {
    const box = $("mxVitals"); if (!S) return; box.replaceChildren(); const s = S, on = s.running;
    box.append(ring(on && s.max ? 100 * s.online / s.max : 0, "Players", on ? `${s.online} / ${s.max}` : "–", on ? (s.online ? "playing now" : "nobody on") : "offline", hist, "online", v => v + " players"),
      ring(on ? s.cpu || 0 : 0, "CPU", on && s.cpu != null ? Math.round(s.cpu) + "%" : "–", "of the server", hist, "cpu", v => Math.round(v) + "%"),
      ring(on ? s.memoryPercent || 0 : 0, "Memory", on ? gb(s.memory) : "–", on && s.memoryPercent != null ? Math.round(s.memoryPercent) + "% of RAM" : "", hist, "mem", v => Math.round(v) + "%"));
    const w = el("div", "vital plain"); w.append(el("div", "k", "World"), el("div", "v", s.worldSize || "–"), el("div", "d", backs?.backups?.[0] ? "last backup " + ago(backs.backups[0].at) : "saved on disk")); box.append(w);
  }

  // ---------- players ----------
  function drawPlayers() {
    if (!S || same("pl", [S.running, S.online, S.max, S.players, people && people.map(p => [p.name, p.weekSeconds, p.sessions, p.onlineSince, Math.floor(p.lastSeen / 60)]), owner])) return;
    const box = $("mxPlayers"); box.replaceChildren(); const s = S, onNow = new Set(s.players || []);
    $("mxPlN").textContent = s.running ? `${s.online} of ${s.max} on now` : "";
    const since = n => people?.find(p => p.name === n)?.onlineSince;
    if (!s.running) box.append(el("p", "empty", "Nobody can join while the server is off."));
    else if (!onNow.size) box.append(el("p", "empty", s.online ? `${s.online} playing (names hidden by the server).` : "Nobody's on right now."));
    else { const row = el("div", "now"); for (const n of onNow) row.append(playerCard(n, since(n))); box.append(row); }
    if (people?.length) {
      const max = Math.max(1, ...people.map(p => p.weekSeconds)), wk = el("div", "week"); wk.append(el("h4", null, "This week"));
      for (const p of people) { const r = el("div", "pw"), bar = el("div", "bar"), i = el("i"); i.style.width = Math.max(3, 100 * p.weekSeconds / max) + "%"; bar.append(i);
        const t = el("div", "t"); t.append(el("b", null, p.name), el("small", null, onNow.has(p.name) ? "on now" : "last on " + ago(p.lastSeen)));
        r.append(face(p.name), t, bar, el("span", "h", dur(p.weekSeconds)), el("span", "s", `${p.sessions} visit${p.sessions === 1 ? "" : "s"}`)); wk.append(r); }
      box.append(wk);
    }
  }
  function playerCard(name, onlineSince) {
    const c = el("div", "pc"); c.append(face(name)); const t = el("div", "t"); t.append(el("b", null, name), el("small", null, onlineSince ? "on for " + dur(Date.now() / 1000 - onlineSince) : "playing"));
    c.append(t);
    if (owner) {
      const m = btn("", "ghost sm", "msg", () => { const v = prompt(`Message to ${name}:`); if (v && v.trim()) act("message", { player: name, text: v.trim() }); }); m.setAttribute("aria-label", "Message " + name);
      const k = confirmBtn("", "ghost sm danger", "x", () => "Kick?", () => act("kick", { player: name })); k.setAttribute("aria-label", "Kick " + name); c.append(m, k);
    }
    return c;
  }

  // ---------- backups ----------
  function drawBackups() {
    if (!backs) return; const box = $("mxBackups"); box.replaceChildren(); const list = backs.backups || [];
    $("mxBkN").textContent = backs.count ? `${backs.count} kept · ${mb(backs.totalSize)}` : "";
    if (!list.length) { box.append(el("p", "empty", "No backups found yet.")); return; }
    const hours = (Date.now() / 1000 - list[0].at) / 3600;
    const note = el("div", "banner " + (hours > 36 ? "warn" : "ok")); note.append(svg("clock"), el("span", null, hours > 36 ? `The last backup was ${ago(list[0].at)}. It normally runs at 04:00.` : `Last backup ${ago(list[0].at)}.`));
    if (owner) note.append(btn("Back up now", "ghost sm", "save", () => act("backup"))); box.append(note);
    const ul = el("ul", "bk"); for (const b of list.slice(0, 8)) { const li = el("li"); li.append(el("span", "n", new Date(b.at * 1000).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })), el("span", "s", mb(b.size)), el("span", "a", ago(b.at))); ul.append(li); } box.append(ul);
  }

  // ---------- console ----------
  const LINE = /^\[[^\]]*?(\d{2}:\d{2}:\d{2})[^\]]*\]\s*\[([^\]]*)\]\s*(?:\[[^\]]*\]:?)?\s*(.*)$/;
  function classify(raw) {
    const m = LINE.exec(raw), time = m ? m[1] : "", level = m ? m[2] : "", msg = m ? m[3] : raw;
    let kind = "info"; if (/^<[^>]+> /.test(msg) || /^\[Server\]/.test(msg)) kind = "chat"; else if (/(joined|left) the game|logged in with entity|lost connection/.test(msg)) kind = "joins"; else if (/ERROR|FATAL/.test(level) || /Exception|crash/i.test(msg)) kind = "error"; else if (/WARN/.test(level)) kind = "warn";
    return { time, msg, kind };
  }
  function drawLog() {
    const key = (S.log || []).join("\n") + "|" + filter; if (key === lastLog) return; const log = $("mxLog"), bottom = log.scrollTop + log.clientHeight >= log.scrollHeight - 30; log.replaceChildren();
    const rows = (S.log || []).map(classify).filter(r => filter === "all" || (filter === "warn" ? r.kind === "warn" || r.kind === "error" : r.kind === filter));
    if (!rows.length) log.append(el("div", "ln dim", S.running ? "Nothing to show here." : "The server is off."));
    for (const r of rows) { const d = el("div", "ln " + r.kind); d.append(el("time", null, r.time), el("span", null, r.msg)); log.append(d); }
    if (bottom || !lastLog) log.scrollTop = log.scrollHeight; lastLog = key;
  }
  document.querySelectorAll("#mxFilter button").forEach(b => b.onclick = () => { filter = b.dataset.f; document.querySelectorAll("#mxFilter button").forEach(x => x.classList.toggle("on", x === b)); lastLog = ""; if (S) drawLog(); });
  function buildQuick() {
    const box = $("mxQuick"); if (!owner) { box.replaceChildren(); return; } box.replaceChildren();
    for (const [label, cmd, direct] of [["Who's on", "list", true], ["Save world", "save-all", true], ["Make it day", "time set day", true], ["Clear weather", "weather clear", true], ["Say…", "say ", false]]) {
      const b = el("button", "chip", label); b.type = "button"; b.onclick = () => { if (direct) act("command", { command: cmd }); else { $("mxCmd").value = cmd; $("mxCmd").focus(); } }; box.append(b);
    }
  }
  $("mxCmdForm").addEventListener("submit", async e => { e.preventDefault(); const cmd = $("mxCmd").value.trim(); if (!cmd) return; if (await act("command", { command: cmd })) $("mxCmd").value = ""; });

  // ---------- mods ----------
  const SYNC = "homebase.mcModsSynced", pretty = n => n.replace(/\.jar$/i, "");
  const synced = () => { try { return Number(localStorage.getItem(SYNC)) || 0; } catch { return 0; } };
  const fileUrl = q => "/api/tv/api/minecraft/" + q;
  function dl(label, cls, href, after) { const a = el("a", "au-btn " + (cls || "")); a.href = href; a.setAttribute("download", ""); a.append(svg("download")); if (label) a.append(el("span", null, label)); if (after) a.addEventListener("click", after); return a; }
  async function loadMods() { const r = await api("/api/tv/api/minecraft/mods"); if (!r.ok) { $("mxModBar").replaceChildren(el("div", "txt", errorText(r, "Couldn't read the server's mods."))); return; } mods = r.data; drawMods(); drawModNote(); }
  function drawModNote() {
    const n = $("mxLoadNote"); if (!mods || !S?.running) { n.hidden = true; return; } const st = startedAt(S.started) / 1000, late = mods.mods.filter(m => m.added > st), gone = mods.removed.filter(r => r.at > st);
    n.hidden = !(late.length || gone.length); n.replaceChildren(); if (n.hidden) return;
    const bits = []; if (late.length) bits.push(`${late.length} mod${late.length > 1 ? "s" : ""} added`); if (gone.length) bits.push(`${gone.length} removed`);
    n.append(svg("restart"), el("span", null, `${bits.join(" and ")} since the server started. ${owner ? "Restart to load the changes." : "They load on the next restart."}`));
  }
  function drawMods() {
    if (!mods) return; const since = synced(), base = since || Date.now() / 1000 - 7 * 86400, fresh = mods.mods.filter(m => m.added > base), gone = mods.removed.filter(r => r.at > base);
    $("mxModCount").textContent = `${mods.count} mods · ${mb(mods.size)}`;
    const bar = $("mxModBar"), txt = el("div", "txt"); txt.append(el("b", null, fresh.length ? `${fresh.length} new mod${fresh.length > 1 ? "s" : ""} ${since ? "since your last download" : "this week"}` : since ? "You're up to date" : "No new mods this week"),
      el("small", null, since ? "Last downloaded on this device " + ago(since) + "." : "First visit on this device: showing the last 7 days."));
    bar.replaceChildren(txt);
    if (fresh.length) bar.append(dl(fresh.length > 1 ? `Download ${fresh.length} new (.zip)` : "Download the new mod", "pri", fresh.length > 1 ? fileUrl("modzip?ids=" + fresh.map(m => m.id).join(".")) : fileUrl("mod?id=" + fresh[0].id), () => { try { localStorage.setItem(SYNC, String(Math.floor(Date.now() / 1000))); } catch {} setTimeout(drawMods, 300); }));
    bar.append(dl(`All mods (${mb(mods.size)})`, "", fileUrl("modzip?all=1"), () => { try { localStorage.setItem(SYNC, String(Math.floor(Date.now() / 1000))); } catch {} setTimeout(drawMods, 300); }));
    if (since) { const r = btn("Reset", "ghost sm", null, () => { try { localStorage.removeItem(SYNC); } catch {} drawMods(); }); bar.append(r); }
    const rm = $("mxRemoved"); rm.hidden = !gone.length; rm.replaceChildren(); if (gone.length) { rm.append(el("b", null, `Taken off the server: delete ${gone.length > 1 ? "these" : "this"} from your mods folder`)); const ul = el("ul"); for (const g of gone) ul.append(el("li", null, `${g.name} (removed ${ago(g.at)})`)); rm.append(ul); }
    const q = $("mxModSearch").value.trim().toLowerCase(), list = q ? mods.mods.filter(m => m.name.toLowerCase().includes(q)) : mods.mods, box = $("mxModList"); box.replaceChildren();
    const row = (m, isNew) => { const li = el("div", "mod"), info = el("div", "info"), nm = el("div", "nm"); if (isNew) nm.append(el("span", "tag", "NEW")); nm.append(document.createTextNode(pretty(m.name))); nm.title = m.name; info.append(nm, el("small", null, `Added ${ago(m.added)} · ${mb(m.size)}`)); const a = dl("", "ghost sm", fileUrl("mod?id=" + m.id)); a.setAttribute("aria-label", "Download " + m.name); li.append(info, a);
      if (owner) { const x = confirmBtn("", "ghost sm danger", "trash", () => "Remove?", () => removeMod(m)); x.setAttribute("aria-label", "Take " + m.name + " off the server"); li.append(x); }
      return li; };
    if (!q) { const recent = list.filter(m => m.added > Date.now() / 1000 - 14 * 86400); if (recent.length) { box.append(el("h4", null, "Added in the last 2 weeks")); recent.slice(0, 12).forEach(m => box.append(row(m, m.added > base))); } }
    const rest = q ? list : list.filter(m => m.added <= Date.now() / 1000 - 14 * 86400), shown = q || showAllMods ? rest : rest.slice(0, 8);
    if (rest.length) { box.append(el("h4", null, q ? "Matches" : "All mods")); shown.forEach(m => box.append(row(m, false))); }
    if (!list.length) box.append(el("p", "empty", q ? "No mods match that." : "No mods on the server."));
    const more = $("mxModMore"); more.hidden = !!q || rest.length <= 8; more.textContent = showAllMods ? "Show fewer" : `Show all ${rest.length}`;
  }
  $("mxModMore").onclick = () => { showAllMods = !showAllMods; drawMods(); }; $("mxModSearch").addEventListener("input", drawMods);

  async function removeMod(m) {
    const r = await api("/api/tv/api/minecraft/delmod", { method: "POST", body: { id: m.id } });
    if (!r.ok) { say(errorText(r, "Couldn't take that mod off."), "error"); return; }
    haptic(10); sayAct(pretty(m.name) + " is off the server. It stops loading at the next restart.", "Undo", async () => { const u = await api("/api/tv/api/minecraft/restoremod", { method: "POST", body: { name: m.name } }); say(u.ok ? "Put back." : errorText(u, "Couldn't put it back."), u.ok ? "" : "error"); loadMods(); });
    loadMods();
  }
  function sendMod(file, replace, row) { return new Promise(done => { const x = new XMLHttpRequest(), bar = row.querySelector("i"), st = row.querySelector(".st"); x.open("POST", "/api/tv/api/minecraft/upload" + (replace ? "?replace=1" : "")); x.setRequestHeader("X-Mod-Name", encodeURIComponent(file.name));
    x.upload.onprogress = e => { if (e.lengthComputable) { bar.style.width = Math.round(e.loaded / e.total * 100) + "%"; st.textContent = Math.round(e.loaded / e.total * 100) + "%"; } };
    x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch {} done({ status: x.status, data: d }); }; x.onerror = () => done({ status: 0, data: { error: "The upload was interrupted." } }); x.send(file); }); }
  async function addMods(files) {
    const list = [...files]; if (!list.length) return; let added = 0;
    for (const file of list) {
      const row = el("div", "up"), bar = el("div", "bar"); bar.append(el("i")); row.append(el("span", "nm", file.name), bar, el("span", "st", "Waiting…")); $("mxUploads").append(row); const st = row.querySelector(".st");
      if (!/\.jar$/i.test(file.name)) { row.classList.add("bad"); st.textContent = "Not a .jar file, skipped"; continue; } if (file.size > 100 * 1048576) { row.classList.add("bad"); st.textContent = "Too big (over 100 MB)"; continue; }
      let r = await sendMod(file, false, row); if (r.status === 409 && confirm(`${file.name} is already on the server. Replace it?`)) r = await sendMod(file, true, row);
      if (r.status === 200 && r.data.ok) { added++; row.classList.add("ok"); st.textContent = r.data.neoforge ? (r.data.replaced ? "Replaced" : "Added") : "Added, but it may not be a NeoForge mod"; } else { row.classList.add("bad"); st.textContent = r.status === 409 ? "Already there, kept the old one" : (r.data.error || "Couldn't add it (" + r.status + ")"); }
    }
    if (added) { say(`${added} mod${added > 1 ? "s" : ""} added. Restart the server to load ${added > 1 ? "them" : "it"}.`); loadMods(); }
    setTimeout(() => [...$("mxUploads").children].forEach(c => { if (c.classList.contains("ok")) c.remove(); }), 15000);
  }
  $("mxChoose").onclick = () => $("mxFiles").click(); $("mxFiles").addEventListener("change", e => { addMods(e.target.files); e.target.value = ""; });
  const drop = $("mxDrop"); ["dragenter", "dragover"].forEach(n => drop.addEventListener(n, e => { e.preventDefault(); drop.classList.add("over"); })); ["dragleave", "drop"].forEach(n => drop.addEventListener(n, e => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", e => addMods(e.dataTransfer.files)); ["dragover", "drop"].forEach(n => window.addEventListener(n, e => { if (!drop.contains(e.target)) e.preventDefault(); }));

  // ---------- friends see a read-mostly page ----------
  function friendMode(who, full) {
    // a friend with full rights keeps every control on this page (still only this page); everyone else gets the read-mostly version
    if (!full) { owner = false; document.body.classList.add("friend"); $("mxConsoleCard").hidden = true; $("mxBackCard").hidden = true; buildQuick(); }
    for (const a of document.querySelectorAll(".au-nav nav a, .au-tabs a")) if (!/minecraft/.test(a.getAttribute("href"))) a.hidden = true;
    const logo = document.querySelector(".au-logo"); if (logo) logo.href = "/minecraft/"; $("mxWho").textContent = who ? "Signed in as " + who + (full ? " (full access to this page)." : ".") : "Your game server.";
  }
  buildQuick();
  gate({ message: "Sign in to manage the Minecraft server.", urls: { login: "/api/mc/login", logout: "/api/mc/logout", session: "/api/mc/session" }, onReady(s) {
    if (s && s.role === "minecraft") friendMode(s.user, s.full);
    refresh(); loadMods(); loadExtras(); clearInterval(poll); let n = 0;
    poll = setInterval(() => { if (document.hidden) return; refresh(); if (++n % 6 === 0) loadExtras(); if (n % 60 === 0) loadMods(); }, 5000);
  } });
  setInterval(() => { if (S?.running) { draw(); } }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && S) { refresh(); loadExtras(); } });
})();
