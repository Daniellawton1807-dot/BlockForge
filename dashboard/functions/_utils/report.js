// Number crunching for the weekly report (kept apart from the request code so it can be tested).
export const DAY = 86400 * 1000;
export const dayKey = ms => new Date(ms).toISOString().slice(0, 10);
export function dayList(from, to) {
  const out = []; for (let t = Date.parse(dayKey(from)); t <= to; t += DAY) out.push(dayKey(t)); return out;
}

// records: [{ tv, id, at (ms), bytes, title }] one per import, including upgrades; an episode or film counts once per period
export function summariseAdded(records, from, to, days) {
  const half = (lo, hi) => {
    const seen = new Set(), out = { episodes: 0, films: 0, bytes: 0, titles: new Map(), perDay: new Map(dayList(lo, hi - 1).map(d => [d, { d, bytes: 0, episodes: 0, films: 0 }])) };
    for (const r of records) {
      if (r.at < lo || r.at >= hi) continue;
      const key = (r.tv ? "e" : "m") + r.id; if (seen.has(key)) continue; seen.add(key);
      if (r.tv) out.episodes++; else out.films++; out.bytes += r.bytes;
      const day = out.perDay.get(dayKey(r.at)); if (day) { day.bytes += r.bytes; r.tv ? day.episodes++ : day.films++; }
      if (!r.title) continue;
      const t = out.titles.get(r.title) || { title: r.title, tv: r.tv, count: 0, bytes: 0 }; t.count++; t.bytes += r.bytes; out.titles.set(r.title, t);
    }
    return out;
  };
  const span = days * DAY, now = half(from, to + 1), prev = half(from - span, from);
  return { episodes: now.episodes, films: now.films, bytes: now.bytes, titles: [...now.titles.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 6), perDay: [...now.perDay.values()],
    prev: { episodes: prev.episodes, films: prev.films, bytes: prev.bytes } };
}

// events: [{ user, at (iso), name, poster, type, minutes }]
export function summariseWatched(events, from, to, days) {
  const span = days * DAY, inNow = e => { const t = Date.parse(e.at); return t >= from && t <= to; }, inPrev = e => { const t = Date.parse(e.at); return t >= from - span && t < from; };
  const now = events.filter(inNow), prev = events.filter(inPrev);
  const people = new Map(), shows = new Map(), byHour = Array(24).fill(0), byDow = Array(7).fill(0), perDay = new Map(dayList(from, to).map(d => [d, { d }]));
  for (const e of now) {
    const t = new Date(e.at), p = people.get(e.user) || { user: e.user, titles: new Set(), minutes: 0 }; p.titles.add(e.name); p.minutes += e.minutes; people.set(e.user, p);
    const s = shows.get(e.name) || { name: e.name, poster: e.poster, type: e.type, plays: 0, minutes: 0, viewers: new Map() }; s.plays++; s.minutes += e.minutes; s.viewers.set(e.user, (s.viewers.get(e.user) || 0) + 1); shows.set(e.name, s);
    byHour[t.getUTCHours()]++; byDow[(t.getUTCDay() + 6) % 7]++;
    const day = perDay.get(dayKey(t.getTime())); if (day) day[e.user] = (day[e.user] || 0) + e.minutes;
  }
  const top = [...shows.values()].sort((a, b) => b.minutes - a.minutes || b.plays - a.plays).slice(0, 12).map(s => ({ name: s.name.slice(0, 120), poster: s.poster, type: s.type, plays: s.plays, minutes: s.minutes, viewers: [...s.viewers].map(([user, count]) => ({ user, count })) }));
  const users = [...people.values()].sort((a, b) => b.minutes - a.minutes);
  const peak = byHour.indexOf(Math.max(...byHour)), peakDow = byDow.indexOf(Math.max(...byDow));
  return {
    titles: new Set(now.map(e => e.name)).size, plays: now.length, minutes: now.reduce((n, e) => n + e.minutes, 0),
    people: users.map(p => ({ user: p.user, titles: p.titles.size, minutes: p.minutes })), users: users.map(p => p.user),
    top, perDay: [...perDay.values()], byHour, byDow, busiest: now.length ? { hour: peak, dow: peakDow } : null,
    prev: { titles: new Set(prev.map(e => e.name)).size, minutes: prev.reduce((n, e) => n + e.minutes, 0) }
  };
}

export function summariseHealth(days, from, to) {
  const rows = (days || []).filter(d => d.d >= dayKey(from) && d.d <= dayKey(to)).map(d => ({ d: d.d, cpuAvg: d.n ? Math.round(d.cpuSum / d.n * 10) / 10 : 0, cpuMax: d.cpuMax, memAvg: d.n ? Math.round(d.memSum / d.n * 10) / 10 : 0, memMax: d.memMax, downMax: d.downMax, upMax: d.upMax, boots: d.boots || 0, samples: d.n }));
  if (!rows.length) return null;
  const covered = rows.reduce((n, r) => n + r.samples, 0);
  return { days: rows, boots: rows.reduce((n, r) => n + r.boots, 0), cpuPeak: Math.max(...rows.map(r => r.cpuMax)), memPeak: Math.max(...rows.map(r => r.memMax)), downPeak: Math.max(...rows.map(r => r.downMax)), upPeak: Math.max(...rows.map(r => r.upMax)), samples: covered };
}

const pct = (a, b) => b ? Math.round(100 * (a - b) / b) : null;
const fmtGB = b => b >= 1099511627776 ? (b / 1099511627776).toFixed(1) + " TB" : Math.round(b / 1073741824) + " GB";
// the plain-English lines at the top: what went well, what to look at
export function insights(r) {
  const wins = [], worries = [], word = r.days === 7 ? "last week" : r.days === 14 ? "the 14 days before" : "the 30 days before";
  const a = r.added; const n = a.episodes + a.films, pn = a.prev.episodes + a.prev.films;
  if (n) wins.push(`${n} new ${n === 1 ? "title" : "titles"} arrived (${fmtGB(a.bytes)})`);
  if (pn && n && pct(n, pn) >= 25) wins.push(`${pct(n, pn)}% more arrived than ${word}`);
  if (r.watched && r.watched.minutes && r.watched.prev.minutes && pct(r.watched.minutes, r.watched.prev.minutes) >= 25) wins.push(`Watching is up ${pct(r.watched.minutes, r.watched.prev.minutes)}% on ${word}`);
  if (r.autopilot.total) wins.push(`Autopilot fixed ${r.autopilot.total} thing${r.autopilot.total === 1 ? "" : "s"} for you`);
  if (r.health && !r.health.boots) wins.push("The server didn't restart");
  if (r.photos?.copy?.doneAt) wins.push("Photos are copied to the second drive");
  const weeks = r.disk?.daysLeft != null ? r.disk.daysLeft / 7 : null;
  if (weeks != null && weeks < 8) worries.push(`The media drive fills in about ${Math.max(1, Math.round(weeks))} weeks`);
  if (r.disk && r.disk.free / r.disk.total < 0.1) worries.push(`Only ${fmtGB(r.disk.free)} free on the media drive`);
  if (r.autopilot.prevTotal && r.autopilot.total >= r.autopilot.prevTotal * 2 && r.autopilot.total >= 6) worries.push(`Autopilot had twice as much to fix as ${word}`);
  if (r.health?.boots) worries.push(`The server restarted ${r.health.boots} time${r.health.boots === 1 ? "" : "s"}`);
  if (r.health && r.health.memPeak >= 92) worries.push(`Memory peaked at ${Math.round(r.health.memPeak)}%`);
  if (r.photos && Date.now() / 1000 - r.photos.at > 6 * 3600) worries.push("The photo status is out of date");
  if (r.photos?.copy?.doneAt && Date.now() - Date.parse(r.photos.copy.doneAt.replace(" ", "T")) > 36 * 3600e3) worries.push("The photo copy hasn't run in over a day");
  const bits = [];
  if (n) bits.push(`${a.episodes ? a.episodes + (a.episodes === 1 ? " episode" : " episodes") : ""}${a.episodes && a.films ? " and " : ""}${a.films ? a.films + (a.films === 1 ? " film" : " films") : ""} arrived`);
  if (r.watched?.titles) bits.push(`the family watched ${r.watched.titles} title${r.watched.titles === 1 ? "" : "s"}`);
  if (r.autopilot.total) bits.push(`Autopilot fixed ${r.autopilot.total}`);
  if (weeks != null) bits.push(`the drive has about ${Math.round(weeks)} weeks left`);
  return { headline: bits.length ? bits[0][0].toUpperCase() + bits.join(", ").slice(1) + "." : "A quiet one: nothing arrived and nothing needed fixing.", wins, worries };
}
