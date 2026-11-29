import assert from "node:assert/strict";
import { test } from "node:test";
import { dateFromName, grabBody, pickReleases, wantedEpisodes } from "../functions/_utils/dailydates.js";
import { runAutopilot } from "../functions/_utils/autopilot.js";

const show = { id: 35, title: "EastEnders", seriesType: "daily", monitored: true };
const MB = 1000 * 1000;
const rel = (title, extra = {}) => ({ title, guid: "g-" + title, indexerId: 1, size: 555 * MB, seeders: 30, rejections: ["Unknown Series"], protocol: "torrent", ...extra });

test("reads the date out of the release names Sonarr rejects (names from the real search)", () => {
  assert.equal(dateFromName("EastEnders 26th Nov 2026  1080 (Deep71)[1337X]", "EastEnders"), "2026-11-26");
  assert.equal(dateFromName("EastEnders 23rd Nov 2026 1080 (Deep71)[1337X]", "EastEnders"), "2026-11-23");
  assert.equal(dateFromName("EastEnders 12th Nov 2026 1080 (Deep71)[1337X]new", "EastEnders"), "2026-11-12");
  assert.equal(dateFromName("EastEnders 1st December 2026 720p", "EastEnders"), "2026-12-01");
  assert.equal(dateFromName("East.Enders.2nd.Dec.2026.1080p", "East Enders"), "2026-12-02");
});

test("does not guess: other shows, plain dates, impossible dates", () => {
  assert.equal(dateFromName("Emmerdale 26th Nov 2026 1080", "EastEnders"), null);
  assert.equal(dateFromName("EastEnders Revealed 26th Nov 2026 1080", "EastEnders"), null);   // another programme that starts with the name
  assert.equal(dateFromName("EastEnders 2026 11 26 1080p WEB", "EastEnders"), null);          // Sonarr reads these itself
  assert.equal(dateFromName("EastEnders 31st Nov 2026 1080", "EastEnders"), null);
  assert.equal(dateFromName("EastEnders 26th Foo 2026 1080", "EastEnders"), null);
  assert.equal(dateFromName("", "EastEnders"), null);
});

const eps = [{ id: 1, airDate: "2026-11-26", seasonNumber: 42, monitored: true, hasFile: false }, { id: 2, airDate: "2026-11-25", seasonNumber: 42, monitored: true, hasFile: false },
  { id: 3, airDate: "2026-11-24", seasonNumber: 42, monitored: true, hasFile: true }, { id: 4, airDate: "2026-11-20", seasonNumber: 42, monitored: false, hasFile: false },
  { id: 5, airDate: "2026-12-17", seasonNumber: 42, monitored: true, hasFile: false }, { id: 6, airDate: "2026-09-01", seasonNumber: 42, monitored: true, hasFile: false }];

test("wanted: monitored, aired in the last two weeks, no file, not queued, not tried lately", () => {
  const now = Date.parse("2026-11-29T12:00:00Z"), base = { today: "2026-11-29", now, queuedIds: new Set(), tried: {} };
  assert.deepEqual(wantedEpisodes(eps, base).map(e => e.id), [1, 2]);
  assert.deepEqual(wantedEpisodes(eps, { ...base, queuedIds: new Set([1]) }).map(e => e.id), [2]);
  assert.deepEqual(wantedEpisodes(eps, { ...base, tried: { 2: { next: now + 1000 } } }).map(e => e.id), [1]);
  assert.deepEqual(wantedEpisodes(eps, { ...base, tried: { 2: { next: now - 1000 } } }).map(e => e.id), [1, 2]);
});

test("picks one release per episode: 1080 over 720, more seeders, skipping samples, odd sizes and anything rejected for another reason", () => {
  const wanted = [eps[0], eps[1]];
  const picks = pickReleases([
    rel("EastEnders 26th Nov 2026 720p", { seeders: 400 }), rel("EastEnders 26th Nov 2026 1080 (Deep71)[1337X]", { seeders: 20 }), rel("EastEnders 26th Nov 2026 1080 (Other)", { seeders: 50 }),
    rel("EastEnders 25th Nov 2026 1080 sample"), rel("EastEnders 25th Nov 2026 1080 tiny", { size: 20 * MB }), rel("EastEnders 25th Nov 2026 1080 blocked", { rejections: ["Unknown Series", "Release is blocklisted"] }),
    rel("EastEnders 25th Nov 2026 2160 4K"), rel("EastEnders 25th Nov 2026 1080 good", { seeders: 5 }), rel("Emmerdale 26th Nov 2026 1080", { seeders: 999 }), rel("EastEnders 24th Nov 2026 1080")
  ], show, wanted);
  assert.deepEqual(picks.map(p => [p.episode.id, p.release.title]), [[2, "EastEnders 25th Nov 2026 1080 good"], [1, "EastEnders 26th Nov 2026 1080 (Other)"]]);
  assert.deepEqual(pickReleases(null, show, wanted), []);
});

test("grab request: says which series and episode, English, WEB-DL 1080p", () => {
  const body = grabBody(show, { episode: eps[0], release: rel("EastEnders 26th Nov 2026 1080 (Deep71)") });
  assert.equal(body.shouldOverride, true);
  assert.equal(body.seriesId, 35);
  assert.deepEqual(body.episodeIds, [1]);
  assert.equal(body.quality.quality.name, "WEBDL-1080p");
  assert.deepEqual(body.languages, [{ id: 1, name: "English" }]);
});

/* The whole rule against a fake Sonarr behind the bridge. */
const ordinal = n => n + (n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th");
const ago = days => new Date(Date.now() - days * 86400000);
const named = d => ordinal(d.getUTCDate()) + " " + d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }) + " " + d.getUTCFullYear();

function fakeSonarr({ queued = [], uploaded = [0, 1], monitored = true, days = [0, 1, 4] } = {}) {
  const calls = { releaseSearches: 0, grabs: [], saved: null };
  // by default: aired today, yesterday and four days ago; the first two are on the indexer
  const episodes = days.map((n, i) => ({ id: 100 + i, seriesId: 35, seasonNumber: 42, episodeNumber: 200 - i, airDate: ago(n).toISOString().slice(0, 10), monitored: true, hasFile: false }));
  const releases = uploaded.map(i => rel("EastEnders " + named(ago(days[i])) + "  1080 (Deep71)[1337X]", { guid: "g" + i }));
  const bridge = async request => {
    const service = request.headers.get("x-homebase-service"), url = new URL(request.url), path = url.pathname.slice(1) + url.search, json = body => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    if (service === "autopilot") { if (request.method === "PUT") { calls.saved = JSON.parse(await request.text()); return json({}); } return json({}); }
    if (path === "api/v3/series") return json([{ ...show, monitored }]);
    if (path.startsWith("api/v3/episode?")) return json(episodes);
    if (path.startsWith("api/v3/release?")) { calls.releaseSearches++; return json(releases); }
    if (path === "api/v3/release" && request.method === "POST") { calls.grabs.push(JSON.parse(await request.text())); return json({}); }
    if (path.startsWith("api/v3/queue")) return json({ records: queued });
    if (path.startsWith("api/v3/wanted")) return json({ records: [] });
    return json({ records: [], items: [] });
  };
  return { env: { SONARR_MUM_API_KEY: "k", ARR_BRIDGE: { fetch: bridge } }, calls, episodes };
}

async function run(options) {
  const originalFetch = globalThis.fetch; globalThis.fetch = async () => { throw new Error("offline"); };   // qBittorrent is not part of this test
  try { const fake = fakeSonarr(options); await runAutopilot(fake.env, "test"); return fake; } finally { globalThis.fetch = originalFetch; }
}

test("rule: grabs each readable episode as the right one, and says so in the log", async () => {
  const { calls, episodes } = await run();
  assert.equal(calls.releaseSearches, 1);
  assert.deepEqual(calls.grabs.map(g => g.episodeIds[0]).sort(), [episodes[0].id, episodes[1].id].sort());
  assert.ok(calls.grabs.every(g => g.shouldOverride && g.seriesId === 35 && g.guid.startsWith("g")));
  assert.ok(calls.saved.log.some(l => l.rule === "dailyDates" && /EastEnders/.test(l.title) && /told it which episode/.test(l.detail)));
  assert.ok(calls.saved.dailyTried["sonarr-mum:" + episodes[2].id], "the episode with no release yet waits before the next search");
  assert.equal(Object.keys(calls.saved.dailyTried).length, 1);
});

test("rule: an episode already downloading is left alone, and an unmonitored show is ignored", async () => {
  const queued = [{ id: 9, seriesId: 35, episodeId: 100, episode: { id: 100 }, title: "EastEnders", status: "downloading", trackedDownloadState: "downloading", sizeleft: 1, size: 2 }];
  const a = await run({ queued });
  assert.ok(!a.calls.grabs.some(g => g.episodeIds[0] === 100), "queued episode is not grabbed twice");
  const b = await run({ monitored: false });
  assert.equal(b.calls.releaseSearches, 0);
  assert.equal(b.calls.grabs.length, 0);
});

test("rule: off switch", async () => {
  const originalFetch = globalThis.fetch; globalThis.fetch = async () => { throw new Error("offline"); };
  try {
    const fake = fakeSonarr(); const inner = fake.env.ARR_BRIDGE.fetch;
    fake.env.ARR_BRIDGE.fetch = async request => { const r = new URL(request.url); if (request.headers.get("x-homebase-service") === "autopilot" && request.method === "GET" && r.pathname === "/state") return new Response(JSON.stringify({ settings: { rules: { dailyDates: false } } }), { status: 200 }); return inner(request); };
    await runAutopilot(fake.env, "test");
    assert.equal(fake.calls.grabs.length, 0);
    assert.equal(fake.calls.releaseSearches, 0);
  } finally { globalThis.fetch = originalFetch; }
});

test("rule: more readable episodes than one run takes: the rest are tried again next run, not put on a wait", async () => {
  const { calls, episodes } = await run({ days: [0, 1, 2, 3, 4, 5], uploaded: [0, 1, 2, 3, 4, 5] });
  assert.equal(calls.grabs.length, 4);
  assert.deepEqual(Object.keys(calls.saved.dailyTried), [], "nothing left waiting: " + Object.keys(calls.saved.dailyTried).join());
  assert.equal(episodes.length, 6);
});
