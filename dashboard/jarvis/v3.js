/* The new layouts (Daniel, 2026-12-02; designs on the "Jarvis phone layouts" canvas): tabs (Jarvis, Today, Brain, History, More), the
   "you asked" card, the phone's three Today tiles, the laptop's TV panel and quick actions, and the listening screen's buttons. Reads
   what jarvis.js shares (jarvis:event, jarvis:today, jarvis:asked, jarvis:answered, window.jarvisPage); everything shown is text. */
(() => {
  const $ = id => document.getElementById(id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const page = () => window.jarvisPage;
  document.body.classList.add("v3");

  /* tabs: Jarvis (home), Today, Brain; History opens its sheet (jarvis.js's [data-sheet] handler), More shows the controls */
  /* in the Brain, Jarvis shrinks to a corner (Daniel, 2026-12-02): the same reactor, moved, so it keeps reacting; tap it to go back */
  const reactor = document.querySelector(".core .reactor"), corner = el("button", "reactor-corner");
  corner.type = "button";
  corner.title = "Back to Jarvis";
  corner.setAttribute("aria-label", "Back to Jarvis");
  corner.hidden = true;
  document.body.append(corner);
  corner.addEventListener("click", () => setTab("home"));
  function placeReactor() {
    const inCorner = document.body.dataset.tab === "brain" && !document.body.dataset.scene;
    if (!reactor) return;
    if (inCorner && reactor.parentElement !== corner) corner.append(reactor);
    if (!inCorner && reactor.parentElement === corner) $("exchange").closest(".core").prepend(reactor);
    corner.hidden = !inCorner;
  }
  new MutationObserver(placeReactor).observe(document.body, { attributes: true, attributeFilter: ["data-scene"] });

  function setTab(tab) {
    document.body.dataset.tab = tab;
    placeReactor();
    document.body.classList.remove("more-open");
    document.querySelectorAll("#tabs [data-tab]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.tab === tab)));
    try { sessionStorage.setItem("jarvis.tab", tab); } catch { /* fine */ }
    window.dispatchEvent(new Event("resize"));  // the brain fits itself to what's now showing
  }
  document.querySelectorAll("#tabs [data-tab]").forEach(b => b.addEventListener("click", () => setTab(b.dataset.tab)));
  $("moreBtn").addEventListener("click", () => document.body.classList.toggle("more-open"));
  $("moreClose").addEventListener("click", () => document.body.classList.remove("more-open"));
  // a sheet or the lock takes over the screen; Listen and Voice are switches, so More stays open to show them flip
  document.querySelectorAll(".dock [data-sheet], #signOut").forEach(b => b.addEventListener("click", () => document.body.classList.remove("more-open")));
  let start = "home";
  try { start = sessionStorage.getItem("jarvis.tab") || "home"; } catch { /* fine */ }
  setTab(["home", "today", "brain"].includes(start) ? start : "home");

  /* "you asked" and his answer, under the reactor */
  const clock = () => new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  function asked(text) {
    if (!text) return;
    $("exAsked").textContent = "YOU ASKED · " + clock();
    $("exQ").textContent = "“" + text + "”";
    $("exA").textContent = "…";
    $("exchange").hidden = false;
  }
  function answered(text) {
    if (!text) return;
    $("exA").textContent = text.replace(/\s*(That's |It's )?(shown|on screen)[^.]*\.?$/i, "").trim() || text;
    $("exchange").hidden = false;
  }
  window.addEventListener("jarvis:asked", e => asked(e.detail.text));
  window.addEventListener("jarvis:answered", e => answered(e.detail && e.detail.text));
  window.addEventListener("jarvis:event", e => {
    const ev = e.detail;
    if (ev.type === "you" && ev.text !== $("exQ").textContent.slice(1, -1)) asked(ev.text);  // said by voice, or a tapped card
    if (ev.type === "reply" && ev.text) answered(ev.text);
    if (ev.type === "status" && ev.status) drawTvs(ev.status.tvs);
    if (ev.type === "hello" && ev.status) drawTvs(ev.status.tvs);
  });

  /* the phone's three Today tiles: the weather, the next thing coming, the drive */
  function tile(cls, big, small, ask) {
    const b = el("button", "mt " + cls);
    b.type = "button";
    b.append(el("b", "", big), el("span", "", small));
    b.addEventListener("click", () => setTab("today"));
    if (ask) b.title = ask;
    return b;
  }
  window.addEventListener("jarvis:today", e => {
    const d = e.detail || {}, tiles = [];
    if (d.weather) tiles.push(tile("mt-weather", d.weather.temp + "°", (d.weather.sky || "").replace(/^./, c => c.toUpperCase()) + " · rain " + d.weather.rain + "%"));
    const ev = d.calendar && d.calendar.events && d.calendar.events[0];
    if (ev) tiles.push(tile("mt-cal", ev.title, (ev.day || "") + " · " + (ev.time || "")));
    else if (d.f1 && d.f1.next) tiles.push(tile("mt-f1", "F1 · " + String(d.f1.next.day || "").split(" ")[0], d.f1.next.name + " " + d.f1.next.time));
    if (d.drive) tiles.push(tile("mt-drive", d.drive.free, "Drive free"));
    $("miniToday").replaceChildren(...tiles.slice(0, 3));
  });

  /* the laptop's TVs: what each is playing, with the controls the bar had */
  const ACTIONS = [["back", "−30"], ["pause", "Pause"], ["forward", "+30"], ["next", "Next"]];
  function drawTvs(tvs) {
    if (!Array.isArray(tvs)) return;
    const box = $("tvPanel");
    box.replaceChildren(el("h2", "side-label", "TVs"));
    for (const t of tvs) {
      const p = t.playing, row = el("div", "tv" + (p ? " playing" : ""));
      const top = el("div", "tv-top");
      top.append(el("b", "", t.label), el("span", "tv-state", p ? (p.paused ? "Paused" : "Playing") : t.online == null ? "Unknown" : t.online ? "Idle" : "Off"));
      row.append(top);
      if (p) {
        row.append(el("small", "", [p.title, p.subtitle].filter(Boolean).join(" · ")));
        const pos = p.runtime ? Math.min(100, Math.round(100 * (p.position || 0) / p.runtime)) : 0;
        const bar = el("i", "tv-bar"); bar.style.setProperty("--p", pos + "%"); row.append(bar);
        const ctl = el("div", "tv-ctl");
        for (const [action, label] of ACTIONS) {
          const b = el("button", action === "pause" ? "on" : "", action === "pause" && p.paused ? "Play" : label);
          b.type = "button";
          b.addEventListener("click", () => page() && page().api("control", { action: action === "pause" && p.paused ? "resume" : action, tv: t.key }));
          ctl.append(b);
        }
        row.append(ctl);
      }
      box.append(row);
    }
  }
  // the TVs also from the page's own status (it arrives before the live connection does)
  let tvShape = "";
  setInterval(() => {
    const s = page() && page().status();
    const shape = s && s.tvs ? JSON.stringify(s.tvs) : "";
    if (shape && shape !== tvShape) { tvShape = shape; drawTvs(s.tvs); }
  }, 2000);
  document.querySelectorAll("#quickActions [data-say]").forEach(b => b.addEventListener("click", () => page() && page().send(b.dataset.say)));

  /* the listening screen (phone): his words come up as he says them (jarvis.js writes them to #said); cancel or send at once */
  $("listenCancel").addEventListener("click", () => page() && page().cancelListening());
  $("listenSend").addEventListener("click", () => page() && page().sendListening());
})();
