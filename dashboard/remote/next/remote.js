/* Homebase Aurora: the Remote (preview at /remote/next/). Same tvbot calls as the current Remote (/remote/), redrawn:
   all three TVs at a glance, a now-playing hero tinted by the poster, skip intro, audio/subtitle/chapter pickers, a sleep timer,
   a bigger pad with haptics and hold-to-repeat, saved shortcuts, and a Play-something rail that can also target the Minecraft screen.
   Built with DOM nodes and textContent only. */
(() => {
  const { $, el, api, gate, TVS, TV_SUFFIX, store, errorText } = Hub;
  // 2026-12-19: one console (now playing + the remote) for the TV picked, a clickpad or touchpad, and a live connection for the presses
  const NS = "http://www.w3.org/2000/svg";
  const ICON = {
    prev: "M6 5h2v14H6zM20 5v14L9 12z", next: "M16 5h2v14h-2zM4 5v14l11-7z", play: "M8 5v14l11-7z", pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
    back: "M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z", fwd: "M12 5V2l5 4-5 4V7a5 5 0 1 0 5 5h2a7 7 0 1 1-7-7z",
    mic: "M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-3.1A7 7 0 0 0 19 11z",
    up: "M12 7l-8 8h16z", down: "M12 17l8-8H4z", left: "M7 12l8-8v16z", right: "M17 12l-8 8V4z",
    ret: "M10 9V5l-7 7 7 7v-4.1c5 0 8.5 1.6 11 5.1-1-5-4-10-11-11z", home: "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z", menu: "M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z",
    vdown: "M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4z", vup: "M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1c2.9.9 5 3.5 5 6.7s-2.1 5.8-5 6.7v2.1c4-.9 7-4.5 7-8.8s-3-7.9-7-8.8z",
    mute: "M3 9v6h4l5 5V4L7 9zm13.59-.41L19 11l2.41-2.41L22.83 10 20.41 12.41 22.83 14.83 21.41 16.24 19 13.83l-2.41 2.41L15.17 14.83 17.59 12.41 15.17 10z",
    power: "M13 3h-2v10h2zm4.8 2.2-1.4 1.4A7 7 0 1 1 7.6 6.6L6.2 5.2A9 9 0 1 0 17.8 5.2z", tv: "M3 5h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-7l1 2h2v1H8v-1h2l1-2H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z",
    audio: "M12 3a9 9 0 0 0-9 9v7a3 3 0 0 0 3 3h1v-8H5v-2a7 7 0 0 1 14 0v2h-2v8h1a3 3 0 0 0 3-3v-7a9 9 0 0 0-9-9z", subs: "M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2zM6 12h3v2H6zm9 4H6v-2h9zm3 0h-1v-2h1zm0-4h-7v-2h7z",
    list: "M4 6h2v2H4zm4 0h12v2H8zM4 11h2v2H4zm4 0h12v2H8zM4 16h2v2H4zm4 0h12v2H8z", moon: "M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z", skip: "M5 5v14l8-7zm8 0v14l8-7z", check: "M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z", x: "M19 6.4 17.6 5 12 10.6 6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12z", plus: "M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6z",
    kbd: "M20 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2zm-9 3h2v2h-2zm0 3h2v2h-2zM8 8h2v2H8zm0 3h2v2H8zm-3 0h2v2H5zm0-3h2v2H5zm11 8H8v-2h8zm0-5h-2v-2h2zm0-3h-2V8h2zm3 3h-2v-2h2zm0-3h-2V8h2z",
    apps: "M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z", pad: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 6a4 4 0 1 1 0 8 4 4 0 0 1 0-8z", hand: "M7 3h10a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zm5 9a2 2 0 1 0 0-.01z",
    minus: "M5 11h14v2H5z", pp: "M3 5v14l8-7zm10 0h3v14h-3zm5 0h3v14h-3z"
  };
  const svg = (n, cls = "i") => { const s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", cls); p.setAttribute("d", ICON[n] || ""); s.append(p); return s; };
  const haptic = (ms = 8) => { try { navigator.vibrate?.(ms); } catch {} };
  let toastT;
  function say(text, tone) { let t = $("auToast"); if (!t) { t = el("div", "au-toast"); t.id = "auToast"; t.setAttribute("role", "status"); document.body.append(t); } t.textContent = text; t.style.borderColor = tone === "error" ? "var(--bad)" : ""; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), 3200); }
  const fmt = s => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`; };
  const JSONS = (k, d) => { try { return JSON.parse(store.get(k, "") || "") ?? d; } catch { return d; } };
  const SHORT = { "living room": "Living Room", "mum": "Mum's", "daniels tv": "Daniel's" };

  let tv = store.get("jr_tv", "living room"); if (!TVS[tv]) tv = "living room";
  const ST = {};            // tv key -> { data, at }
  let target = "tv", dragging = false, dragPos = 0, poll = null, menuEl = null;
  const cur = () => ST[tv]?.data, playing = () => cur()?.playing;
  const posOf = key => { const s = ST[key]; const p = s?.data?.playing; if (!p) return 0; return Math.min(p.runtime || Infinity, p.position + (p.paused ? 0 : (Date.now() - s.at) / 1000)); };
  const skipBy = () => Number(store.get("rm_skip_" + tv, "30")) || 30;

  // ---------- poster colour tints the page ----------
  const hueCache = new Map(), hashHue = t => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  function posterHue(url, title) {
    return new Promise(res => {
      if (hueCache.has(url)) return res(hueCache.get(url));
      const im = new Image(); im.onload = () => { let hue = hashHue(title); try {
        const W = 24, H = 36, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(im, 0, 0, W, H); const d = g.getImageData(0, 0, W, H).data; let x = 0, y = 0, w = 0;
        for (let i = 0; i < d.length; i += 4) { const r = d[i] / 255, gg = d[i + 1] / 255, b = d[i + 2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), sat = mx ? (mx - mn) / mx : 0; if (sat < .25 || mx < .2) continue;
          const dl = mx - mn, h = (mx === r ? ((gg - b) / dl) % 6 : mx === gg ? (b - r) / dl + 2 : (r - gg) / dl + 4) * 60, wt = sat * sat * mx; x += Math.cos(h * Math.PI / 180) * wt; y += Math.sin(h * Math.PI / 180) * wt; w += wt; }
        if (w > 1.5) hue = (Math.atan2(y, x) * 180 / Math.PI + 360) % 360; } catch {} hueCache.set(url, hue); res(hue); };
      im.onerror = () => res(hashHue(title)); im.src = url;
    });
  }
  const mood = h => { const st = document.body.style; if (h == null) { st.removeProperty("--h1"); st.removeProperty("--h2"); st.removeProperty("--h3"); return; } st.setProperty("--h1", h); st.setProperty("--h2", (h + 40) % 360); st.setProperty("--h3", (h + 300) % 360); };

  // ---------- popover menu ----------
  function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; removeEventListener("pointerdown", away, true); removeEventListener("keydown", keys, true); } }
  const away = e => { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }, keys = e => { if (e.key === "Escape") { e.preventDefault(); closeMenu(); } };
  function menu(anchor, title, items) {
    closeMenu(); menuEl = el("div", "rm-menu"); menuEl.setAttribute("role", "menu"); menuEl.append(el("h4", null, title));
    if (!items.length) menuEl.append(el("p", null, "Nothing to choose."));
    for (const it of items) { const b = el("button", it.on ? "on" : ""); b.type = "button"; b.setAttribute("role", "menuitem"); b.append(el("span", null, it.label)); if (it.on) b.append(svg("check", "i tick")); b.onclick = () => { closeMenu(); haptic(); it.fn(); }; menuEl.append(b); }
    document.body.append(menuEl);
    const r = anchor.getBoundingClientRect(), w = menuEl.offsetWidth, h = menuEl.offsetHeight;
    menuEl.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2)) + "px"; menuEl.style.top = Math.max(10, r.top - h - 10 < 10 ? r.bottom + 10 : r.top - h - 10) + "px";
    addEventListener("pointerdown", away, true); addEventListener("keydown", keys, true); menuEl.querySelector("button")?.focus();
  }

  // ---------- commands ----------
  async function cmd(text, onTv = tv) {
    const named = /\b(on|in) (the )?(mum|mom|mummy|living ?room|daniel|my room|bedroom)/i.test(text);
    const r = await api("/api/tv/cmd", { method: "POST", body: { text: text + (named ? "" : TV_SUFFIX[onTv] || "") } });
    say(r.ok ? (r.data.text || "Done.") : errorText(r, "The TV didn't answer."), r.ok ? "" : "error");
    setTimeout(() => refresh(onTv), 700); setTimeout(() => refresh(onTv), 2600);
  }
  async function playText(text) {
    haptic();
    if (target === "mc") { const j = await api("/api/jarvis/streamer/play", { method: "POST", body: { text } }); say(j.data?.text || (j.ok ? "Playing on the Minecraft screen." : "Couldn't reach the Minecraft screen."), j.ok ? "" : "error"); return; }
    cmd("play " + text);
  }
  async function seekTo(pos) {
    const p = playing(); if (!p) return; p.position = pos; ST[tv].at = Date.now(); tick();
    const r = await api("/api/tv/api/seek", { method: "POST", body: { tv, position: pos } });
    if (!r.ok) say(errorText(r, "Couldn't jump there."), "error"); setTimeout(() => refresh(tv), 1500);
  }

  // ---------- status ----------
  async function refresh(key = tv) {
    const r = await api("/api/tv/api/status?tv=" + encodeURIComponent(key));
    if (!r.ok) { if (key === tv) { $("rmStateText").textContent = r.status === 401 ? "Signed out" : "Can't reach the TVs"; } return; }
    ST[key] = { data: r.data, at: Date.now() }; drawTvs(); if (key === tv) { render(); drawDevice(); }
  }
  const refreshAll = () => Promise.all(Object.keys(TVS).map(k => refresh(k)));

  // ---------- the TV cards ----------
  function drawTvs() {
    const box = $("rmTvs"); if (!box.children.length) for (const k of Object.keys(TVS)) {
      const b = el("button", "rm-tv"); b.type = "button"; b.dataset.tv = k; b.append(el("i"), el("b", null, SHORT[k]), el("span", "w"), el("span", "pr")); b.lastChild.append(el("u"));
      b.onclick = () => { haptic(6); setTv(k); }; box.append(b);
    }
    for (const b of box.children) {
      const k = b.dataset.tv, d = ST[k]?.data, p = d?.playing;
      b.classList.toggle("on", k === tv); b.querySelector("i").className = p ? (p.paused ? "paused" : "playing") : d?.online ? "online" : "";
      b.querySelector(".w").textContent = !d ? "Checking…" : p ? (p.paused ? "Paused · " : "") + p.title : d.online ? "Jellyfin open" : "Idle";
      const u = b.querySelector("u"); u.style.width = p?.runtime ? Math.min(100, 100 * posOf(k) / p.runtime) + "%" : "0";
    }
  }
  function drawDevice() { const d = ST[tv]?.data, p = d?.playing; $("rmDevName").textContent = SHORT[tv] + " TV"; $("rmDevDot").className = p ? (p.paused ? "paused" : "playing") : d?.online ? "online" : ""; }
  function setTv(key) {
    tv = key; store.set("jr_tv", key); drawDevice(); setTimeout(() => prefetchApps(key), 1500); lastThumb = null; closeMenu(); render(); drawTvs(); drawTarget(); refresh(key); $("rmVol").hidden = true; loadVolume();
  }

  // ---------- the now-playing hero ----------
  let lastThumb = null;
  function render() {
    const d = cur(), p = d?.playing, np = $("rmNp");
    np.classList.toggle("live", Boolean(p)); $("rmSub").textContent = TVS[tv];
    if (!d) { $("rmState").className = "state"; $("rmStateText").textContent = "Connecting…"; drawTools(); return; }
    const state = $("rmState");
    if (!p) {
      state.className = "state"; $("rmStateText").textContent = d.online ? "Jellyfin open" : "Idle"; $("rmTitle").textContent = "Nothing playing"; $("rmSubT").textContent = "Pick something below, or say what to play.";
      $("rmArt").style.backgroundImage = ""; $("rmArt").classList.remove("ready"); $("rmBar").style.width = "0"; $("rmKnob").style.left = "0"; $("rmPos").textContent = $("rmLeft").textContent = $("rmEnds").textContent = ""; $("rmSegs").replaceChildren(); $("rmChaps").replaceChildren(); $("rmSkips").hidden = true;
      if (lastThumb) mood(null); lastThumb = null; setPP(false); drawTools(); return;
    }
    state.className = "state " + (p.paused ? "paused" : "playing"); $("rmStateText").textContent = p.paused ? "Paused" : "Now playing"; $("rmTitle").textContent = p.title; $("rmSubT").textContent = p.subtitle;
    if (lastThumb !== p.thumb + tv) {
      lastThumb = p.thumb + tv; const a = $("rmArt"); a.classList.remove("ready");
      const u = `/api/tv/img/${encodeURIComponent(p.backdrop || p.thumb)}?h=720&type=Backdrop`, im = new Image(); const mine = lastThumb; im.onload = () => { if (lastThumb === mine) { a.style.backgroundImage = `url("${u}")`; a.classList.add("ready"); } }; im.src = u;
      posterHue(`/api/tv/img/${encodeURIComponent(p.thumb)}?h=120&type=Primary`, p.title).then(h => { if (lastThumb === mine) mood(h); });
      drawMarks(p);
    }
    setPP(!p.paused); drawTools(); tick();
  }
  function drawMarks(p) {
    const segs = $("rmSegs"), chaps = $("rmChaps"); segs.replaceChildren(); chaps.replaceChildren(); if (!p.runtime) return;
    for (const s of p.segments || []) if (/intro|outro|recap/.test(s.type)) { const e = el("i", s.type); e.style.left = 100 * s.start / p.runtime + "%"; e.style.width = 100 * (s.end - s.start) / p.runtime + "%"; segs.append(e); }
    for (const c of (p.chapters || []).slice(1)) { const e = el("i"); e.style.left = 100 * c.start / p.runtime + "%"; chaps.append(e); }
  }
  function setPP(isPlaying) { const b = $("rmPlay"); b.replaceChildren(svg(isPlaying ? "pause" : "play")); }
  function showPos(pos, p) { const pct = p.runtime ? (100 * pos / p.runtime).toFixed(2) + "%" : "0"; $("rmBar").style.width = pct; $("rmKnob").style.left = pct; $("rmPos").textContent = fmt(pos); $("rmLeft").textContent = p.runtime ? "-" + fmt(p.runtime - pos) : ""; $("rmSeek").setAttribute("aria-valuenow", Math.round(pos)); }
  function tick() {
    drawTvs(); const p = playing(); if (!p) return; const sl = cur()?.sleepAt; drawSleepLabel(sl);
    if (dragging) return; const pos = posOf(tv); showPos(pos, p);
    const bits = []; if (p.runtime) bits.push("Ends " + new Date(Date.now() + (p.runtime - pos) * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    if (p.season_left != null) bits.push(p.season_left ? `${p.season_left} more this season` : "Last of the season"); $("rmEnds").textContent = bits.join(" · ");
    const box = $("rmSkips"), seg = (p.segments || []).find(s => /^(intro|recap|outro)$/.test(s.type) && pos >= s.start - 1 && pos < s.end - 2);
    if (seg) { const key = seg.type + seg.start; if (box.dataset.k !== key) { box.dataset.k = key; box.replaceChildren(); const out = seg.type === "outro" && p.type === "Episode", b = el("button", "au-btn pri");
        b.type = "button"; b.append(svg("skip"), document.createTextNode(out ? "Next episode" : seg.type === "outro" ? "Skip credits" : seg.type === "recap" ? "Skip recap" : "Skip intro")); b.onclick = () => { haptic(10); out ? cmd("next episode") : seekTo(seg.end + 1); }; box.append(b); } box.hidden = false; }
    else { box.hidden = true; box.dataset.k = ""; }
  }
  setInterval(tick, 1000);

  // transport
  const put = (id, n, label) => { const b = $(id); b.replaceChildren(svg(n)); if (label) b.append(el("small", null, label)); };
  // the skip buttons: a round arrow with the seconds inside it (2026-12-19: the number sat on top of a small arrow and the two ran together)
  function skipIcon(forward, n) {
    const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "i skip");
    const g = document.createElementNS(NS, "g"); if (forward) g.setAttribute("transform", "matrix(-1 0 0 1 24 0)");
    const arc = document.createElementNS(NS, "path"); arc.setAttribute("d", "M12 2.6a9.4 9.4 0 1 1-8.9 6.4"); arc.setAttribute("fill", "none"); arc.setAttribute("stroke", "currentColor"); arc.setAttribute("stroke-width", "1.9"); arc.setAttribute("stroke-linecap", "round");
    const head = document.createElementNS(NS, "path"); head.setAttribute("d", "M12.6 -0.2v5.6L8.4 2.6z"); head.setAttribute("fill", "currentColor");
    g.append(arc, head); s.append(g);
    const t = document.createElementNS(NS, "text"); t.setAttribute("x", "12"); t.setAttribute("y", "15.6"); t.setAttribute("text-anchor", "middle"); t.setAttribute("fill", "currentColor");
    t.setAttribute("font-size", String(n) .length > 2 ? "6.4" : "8.2"); t.setAttribute("font-weight", "700"); t.setAttribute("font-family", "Space Grotesk, system-ui, sans-serif"); t.textContent = n; s.append(t);
    return s;
  }
  function drawTransport() { put("rmPrev", "prev"); $("rmBack").replaceChildren(skipIcon(false, skipBy())); $("rmFwd").replaceChildren(skipIcon(true, skipBy())); put("rmNext", "next"); setPP(false); }
  $("rmPrev").onclick = () => { haptic(); cmd("previous episode"); }; $("rmNext").onclick = () => { haptic(); cmd("next episode"); };
  $("rmBack").setAttribute("aria-label", "Back " + skipBy() + " seconds"); $("rmBack").onclick = () => { haptic(); const p = playing(); if (p) seekTo(Math.max(0, posOf(tv) - skipBy())); else say("Nothing's playing on " + TVS[tv] + "."); };
  $("rmFwd").onclick = () => { haptic(); const p = playing(); if (p) seekTo(posOf(tv) + skipBy()); else say("Nothing's playing on " + TVS[tv] + "."); };
  $("rmPlay").onclick = () => { const p = playing(); if (!p) { say("Nothing's playing on " + TVS[tv] + "."); return; } haptic(10); p.paused = !p.paused; p.position = posOf(tv); ST[tv].at = Date.now(); render(); cmd(p.paused ? "pause" : "resume"); };

  // seek bar
  const dragAt = e => { const p = playing(), r = $("rmSeek").querySelector(".bar").getBoundingClientRect(); dragPos = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * p.runtime; showPos(dragPos, p); };
  $("rmSeek").addEventListener("pointerdown", e => { const p = playing(); if (!p?.runtime) return; dragging = true; $("rmSeek").setPointerCapture(e.pointerId); dragAt(e); });
  $("rmSeek").addEventListener("pointermove", e => { if (dragging) dragAt(e); });
  $("rmSeek").addEventListener("pointerup", () => { if (!dragging) return; dragging = false; haptic(6); seekTo(dragPos); });
  $("rmSeek").addEventListener("pointercancel", () => { dragging = false; tick(); });
  $("rmSeek").addEventListener("keydown", e => { if (e.key === "ArrowRight") { e.preventDefault(); seekTo(posOf(tv) + 10); } if (e.key === "ArrowLeft") { e.preventDefault(); seekTo(Math.max(0, posOf(tv) - 10)); } });

  // tools: audio, subtitles, chapters, sleep, skip length
  let sleepBtn = null;
  const tool = (icon, label, fn) => { const b = el("button", "rm-tool"); b.type = "button"; b.append(svg(icon), el("span", null, label)); b.onclick = () => fn(b); return b; };
  function drawTools() {
    const box = $("rmTools"), p = playing(); box.replaceChildren(); sleepBtn = null; if (!p) return;
    if ((p.audio || []).length > 1) box.append(tool("audio", "Audio", b => menu(b, "Audio", p.audio.map(a => ({ label: a.label, on: a.index === p.audioIndex, fn: () => setTrack("audio", a.index, a.label) })))));
    if ((p.subs || []).length) box.append(tool("subs", "Subtitles", b => menu(b, "Subtitles", [{ label: "Off", on: p.subIndex == null || p.subIndex < 0, fn: () => setTrack("subtitle", -1, "Off") }, ...p.subs.map(a => ({ label: a.label, on: a.index === p.subIndex, fn: () => setTrack("subtitle", a.index, a.label) }))])));
    if ((p.chapters || []).length > 2) box.append(tool("list", "Chapters", b => menu(b, "Chapters", p.chapters.map(c => ({ label: `${fmt(c.start)}  ${c.name}`, fn: () => seekTo(c.start) })))));
    sleepBtn = tool("moon", "Sleep timer", b => menu(b, "Stop playing in", [{ label: "Off", on: !cur()?.sleepAt, fn: () => setSleep(0) }, ...[15, 30, 45, 60, 90].map(m => ({ label: m + " minutes", fn: () => setSleep(m) }))])); box.append(sleepBtn);
    const sk = tool("fwd", "Skip " + skipBy() + "s", b => { const next = { 10: 30, 30: 60, 60: 10 }[skipBy()] || 30; store.set("rm_skip_" + tv, String(next)); haptic(); drawTransport(); drawTools(); }); box.append(sk); drawSleepLabel(cur()?.sleepAt);
  }
  function drawSleepLabel(at) { if (!sleepBtn) return; const s = sleepBtn.lastChild; const left = at ? Math.max(0, Math.round((at * 1000 - Date.now()) / 60000)) : 0; s.textContent = at ? `Stops in ${left} min` : "Sleep timer"; sleepBtn.classList.toggle("on", Boolean(at)); }
  async function setTrack(kind, index, label) { const r = await api("/api/tv/api/track", { method: "POST", body: { tv, kind, index } }); say(r.ok ? (kind === "subtitle" ? (index < 0 ? "Subtitles off." : "Subtitles: " + label) : "Audio: " + label) : errorText(r, "Couldn't change that."), r.ok ? "" : "error"); setTimeout(() => refresh(tv), 900); }
  async function setSleep(minutes) { const r = await api("/api/tv/api/sleep", { method: "POST", body: { tv, minutes } }); say(r.ok ? (r.data.reply || (minutes ? `Stopping in ${minutes} minutes.` : "Sleep timer off.")) : errorText(r, "Couldn't set that."), r.ok ? "" : "error"); refresh(tv); }

  // ---------- say a command, saved shortcuts ----------
  function sendSay() { const q = $("rmSay").value.trim(); if (!q) return; last = q; cmd(q); $("rmSay").value = ""; $("rmSay").blur(); $("rmHint").textContent = ""; }
  let last = "";
  $("rmSayForm").addEventListener("submit", e => { e.preventDefault(); sendSay(); });
  $("rmMic").append(svg("mic"));
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition; let rec = null, dictTimer = null, dictating = false;
  $("rmMic").onclick = () => {
    if (rec) { rec.stop(); return; }
    if (Speech && window.isSecureContext) {
      rec = new Speech(); rec.lang = "en-GB"; rec.interimResults = true; $("rmMic").classList.add("on"); $("rmSay").value = ""; $("rmHint").textContent = "Listening…";
      rec.onresult = e => { $("rmSay").value = Array.from(e.results).map(r => r[0].transcript).join(" "); };
      rec.onerror = e => { $("rmHint").textContent = e.error === "not-allowed" ? "Microphone access is blocked for this page." : ""; };
      rec.onend = () => { rec = null; $("rmMic").classList.remove("on"); if ($("rmSay").value.trim()) sendSay(); else $("rmHint").textContent = ""; }; rec.start(); return;
    }
    dictating = true; $("rmMic").classList.add("on"); $("rmSay").value = ""; $("rmHint").textContent = "Tap the mic on your keyboard and say the command. It sends when you stop."; $("rmSay").focus();
  };
  $("rmSay").addEventListener("input", () => { if (!dictating) return; clearTimeout(dictTimer); dictTimer = setTimeout(() => { if ($("rmSay").value.trim()) { dictating = false; $("rmMic").classList.remove("on"); sendSay(); } }, 1600); });
  function drawShort() {
    const box = $("rmShort"), list = JSONS("rm_short", []); box.replaceChildren();
    for (const [i, s] of list.entries()) {
      const w = el("span", "chip"), b = el("button", null, s.label); b.type = "button"; b.onclick = () => { haptic(); cmd(s.text, s.tv); };
      const x = el("button", "x"); x.type = "button"; x.setAttribute("aria-label", "Remove " + s.label); x.append(svg("x")); x.onclick = () => { const l = JSONS("rm_short", []); l.splice(i, 1); store.set("rm_short", JSON.stringify(l)); drawShort(); };
      w.append(b, x); box.append(w);
    }
    for (const t of list.length ? [] : [["What's on?", "what's playing"], ["Start again", "restart"], ["Pause", "pause"]]) { const b = el("button", "chip ghost", t[0]); b.type = "button"; b.onclick = () => cmd(t[1]); box.append(b); }
    const add = el("button", "chip add"); add.type = "button"; add.append(svg("plus"), document.createTextNode("Save shortcut")); add.onclick = () => {
      const text = ($("rmSay").value || last).trim(); if (!text) { $("rmHint").textContent = "Type a command first, then tap Save shortcut."; $("rmSay").focus(); return; }
      const l = JSONS("rm_short", []); if (l.length >= 12) { say("That's plenty of shortcuts. Remove one first."); return; }
      l.push({ label: `${text.length > 28 ? text.slice(0, 27) + "…" : text} · ${SHORT[tv]}`, text, tv }); store.set("rm_short", JSON.stringify(l)); $("rmHint").textContent = ""; drawShort(); say("Saved.");
    }; box.append(add);
  }

  // ---------- play something ----------
  function drawTarget() {
    const box = $("rmTgt"); box.replaceChildren();
    for (const [k, n] of [["tv", SHORT[tv] + " TV"], ["mc", "Minecraft screen"]]) { const b = el("button", target === k ? "on" : "", n); b.type = "button"; b.onclick = () => { target = k; drawTarget(); }; box.append(b); }
  }
  const card = (title, sub, img, progress, fn) => {
    const b = el("button", "rm-poster"); b.type = "button"; const a = el("div", "art");
    if (img) a.style.backgroundImage = `url("${img.replace(/["\\\n]/g, "")}")`; else a.append(el("span", null, title));
    if (progress > 0) { const p = el("div", "pr"), i = el("i"); i.style.width = Math.min(100, progress) + "%"; p.append(i); a.append(p); }
    b.append(a, el("div", "t", title), el("div", "s", sub || "")); b.onclick = fn; return b;
  };
  async function loadRails() {
    const [c, n, r] = await Promise.all([api("/api/tv/api/library?kind=continue"), api("/api/tv/api/library?kind=nextup"), api("/api/media/recent")]);
    const box = $("rmRails"); box.replaceChildren(); const seen = new Set();
    const epRef = x => { const m = /S(\d+) · E(\d+)/.exec(x.sub || ""); return x.name + (m ? ` season ${m[1]} episode ${m[2]}` : ""); };
    const section = (name, cards) => { if (!cards.length) return; const h = el("h4", null, name), row = el("div", "rail"); cards.forEach(x => row.append(x)); box.append(h, row); };
    const mk = list => (list || []).filter(x => x.name && !seen.has(x.name + x.sub) && seen.add(x.name + x.sub)).slice(0, 14).map(x => card(x.name, x.sub, x.poster ? `/api/tv/img/${encodeURIComponent(x.poster)}?type=Primary&h=420` : "", x.progress, () => playText(epRef(x))));
    section("Continue watching", mk(c.ok ? c.data.items || c.data : []));
    section("Next up", mk(n.ok ? n.data.items || n.data : []));
    const s2 = new Set(); section("Just landed", (r.ok ? r.data.items || [] : []).filter(i => !s2.has(i.title) && s2.add(i.title)).slice(0, 14).map(i => card(i.title, i.episodeLabel || (i.mediaType === "movie" ? "Film" : ""), i.posterUrl, 0, () => playText(i.title))));
    if (!box.children.length) box.append(el("p", "hint", "Nothing to show yet. Say what to play above."));
  }

  // ---------- the live link: one WebSocket while the remote is open (2026-12-19), plain requests if it can't open ----------
  // Over the socket every press goes at once (the bridge keeps them in order and merges a burst). Without it, a press goes at once
  // too, and any that pile up while one is on its way go together in the next request, in order, instead of one by one.
  const Link = { ws: null, open: false, id: 0, wait: new Map(), retry: 1000, pinger: null, buf: [], busy: false, last: null };
  function linkState(text, tone) { const b = $("rmLink"); b.className = "dv-link " + (tone || ""); b.lastChild.textContent = text; }
  function connect() {
    if (Link.ws && Link.ws.readyState <= 1) return;
    let ws; try { ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/api/tv/ws"); } catch { linkState("Standard connection", "std"); return; }
    Link.ws = ws;
    ws.onopen = () => { Link.open = true; Link.retry = 1000; linkState(Link.last ? `Live · ${Link.last} ms` : "Live", "live"); clearInterval(Link.pinger); Link.pinger = setInterval(() => { if (!document.hidden) ping(); }, 40000); ping(); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } const w = Link.wait.get(m.id); if (!w) return; Link.wait.delete(m.id); clearTimeout(w.t); w.done(m); };
    ws.onclose = () => { Link.open = false; clearInterval(Link.pinger); for (const [, w] of Link.wait) { clearTimeout(w.t); w.done({ late: true }); } Link.wait.clear(); if (Link.ws === ws) Link.ws = null;
      linkState("Standard connection", "std"); if (!document.hidden) setTimeout(connect, Link.retry); Link.retry = Math.min(15000, Link.retry * 2); };
  }
  function viaSocket(msg, timeout = 5000) {   // resolves the reply, or {late: true}: it may still have reached the TV, so it's never sent again
    return new Promise(done => { const id = ++Link.id; Link.wait.set(id, { done, t: setTimeout(() => { Link.wait.delete(id); done({ late: true }); }, timeout) }); Link.ws.send(JSON.stringify({ id, ...msg })); });
  }
  async function ping() { if (!Link.open) return; const t = performance.now(), r = await viaSocket({ ping: true }, 5000); if (r?.pong) { Link.last = Math.round(performance.now() - t); linkState(`Live · ${Link.last} ms`, "live"); } else if (r?.late) { try { Link.ws?.close(); } catch {} } }
  function sent(ms, ok, reply) {
    if (!ok) { linkState(reply || "The TV didn't answer", "bad"); $("rmDevice")?.classList.add("err"); setTimeout(() => $("rmDevice")?.classList.remove("err"), 700); say(reply || "The TV didn't answer.", "error"); return; }
    Link.last = ms; linkState(`${Link.open ? "Live" : "Sent"} · ${ms} ms`, Link.open ? "live" : "std");
  }
  function press(key, droppable = false) {
    haptic(8); pulse();
    // Power can take a few seconds while a TV wakes: say so, wait for it, and never send it twice (a second press would switch it back)
    if (key === "power") linkState("Switching " + SHORT[tv] + " TV…", "std");
    if (Link.open) {
      const t = performance.now();
      viaSocket({ tv, keys: [key] }, key === "power" ? 20000 : 5000).then(m => {
        if (m.late) { linkState(key === "power" ? "Still switching… it can take a few seconds" : "No answer from the TV yet", "std"); return; }
        sent(Math.round(performance.now() - t), m.ok && (!m.reply || m.reply === "ok"), m.reply !== "ok" ? m.reply : "");
      });
      return;
    }
    if (droppable && Link.buf.length > 6) return;
    Link.buf.push(key); flushHttp();
  }
  async function flushHttp() {
    if (Link.busy || !Link.buf.length) return;
    Link.busy = true; const keys = Link.buf.splice(0, 20);
    await httpKeys(keys); Link.busy = false; flushHttp();
  }
  async function httpKeys(keys) {
    const t = performance.now(), r = await api("/api/tv/api/key", { method: "POST", body: { tv, keys } });
    const ok = r.ok && (!r.data.reply || r.data.reply === "ok"); sent(Math.round(performance.now() - t), ok, ok ? "" : errorText(r, "The TV didn't answer."));
    if (!Link.open) connect();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) connect(); });
  const pulse = () => { const d = $("rmLink"); d.classList.remove("tick"); void d.offsetWidth; d.classList.add("tick"); };

  // ---------- the device: clickpad or touchpad, keys, volume rocker, power, extras ----------
  const REPEAT = new Set(["up", "down", "left", "right", "voldown", "volup"]);
  function holdable(b, k, onTap) {   // press at once; arrows and volume repeat while held
    let timer = null; const stop = () => { clearTimeout(timer); clearInterval(timer); timer = null; b.classList.remove("hit"); };
    const go = onTap || (() => press(k));
    b.addEventListener("pointerdown", e => { e.preventDefault(); b.classList.add("hit"); go(); if (REPEAT.has(k)) timer = setTimeout(() => { timer = setInterval(go, 160); }, 400); });
    ["pointerup", "pointerleave", "pointercancel"].forEach(ev => b.addEventListener(ev, stop)); b.addEventListener("contextmenu", e => e.preventDefault()); return b;
  }
  function key(box, k, icon, label, cls = "") {
    const b = el("button", "pk " + cls); b.type = "button"; b.dataset.key = k; b.setAttribute("aria-label", label); if (icon) b.append(svg(icon)); if (cls.includes("txt")) b.append(el("span", null, label)); box.append(b);
    return holdable(b, k);
  }
  // the clickpad: the ring's edge moves (the side you press glows), the middle is OK; hold an edge to keep moving
  function buildClickpad() {
    const pad = $("rmDpad"), ring = pad.querySelector(".ring"), glow = pad.querySelector(".glow"), ctr = pad.querySelector(".ctr");
    let timer = null;
    const zone = e => { const r = pad.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2; if (Math.hypot(x, y) < r.width * 0.21) return ["ok", 0];
      const a = Math.atan2(y, x) * 180 / Math.PI; return [Math.abs(x) > Math.abs(y) ? (x > 0 ? "right" : "left") : (y > 0 ? "down" : "up"), { right: 90, down: 180, left: 270, up: 0 }[Math.abs(x) > Math.abs(y) ? (x > 0 ? "right" : "left") : (y > 0 ? "down" : "up")]]; };
    const stop = () => { clearTimeout(timer); clearInterval(timer); timer = null; pad.classList.remove("dir", "ok"); };
    pad.addEventListener("pointerdown", e => {
      e.preventDefault(); const [k, deg] = zone(e); pad.style.setProperty("--a", deg + "deg"); pad.classList.add(k === "ok" ? "ok" : "dir"); press(k);
      if (k !== "ok") timer = setTimeout(() => { timer = setInterval(() => press(k), 160); }, 400);
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach(ev => pad.addEventListener(ev, stop)); pad.addEventListener("contextmenu", e => e.preventDefault());
    ctr.append(el("span", null, "OK"));
  }
  function buildKeys() {
    const k = $("rmKeys"); k.replaceChildren();
    const left = el("div", "col"), mid = el("div", "col"), rock = el("div", "rocker");
    key(left, "back", "ret", "Back"); key(left, "playpause", "pp", "Play or pause");
    key(mid, "home", "tv", "Home"); key(mid, "mute", "mute", "Mute");
    // on a TV with an exact level (the living room's Samsung, through SmartThings), holding the rocker moves the number here and sends one
    // setting when it stops: each press would be its own SmartThings call, and too many got the account blocked (2026-12-19)
    const vol = d => () => { const exact = !$("rmVol").hidden && $("rmVolN").textContent !== "–"; if (!exact) return press(d > 0 ? "volup" : "voldown");
      haptic(6); pulse(); volBusy = true; const r = $("rmVolR"), v = Math.max(0, Math.min(100, Number(r.value) + d)); r.value = v; $("rmVolN").textContent = v; clearTimeout(volTimer); volTimer = setTimeout(sendVolume, 450); };
    const up = el("button", "pk"); up.type = "button"; up.dataset.key = "volup"; up.setAttribute("aria-label", "Volume up"); up.append(svg("plus")); rock.append(up); holdable(up, "volup", vol(1));
    rock.append(el("i"));
    const dn = el("button", "pk"); dn.type = "button"; dn.dataset.key = "voldown"; dn.setAttribute("aria-label", "Volume down"); dn.append(svg("minus")); rock.append(dn); holdable(dn, "voldown", vol(-1));
    k.append(left, mid, rock);
    // the power button: a tap switches the TV on or off (a TV that's off still turns on: the Apple TV wakes, the Samsung through SmartThings); hold for a sleep timer
    const pw = $("rmPower"); pw.append(svg("power")); let held = null, long = false;
    pw.addEventListener("pointerdown", e => { e.preventDefault(); long = false; pw.classList.add("hit"); held = setTimeout(() => { long = true; haptic(14); sleepMenu(pw); }, 550); });
    let powerAt = 0;
    pw.addEventListener("pointerup", () => { clearTimeout(held); pw.classList.remove("hit"); if (long) return; if (Date.now() - powerAt < 6000) { say("Already switching it. Give it a few seconds."); return; } powerAt = Date.now(); press("power"); });
    ["pointerleave", "pointercancel"].forEach(ev => pw.addEventListener(ev, () => { clearTimeout(held); pw.classList.remove("hit"); }));
    pw.addEventListener("contextmenu", e => e.preventDefault());
    // extras
    const x = $("rmExtras"); x.replaceChildren();
    const extra = (icon, label, fn) => { const b = el("button", "rm-tool"); b.type = "button"; b.append(svg(icon), el("span", null, label)); b.onclick = () => fn(b); x.append(b); return b; };
    extra("kbd", "Keyboard", () => { const f = $("rmType"); f.hidden = !f.hidden; if (!f.hidden) $("rmTypeText").focus(); });
    extra("apps", "Apps", openApps);
    holdable(extra("menu", "Menu", () => {}), "menu");
    extra("moon", "Sleep", b => sleepMenu(b));
  }
  function sleepMenu(anchor) { menu(anchor, "Turn off playback in", [{ label: "Off", on: !cur()?.sleepAt, fn: () => setSleep(0) }, ...[15, 30, 45, 60, 90].map(m => ({ label: m + " minutes", fn: () => setSleep(m) }))]); }
  // ---------- Apps: a grid of the TV's apps with their real icons (tvbot's appicons.py), the ones used most first (2026-12-19) ----------
  const appCache = {};
  const appsOf = d => (d.items || (d.apps || []).map(n => ({ name: n, id: "" })));
  async function prefetchApps(key) {   // so the grid opens at once (an Apple TV takes a few seconds to list its apps the first time)
    if (appCache[key]) return; const r = await api("/api/tv/api/apps?tv=" + encodeURIComponent(key)); if (r.ok && !appCache[key]) appCache[key] = appsOf(r.data);
  }
  const FAV = /^(jellyfin|swiftfin|youtube|netflix|bbc iplayer|itvx|disney\+|prime video|f1 tv|spotify|tv|channel 4|twitch|plex)$/i;
  const useOf = key => JSONS("rm_appuse_" + key, {});
  function appTile(key, app, onPick) {
    const b = el("button", "app"); b.type = "button"; b.setAttribute("aria-label", "Open " + app.name);
    const art = el("span", "ic"), letter = () => { art.replaceChildren(el("b", null, (app.name.match(/[A-Za-z0-9]/) || ["?"])[0].toUpperCase())); art.style.setProperty("--hue", hashHue(app.name)); art.classList.add("tile"); };
    if (app.id) { const im = new Image(); im.alt = ""; im.decoding = "async"; im.loading = "lazy"; im.onerror = letter; im.onload = () => art.classList.toggle("wide", im.naturalWidth > im.naturalHeight * 1.2); im.src = `/api/tv/api/appicon?tv=${encodeURIComponent(key)}&id=${encodeURIComponent(app.id)}`; art.append(im); } else letter();
    b.append(art, el("span", "nm", app.name)); b.onclick = () => { haptic(8); onPick(app); }; return b;
  }
  async function openApps(anchor) {
    const key = tv;
    closeMenu(); menuEl = el("div", "rm-menu rm-apps"); menuEl.setAttribute("role", "dialog"); menuEl.setAttribute("aria-label", "Apps on " + SHORT[key]);
    menuEl.append(el("h4", null, "Open on " + SHORT[key] + " TV")); const grid = el("div", "grid"); menuEl.append(grid);
    document.body.append(menuEl); placeMenu(anchor); addEventListener("pointerdown", away, true); addEventListener("keydown", keys, true);
    if (!appCache[key]) { grid.append(el("p", "hint", "Getting the apps…")); await prefetchApps(key); if (!appCache[key]) { closeMenu(); say("Couldn't see that TV's apps.", "error"); return; } }
    if (key !== tv || !menuEl) return;
    const use = useOf(key), score = a => (use[a.name] || 0) * 10 + (FAV.test(a.name) ? 1 : 0);
    const list = appCache[key].slice().sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
    grid.replaceChildren(...list.map(a => appTile(key, a, async app => {
      closeMenu(); const u = useOf(key); u[app.name] = (u[app.name] || 0) + 1; store.set("rm_appuse_" + key, JSON.stringify(u));
      linkState("Opening " + app.name + "…", "std");
      const r = await api("/api/tv/api/openapp", { method: "POST", body: { tv: key, app: app.name } });
      say(r.ok ? (r.data.reply || "Opening " + app.name + ".") : errorText(r, "Couldn't open that."), r.ok ? "" : "error"); linkState(r.ok ? "Opened " + app.name : "Couldn't open it", r.ok ? (Link.open ? "live" : "std") : "bad");
    })));
    placeMenu(anchor); grid.querySelector("button")?.focus({ preventScroll: true });
  }
  function placeMenu(anchor) {
    const r = anchor.getBoundingClientRect(), w = menuEl.offsetWidth, h = menuEl.offsetHeight;
    menuEl.style.left = Math.max(10, Math.min(innerWidth - w - 10, r.left + r.width / 2 - w / 2)) + "px"; menuEl.style.top = Math.max(10, r.top - h - 10 < 10 ? r.bottom + 10 : r.top - h - 10) + "px";
  }
  function setMode(mode) {
    store.set("jr_padmode", mode); document.querySelectorAll("#rmMode button").forEach(b => b.classList.toggle("on", b.dataset.mode === mode));
    $("rmTouch").hidden = mode !== "swipe"; $("rmDpad").hidden = mode === "swipe";
  }
  function buildPad() {
    buildClickpad(); buildKeys();
    const [c, t] = document.querySelectorAll("#rmMode button"); c.append(svg("pad")); t.append(svg("hand"));
    document.querySelectorAll("#rmMode button").forEach(b => b.onclick = () => { haptic(6); setMode(b.dataset.mode); });
  }
  // the touchpad: swipe to move (a long drag keeps moving, a step every 55 px), a quick flick moves once, a tap is OK
  const STEP = 55; let touch = null; const dir = (dx, dy) => Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
  const T = $("rmTouch"), moveDot = e => { const r = T.getBoundingClientRect(); $("rmDot").style.left = (e.clientX - r.left) + "px"; $("rmDot").style.top = (e.clientY - r.top) + "px"; };
  T.addEventListener("pointerdown", e => { e.preventDefault(); T.setPointerCapture(e.pointerId); touch = { x: e.clientX, y: e.clientY, ax: e.clientX, ay: e.clientY, t: Date.now(), steps: 0 }; T.classList.add("active"); moveDot(e); });
  T.addEventListener("pointermove", e => { if (!touch) return; moveDot(e); const dx = e.clientX - touch.ax, dy = e.clientY - touch.ay; if (Math.max(Math.abs(dx), Math.abs(dy)) < STEP) return; const d = dir(dx, dy); press(d, true); T.dataset.d = d; touch.steps++; touch.ax = e.clientX; touch.ay = e.clientY; });
  T.addEventListener("pointerup", e => { if (!touch) return; const dx = e.clientX - touch.x, dy = e.clientY - touch.y, dist = Math.hypot(dx, dy), quick = Date.now() - touch.t < 300; if (!touch.steps && dist < 10 && quick) { T.dataset.d = "ok"; press("ok"); } else if (!touch.steps && dist >= 25 && quick) { const d = dir(dx, dy); T.dataset.d = d; press(d); } touch = null; T.classList.remove("active"); });
  T.addEventListener("pointercancel", () => { touch = null; T.classList.remove("active"); });
  $("rmType").addEventListener("submit", async e => { e.preventDefault(); const text = $("rmTypeText").value; if (!text.trim()) return; $("rmTypeText").blur(); const r = await api("/api/tv/api/type", { method: "POST", body: { tv, text } }); say(r.ok ? r.data.reply : errorText(r, "Couldn't type that."), r.ok ? "" : "error"); if (r.ok) $("rmTypeText").value = ""; });
  const KEYMAP = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "ok", Escape: "back", h: "home", m: "menu", " ": "playpause", "+": "volup", "=": "volup", "-": "voldown" };
  document.addEventListener("keydown", e => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "") || document.activeElement?.id === "rmSeek" || e.metaKey || e.ctrlKey || e.altKey || menuEl) return;
    const k = KEYMAP[e.key]; if (!k) return; e.preventDefault(); press(k);
  });

  // ---------- volume slider (only a TV that can report and set an exact level; the others keep the buttons) ----------
  let volTimer = null, volBusy = false;
  async function loadVolume() {
    const key = tv, r = await api("/api/tv/api/volume?tv=" + encodeURIComponent(key)); if (key !== tv || volBusy) return;
    const box = $("rmVol"), v = r.ok ? r.data : null; box.hidden = !(v?.settable); if (!v?.settable) return;
    if (v.level != null) { $("rmVolR").value = v.level; $("rmVolN").textContent = v.level; } else $("rmVolN").textContent = "–";
  }
  $("rmVolR").addEventListener("input", () => { volBusy = true; $("rmVolN").textContent = $("rmVolR").value; clearTimeout(volTimer); volTimer = setTimeout(sendVolume, 350); });
  $("rmVolR").addEventListener("change", () => { clearTimeout(volTimer); sendVolume(); });
  async function sendVolume() {
    const level = Number($("rmVolR").value); haptic(6);
    const r = await api("/api/tv/api/volume", { method: "POST", body: { tv, level } }); volBusy = false;
    if (!r.ok) { say(errorText(r, "Couldn't set the volume."), "error"); loadVolume(); }
  }

  // ---------- start ----------
  buildPad(); drawTransport(); drawTarget(); drawShort(); setMode(store.get("jr_padmode", "buttons"));
  gate({ message: "Sign in to use the TV remote.", onReady() {
    drawTvs(); setTv(tv); refreshAll(); loadRails(); connect(); clearInterval(poll);
    poll = setInterval(() => { if (!document.hidden) refreshAll(); }, 4000);
  } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshAll(); });
})();
