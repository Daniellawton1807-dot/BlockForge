// Multiview: past broadcasts (VODs). A picker for a channel's recent broadcasts, and VOD sync.
// Like Pitwall: one MAIN broadcast, the others follow it. Every VOD knows when it was recorded (created_at),
// so followers are lined up by real-world time. A tile shows moment W at position  pos = W - start + off,
// where off is that tile's own nudge. Nudging a follower moves only that follower; nudging the main moves the
// main and its offset together, so the moment everyone else shows stays put.
// Twitch's embed has no playback-speed control, so drift is fixed with seeks. Each follower learns how long its
// seeks take to land (lag) and aims that far ahead, so corrections don't keep overshooting.

const vnum = f => { try { const v = f(); return typeof v === 'number' && isFinite(v) ? v : null; } catch { return null; } };
const vodOff = store.get('vodoff', {});
if (S.vodSync === undefined) S.vodSync = store.get('vodsync', true);
S.vodMain = null;
let barDragging = false;
const SEEK_AT = 0.3;      // seconds of drift before a follower is corrected (two readings in a row)
const STEP_MS = 1000;

const parseDur = s => { const m = /(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/.exec(s || '') || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };
const hms = x => { x = Math.max(0, Math.floor(x)); const h = Math.floor(x / 3600), m = Math.floor(x / 60) % 60, s = x % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
const fmtOff = o => (o > 0 ? '+' : o < 0 ? '−' : '') + Math.abs(o).toFixed(Number.isInteger(o) ? 0 : 1) + 's';
function vodTiles() { return tiles.filter(t => t.vod && t.start); }
// Twitch only reports the position every so often; estimate between reports so comparisons are fair.
function curOf(t) {
  const raw = vnum(() => t.player.getCurrentTime());
  if (raw == null) return null;
  const now = performance.now();
  if (raw !== t.rawPos) { t.rawPos = raw; t.rawAt = now; }
  return t.paused ? raw : raw + Math.min(1.5, (now - t.rawAt) / 1000);
}
function wallOf(t) { const c = curOf(t); return c == null ? null : t.start + c - (t.off || 0); }
function mainOf() {
  const v = vodTiles();
  let m = v.find(t => t.ch === S.vodMain);
  if (!m && v.length) { m = v[0]; S.vodMain = m.ch; v.forEach(paint); }
  return m || null;
}
const leaderOf = mainOf;
function busy(t) { return (t.settleUntil || 0) > Date.now(); }
function seekTile(t, pos) {
  t.settleUntil = Date.now() + 4000; t.seekedAt = Date.now(); t.awaitPlay = true;
  t.player.seek(Math.max(0, pos));
  t.rawPos = null; t.hist = [];
}
function targetPos(t, W) { return W - t.start + (t.off || 0); }
function outsideRange(t, pos) { return pos < 0 || pos > t.len - 2; }
// Put a follower on moment W (aiming ahead by its learned seek lag when playing).
function placeAt(t, W, play) {
  const pos = targetPos(t, W);
  if (outsideRange(t, pos)) { if (!t.outside) { t.outside = true; t.player.pause(); paint(t); } return; }
  if (t.outside) { t.outside = false; paint(t); }
  seekTile(t, pos + (play ? (t.lag || 0) : 0));
  if (play) { t.justSeeked = true; t.player.play(); } else t.player.pause();
}

function vodOnInfo(t) {
  t.start = Date.parse(t.info.created_at) / 1000;
  t.len = parseDur(t.info.duration);
  t.off = vodOff[t.vod] || 0;
  t.lag = 0;
  t.needAlign = true;
  mainOf();
  vodBarUpdate(true);
  tiles.forEach(paint);
}
// The main paused (by any button, including Twitch's own): pause the others at once.
// A follower paused for any other reason (ad, buffering, a hiccup) while the main plays: start it again.
function vodOnPause(t) {
  if (!S.vodSync || vodTiles().length < 2) return;
  const M = mainOf();
  if (t === M) { vodTiles().forEach(o => { if (o !== M && !o.paused) o.player.pause(); }); vodBarUpdate(); return; }
  setTimeout(() => { if (tiles.includes(t) && t.paused && !t.heldForMain && M && !M.paused && !t.outside && S.vodSync) t.player.play(); }, 500);
}
function vodOnPlaying(t) {
  if (t.awaitPlay) { t.awaitPlay = false; t.settleUntil = Date.now() + 900; }   // seek finished; let it settle a moment
  const Mn = mainOf();
  // The main started playing again: the others copy it.
  if (t === Mn && S.vodSync) vodTiles().forEach(o => { if (o !== Mn && o.paused && !o.outside) o.player.play(); });
  if (!t.needAlign || !t.start) return;
  t.needAlign = false;
  const M = mainOf();
  if (!S.vodSync || !M || M === t) return;
  const W = wallOf(M);
  if (W != null) placeAt(t, W, !M.paused);
}
// Scrubbing the main with Twitch's own bar: the others follow. Scrubbing a follower: it goes back in line.
function vodOnSeek(t) {
  if (!S.vodSync) return;
  // Twitch also reports the seeks this page makes, sometimes late. Only treat it as you scrubbing if the page
  // hasn't moved this stream itself in the last 10 s; otherwise we'd chase our own seeks forever.
  if (Date.now() - (t.seekedAt || 0) < 10000) return;
  const M = mainOf();
  if (t === M) { setTimeout(syncNow, 700); return; }
  if (t.outside) { t.outside = false; paint(t); }
  setTimeout(() => { const W = M && wallOf(M); if (W != null) placeAt(t, W, !M.paused); }, 700);
}
function syncNow() {
  const M = mainOf(); if (!M) return;
  const W = wallOf(M); if (W == null) return;
  vodTiles().forEach(t => { if (t !== M) placeAt(t, W, !M.paused); });
  vodBarUpdate();
}
function setMain(t) {
  if (!t || !t.vod) return;
  S.vodMain = t.ch;
  tiles.forEach(paint);
  vodBarUpdate();
  toast(nameOf((t.info || {}).user_login || '') + ' is now the main stream; the others follow it');
}
// Jump: move the main, the others follow.
function vodJump(d) {
  const v = vodTiles(); if (!v.length) return;
  if (!S.vodSync) { v.forEach(t => { const c = curOf(t); if (c != null) seekTile(t, c + d); }); return; }
  const M = mainOf(), c = curOf(M);
  if (c == null) return;
  seekTile(M, c + d);
  const W = M.start + c + d - (M.off || 0);
  v.forEach(t => { if (t !== M) placeAt(t, W, !M.paused); });
  vodBarUpdate();
  toast((d > 0 ? '+' : '−') + Math.abs(d) + 's');
}
function vodSeekTo(W) {
  const M = mainOf(); if (!M) return;
  seekTile(M, Math.max(0, Math.min(M.len - 2, targetPos(M, W))));
  if (S.vodSync) vodTiles().forEach(t => { if (t !== M) placeAt(t, W, !M.paused); });
  vodBarUpdate();
}
function vodPlayPause() {
  const v = vodTiles(); if (!v.length) return;
  const M = mainOf(), pause = !M.paused;
  (S.vodSync ? v : [M]).forEach(t => { if (t.outside) return; pause ? t.player.pause() : t.player.play(); t.paused = pause; paint(t); });
  if (!pause && S.vodSync) setTimeout(syncNow, 1200);
  vodBarUpdate();
}
// Pausing any synced VOD pauses them all.
const togglePauseSingle = togglePause;
togglePause = function (t) {
  if (t.vod && S.vodSync && vodTiles().length > 1) vodPlayPause();
  else togglePauseSingle(t);
};
// Nudge only this stream (0.5 s, or 1 s with Shift).
function nudge(t, d) {
  t.off = Math.round(((t.off || 0) + d) * 10) / 10;
  vodOff[t.vod] = t.off; store.set('vodoff', vodOff);
  const M = mainOf(), c = curOf(t);
  if (t === M || !S.vodSync) { if (c != null) seekTile(t, c + d); }      // main: it and its offset move together, so W stays
  else { const W = wallOf(M); if (W != null) placeAt(t, W, !M.paused); else if (c != null) seekTile(t, c + d); }
  paint(t);
  toast(`${nameOf((t.info || {}).user_login || '')}: offset ${fmtOff(t.off)}`);
}

// Followers check in once a second. A follower is only moved when it is really drifting:
//  - three readings in a row more than 0.5 s off (Twitch's position reports are a little noisy), or over 3 s off
//  - never while it is stalled (an ad or buffering: its position isn't moving), it is left to recover
//  - if a correction doesn't stick, it waits longer before trying again (4 s, 8 s, 16 s … up to a minute)
// If the main itself stalls, the followers pause and wait for it.
// Stalled = playing but its position isn't moving at normal speed (an ad or buffering). Judged from the last few
// raw readings, so it is spotted within about 2 s instead of waiting for the drift to build up.
function sample(t) {
  const raw = vnum(() => t.player.getCurrentTime()); if (raw == null) return;
  const h = t.hist = (t.hist || []).filter(x => performance.now() - x[0] < 3200);
  h.push([performance.now(), raw]);
}
const stalled = t => {
  if (t.paused || busy(t)) return false;
  const h = t.hist || []; if (h.length < 2) return false;
  const span = (h[h.length - 1][0] - h[0][0]) / 1000, moved = h[h.length - 1][1] - h[0][1];
  return span >= 1.8 && moved < span * 0.5;
};
function setStatus(t, s) { if (t.sync !== s) { t.sync = s; paint(t); } }
setInterval(() => {
  vodBarUpdate();
  if (!S.vodSync || document.hidden) return;
  const v = vodTiles(); if (v.length < 2) { v.forEach(t => setStatus(t, '')); return; }
  const M = mainOf(); if (!M) return;
  setStatus(M, '');
  v.forEach(sample);
  if (M.paused) { v.forEach(t => { if (t !== M && !t.paused && !t.outside) t.player.pause(); setStatus(t, t === M ? '' : 'paused with main'); }); return; }
  if (!stalled(M)) v.forEach(t => { if (t.heldForMain && t.paused) { t.heldForMain = false; t.player.play(); } });
  if (busy(M) || stalled(M)) {
    if (stalled(M)) v.forEach(t => { if (t !== M && !t.paused && !t.outside) { t.heldForMain = true; t.player.pause(); setStatus(t, 'waiting for main'); } });
    return;
  }
  const W = wallOf(M); if (W == null) return;
  for (const t of v) {
    if (t === M) continue;
    if (busy(t)) { setStatus(t, 'lining up'); continue; }
    const pos = targetPos(t, W);
    if (outsideRange(t, pos)) { if (!t.outside) { t.outside = true; t.player.pause(); paint(t); } continue; }
    if (t.outside) { t.outside = false; paint(t); placeAt(t, W, true); continue; }
    if (t.paused) { t.heldForMain = false; t.player.play(); setStatus(t, 'resuming'); continue; }
    const c = curOf(t); if (c == null) continue;
    if (stalled(t)) { t.over = 0; setStatus(t, 'buffering or ad, waiting'); continue; }
    const err = c - pos;                       // positive: this follower is ahead
    if (t.justSeeked) {
      t.justSeeked = false;
      t.lag = Math.max(0, Math.min(2.5, (t.lag || 0) - err * 0.6));
      t.backoff = Math.abs(err) > 0.5 ? Math.min(60000, (t.backoff || 2000) * 2) : 0;
    }
    t.drift = err;
    if (Math.abs(err) > 0.5) {
      t.over = (t.over || 0) + 1;
      const waitedEnough = Date.now() - (t.seekedAt || 0) > (t.backoff || 0);
      if ((t.over >= 3 || Math.abs(err) > 3) && waitedEnough) { t.over = 0; t.justSeeked = true; t.fixes = (t.fixes || 0) + 1; seekTile(t, pos + (t.lag || 0)); setStatus(t, 'lining up'); }
      else setStatus(t, (err > 0 ? 'ahead ' : 'behind ') + Math.abs(err).toFixed(1) + 's');
    } else { t.over = 0; setStatus(t, 'in sync'); }
  }
}, STEP_MS);

/* ---------- Sync bar ---------- */
function vodBarUpdate(rebuild) {
  const v = vodTiles();
  const had = document.body.classList.contains('has-vods');
  document.body.classList.toggle('has-vods', v.length > 0);
  if (had !== (v.length > 0)) [50, 400].forEach(ms => setTimeout(layout, ms));
  if (!v.length) return;
  const M = mainOf(), W = M && wallOf(M);
  const min = Math.min(...v.map(t => t.start - (t.off || 0))), max = Math.max(...v.map(t => t.start - (t.off || 0) + t.len));
  const range = $('#sbRange');
  range.min = Math.floor(min); range.max = Math.ceil(max);
  if (W != null && !barDragging) range.value = W;
  $('#sbTime').textContent = W != null ? new Date(W * 1000).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '–';
  $('#sbPos').textContent = M && curOf(M) != null ? (v.length > 1 ? 'Main: ' + nameOf((M.info || {}).user_login || '') + ' · ' : '') + hms(curOf(M)) + ' / ' + hms(M.len) : '';
  $('#sbPlay').innerHTML = M && !M.paused ? ICON.pause : ICON.play;
  $('#sbSync').classList.toggle('on', S.vodSync);
  $('#sbSync').style.display = v.length > 1 ? '' : 'none';
  $('#sbSync').title = S.vodSync ? 'The others follow the main stream. Click to let each play on its own' : 'Not synced. Click to make the others follow the main stream';
}
$('#sbPlay').onclick = vodPlayPause;
document.querySelectorAll('#syncBar [data-j]').forEach(b => { b.onclick = () => vodJump(+b.dataset.j); });
$('#sbRange').addEventListener('input', () => { barDragging = true; $('#sbTime').textContent = new Date($('#sbRange').value * 1000).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }); });
$('#sbRange').addEventListener('change', () => { barDragging = false; vodSeekTo(+$('#sbRange').value); });
$('#sbSync').onclick = () => {
  S.vodSync = !S.vodSync; store.set('vodsync', S.vodSync);
  if (S.vodSync) { syncNow(); toast('Synced: the others follow the main stream'); } else toast('Sync off: each one plays on its own');
  tiles.forEach(paint);
  vodBarUpdate();
};

/* ---------- Past broadcast picker ---------- */
const dayLabel = iso => {
  const d = new Date(iso), today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Math.round((today - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return (days === 0 ? 'Today' : days === 1 ? 'Yesterday' : days < 7 ? d.toLocaleDateString([], { weekday: 'long' }) : d.toLocaleDateString([], { day: 'numeric', month: 'short' })) + ' · ' + time;
};
async function openVods(login, tile) {
  const pop = $('#popVods');
  closePops();
  pop.innerHTML = `<h3>${avatar(login) ? avatar(login).replace('class="av ', 'class="av " style="width:20px;height:20px" ') : ''} ${esc(nameOf(login))} · past broadcasts<button data-x="1">Close</button></h3><div class="muted">Loading…</div>`;
  pop.classList.add('open');
  if (!S.token) { pop.querySelector('.muted').innerHTML = `Sign in with Twitch to see past broadcasts. <button class="lnk" onclick="signIn()">Sign in</button>`; return; }
  await loadUsers([login]);
  const id = users[login] && users[login].id;
  const j = id && await helix('videos?first=30&type=archive&user_id=' + id);
  if (!pop.classList.contains('open')) return;
  const list = (j && j.data) || [];
  // If other past broadcasts are playing, mark the ones that cover the same moment.
  const L = leaderOf(), W = L && wallOf(L);
  const covers = v => W != null && W >= Date.parse(v.created_at) / 1000 && W <= Date.parse(v.created_at) / 1000 + parseDur(v.duration);
  pop.innerHTML = `<h3>${esc(nameOf(login))} · past broadcasts<button data-x="1">Close</button></h3>` + (list.length ? list.map(v => `
    <div class="row click vrow" data-pick="${esc(v.id)}">
      <img class="thumb" src="${esc((v.thumbnail_url || '').replace('%{width}', 192).replace('%{height}', 108))}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">
      <div class="grow"><b>${esc(v.title || 'Untitled broadcast')}</b><small>${esc(dayLabel(v.created_at))} · ${esc(hms(parseDur(v.duration)))}</small>${covers(v) ? `<small class="same">● Same moment as ${esc(nameOf((L.info || {}).user_login || ''))}</small>` : ''}</div>
      ${tiles.some(t => t.vod === v.id) ? '<span class="on-tag">On</span>' : ''}
    </div>`).join('') : '<div class="muted">No past broadcasts. They may be turned off, or for subscribers only.</div>');
  pop.dataset.login = login;
  pop._tile = tile || null;
}
$('#popVods').addEventListener('click', e => {
  if (e.target.closest('[data-x]')) { closePops(); return; }
  const r = e.target.closest('[data-pick]'); if (!r) return;
  const ch = 'vod-' + r.dataset.pick, pop = $('#popVods');
  closePops();
  if (tiles.some(t => t.ch === ch)) { toast('That broadcast is already on'); return; }
  const old = pop._tile && tiles.includes(pop._tile) && !pop._tile.vod && isLive(pop._tile) !== true ? pop._tile : null;
  replaceOrAdd(old, ch);
});
// Swap an offline channel's tile for its past broadcast, in the same spot.
function replaceOrAdd(old, ch) {
  const idx = old ? tiles.indexOf(old) : -1;
  if (old) removeStream(old);
  if (!addStream(ch, true)) return;
  if (idx >= 0) { const t = tiles.pop(); tiles.splice(idx, 0, t); afterChange(); }
  toast('Playing the past broadcast' + (vodTiles().length > 1 && S.vodSync ? ', following the main stream' : ''));
}

vodBarUpdate(true);
