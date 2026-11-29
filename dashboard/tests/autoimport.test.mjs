import assert from "node:assert/strict";
import { test } from "node:test";
import { runAutopilot } from "../functions/_utils/autopilot.js";

/* Autopilot's Manual Import for a torrent Sonarr can't match. Sonarr stores a torrent's hash in upper case and looks it up exactly,
   so asking with the lower-cased copy finds no files (this is what stopped the auto-import from ever working for torrents). */
const HASH = "ABCDEF0123456789ABCDEF0123456789ABCDEF01";
const MESSAGE = "Episodes 20x26, 20x27, 20x28 were not found in the grabbed release: EastEnders 26th Nov 2026  1080 (Deep71)[1337X]";

function fakeSonarr() {
  const calls = { imports: [], manualLookups: [] };
  const record = { id: 5, downloadId: HASH, status: "completed", trackedDownloadState: "importPending", trackedDownloadStatus: "warning", protocol: "torrent", title: "EastEnders 26th Nov 2026  1080 (Deep71)[1337X]",
    seriesId: 35, episodeId: 25338, episode: { id: 25338, seasonNumber: 42, episodeNumber: 189 }, series: { title: "EastEnders" }, quality: { quality: { id: 3, name: "WEBDL-1080p", resolution: 1080 }, revision: { version: 1 } },
    statusMessages: [{ title: "EastEnders 26th Nov 2026  1080 (Deep71)[1337X]", messages: [MESSAGE] }], added: new Date().toISOString(), size: 555e6, sizeleft: 0 };
  const bridge = async request => {
    const service = request.headers.get("x-homebase-service"), url = new URL(request.url), path = url.pathname.slice(1) + url.search;
    const json = body => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
    if (service === "autopilot") return json({});
    if (path.startsWith("api/v3/queue")) return json({ records: [record] });
    if (path.startsWith("api/v3/manualimport")) {
      const id = decodeURIComponent(new URL(request.url).searchParams.get("downloadId"));
      calls.manualLookups.push(id);
      return json(id === HASH ? [{ path: "/Server/complete/tv/EastEnders 26th Nov 2026  1080 (Deep71)[1337X]/EastEnders_20261126_19302000.mp4", size: 555e6, quality: record.quality, languages: [{ id: 0, name: "Unknown" }], releaseGroup: null, indexerFlags: 0 }] : []);
    }
    if (path.startsWith("api/v3/episode/")) return json({ id: 25338, hasFile: false });
    if (path === "api/v3/command" && request.method === "POST") { calls.imports.push(JSON.parse(await request.text())); return json({ status: "queued" }); }
    if (path === "api/v3/series") return json([]);
    return json({ records: [], items: [] });
  };
  return { env: { SONARR_MUM_API_KEY: "k", ARR_BRIDGE: { fetch: bridge } }, calls };
}

test("a stuck torrent is imported by asking Sonarr for it with the hash exactly as Sonarr stores it", async () => {
  const originalFetch = globalThis.fetch; globalThis.fetch = async () => { throw new Error("offline"); };
  try {
    const { env, calls } = fakeSonarr();
    await runAutopilot(env, "test");
    assert.ok(calls.manualLookups.length >= 1);
    assert.ok(calls.manualLookups.every(id => id === HASH), "looked up with the upper-case hash: " + calls.manualLookups.join());
    assert.equal(calls.imports.length, 1, "the files were sent to Sonarr's Manual Import");
    const file = calls.imports[0].files[0];
    assert.equal(calls.imports[0].name, "ManualImport");
    assert.deepEqual([file.seriesId, file.episodeIds, file.downloadId], [35, [25338], HASH]);
  } finally { globalThis.fetch = originalFetch; }
});
