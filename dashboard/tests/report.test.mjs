import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY, dayKey, insights, summariseAdded, summariseHealth, summariseWatched } from "../functions/_utils/report.js";

const to = Date.parse("2026-12-12T12:00:00Z"), from = to - 7 * DAY;
test("added: counts once per period, splits by day and compares with the period before", () => {
  const recs = [
    { tv: true, id: 1, at: to - DAY, bytes: 1e9, title: "Show" }, { tv: true, id: 1, at: to - 2 * DAY, bytes: 2e9, title: "Show" },   // an upgrade: still one episode
    { tv: false, id: 9, at: to - 3 * DAY, bytes: 5e9, title: "Film" }, { tv: true, id: 2, at: to - 10 * DAY, bytes: 1e9, title: "Show" }];
  const a = summariseAdded(recs, from, to, 7);
  assert.equal(a.episodes, 1); assert.equal(a.films, 1); assert.equal(a.bytes, 6e9); assert.equal(a.prev.episodes, 1); assert.equal(a.perDay.length, 8);
  assert.equal(a.perDay.find(d => d.d === dayKey(to - 3 * DAY)).films, 1); assert.equal(a.titles[0].title, "Film");
});
test("watched: people, top titles, busiest hour, per-day minutes", () => {
  const ev = [{ user: "Daniel", at: "2026-12-10T19:30:00Z", name: "A", poster: "p1", type: "tv", minutes: 50 }, { user: "Mum", at: "2026-12-10T20:10:00Z", name: "A", poster: "p1", type: "tv", minutes: 40 },
    { user: "Daniel", at: "2026-12-11T19:05:00Z", name: "B", poster: "p2", type: "film", minutes: 120 }, { user: "Daniel", at: "2026-11-30T10:00:00Z", name: "Old", poster: "p3", type: "tv", minutes: 30 }];
  const w = summariseWatched(ev, from, to, 7);
  assert.equal(w.titles, 2); assert.equal(w.minutes, 210); assert.equal(w.people[0].user, "Daniel"); assert.equal(w.top[0].name, "B");
  assert.equal(w.busiest.hour, 19); assert.equal(w.perDay.find(d => d.d === "2026-12-10").Mum, 40); assert.equal(w.prev.titles, 1); assert.equal(w.prev.minutes, 30);
  assert.equal(summariseWatched([], from, to, 7).busiest, null);
});
test("health: averages, peaks and restarts", () => {
  const h = summariseHealth([{ d: "2026-12-10", n: 2, cpuSum: 40, cpuMax: 30, memSum: 100, memMax: 60, downMax: 5, upMax: 2, boots: 0 }, { d: "2026-12-11", n: 1, cpuSum: 90, cpuMax: 90, memSum: 70, memMax: 70, downMax: 9, upMax: 1, boots: 1 }, { d: "2026-01-01", n: 1, cpuSum: 1, cpuMax: 1, memSum: 1, memMax: 1 }], from, to);
  assert.equal(h.days.length, 2); assert.equal(h.boots, 1); assert.equal(h.cpuPeak, 90); assert.equal(h.days[0].cpuAvg, 20); assert.equal(summariseHealth([], from, to), null);
});
test("insights: a headline, wins and worries", () => {
  const r = { days: 7, added: { episodes: 10, films: 2, bytes: 4e10, prev: { episodes: 4, films: 0 } }, watched: { titles: 5, minutes: 600, prev: { minutes: 200 } }, autopilot: { total: 3, prevTotal: 1 }, disk: { free: 5e11, total: 4e12, daysLeft: 28 }, health: { boots: 1, memPeak: 95 }, photos: { at: Date.now() / 1000, copy: { doneAt: null } } };
  const i = insights(r);
  assert.match(i.headline, /^10 episodes and 2 films arrived, the family watched 5 titles, Autopilot fixed 3, the drive has about 4 weeks left\.$/);
  assert.ok(i.wins.some(w => /200% more/.test(w))); assert.ok(i.wins.some(w => /Watching is up 200%/.test(w)));
  assert.ok(i.worries.some(w => /fills in about 4 weeks/.test(w))); assert.ok(i.worries.some(w => /restarted 1 time/.test(w))); assert.ok(i.worries.some(w => /Memory peaked at 95%/.test(w)));
  assert.match(insights({ days: 7, added: { episodes: 0, films: 0, bytes: 0, prev: { episodes: 0, films: 0 } }, watched: null, autopilot: { total: 0 }, disk: null, health: null, photos: null }).headline, /quiet one/);
});
