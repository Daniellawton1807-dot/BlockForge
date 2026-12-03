/* The reactor (Daniel, 2026-12-02): layered rings, each turning its own way at its own speed all the time, like he's thinking. While he
   listens it swells with your voice (jarvis.js setLevel); while he speaks it follows his voice: the real audio level where the browser
   allows it, and elsewhere (iPhone, where routing his audio through the analyser can silence it) a cadence from the words being said.
   window.jarvisReactor = { mode(m), level(v), speaking(audio, text), quiet() }. Drawn once into .reactor; only transforms change. */
(() => {
  const host = document.querySelector(".reactor");
  if (!host) return;
  const NS = "http://www.w3.org/2000/svg", BLUE = "#1b76ad", CYAN = "#2e96cc", DIM = "rgba(27,118,173,0.38)", ORANGE = "#c0681a", INK = "#06121f";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 600 600");
  svg.setAttribute("class", "jr");
  svg.setAttribute("aria-hidden", "true");
  const make = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); (parent || svg).append(n); return n; };
  const pairs = (n, on, off) => Array.from({ length: n }, () => on + " " + off).join(" ");

  const defs = make("defs", {});
  const glow = make("filter", { id: "jrGlow", x: "-30%", y: "-30%", width: "160%", height: "160%" }, defs);
  const blur = make("feGaussianBlur", { stdDeviation: "2.5", result: "b" }, glow);
  const merge = make("feMerge", {}, glow);
  make("feMergeNode", { in: "b" }, merge); make("feMergeNode", { in: "SourceGraphic" }, merge);
  const halo = make("radialGradient", { id: "jrHalo" }, defs);
  make("stop", { offset: "0%", "stop-color": "rgba(16,56,96,0.55)" }, halo);
  make("stop", { offset: "70%", "stop-color": "rgba(7,8,10,0)" }, halo);
  make("circle", { cx: 300, cy: 300, r: 300, fill: "url(#jrHalo)" });

  const all = make("g", { filter: "url(#jrGlow)", fill: "none" });
  const circle = (g, r, attrs) => make("circle", { cx: 300, cy: 300, r, ...attrs }, g);
  // [radius, degrees a second (sign = direction), drawing]: outer arcs, dots, blocks, squares, ticks, meter, beads, dashes
  const rings = [
    [286, 4, g => { circle(g, 286, { stroke: DIM, "stroke-width": 1.5 }); circle(g, 286, { stroke: BLUE, "stroke-width": 9, pathLength: 360, "stroke-dasharray": "22 40 8 70 34 50 6 130" });
      circle(g, 286, { stroke: ORANGE, "stroke-width": 9, pathLength: 360, "stroke-dasharray": "10 350", "stroke-dashoffset": -200 }); }],
    [268, -3, g => circle(g, 268, { stroke: "rgba(58,174,230,0.55)", "stroke-width": 3, "stroke-linecap": "round", pathLength: 360, "stroke-dasharray": "0.1 4.9" })],
    [250, 9, g => { circle(g, 250, { stroke: DIM, "stroke-width": 1.5 }); circle(g, 250, { stroke: BLUE, "stroke-width": 12, pathLength: 360, "stroke-dasharray": "40 60 12 90 26 132" }); }],
    [228, -14, g => { circle(g, 228, { stroke: CYAN, "stroke-width": 12, pathLength: 360, "stroke-dasharray": pairs(9, 3.2, 3.8) + " 297" });
      circle(g, 228, { stroke: ORANGE, "stroke-width": 12, pathLength: 360, "stroke-dasharray": "3 357", "stroke-dashoffset": -150 }); }],
    [206, 6, g => { circle(g, 206, { stroke: "rgba(58,174,230,0.7)", "stroke-width": 12, pathLength: 720, "stroke-dasharray": "0.8 4.2" }); circle(g, 196, { stroke: DIM, "stroke-width": 1.2 }); }],
    [180, -11, g => circle(g, 180, { stroke: CYAN, "stroke-width": 26, pathLength: 360, "stroke-dasharray": pairs(14, 2.4, 2.2) + " 295.6" })],
    [160, 8, g => { circle(g, 160, { stroke: BLUE, "stroke-width": 12, "stroke-linecap": "round", pathLength: 360, "stroke-dasharray": pairs(18, 4, 3.5) + " 225" });
      circle(g, 160, { stroke: "#07111d", "stroke-width": 7, "stroke-linecap": "round", pathLength: 360, "stroke-dasharray": pairs(18, 4, 3.5) + " 225" }); }],
    [142, -24, g => circle(g, 142, { stroke: "rgba(58,174,230,0.6)", "stroke-width": 2, pathLength: 360, "stroke-dasharray": "14 6" })],
  ].map(([r, speed, draw]) => { const g = make("g", {}, all); draw(g); return { g, speed, angle: Math.random() * 360 }; });
  const pulse = make("g", {}, all);
  const inner = make("g", {}, pulse);
  const innerRing = circle(inner, 122, { stroke: CYAN, "stroke-width": 7, pathLength: 360, "stroke-dasharray": "80 6 44 6 120 6 92 6" });
  const innerOrange = circle(inner, 122, { stroke: ORANGE, "stroke-width": 7, pathLength: 360, "stroke-dasharray": "14 346", "stroke-dashoffset": -86, opacity: 0.7 });
  circle(pulse, 110, { stroke: "rgba(31,140,204,0.5)", "stroke-width": 1.5 });
  rings.push({ g: inner, speed: 40, angle: 0 });
  make("circle", { cx: 300, cy: 300, r: 106, fill: INK });
  const name = make("text", { x: 300, y: 312, "text-anchor": "middle", "font-family": "Space Grotesk, Inter, sans-serif", "font-size": 34, "font-weight": 700, "letter-spacing": 2, fill: "#d6ecf8", filter: "url(#jrGlow)" });
  name.textContent = "J.A.R.V.I.S";
  const barsG = make("g", { opacity: 0 });
  const bars = [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(i => make("rect", { x: 300 + i * 13 - 4, y: 334, width: 8, height: 12, rx: 4, fill: CYAN }, barsG));

  host.querySelectorAll(":scope > svg").forEach(old => { old.style.display = "none"; });  // kept: jarvis.js still draws its ticks
  host.prepend(svg);
  host.classList.add("jr-host");

  // a ring that goes out from the middle when he taps (ripple), and the inner ring's colour for what just happened (tint)
  const rippleRing = make("circle", { cx: 300, cy: 300, r: 110, fill: "none", stroke: CYAN, "stroke-width": 3, opacity: 0 });
  const TINTS = { web: "#D98A2B", ok: "#4CC38A", fail: "#E5484D" };
  let rippleAt = -1e9, tint = null, tintUntil = 0, tintAt = 0;
  let mode = "idle", mic = 0, analyser = null, buffer = null, voice = null;
  const SPEED = { idle: 1, thinking: 1.7, listening: 2.2, speaking: 2.6 };

  function speechLevel(now) {
    if (!voice) return 0;
    const a = voice.audio;
    if (a.paused || a.ended) return 0;
    if (analyser) {  // the real sound of his voice
      analyser.getByteTimeDomainData(buffer);
      let sum = 0;
      for (const v of buffer) sum += (v - 128) * (v - 128);
      return Math.min(1, Math.sqrt(sum / buffer.length) / 28);
    }
    // a cadence from the words: syllables at the pace he's speaking, a dip at each comma and full stop
    const text = voice.text, at = a.duration ? a.currentTime / a.duration : 0, i = Math.floor(at * text.length);
    if (/[.,!?;:]/.test(text.slice(Math.max(0, i - 1), i + 2))) return 0.08;
    const syllables = (text.match(/[aeiouy]+/gi) || []).length || 1, rate = a.duration ? syllables / a.duration : 4;
    return 0.35 + 0.55 * Math.abs(Math.sin(now / 1000 * Math.PI * rate)) * (0.75 + 0.25 * Math.sin(now / 370));
  }

  let last = performance.now(), smooth = 0;
  function frame(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!document.hidden) {
      const target = mode === "listening" ? Math.min(1, mic) : mode === "speaking" ? speechLevel(now) : mode === "thinking" ? 0.2 + 0.1 * Math.sin(now / 300) : 0.08 + 0.04 * Math.sin(now / 900);
      smooth += (target - smooth) * Math.min(1, dt * 14);
      window.jarvisLevel = smooth;  // the brain map leans in with it
      const rp = (now - rippleAt) / 700;
      if (rp < 1) { rippleRing.setAttribute("r", (110 + rp * 190).toFixed(1)); rippleRing.setAttribute("opacity", (0.7 * (1 - rp)).toFixed(2)); }
      else if (rp < 1.2) rippleRing.setAttribute("opacity", 0);
      if (tint && tintUntil && now > tintUntil) { tint = null; innerRing.setAttribute("stroke", CYAN); innerRing.style.opacity = ""; }
      if (tint === "fail" && now - tintAt < 700) innerRing.style.opacity = Math.sin(now / 35) > 0 ? "1" : "0.35";  // a red flicker
      else if (tint === "fail") innerRing.style.opacity = "";
      const speed = SPEED[mode] || 1;
      for (const r of rings) { r.angle = (r.angle + r.speed * speed * dt) % 360; r.g.setAttribute("transform", `rotate(${r.angle.toFixed(2)} 300 300)`); }
      const s = 1 + smooth * 0.1;
      pulse.setAttribute("transform", `translate(300 300) scale(${s.toFixed(3)}) translate(-300 -300)`);
      blur.setAttribute("stdDeviation", (2 + smooth * 7).toFixed(1));
      innerRing.setAttribute("opacity", (0.75 + smooth * 0.25).toFixed(2));
      const active = mode === "listening" || mode === "speaking";
      barsG.setAttribute("opacity", active ? 1 : 0);
      name.setAttribute("y", active ? 292 : 312);
      if (active) bars.forEach((b, i) => {
        const h = Math.max(6, 46 * smooth * (1 - Math.abs(i - 4) * 0.15) * (0.7 + 0.3 * Math.abs(Math.sin(now / 160 + i))));
        b.setAttribute("height", h.toFixed(1)); b.setAttribute("y", (340 - h / 2).toFixed(1));
      });
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  window.jarvisReactor = {
    mode(m) {
      mode = m;
      const colour = m === "speaking" ? "#d98a2b" : CYAN;
      bars.forEach(b => b.setAttribute("fill", colour));
      innerOrange.setAttribute("opacity", m === "speaking" ? 1 : 0.7);
    },
    level(v) { mic = v; },
    speaking(audio, text) { voice = { audio, text: text || "" }; },
    // the real level of his voice, on computers: jarvis.js routes it through the page's one sound channel and hands over its analyser
    analyser(a) { analyser = a; buffer = new Uint8Array(a.fftSize); },
    quiet() { voice = null; },
    ripple() { rippleAt = performance.now(); },
    // what just happened, as the inner ring's colour: "web" (searching; stays until cleared), "ok", "fail"; null puts it back
    tint(kind, ms) {
      tint = TINTS[kind] ? kind : null; tintAt = performance.now();
      tintUntil = tint && ms ? tintAt + ms : 0;
      innerRing.setAttribute("stroke", tint ? TINTS[kind] : CYAN);
      innerRing.style.transition = "stroke .35s";
    },
  };
})();
