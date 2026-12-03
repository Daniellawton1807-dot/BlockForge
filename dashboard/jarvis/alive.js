/* Alive (Daniel, 2026-12-03): the touches that make the page feel awake. Reads what jarvis.js and v3.js share (jarvis:event, jarvis:today,
   window.jarvisPage, window.jarvisReactor) and changes only how things look and sound; everything shown is text set with textContent.
   - the reactor's colour for what just happened (searching the web, done, failed), and a ripple when he taps
   - a trail of what Jarvis is doing under the status pill (Thinking → Checking the weather → Speaking)
   - his answer typing out in step with his voice, and the last answers to swipe back through
   - result windows flying out of the reactor; the poster of what's playing, blurred, behind it all
   - living Today tiles: rain or sun on the weather, the drive filling, a countdown to the next F1 session
   - soft interface sounds (Settings; never 11pm to 8am) */
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const page = () => window.jarvisPage, reactor = () => window.jarvisReactor;
  const mode = () => document.body.dataset.mode || "idle";
  const reduced = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- sounds: two soft sine tones on the page's one sound channel ---------- */
  function soundsOn() {
    try { if (localStorage.getItem("jarvis.sounds") === "off") return false; } catch { /* default on */ }
    const h = new Date().getHours();
    return h >= 8 && h < 23;
  }
  function tone(notes, gain = 0.05) {
    if (!soundsOn()) return;
    const c = page() && page().sound();
    if (!c || c.state !== "running") return;
    notes.forEach(([freq, at, len]) => {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + 0.02 + at;
      o.type = "sine"; o.frequency.value = freq; o.connect(g); g.connect(c.destination);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0005, t + len); o.start(t); o.stop(t + len + 0.02);
    });
  }
  const listenTone = () => tone([[523, 0, 0.14], [784, 0.07, 0.18]], 0.045);  // up: go ahead
  const doneTone = () => tone([[988, 0, 0.22]], 0.03);                          // a light "here you go"
  const failTone = () => tone([[392, 0, 0.16], [330, 0.09, 0.22]], 0.04);       // down: that didn't work

  /* ---------- the trail of what he's doing ---------- */
  const controls = document.querySelector(".core-controls");  // the status pill and model button's row: the trail goes under it
  const trail = el("div", "trail"); trail.setAttribute("aria-hidden", "true");
  if (controls) controls.after(trail);
  let trailTimer = null;
  const WORDS = { weather: "the weather", jellyfin: "Jellyfin", calendar: "your calendar", web: "the web", news: "the news", f1: "F1", minecraft: "Minecraft",
                  downloads: "downloads", server: "the server", hue: "the lights", tv: "the TV", tfl: "the trains", travel: "the journey", prices: "prices",
                  library: "your library", cinema: "cinema times", flights: "flights", notion: "Notion", usage: "your credits", watch: "your library" };
  function pretty(tool, tier) {
    const first = String(tool || "").split("_")[0];
    const what = WORDS[first] || first.replace(/^./, c => c.toUpperCase());
    return (tier >= 2 ? "Using " : "Checking ") + what;
  }
  function step(text) {
    if (!text) return;
    clearTimeout(trailTimer);
    trail.classList.add("on");
    const chips = trail.querySelectorAll(".chip");
    if (chips.length && chips[chips.length - 1].textContent === text) return;
    chips.forEach(c => c.classList.add("past"));
    if (chips.length) trail.append(el("span", "arrow", "→"));
    trail.append(el("span", "chip", text.length > 38 ? text.slice(0, 37) + "…" : text));
    while (trail.querySelectorAll(".chip").length > 3) { trail.firstChild.remove(); if (trail.firstChild && trail.firstChild.classList.contains("arrow")) trail.firstChild.remove(); }
  }
  function endTrail() { clearTimeout(trailTimer); trailTimer = setTimeout(() => { trail.classList.remove("on"); setTimeout(() => { if (!trail.classList.contains("on")) trail.replaceChildren(); }, 400); }, 2200); }

  /* ---------- the answer, typing out with his voice; the last ten to swipe through ---------- */
  const card = $("exchange"), past = [];
  let shown = -1, typer = 0;
  function typeOut(text) {
    cancelAnimationFrame(typer);
    const a = $("exA");
    if (reduced || !text) { a.textContent = text; return; }
    let at = 0, last = performance.now();
    const go = now => {
      const cps = mode() === "speaking" ? 16 : mode() === "thinking" ? 30 : 70;  // his pace while he's talking; quicker if he isn't
      at = Math.min(text.length, at + (now - last) / 1000 * cps); last = now;
      const cut = text.lastIndexOf(" ", Math.floor(at)) + 1 || Math.floor(at);
      a.textContent = at >= text.length ? text : text.slice(0, Math.max(cut, Math.floor(at)));
      if (at < text.length) typer = requestAnimationFrame(go);
    };
    typer = requestAnimationFrame(go);
  }
  function showPast(i, dir) {
    const p = past[i];
    if (!p) return;
    shown = i;
    cancelAnimationFrame(typer);
    $("exAsked").textContent = "YOU ASKED · " + p.at + (i < past.length - 1 ? "  ·  " + (past.length - 1 - i) + " back" : "");
    $("exQ").textContent = "“" + p.q + "”"; $("exA").textContent = p.a || "…";
    card.classList.remove("slide-l", "slide-r"); void card.offsetWidth; card.classList.add(dir < 0 ? "slide-r" : "slide-l");
    dots();
  }
  const dotBox = el("div", "ex-dots"); dotBox.setAttribute("aria-hidden", "true");
  if (card) card.append(dotBox);
  function dots() {
    dotBox.replaceChildren(...past.map((_, i) => el("i", i === shown ? "on" : "")));
    dotBox.hidden = past.length < 2;
  }
  function asked(q) {
    const last = past[past.length - 1];
    if (!q || (last && last.q === q && !last.a && Date.now() - last.when < 15000)) return;  // the same question, typed here and echoed back
    past.push({ when: Date.now(), q, a: "", at: new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) });
    if (past.length > 10) past.shift();
    shown = past.length - 1; dots();
    if (card) { card.classList.remove("fly-card"); void card.offsetWidth; card.classList.add("fly-card"); }
  }
  function answered() {
    setTimeout(() => {  // after v3.js has written it (it trims "that's on screen" and so on)
      const text = $("exA").textContent;
      if (!text || text === "…") return;
      if (past.length) past[past.length - 1].a = text;
      if (shown === past.length - 1) typeOut(text);
    }, 0);
  }
  // swipe the card left for older answers, right for newer
  if (card) {
    let start = null;
    card.addEventListener("pointerdown", e => { start = { x: e.clientX, y: e.clientY }; });
    card.addEventListener("pointerup", e => {
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y; start = null;
      if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx)) return;
      if (dx < 0 && shown > 0) showPast(shown - 1, -1);
      else if (dx > 0 && shown < past.length - 1) showPast(shown + 1, 1);
    });
    card.style.touchAction = "pan-y";
  }

  /* ---------- results fly out of the reactor ---------- */
  const stage = $("stage");
  let stageWas = false;
  if (stage) new MutationObserver(() => {
    const open = !stage.hidden && stage.classList.contains("result-window");
    if (open && !stageWas && !reduced) {
      const r = document.querySelector(".reactor"), rr = r && r.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      if (rr && rr.width && sr.width) {
        stage.style.setProperty("--fx", (rr.left + rr.width / 2 - (sr.left + sr.width / 2)).toFixed(0) + "px");
        stage.style.setProperty("--fy", (rr.top + rr.height / 2 - (sr.top + sr.height / 2)).toFixed(0) + "px");
        stage.classList.remove("fly"); void stage.offsetWidth; stage.classList.add("fly");  // left on: taking it off would replay the window's own pop
      }
    }
    stageWas = open;
  }).observe(stage, { attributes: true, attributeFilter: ["class", "hidden"] });

  /* ---------- the poster of what's playing, blurred, behind everything ---------- */
  const bg = el("div", "poster-bg"); bg.setAttribute("aria-hidden", "true");
  document.body.prepend(bg);
  let posterId = "", posterUrl = "";
  async function poster() {
    const s = page() && page().status(), tvs = (s && s.tvs) || [];
    const playing = tvs.map(t => t.playing).find(p => p && !p.paused) || tvs.map(t => t.playing).find(Boolean);
    const id = playing ? "B" + (playing.backdrop || playing.id) : "";
    if (id === posterId) return;
    posterId = id;
    if (!id) { bg.classList.remove("on"); return; }
    const url = await page().image(id);
    if (posterId !== id || !url) return;
    const img = el("i"); img.style.backgroundImage = `url("${url}")`;
    bg.replaceChildren(img); bg.classList.add("on");
    if (posterUrl) setTimeout(((u) => () => URL.revokeObjectURL(u))(posterUrl), 2000);
    posterUrl = url;
  }
  setInterval(() => { if (!document.hidden && page()) poster().catch(() => {}); }, 4000);

  /* ---------- living Today tiles ---------- */
  let f1At = null;
  function skyOf(w) {
    const sky = String((w && w.sky) || "").toLowerCase();
    return /thunder|storm/.test(sky) ? "storm" : /snow|sleet/.test(sky) ? "snow" : /rain|drizzle|shower/.test(sky) || (w && w.rain >= 60) ? "rain" : /clear|sun/.test(sky) ? "sun" : "cloud";
  }
  function countdown() {
    if (!f1At) return "";
    const ms = f1At - Date.now();
    if (ms <= 0) return "on now";
    const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4);
    return "in " + (d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m + " min");
  }
  function tickTiles() {
    const c = countdown();
    document.querySelectorAll(".f1-count").forEach(n => { n.textContent = c; });
  }
  setInterval(tickTiles, 30000);
  window.addEventListener("jarvis:today", e => {
    const d = e.detail || {};
    const sky = d.weather ? skyOf(d.weather) : "";
    const next = d.f1 && d.f1.next;
    f1At = next && next.at ? new Date(next.at).getTime() : null;  // his local time, as the server writes it
    setTimeout(() => {  // after v3.js and jarvis.js have drawn the tiles
      document.querySelectorAll(".mt-weather, #cardWeather").forEach(t => { t.dataset.sky = sky; });
      const drive = document.querySelector(".mt-drive");
      if (drive && d.drive && d.drive.percent != null && !drive.querySelector(".mt-fill")) {
        const f = el("i", "mt-fill"); f.style.setProperty("--p", Math.max(3, Math.min(100, d.drive.percent)) + "%"); drive.append(f);
      }
      const f1 = document.querySelector(".mt-f1");
      if (f1 && f1At && !f1.querySelector(".f1-count")) f1.append(el("em", "f1-count", countdown()));
      const card1 = $("cardF1");
      if (card1 && f1At && !card1.querySelector(".f1-count")) card1.append(el("small", "f1-count", countdown()));
      tickTiles();
    }, 0);
  });

  /* ---------- the events ---------- */
  let failed = false;
  window.addEventListener("jarvis:event", e => {
    const ev = e.detail || {}, r = reactor();
    if (ev.type === "you") { trail.replaceChildren(); step("Thinking"); failed = false; asked(ev.text || ""); }
    if (ev.type === "action") step(pretty(ev.tool, ev.tier));
    if (ev.type === "step") step(ev.text);
    if (ev.type === "web") {
      if (ev.stage && ev.stage !== "done") { r && r.tint("web"); step(ev.status && ev.status.length < 34 ? ev.status : "Searching the web"); }
      else r && r.tint(null);
    }
    if (ev.type === "result" && !ev.needs_confirmation) {
      if (!ev.ok) { failed = true; r && r.tint("fail", 1800); }
      else if (ev.tier >= 2) r && r.tint("ok", 1600);
    }
    if (ev.type === "reply") {
      if (r) r.tint(failed ? "fail" : null, failed ? 1200 : 0);
      if (ev.text) answered();
      (failed ? failTone : doneTone)();
    }
    if (ev.type === "mode" && ev.mode === "idle") endTrail();
  });
  window.addEventListener("jarvis:asked", e => asked(e.detail && e.detail.text));
  window.addEventListener("jarvis:answered", answered);
  // speaking joins the trail; listening gets its tone and the reactor's ripple
  let was = mode();
  new MutationObserver(() => {
    const m = mode();
    if (m === was) return;
    if (m === "listening") { listenTone(); reactor() && reactor().ripple(); }
    if (m === "speaking" && trail.classList.contains("on")) step("Speaking");
    was = m;
  }).observe(document.body, { attributes: true, attributeFilter: ["data-mode"] });

  /* ---------- taps: a ripple from the reactor and a glow along the bar ---------- */
  const form = $("commandForm");
  const glow = () => { if (!form) return; form.classList.remove("glow"); void form.offsetWidth; form.classList.add("glow"); };
  $("mic") && $("mic").addEventListener("pointerdown", () => { reactor() && reactor().ripple(); glow(); });
  form && form.addEventListener("submit", () => { reactor() && reactor().ripple(); glow(); });
  // tabs slide in rather than cut
  let tabWas = document.body.dataset.tab;
  new MutationObserver(() => {
    const t = document.body.dataset.tab;
    if (t === tabWas) return;
    document.body.classList.remove("tab-in"); void document.body.offsetWidth; document.body.classList.add("tab-in");
    setTimeout(() => document.body.classList.remove("tab-in"), 400);
    tabWas = t;
  }).observe(document.body, { attributes: true, attributeFilter: ["data-tab"] });
})();
