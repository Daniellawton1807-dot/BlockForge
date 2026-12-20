// Multiview: past broadcasts (VODs). A picker for a channel's recent broadcasts, and VOD sync:
// every VOD knows when it was recorded (created_at), so all VOD tiles are lined up by real-world time.
// A tile shows moment W at position  pos = W - start + off  (off = the tile's own nudge, in seconds).

const vnum = f => { try { const v = f(); return typeof v === 'number' && isFinite(v) ? v : null; } catch { return null; } };
const vodOff = store.get('vodoff', {});
if (S.vodSync === undefined) S.vodSync = store.get('vodsync', true);
S.vodLeader = null;
let barDragging = false;

const parseDur = s => { const m = /(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/.exec(s || '') || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };
const hms = x => { x = Math.max(0, Math.floor(x)); const h = Math.floor(x / 3600), m = Math.floor(x / 60) % 60, s = x % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
function vodTiles() { return tiles.filter(t => t.vod && t.start); }
function curOf(t) { return vnum(() => t.player.getCurrentTime()); }
function wallOf(t) { const c = curOf(t); return c == null ? null : t.start + c - (t.off || 0); }
function leaderOf() {
  const all = vodTiles(), v = all.filter(t => !t.outside).length ? all.filter(t => !t.outside) : all;
  return v.find(t => t.ch === S.vodLeader) || v.find(t => !t.muted) || v[0] || null;
}
function busy(t) { return (t.ourSeek || 0) > Date.now(); }

function vodOnInfo(t) {
  t.start = Date.parse(t.info.created_at) / 1000;
  t.len = parseDur(t.info.duration);
  t.off = vodOff[t.vod] || 0;
  t.needAlign = true;
  vodBarUpdate(true);
}
// When a new VOD starts playing, put it at the same moment as the others.
function vodOnPlaying(t) {
  if (!t.needAlign || !t.start) return;
  t.needAlign = false;
  if (!S.vodSync) return;
  const L = leaderOf();
  if (!L || L === t) return;
  const W = wallOf(L);
  if (W != null) placeAt(t, W, !L.paused);
}
// Scrubbing a VOD with Twitch's own controls makes it the one the others follow.
function vodOnSeek(t) {
  if (busy(t) || !S.vodSync) return;
  if (t.outside) { t.outside = false; t.player.play(); paint(t); }
  S.vodLeader = t.ch;
  setTimeout(syncNow, 700);
}
function seekTile(t, pos) { t.ourSeek = Date.now() + 2500; t.player.seek(Math.max(0, pos)); }
function placeAt(t, W, play) {
  const pos = W - t.start + (t.off || 0);
  if (pos < 0 || pos > t.len - 2) {
    if (!t.outside) { t.outside = true; t.player.pause(); paint(t); }
    return;
  }
  if (t.outside) { t.outside = false; paint(t); }
  seekTile(t, pos);
  if (play) t.player.play(); else t.player.pause();
}
function syncNow() {
  const L = leaderOf(); if (!L) return;
  const W = wallOf(L); if (W == null) return;
  vodTiles().forEach(t => { if (t !== L) placeAt(t, W, !L.paused); });
  vodBarUpdate();
}
// Jump every VOD by the same amount (keeps them in step).
function vodJump(d) {
  const v = vodTiles(); if (!v.length) return;
  if (!S.vodSync) { v.forEach(t => { const c = curOf(t); if (c != null) seekTile(t, c + d); }); return; }
  const L = leaderOf(), W = wallOf(L);
  if (W == null) return;
  vodSeekTo(W + d);
  toast((d > 0 ? '+' : '−') + Math.abs(d) + 's on ' + (v.length > 1 ? 'all past broadcasts' : 'the past broadcast'));
}
function vodSeekTo(W) {
  const L = leaderOf(); const play = L && !L.paused;
  vodTiles().forEach(t => placeAt(t, W, play));
  vodBarUpdate();
}
function vodPlayPause() {
  const v = vodTiles(); if (!v.length) return;
  const L = leaderOf(), pause = !L.paused;
  v.forEach(t => { if (t.outside) return; pause ? t.player.pause() : t.player.play(); t.paused = pause; paint(t); });
  if (!pause) setTimeout(syncNow, 1200);
  vodBarUpdate();
}
// Pausing one synced VOD pauses them all.
const togglePauseSingle = togglePause;
togglePause = function (t) {
  if (t.vod && S.vodSync && vodTiles().length > 1) { S.vodLeader = t.ch; vodPlayPause(); }
  else togglePauseSingle(t);
};
function nudge(t, d) {
  t.off = (t.off || 0) + d;
  vodOff[t.vod] = t.off; store.set('vodoff', vodOff);
  const c = curOf(t);
  if (c != null) seekTile(t, c + d);
  paint(t);
  toast(`${nameOf((t.info || {}).user_login || '')}: ${t.off > 0 ? '+' : ''}${t.off}s`);
}

// Keep them together: every 2 s, pull any VOD that has drifted more than 1.5 s back in line.
setInterval(() => {
  vodBarUpdate();
  if (!S.vodSync || document.hidden) return;
  const v = vodTiles(); if (v.length < 2) return;
  const L = leaderOf(); if (!L || busy(L)) return;
  if (L.paused) { v.forEach(t => { if (t !== L && !t.paused && !t.outside) { t.player.pause(); } }); return; }
  const W = wallOf(L); if (W == null) return;
  for (const t of v) {
    if (t === L || busy(t)) continue;
    const pos = W - t.start + (t.off || 0);
    if (pos < 0 || pos > t.len - 2) { if (!t.outside) { t.outside = true; t.player.pause(); paint(t); } continue; }
    if (t.outside) { t.outside = false; paint(t); seekTile(t, pos); t.player.play(); continue; }
    const c = curOf(t);
    if (c == null) continue;
    if (Math.abs(c - pos) > 1.5) seekTile(t, pos);
    if (t.paused) t.player.play();
  }
}, 2000);

/* ---------- Sync bar ---------- */
function vodBarUpdate(rebuild) {
  const v = vodTiles();
  const bar = $('#syncBar');
  const had = document.body.classList.contains('has-vods');
  document.body.classList.toggle('has-vods', v.length > 0);
  if (had !== (v.length > 0)) [50, 400].forEach(ms => setTimeout(layout, ms));
  if (!v.length) return;
  const L = leaderOf(), W = L && wallOf(L);
  const min = Math.min(...v.map(t => t.start - (t.off || 0))), max = Math.max(...v.map(t => t.start - (t.off || 0) + t.len));
  const range = $('#sbRange');
  range.min = Math.floor(min); range.max = Math.ceil(max);
  if (W != null && !barDragging) range.value = W;
  $('#sbTime').textContent = W != null ? new Date(W * 1000).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '–';
  $('#sbPos').textContent = L && curOf(L) != null ? hms(curOf(L)) + ' / ' + hms(L.len) : '';
  $('#sbPlay').innerHTML = L && !L.paused ? ICON.pause : ICON.play;
  $('#sbSync').classList.toggle('on', S.vodSync);
  $('#sbSync').style.display = v.length > 1 ? '' : 'none';
  $('#sbSync').title = S.vodSync ? 'Synced by the time they were recorded. Click to unlink' : 'Not synced. Click to line them up by real time';
}
$('#sbPlay').onclick = vodPlayPause;
document.querySelectorAll('#syncBar [data-j]').forEach(b => { b.onclick = () => vodJump(+b.dataset.j); });
$('#sbRange').addEventListener('input', () => { barDragging = true; $('#sbTime').textContent = new Date($('#sbRange').value * 1000).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }); });
$('#sbRange').addEventListener('change', () => { barDragging = false; if (S.vodSync) vodSeekTo(+$('#sbRange').value); else { const L = leaderOf(); if (L) placeAt(L, +$('#sbRange').value, !L.paused); } });
$('#sbSync').onclick = () => {
  S.vodSync = !S.vodSync; store.set('vodsync', S.vodSync);
  if (S.vodSync) { syncNow(); toast('Past broadcasts synced by real time'); } else toast('Sync off: each one plays on its own');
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
  toast('Playing the past broadcast' + (vodTiles().length > 1 && S.vodSync ? ', synced with the others' : ''));
}

vodBarUpdate(true);
