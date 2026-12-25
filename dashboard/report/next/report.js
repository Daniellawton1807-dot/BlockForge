/* Homebase Aurora: the Report (preview at /report/next/). Reads /api/report?days=7|14|30 (arrivals, plays, Autopilot, drive, server days, photos)
   and /api/health. Built with DOM nodes and textContent only. */
(() => {
  const { $, el, api, gate, errorText, store } = Hub;
  const NS = "http://www.w3.org/2000/svg";
  const gb = b => b >= 1099511627776 ? (b / 1099511627776).toFixed(1) + " TB" : b >= 1e10 ? Math.round(b / 1073741824) + " GB" : (b / 1073741824).toFixed(1) + " GB";
  const hrs = m => m >= 90 ? (m / 60).toFixed(m >= 600 ? 0 : 1) + " h" : Math.round(m) + " min";
  const mbit = b => (b * 8 / 1e6).toFixed(b * 8 / 1e6 >= 100 ? 0 : 1) + " Mbit/s";
  const dayName = (d, long) => new Date(d + "T12:00:00Z").toLocaleDateString(undefined, { weekday: long ? "long" : "short", timeZone: "UTC" });
  const shortDate = d => new Date(d + "T12:00:00Z").toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
  const when = iso => new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  const ago = t => { const s = Date.now() / 1000 - t, d = Math.round(s / 86400); return s < 3600 ? Math.max(1, Math.round(s / 60)) + " min ago" : s < 86400 ? Math.round(s / 3600) + " h ago" : d === 1 ? "yesterday" : d + " days ago"; };
  let days = Number(store.get("rp_days", "7")); if (![7, 14, 30].includes(days)) days = 7;
  const svgEl = (n, a = {}) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };

  // "▲ 12%" against the period before; up is good for arrivals and watching, so colour is neutral here
  function delta(now, prev) { if (!prev) return null; const p = Math.round(100 * (now - prev) / prev); return p === 0 ? "same as before" : (p > 0 ? "▲ " : "▼ ") + Math.abs(p) + "% vs before"; }
  function stat(k, v, d, cmp, warn) { const s = el("div", "stat" + (warn ? " warn" : "")); s.append(el("div", "k", k), el("div", "v", v), el("div", "d", d || "")); if (cmp) s.append(el("div", "c", cmp)); return s; }
  const row = (l, r, sub) => { const x = el("div", "row"); x.append(el("span", "l", l), el("span", "r", r || "")); if (sub) x.append(el("small", null, sub)); return x; };
  const empty = t => el("p", "empty", t);

  // ---------- charts ----------
  function bars(rows, { height = 150, value, max, label, title, cls = "", every = 1 }) {
    const W = 100 * rows.length, top = max || Math.max(1e-9, ...rows.map(value)), s = svgEl("svg", { viewBox: `0 0 ${W} ${height + 22}`, class: "chart " + cls, preserveAspectRatio: "none", role: "img" });
    rows.forEach((r, i) => {
      const h = Math.max(value(r) > 0 ? 3 : 0, value(r) / top * height), g = svgEl("g"), t = svgEl("title"); t.textContent = title(r);
      g.append(t, svgEl("rect", { x: i * 100 + 18, y: height - h, width: 64, height: h, rx: 8, class: "bar" })); s.append(g);
    });
    return { svg: s, labels: labelRow(rows, label, every) };
  }
  function labelRow(rows, label, every) { const l = el("div", "xl"); l.style.setProperty("--n", rows.length); rows.forEach((r, i) => l.append(el("span", null, i % every === 0 || i === rows.length - 1 ? label(r) : ""))); return l; }
  function stacked(rows, users, { height = 170, every = 1 }) {
    const W = 100 * rows.length, top = Math.max(30, ...rows.map(r => users.reduce((n, u) => n + (r[u] || 0), 0))), s = svgEl("svg", { viewBox: `0 0 ${W} ${height + 22}`, class: "chart", preserveAspectRatio: "none", role: "img" });
    rows.forEach((r, i) => { let y = height; const g = svgEl("g"), t = svgEl("title"); t.textContent = `${dayName(r.d, true)} ${shortDate(r.d)}: ` + (users.filter(u => r[u]).map(u => `${u} ${hrs(r[u])}`).join(", ") || "nothing watched"); g.append(t);
      users.forEach((u, k) => { const h = (r[u] || 0) / top * height; if (h <= 0) return; y -= h; g.append(svgEl("rect", { x: i * 100 + 18, y, width: 64, height: Math.max(2, h - 1), rx: 5, class: "bar u" + (k % 6) })); }); s.append(g); });
    return { svg: s, labels: labelRow(rows, r => dayName(r.d), every), top };
  }

  // ---------- sections ----------
  function draw(d) {
    $("rpRange").textContent = shortDate(d.from.slice(0, 10)) + " to " + shortDate(d.to.slice(0, 10));
    $("rpLine").textContent = d.headline;
    const notes = $("rpNotes"); notes.replaceChildren();
    for (const w of d.wins) notes.append(el("span", "note win", w));
    for (const w of d.worries) notes.append(el("span", "note worry", w));

    const a = d.added, n = a.episodes + a.films, pn = a.prev.episodes + a.prev.films, ppl = d.watched?.people || [];
    const weeks = d.disk?.daysLeft != null ? Math.round(d.disk.daysLeft / 7) : null;
    $("rpStats").replaceChildren(
      stat("Arrived", String(n), `${a.episodes} episodes, ${a.films} films`, delta(n, pn)),
      stat("Downloaded", gb(a.bytes), `in ${days} days`, delta(a.bytes, a.prev.bytes)),
      stat("Watched", d.watched ? String(d.watched.titles) : "–", d.watched ? (hrs(d.watched.minutes) + " · " + (ppl.map(p => p.user + " " + p.titles).join(" · ") || "nobody yet")) : "watch data unavailable", d.watched ? delta(d.watched.minutes, d.watched.prev.minutes) : null),
      stat("Fixed by Autopilot", String(d.autopilot.total), d.autopilot.total ? d.autopilot.rules.map(r => r.count + " " + r.title.toLowerCase()).join(", ") : "nothing needed fixing", delta(d.autopilot.total, d.autopilot.prevTotal)),
      stat("Media drive", d.disk ? gb(d.disk.free) + " free" : "–", d.disk ? Math.round(d.disk.used / d.disk.total * 100) + "% of " + gb(d.disk.total) + " used" : ""),
      stat("Full in", weeks != null ? weeks + " wk" : "–", d.disk?.perDay ? "at about " + gb(d.disk.perDay) + " a day" : "no forecast yet", null, weeks != null && weeks < 8));

    // 3. posters
    const wall = $("rpPosters"); wall.replaceChildren(); $("rpWatchN").textContent = d.watched ? `${d.watched.plays} plays · ${hrs(d.watched.minutes)}` : "";
    if (!d.watched) wall.append(empty("Couldn't read the watch history."));
    else if (!d.watched.top.length) wall.append(empty("Nobody watched anything in this period."));
    const cols = getComputedStyle(wall).gridTemplateColumns.split(" ").length || 6, all = d.watched?.top || [], keep = all.length >= cols ? Math.floor(all.length / cols) * cols : all.length;   // whole rows only
    for (const t of all.slice(0, keep)) {
      const c = el("div", "pst"), art = el("div", "art"); art.style.backgroundImage = `url("/api/tv/img/${encodeURIComponent(t.poster)}?type=Primary&h=420")`; if (t.type === "film") art.append(el("span", "tag", "Film"));
      c.append(art, el("div", "t", t.name), el("div", "s", `${hrs(t.minutes)} · ${t.viewers.map(v => v.user + (v.count > 1 ? " ×" + v.count : "")).join(", ")}`)); wall.append(c);
    }

    // 4. who watched when
    const when$ = $("rpWhen"), leg = $("rpLegend"); when$.replaceChildren(); leg.replaceChildren(); $("rpHours").replaceChildren();
    if (!d.watched || !d.watched.plays) when$.append(empty("Nothing to chart yet."));
    else {
      d.watched.users.forEach((u, k) => { const l = el("span", "lg"); l.append(el("i", "u" + (k % 6)), document.createTextNode(u + " · " + hrs(d.watched.people[k].minutes))); leg.append(l); });
      const ch = stacked(d.watched.perDay, d.watched.users, { every: days > 7 ? Math.ceil(days / 7) : 1 }); when$.append(ch.svg, ch.labels, el("p", "cap", `Minutes watched per day. Tallest day: ${hrs(ch.top)}.`));
      const hrsBox = $("rpHours"), max = Math.max(1, ...d.watched.byHour), strip = el("div", "strip");
      d.watched.byHour.forEach((c, h) => { const b = el("i"); b.style.height = Math.max(4, 100 * c / max) + "%"; b.title = `${h}:00 · ${c} plays`; if (c === max) b.className = "top"; strip.append(b); });
      const lab = el("div", "xl hours"); [0, 6, 12, 18].forEach(h => { const s = el("span", null, String(h).padStart(2, "0") + ":00"); s.style.left = h / 24 * 100 + "%"; lab.append(s); });
      const b = d.watched.busiest; hrsBox.append(el("h4", null, "When it's busiest"), strip, lab, el("p", "cap", b ? `Most plays start around ${b.hour}:00, and ${["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"][b.dow]} are the busiest day.` : ""));
    }

    // 5. arrivals and the drive
    const dl = $("rpDl"), disk = $("rpDisk"); dl.replaceChildren(); disk.replaceChildren(); $("rpDlN").textContent = `${gb(a.bytes)} in ${days} days`;
    if (!n) dl.append(empty("Nothing arrived in this period."));
    else { const ev = days > 7 ? Math.ceil(days / 7) : 1, ch = bars(a.perDay, { value: r => r.bytes, label: r => dayName(r.d), title: r => `${shortDate(r.d)}: ${gb(r.bytes)}, ${r.episodes} episodes, ${r.films} films`, every: ev }); dl.append(ch.svg, ch.labels, el("p", "cap", "Gigabytes imported per day.")); }
    for (const t of a.titles.slice(0, 4)) dl.append(row(t.title, (t.tv ? t.count + (t.count === 1 ? " episode" : " episodes") : "Film") + " · " + gb(t.bytes)));
    if (d.disk) {
      const pct = Math.round(d.disk.used / d.disk.total * 100), bar = el("div", "meter"), fill = el("i"); fill.style.width = pct + "%"; if (weeks != null && weeks < 8) fill.className = "warn"; bar.append(fill);
      disk.append(el("h4", null, "Media drive"), bar, row(gb(d.disk.free) + " free of " + gb(d.disk.total), weeks != null ? "full in about " + weeks + " weeks" : ""), row("Added in the last 30 days", gb(d.disk.monthBytes)),
        row("Already watched by everyone", d.disk.reclaimTitles ? gb(d.disk.reclaimBytes) + " in " + d.disk.reclaimTitles + " titles" : "nothing to clear"));
      const go = el("a", "au-btn sm", "Review cleanup suggestions"); go.href = "/media/#autopilot"; disk.append(go);
    } else disk.append(empty("Couldn't read the drive."));

    // 7. the server
    const srv = $("rpSrv"); srv.replaceChildren(); const h = d.health; $("rpSrvN").textContent = h ? (h.boots ? `restarted ${h.boots}×` : "no restarts") : "";
    if (!h) srv.append(empty("No server readings for this period yet. They build up from today."));
    else {
      const every = days > 7 ? Math.ceil(days / 7) : 1, peaks = el("div", "peaks");
      for (const [k, v] of [["CPU peak", Math.round(h.cpuPeak) + "%"], ["Memory peak", Math.round(h.memPeak) + "%"], ["Download peak", mbit(h.downPeak)], ["Upload peak", mbit(h.upPeak)]]) { const p = el("div", "pk"); p.append(el("b", null, v), el("small", null, k)); peaks.append(p); }
      const cpu = bars(h.days, { value: r => r.cpuAvg, max: 100, height: 90, label: r => dayName(r.d), title: r => `${shortDate(r.d)}: average ${r.cpuAvg}%, peak ${Math.round(r.cpuMax)}%`, every, cls: "mini" });
      const mem = bars(h.days, { value: r => r.memAvg, max: 100, height: 90, label: r => dayName(r.d), title: r => `${shortDate(r.d)}: average ${r.memAvg}%, peak ${Math.round(r.memMax)}%`, every, cls: "mini mem" });
      srv.append(peaks, el("h4", null, "CPU, daily average"), cpu.svg, cpu.labels, el("h4", null, "Memory, daily average"), mem.svg, mem.labels);
      if (h.days.length < days) srv.append(el("p", "cap", `Readings cover ${h.days.length} of ${days} days so far.`));
    }

    // autopilot
    const fx = $("rpFixes"); fx.replaceChildren(); $("rpApN").textContent = d.autopilot.total ? `${d.autopilot.total} fixes` : "";
    if (!d.autopilot.recent.length) fx.append(empty("Autopilot had nothing to fix."));
    for (const f of d.autopilot.recent.slice(0, 8)) fx.append(row(f.title, when(f.at), f.detail));

    // 9. photos and backups
    const ph = $("rpPhotos"); ph.replaceChildren(); const p = d.photos;
    if (!p) ph.append(empty("No photo status yet."));
    else {
      const grid = el("div", "peaks");
      for (const [k, v] of [["Photos", p.images.toLocaleString()], ["Videos", p.videos.toLocaleString()], ["Added this week", p.week.toLocaleString()]]) { const x = el("div", "pk"); x.append(el("b", null, v), el("small", null, k)); grid.append(x); }
      ph.append(grid, row("Last upload", p.lastUpload ? ago(Date.parse(p.lastUpload) / 1000) : "–"),
        row("Second copy (media drive)", p.copy?.doneAt ? "ran " + ago(Date.parse(p.copy.doneAt.replace(" ", "T")) / 1000) : "hasn't run yet", p.copy?.doneAt ? `${p.copy.copied} new, ${p.copy.already.toLocaleString()} already there` : ""),
        row("Status checked", ago(p.at)));
    }
  }

  async function apps() {
    const box = $("rpApps"); const r = await api("/api/health"); box.replaceChildren(el("h4", null, "Apps right now"));
    if (!r.ok) { box.append(empty("Couldn't check the apps.")); return; }
    const L = { online: "Online", login_required: "Sign-in required", redirected: "Redirected", auth_failed: "API key rejected", not_configured: "Not configured", degraded: "Degraded", unreachable: "Unreachable" };
    for (const [name, s] of Object.entries(r.data.services)) {
      const state = s.state || (s.up ? "online" : "unreachable"), x = row(name, (L[state] || state) + (s.ms ? " · " + s.ms + " ms" : ""));
      x.prepend(el("i", "dot " + (["online", "login_required", "redirected"].includes(state) ? "up" : state === "degraded" ? "mid" : "down"))); box.append(x);
    }
  }

  let last = null, rz = 0; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (last) draw(last); }, 200); });
  let seq = 0;
  async function load() {
    const mine = ++seq; $("rpRange").textContent = "Checking…"; document.querySelectorAll("#rpDays button").forEach(b => b.classList.toggle("on", Number(b.dataset.d) === days));
    const r = await api("/api/report?days=" + days); if (mine !== seq) return;
    if (!r.ok) { $("rpRange").textContent = errorText(r, "Couldn't build the report."); return; }
    last = r.data; draw(r.data); apps();
  }
  document.querySelectorAll("#rpDays button").forEach(b => b.onclick = () => { days = Number(b.dataset.d); store.set("rp_days", String(days)); load(); });
  gate({ message: "Sign in to see the report.", onReady: load });
})();
