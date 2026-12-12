import assert from "node:assert/strict";
import { test } from "node:test";
import { arrServices } from "../functions/_utils/arr.js";
import { checkWatchlist, cleanWatch } from "../functions/_utils/watchlist.js";

const json = body => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
function fake({ movieHasFile = true, episodes = [], pushFails = false } = {}) {
  const sent = [];
  const bridge = async request => {
    const service = request.headers.get("x-homebase-service"), path = new URL(request.url).pathname.slice(1);
    if (service === "push") { if (pushFails) return new Response("{}", { status: 500 }); sent.push(JSON.parse(await request.text())); return json({ sent: 2 }); }
    if (path.startsWith("api/v3/movie/")) return json({ id: 5, hasFile: movieHasFile });
    if (path.startsWith("api/v3/episode")) return json(episodes);
    return json({});
  };
  return { env: { SONARR_DANIEL_API_KEY: "k", RADARR_API_KEY: "k", ARR_BRIDGE: { fetch: bridge } }, sent };
}
const services = arrServices();
const logs = () => { const l = []; l.fn = (rule, title, detail) => l.push({ rule, title, detail }); return l; };

test("a film that has arrived sends a notification that opens its page, and comes off the list", async () => {
  const { env, sent } = fake(); const state = { watch: [cleanWatch({ serviceKey: "radarr", id: 5, title: "Dune Part Three", mediaType: "movie" })] }, l = logs(), notes = [];
  await checkWatchlist(env, state, services, l.fn, notes);
  assert.equal(state.watch.length, 0); assert.equal(sent.length, 1);
  assert.equal(sent[0].type, "ready"); assert.equal(sent[0].title, "Dune Part Three"); assert.match(sent[0].url, /#title\/radarr\/5$/); assert.equal(l[0].rule, "watchlist"); assert.deepEqual(notes, []);
});
test("a show is announced with its first available episode", async () => {
  const { env, sent } = fake({ episodes: [{ hasFile: false, seasonNumber: 1, episodeNumber: 1 }, { hasFile: true, seasonNumber: 1, episodeNumber: 3 }, { hasFile: true, seasonNumber: 1, episodeNumber: 2 }, { hasFile: true, seasonNumber: 0, episodeNumber: 1 }] });
  const state = { watch: [cleanWatch({ serviceKey: "sonarr-daniel", id: 9, title: "Pluribus", mediaType: "tv" })] };
  await checkWatchlist(env, state, services, logs().fn, []); assert.match(sent[0].body, /S01E02 is ready/); assert.equal(state.watch.length, 0);
});
test("nothing yet: it stays on the list and nothing is sent", async () => {
  const { env, sent } = fake({ movieHasFile: false }); const state = { watch: [cleanWatch({ serviceKey: "radarr", id: 5, title: "Dune", mediaType: "movie" })] };
  await checkWatchlist(env, state, services, logs().fn, []); assert.equal(state.watch.length, 1); assert.equal(sent.length, 0);
});
test("if the notification can't be sent it still comes off the list, with a note", async () => {
  const { env } = fake({ pushFails: true }); const state = { watch: [cleanWatch({ serviceKey: "radarr", id: 5, title: "Dune", mediaType: "movie" })] }, notes = [];
  await checkWatchlist(env, state, services, logs().fn, notes); assert.equal(state.watch.length, 0); assert.ok(notes.length >= 1);
});
test("only well-formed titles are accepted", () => {
  assert.equal(cleanWatch({ serviceKey: "radarr", id: -1 }), null); assert.equal(cleanWatch({ serviceKey: "../x", id: 3 }), null); assert.equal(cleanWatch(null), null);
  assert.equal(cleanWatch({ serviceKey: "radarr", id: 3, title: "x".repeat(500) }).title.length, 120);
});
