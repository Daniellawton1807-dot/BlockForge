// Multiview: the watching side (tiles, layouts, mixer, chat, sign-in, suggestions).
// Shares globals with home.js (the Twitch-style home/browse pages), which loads after this.
const $ = s => document.querySelector(s);
const host = location.hostname;
const CLIENT_ID = '195f1xynpg0jsluwcojpet5mrmdm7t';      // public Twitch app id (not a secret)
const REDIRECT = location.origin + location.pathname.replace(/[^/]*$/, '');   // e.g. https://twitch.danielvault.uk/
const COLORS = ['#a78bfa', '#7dd3fc', '#3ddc97', '#ffb454', '#ff8fab', '#f9f871', '#5eead4', '#fca5a5', '#c4b5fd'];
const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 4h3v16H7zM14 4h3v16h-3z" fill="currentColor" stroke="none"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6M16 9l6 6"/></svg>',
  focus: '<svg viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/></svg>',
  history: '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></svg>',
  twitch: '<svg viewBox="0 0 24 24"><path d="M4 3 3 7v12h4v3h3l3-3h4l5-5V3zM20 13l-3 3h-4l-3 3v-3H7V5h13z" fill="currentColor" stroke="none"/><path d="M11 8v4M16 8v4"/></svg>',
};
const LAYOUTS = [
  ['grid', 'Auto grid', '<svg viewBox="0 0 42 28"><rect x="1" y="1" width="19" height="12" rx="2"/><rect x="22" y="1" width="19" height="12" rx="2"/><rect x="1" y="15" width="19" height="12" rx="2"/><rect x="22" y="15" width="19" height="12" rx="2"/></svg>'],
  ['focus', 'Focus', '<svg viewBox="0 0 42 28"><rect x="1" y="1" width="28" height="26" rx="2"/><rect x="31" y="1" width="10" height="8" rx="2"/><rect x="31" y="10" width="10" height="8" rx="2"/><rect x="31" y="19" width="10" height="8" rx="2"/></svg>'],
  ['row', 'Side by side', '<svg viewBox="0 0 42 28"><rect x="1" y="8" width="12" height="12" rx="2"/><rect x="15" y="8" width="12" height="12" rx="2"/><rect x="29" y="8" width="12" height="12" rx="2"/></svg>'],
  ['stack', 'Stacked', '<svg viewBox="0 0 42 28"><rect x="11" y="1" width="20" height="8" rx="2"/><rect x="11" y="10" width="20" height="8" rx="2"/><rect x="11" y="19" width="20" height="8" rx="2"/></svg>'],
];

const store = {
  get(k, d) { try { const v = localStorage.getItem('mv-' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('mv-' + k, JSON.stringify(v)); } catch {} },
};
const S = {
  layout: store.get('layout', 'grid'), focus: null, chat: store.get('chat', false), split: store.get('split', 0.27),
  follow: store.get('follow2', false), saver: store.get('saver', true), keywords: store.get('keywords', ''),
  vols: store.get('vols', {}), groups: store.get('groups', {}), recent: store.get('recent', []), active: store.get('active', null),
  chatHide: new Set(), dismissed: new Set(),
  token: store.get('token', null), me: store.get('me', null),
};
// Old groups were plain lists; now { list, auto }.
for (const k in S.groups) if (Array.isArray(S.groups[k])) S.groups[k] = { list: S.groups[k], auto: false };
const users = store.get('users', {});   // login -> { name, avatar, id }
const live = {};                        // login -> stream info, or false when offline
let followed = [];                      // live streams from followed channels
const tiles = [];
const vodInfo = {};

const clean = s => {
  s = String(s || '').trim();
  const v = s.match(/twitch\.tv\/videos\/(\d+)/) || s.match(/^vod-(\d+)$/);
  if (v) return 'vod-' + v[1];
  const m = s.match(/twitch\.tv\/([A-Za-z0-9_]{2,25})/);
  if (m) s = m[1];
  s = s.replace(/^@/, '').toLowerCase();
  return /^[a-z0-9_]{2,25}$/.test(s) && !['videos', 'directory', 'settings'].includes(s) ? s : null;
};
const color = ch => COLORS[[...ch].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % COLORS.length];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kfmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : String(n);
const up = iso => { const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60000)); return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm'; };
const avatar = (login, cls = '') => { const u = users[login]; return u && u.avatar ? `<img class="av ${cls}" src="${esc(u.avatar)}" alt="" loading="lazy">` : ''; };
const nameOf = login => (users[login] && users[login].name) || login;
function toast(text, action, fn, ms = 2200) {
  const el = $('#toast');
  el.firstElementChild.textContent = text;
  const b = el.lastElementChild; b.textContent = action || ''; b.onclick = () => { el.classList.remove('show'); fn && fn(); };
  el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), action ? 8000 : ms);
}

/* ---------- Twitch sign-in + API (browser talks to Twitch directly; no secret needed) ---------- */
function signIn() {
  const state = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try { sessionStorage.setItem('mv-oauth', JSON.stringify({ state, back: location.search + (location.hash.startsWith('#/') ? location.hash : '') })); } catch {}
  location.href = 'https://id.twitch.tv/oauth2/authorize?' + new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: REDIRECT, response_type: 'token', scope: 'user:read:follows', state });
}
function signOut() {
  if (S.token) fetch('https://id.twitch.tv/oauth2/revoke', { method: 'POST', body: new URLSearchParams({ client_id: CLIENT_ID, token: S.token }) }).catch(() => {});
  S.token = null; S.me = null; store.set('token', null); store.set('me', null); followed = [];
  paintFollowCount(); renderMore(); renderEmpty(); toast('Signed out of Twitch');
}
function takeTokenFromUrl() {
  // Twitch returns the token in the #hash, but errors in the ?query.
  const qs = new URLSearchParams(location.search);
  if (!location.hash.includes('access_token') && !location.hash.includes('error') && !qs.get('error')) return;
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.get('error') && qs.get('error')) { h.set('error', qs.get('error')); h.set('error_description', qs.get('error_description') || ''); }
  let saved = {}; try { saved = JSON.parse(sessionStorage.getItem('mv-oauth') || '{}'); sessionStorage.removeItem('mv-oauth'); } catch {}
  if (h.get('access_token') && h.get('state') && h.get('state') === saved.state) { S.token = h.get('access_token'); store.set('token', S.token); setTimeout(() => toast('Signed in with Twitch'), 600); }
  else if (h.get('error')) {
    const why = (h.get('error_description') || h.get('error')).replace(/\+/g, ' ');
    const hint = /redirect/i.test(why) ? ` Add ${REDIRECT} to the OAuth Redirect URLs of your app at dev.twitch.tv.` : '';
    setTimeout(() => toast('Twitch sign-in failed: ' + why + '.' + hint, 'OK', null), 600);
  }
  else if (h.get('access_token')) setTimeout(() => toast('Sign-in check failed, please try again'), 600);
  history.replaceState(null, '', location.pathname + (saved.back || ''));
}
async function validate() {
  if (!S.token) return false;
  try {
    const r = await fetch('https://id.twitch.tv/oauth2/validate', { headers: { Authorization: 'OAuth ' + S.token } });
    if (!r.ok) throw 0;
    const j = await r.json();
    S.me = { login: j.login, id: j.user_id }; store.set('me', S.me);
    return true;
  } catch { S.token = null; S.me = null; store.set('token', null); store.set('me', null); return false; }
}
async function helix(path) {
  if (!S.token) return null;
  try {
    const r = await fetch('https://api.twitch.tv/helix/' + path, { headers: { 'Client-Id': CLIENT_ID, Authorization: 'Bearer ' + S.token } });
    if (r.status === 401) { S.token = null; store.set('token', null); renderMore(); toast('Twitch sign-in expired', 'Sign in', signIn); return null; }
    return r.ok ? r.json() : null;
  } catch { return null; }
}
async function loadUsers(logins) {
  const need = [...new Set(logins)].filter(l => l && !users[l]);
  for (let i = 0; i < need.length; i += 100) {
    const j = await helix('users?' + need.slice(i, i + 100).map(l => 'login=' + encodeURIComponent(l)).join('&'));
    if (!j) return;
    j.data.forEach(u => { users[u.login] = { name: u.display_name, avatar: u.profile_image_url, id: u.id }; });
  }
  if (need.length) store.set('users', users);
}
function watchedLogins() {
  const set = new Set(tiles.filter(t => !t.vod).map(t => t.ch));
  S.recent.forEach(c => set.add(c));
  Object.values(S.groups).forEach(g => g.list.forEach(c => set.add(c)));
  return [...set].slice(0, 100);
}
async function pollLive() {
  if (!S.token || document.hidden) return;
  const logins = watchedLogins();
  if (!logins.length) return;
  const j = await helix('streams?first=100&' + logins.map(l => 'user_login=' + encodeURIComponent(l)).join('&'));
  if (!j) return;
  const was = { ...live };
  logins.forEach(l => { live[l] = false; });
  j.data.forEach(s => { live[s.user_login] = { title: s.title, game: s.game_name, viewers: s.viewer_count, started: s.started_at, thumb: s.thumbnail_url }; });
  await loadUsers(logins);
  tiles.forEach(paint);
  if (!S.loading) smartGroup(was);
  renderEmpty(); renderSuggIfOpen();
}
async function pollFollowed() {
  if (!S.token || !S.me || document.hidden) return;
  const j = await helix('streams/followed?first=100&user_id=' + S.me.id);
  if (!j) return;
  followed = j.data.sort((a, b) => b.viewer_count - a.viewer_count);
  followed.forEach(s => { live[s.user_login] = { title: s.title, game: s.game_name, viewers: s.viewer_count, started: s.started_at, thumb: s.thumbnail_url }; });
  await loadUsers(followed.map(s => s.user_login));
  paintFollowCount();
  if ($('#popFollow').classList.contains('open')) renderFollow();
  renderEmpty();
}
function paintFollowCount() { const c = $('#followCount'); c.textContent = followed.length; c.classList.toggle('show', followed.length > 0); }

/* ---------- Tiles ---------- */
function addStream(ch, quiet) {
  ch = clean(ch);
  if (!ch) { if (!quiet) toast("That doesn't look like a Twitch channel"); return false; }
  if (tiles.some(t => t.ch === ch)) { if (!quiet) toast(nameOf(ch) + ' is already on'); return false; }
  if (tiles.length >= 9) { toast('Nine streams is the limit'); return false; }
  S.dismissed.delete(ch);
  const el = document.createElement('div');
  el.className = 'tile';
  el.innerHTML = `<div class="frame" id="f-${ch}"></div>
    <div class="ctl">
      <div class="who" draggable="true" title="Drag onto another stream to swap · click to make big"><span class="avs"></span><i class="dot"></i><div class="nm"><b>${ch}</b><small class="meta"></small><small class="ttl"></small></div></div>
      <div class="btns">
        <button class="ib" data-a="pp" title="Pause / play">${ICON.pause}</button>
        <div class="vol"><button class="ib" data-a="mute" title="Mute / unmute">${ICON.mute}</button><input type="range" min="0" max="100" step="1" aria-label="Volume for ${ch}"></div>
        ${ch.startsWith('vod-')
          ? `<button class="ib opt mainbtn" data-a="main" title="Make this the main stream (the others follow it)">${ICON.star}</button><button class="ib opt nudge" data-a="nudge" data-d="-0.5" title="Move only this one back 0.5 s (Shift: 1 s)">−0.5</button><button class="ib opt nudge" data-a="nudge" data-d="0.5" title="Move only this one ahead 0.5 s (Shift: 1 s)">+0.5</button>`
          : `<button class="ib opt" data-a="vods" title="Past broadcasts">${ICON.history}</button>`}
        <button class="ib opt" data-a="focus" title="Make big">${ICON.focus}</button>
        <button class="ib" data-a="rm" title="Remove">${ICON.close}</button>
      </div>
    </div>
    <button class="offbtn" data-a="vods">${ICON.history} Past broadcasts</button>
    <div class="badge"></div>`;
  $('#stage').appendChild(el);
  const t = { ch, el, muted: true, vol: S.vols[ch] ?? 0.5, paused: false, playerLive: null, ready: false };
  tiles.push(t);
  el.querySelector('input').value = Math.round(t.vol * 100);
  t.vod = ch.startsWith('vod-') ? ch.slice(4) : null;
  t.player = new Twitch.Player('f-' + ch, { ...(t.vod ? { video: 'v' + t.vod } : { channel: ch }), parent: [host], muted: true, autoplay: true, width: '100%', height: '100%' });
  if (t.vod) helix('videos?id=' + t.vod).then(j => { const v = j && j.data[0]; if (v) { t.info = v; vodInfo[ch] = v; vodOnInfo(t); loadUsers([v.user_login]).then(() => paint(t)); } });
  const P = Twitch.Player;
  t.player.addEventListener(P.READY, () => { t.ready = true; t.player.setVolume(t.vol); applyQuality(); });
  t.player.addEventListener(P.ONLINE, () => { t.playerLive = true; paint(t); });
  t.player.addEventListener(P.OFFLINE, () => { t.playerLive = false; paint(t); });
  t.player.addEventListener(P.PLAYING, () => { t.paused = false; t.playerLive = true; paint(t); if (t.vod) vodOnPlaying(t); });
  if (t.vod) t.player.addEventListener(P.SEEK, () => vodOnSeek(t));
  t.player.addEventListener(P.PAUSE, () => { t.paused = true; paint(t); if (t.vod && typeof vodOnPause === 'function') vodOnPause(t); });
  wireTile(t);
  paint(t);
  remember(ch);
  afterChange();
  if (!quiet) toast('Added ' + nameOf(ch));
  if (S.token && !t.vod && live[ch] === undefined) pollLive();
  return true;
}

function wireTile(t) {
  const el = t.el;
  el.querySelector('.ctl').addEventListener('click', e => {
    const b = e.target.closest('[data-a]');
    if (!b) { if (e.target.closest('.who')) setFocus(t); return; }
    const a = b.dataset.a;
    if (a === 'pp') togglePause(t);
    if (a === 'mute') setMuted(t, !t.muted);
    if (a === 'focus') setFocus(t);
    if (a === 'rm') removeStream(t, true);
    if (a === 'nudge') nudge(t, +b.dataset.d * (e.shiftKey ? 2 : 1));
    if (a === 'main') setMain(t);
    if (a === 'vods') { e.stopPropagation(); openVods(t.ch, t); }
  });
  el.querySelector('.offbtn').addEventListener('click', e => { e.stopPropagation(); openVods(t.ch, t); });
  const range = el.querySelector('input');
  range.addEventListener('input', () => setVol(t, range.value / 100, false));
  const who = el.querySelector('.who');
  who.addEventListener('dragstart', e => { e.dataTransfer.setData('text/mv', t.ch); e.dataTransfer.effectAllowed = 'move'; });
  el.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('text/mv')) { e.preventDefault(); el.classList.add('dragover'); } });
  el.addEventListener('dragleave', () => el.classList.remove('dragover'));
  el.addEventListener('drop', e => {
    e.preventDefault(); el.classList.remove('dragover');
    const from = tiles.findIndex(x => x.ch === e.dataTransfer.getData('text/mv')), to = tiles.indexOf(t);
    if (from < 0 || from === to) return;
    [tiles[from], tiles[to]] = [tiles[to], tiles[from]];
    afterChange();
  });
}

function isLive(t) { if (t.vod) return null; const l = live[t.ch]; return l ? true : l === false ? (t.playerLive === true) : t.playerLive; }
function paint(t) {
  const el = t.el, info = live[t.ch], on = isLive(t);
  const v = t.vod && (t.info || vodInfo[t.ch]), owner = v ? v.user_login : t.ch;
  el.querySelector('.avs').innerHTML = avatar(owner, on ? 'live' : '');
  el.querySelector('.dot').style.display = users[owner] ? 'none' : '';
  el.querySelector('.dot').className = 'dot' + (on ? ' live' : '');
  el.querySelector('.nm b').textContent = v ? nameOf(v.user_login) + ' · Past broadcast' : t.vod ? 'Past broadcast' : nameOf(t.ch);
  el.querySelector('.meta').textContent = v ? [v.duration.replace(/(\d+)h(\d+)m(\d+)s/, (_, h, m, s) => `${h}:${m.padStart(2, '0')}:${s.padStart(2, '0')}`), new Date(v.created_at).toLocaleDateString(), t.off ? 'offset ' + (typeof fmtOff === 'function' ? fmtOff(t.off) : t.off + 's') : '', t.sync || ''].filter(Boolean).join(' · ') : info ? [info.game, info.viewers != null ? kfmt(info.viewers) + ' watching' : '', info.started ? up(info.started) : ''].filter(Boolean).filter(Boolean).join(' · ') : (on === false ? 'Offline' : '');
  el.querySelector('.ttl').textContent = v ? v.title : info ? info.title : '';
  el.querySelector('.who').title = (info ? info.title + '\n' : '') + 'Drag onto another stream to swap · click to make big';
  el.querySelector('[data-a="pp"]').innerHTML = t.paused ? ICON.play : ICON.pause;
  el.querySelector('[data-a="mute"]').innerHTML = t.muted ? ICON.mute : ICON.vol;
  el.querySelector('[data-a="mute"]').classList.toggle('hot', !t.muted);
  el.querySelector('input').value = Math.round(t.vol * 100);
  el.classList.toggle('audio', !t.muted);
  el.classList.toggle('offline', on === false);
  el.classList.toggle('paused', t.paused && on !== false);
  el.classList.toggle('outside', !!t.outside);
  el.classList.toggle('vmain', !!t.vod && S.vodMain === t.ch && S.vodSync !== false && typeof vodTiles === 'function' && vodTiles().length > 1);
  el.querySelector('.badge').textContent = t.outside ? 'Not streaming at this moment' : on === false ? 'Offline' : t.paused ? 'Paused' : '';
  if ($('#popMixer').classList.contains('open')) renderMixer();
}

function setMuted(t, muted, noFollow) {
  if (!muted && S.follow && !noFollow) tiles.forEach(o => { if (o !== t && !o.muted) { o.muted = true; o.player.setMuted(true); paint(o); } });
  t.muted = muted;
  t.player.setMuted(muted);
  if (!muted) { if (t.vol === 0) t.vol = 0.5; t.player.setVolume(t.vol); }
  paint(t);
}
function setVol(t, v, noFollow) {
  t.vol = v;
  if (t.ready) t.player.setVolume(v);
  S.vols[t.ch] = v; store.set('vols', S.vols);
  if (v > 0 && t.muted) setMuted(t, false, noFollow); else if (v === 0 && !t.muted) setMuted(t, true); else paint(t);
}
function togglePause(t) { t.paused ? t.player.play() : t.player.pause(); t.paused = !t.paused; paint(t); }
function removeStream(t, byUser) {
  if (!tiles.includes(t)) return;
  tiles.splice(tiles.indexOf(t), 1);
  if (byUser) S.dismissed.add(t.ch);
  t.el.classList.add('gone');
  setTimeout(() => t.el.remove(), 220);
  document.querySelector(`#tabs [data-ch="${t.ch}"]`)?.remove();
  document.getElementById('pane-' + t.ch)?.remove();
  if (S.focus === t.ch) S.focus = null;
  afterChange();
}
function setFocus(t) {
  S.focus = t.ch;
  if (S.layout !== 'focus') setLayout('focus'); else { layout(); applyQuality(); }
}
function remember(ch) { if (ch.startsWith('vod-')) return; S.recent = [ch, ...S.recent.filter(c => c !== ch)].slice(0, 16); store.set('recent', S.recent); }

function afterChange() {
  const q = tiles.map(t => t.ch).join(',');
  history.replaceState(null, '', (q ? '?c=' + q : location.pathname) + location.hash);
  document.title = tiles.length ? 'Multiview · ' + tiles.map(t => nameOf(t.ch)).join(', ') : 'Multiview';
  if (!tiles.length && S.active) setActive(null);
  syncChat(); layout(); applyQuality();
  if (typeof homeTilesChanged === 'function') homeTilesChanged();
  if (typeof vodBarUpdate === 'function') vodBarUpdate(true);
}

/* ---------- Layout ---------- */
const GAP = 8, PAD = 8;
function bestGrid(n, w, h, force) {
  let best = { tw: 0, cols: 1, rows: 1, th: 0 };
  const range = force ? [force] : Array.from({ length: n }, (_, i) => i + 1);
  for (const cols of range) {
    const rows = Math.ceil(n / cols);
    let tw = (w - GAP * (cols - 1)) / cols, th = tw * 9 / 16;
    const maxH = (h - GAP * (rows - 1)) / rows;
    if (th > maxH) { th = maxH; tw = th * 16 / 9; }
    if (tw > best.tw) best = { cols, rows, tw, th };
  }
  return best;
}
function place(t, x, y, w, h) {
  Object.assign(t.el.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px' });
  t.el.classList.toggle('small', w < 440);
}
function flow(list, g, x0, y0, W, H) {
  const totalH = g.rows * g.th + (g.rows - 1) * GAP;
  list.forEach((t, i) => {
    const r = Math.floor(i / g.cols), c = i % g.cols;
    const inRow = Math.min(g.cols, list.length - r * g.cols);
    const rowW = inRow * g.tw + (inRow - 1) * GAP;
    place(t, x0 + (W - rowW) / 2 + c * (g.tw + GAP), y0 + (H - totalH) / 2 + r * (g.th + GAP), g.tw, g.th);
  });
}
function layout() {
  const st = $('#stage').getBoundingClientRect();
  const W = st.width - PAD * 2, H = st.height - PAD * 2, n = tiles.length;
  const split = $('#split'); split.style.display = 'none';
  if (!n) return;
  const L = S.layout;
  if (L === 'row') return flow(tiles, bestGrid(n, W, H, n), PAD, PAD, W, H);
  if (L === 'stack') return flow(tiles, bestGrid(n, W, H, 1), PAD, PAD, W, H);
  const focus = L === 'focus' && n > 1 ? tiles.find(t => t.ch === S.focus) || tiles[0] : null;
  if (!focus) return flow(tiles, bestGrid(n, W, H), PAD, PAD, W, H);
  S.focus = focus.ch;
  const others = tiles.filter(t => t !== focus);
  if (W / H > 1.25) {
    // Big stream on the left, the rest on the right; the bar between them resizes.
    const sideW = Math.max(200, Math.min(W * 0.55, W * S.split));
    let mw = W - sideW - GAP, mh = mw * 9 / 16;
    if (mh > H) { mh = H; mw = mh * 16 / 9; }
    const g = bestGrid(others.length, sideW, H);
    const blockW = g.cols * g.tw + (g.cols - 1) * GAP;
    const x0 = PAD + (W - (mw + GAP + blockW)) / 2;
    place(focus, x0, PAD + (H - mh) / 2, mw, mh);
    flow(others, g, x0 + mw + GAP, PAD, blockW, H);
    Object.assign(split.style, { display: 'block', left: (x0 + mw + GAP / 2) + 'px', top: (PAD + (H - mh) / 2) + 'px', height: mh + 'px' });
  } else {
    let mw = W, mh = mw * 9 / 16;
    const restH = Math.max(H * 0.3, H - mh - GAP);
    if (mh > H - restH - GAP) { mh = H - restH - GAP; mw = mh * 16 / 9; }
    place(focus, PAD + (W - mw) / 2, PAD, mw, mh);
    flow(others, bestGrid(others.length, W, H - mh - GAP), PAD, PAD + mh + GAP, W, H - mh - GAP);
  }
}
function setLayout(l) {
  S.layout = l; store.set('layout', l);
  renderLayouts(); layout(); applyQuality();
}
function renderLayouts() {
  $('#layList').innerHTML = LAYOUTS.map(([k, name, svg]) => `<button data-l="${k}" class="${S.layout === k ? 'on' : ''}">${svg}${name}</button>`).join('');
  const cur = LAYOUTS.find(x => x[0] === S.layout);
  $('#bLayout .lbl').textContent = cur ? cur[1] : 'Layout';
}
$('#layList').addEventListener('click', e => { const b = e.target.closest('[data-l]'); if (b) { setLayout(b.dataset.l); closePops(); } });
// Drag the bar in Focus to resize the big stream. A shield stops the iframes swallowing the mouse.
$('#split').addEventListener('pointerdown', e => {
  e.preventDefault();
  document.body.classList.add('dragging');
  const st = $('#stage').getBoundingClientRect();
  const move = ev => { S.split = Math.min(0.55, Math.max(0.12, (st.right - PAD - ev.clientX) / (st.width - PAD * 2))); layout(); };
  const upH = () => { document.body.classList.remove('dragging'); store.set('split', S.split); removeEventListener('pointermove', move); removeEventListener('pointerup', upH); applyQuality(); };
  addEventListener('pointermove', move); addEventListener('pointerup', upH);
});
function applyQuality() {
  const focusOn = S.layout === 'focus' && tiles.length > 1;
  for (const t of tiles) {
    if (!t.ready) continue;
    let want = 'auto';
    if (focusOn && S.saver && t.ch !== S.focus) {
      let qs = []; try { qs = t.player.getQualities() || []; } catch {}
      const pick = qs.find(q => /^480p/.test(q.group || q.name)) || qs.find(q => /^360p/.test(q.group || q.name));
      if (pick) want = pick.group;
    }
    if (t.q !== want) { try { t.player.setQuality(want); t.q = want; } catch {} }
  }
}
addEventListener('resize', () => { clearTimeout(layout.t); layout.t = setTimeout(layout, 60); });
$('#stage').addEventListener('transitionend', e => { if (e.target.id === 'stage') layout(); });

/* ---------- Theatre ---------- */
function setTheatre(on) {
  document.body.classList.toggle('theatre', on);
  $('#bTheatre').classList.toggle('on', on);
  closePops();
  try {
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  } catch {}
  if (on) toast('Theatre mode: move to the top edge for the menu, T or Esc to leave');
  setTimeout(layout, 320);
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('theatre')) setTheatre(false); });
let peekT;
$('#hot').addEventListener('mouseenter', () => { document.body.classList.add('peek'); clearTimeout(peekT); });
$('#top').addEventListener('mouseenter', () => clearTimeout(peekT));
$('#top').addEventListener('mouseleave', () => { peekT = setTimeout(() => { if (!document.querySelector('.pop.open') && !$('#sugg').classList.contains('open')) document.body.classList.remove('peek'); }, 1200); });

/* ---------- Mixer ---------- */
function renderMixer() {
  const el = $('#mixList');
  if (!tiles.length) { el.innerHTML = '<div class="muted">No streams yet.</div>'; return; }
  const focused = document.activeElement && el.contains(document.activeElement) ? document.activeElement.dataset.ch : null;
  if (focused) {
    // Don't rebuild under a slider being dragged; just update the others.
    tiles.forEach(t => { const r = el.querySelector(`[data-row="${t.ch}"]`); if (!r) return; r.querySelector('.pct').textContent = t.muted ? 'off' : Math.round(t.vol * 100) + '%'; r.querySelector('[data-m]').innerHTML = t.muted ? ICON.mute : ICON.vol; r.querySelector('[data-m]').classList.toggle('hot', !t.muted); });
    return;
  }
  el.innerHTML = tiles.map(t => `<div class="row" data-row="${t.ch}">
      ${avatar(t.ch) || `<i class="dot" style="background:${color(t.ch)}"></i>`}
      <div style="width:84px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(nameOf(t.ch))}</div>
      <button class="ib ${t.muted ? '' : 'hot'}" data-m="${t.ch}" title="Mute / unmute">${t.muted ? ICON.mute : ICON.vol}</button>
      <input type="range" min="0" max="100" value="${Math.round(t.vol * 100)}" data-ch="${t.ch}" aria-label="Volume for ${t.ch}">
      <span class="pct">${t.muted ? 'off' : Math.round(t.vol * 100) + '%'}</span>
    </div>`).join('') + `<div class="row"><button class="btn ghost" id="mixSolo" style="flex:1;justify-content:center">Mute all</button></div>`;
}
$('#mixList').addEventListener('input', e => { const t = tiles.find(x => x.ch === e.target.dataset.ch); if (t) setVol(t, e.target.value / 100, true); });
$('#mixList').addEventListener('click', e => {
  if (e.target.closest('#mixSolo')) { tiles.forEach(t => !t.muted && setMuted(t, true)); renderMixer(); return; }
  const b = e.target.closest('[data-m]'); if (!b) return;
  const t = tiles.find(x => x.ch === b.dataset.m); if (t) { setMuted(t, !t.muted, true); renderMixer(); }
});

/* ---------- Suggestions while typing ---------- */
let suggItems = [], suggSel = -1, suggQ = '', searchSeq = 0;
const input = $('#addInput');
function suggRow(login, extra) {
  const info = live[login];
  const sub = info ? `<small class="lv">● Live · ${esc(info.game || 'Streaming')}${info.viewers != null ? ' · ' + kfmt(info.viewers) : ''}</small>` : extra ? `<small>${esc(extra)}</small>` : (info === false ? '<small>Offline</small>' : '');
  const on = tiles.some(t => t.ch === login);
  return `${avatar(login, info ? 'live' : '') || '<span class="av" style="display:inline-block;width:28px;height:28px;border-radius:50%;background:var(--card-2)"></span>'}
    <div class="grow"><b>${esc(nameOf(login))}</b>${sub}</div>${on ? '<span class="tag">on</span>' : ''}`;
}
function renderSugg(results) {
  const q = suggQ;
  const local = [...new Set([...followed.map(s => s.user_login), ...S.recent])];
  const match = l => !q || l.includes(q) || nameOf(l).toLowerCase().includes(q);
  let sections = [];
  const mine = local.filter(match).slice(0, q ? 4 : 8);
  if (mine.length) sections.push([q ? 'Yours' : (followed.length ? 'Live & recent' : 'Recent'), mine.map(l => ({ login: l }))]);
  if (results && results.length) sections.push(['Channels', results.filter(r => !r.cat && !mine.includes(r.login)).slice(0, 7)]);
  if (results && results.some(r => r.cat)) sections.push(['Categories', results.filter(r => r.cat).slice(0, 4)]);
  suggItems = []; let html = '';
  for (const [title, list] of sections) {
    if (!list.length) continue;
    html += `<div class="sghead">${title}</div>`;
    for (const it of list) { html += `<div class="sg" role="option" data-i="${suggItems.length}">${it.cat ? catRow(it) : suggRow(it.login, it.extra)}</div>`; suggItems.push(it); }
  }
  if (!S.token && q) html += `<div class="sg" data-signin="1"><span style="width:28px;display:grid;place-items:center;color:#bf94ff">${ICON.twitch}</span><div class="grow"><b>Sign in with Twitch to search every channel</b><small>One time, lasts about 60 days</small></div></div>`;
  if (q && !suggItems.length && S.token && results) html += `<div class="muted">No channels found for “${esc(q)}”. Press Enter to add it anyway.</div>`;
  const box = $('#sugg');
  box.innerHTML = html;
  suggSel = suggItems.length && q ? 0 : -1;
  paintSel();
  const open = !!html && document.activeElement === input;
  box.classList.toggle('open', open); input.setAttribute('aria-expanded', open);
}
function paintSel() { document.querySelectorAll('#sugg .sg[data-i]').forEach(el => el.classList.toggle('sel', +el.dataset.i === suggSel)); document.querySelector('#sugg .sg.sel')?.scrollIntoView({ block: 'nearest' }); }
function renderSuggIfOpen() { if ($('#sugg').classList.contains('open')) renderSugg(lastResults); }
let lastResults = null;
async function search(q) {
  const seq = ++searchSeq;
  if (!S.token || q.length < 2) { lastResults = null; renderSugg(null); return; }
  const [j, cj] = await Promise.all([helix('search/channels?first=10&query=' + encodeURIComponent(q)), helix('search/categories?first=4&query=' + encodeURIComponent(q))]);
  if (seq !== searchSeq || !j) return;
  lastResults = j.data.map(c => {
    users[c.broadcaster_login] = { ...(users[c.broadcaster_login] || {}), name: c.display_name, avatar: c.thumbnail_url, id: c.id };
    if (c.is_live && !live[c.broadcaster_login]) live[c.broadcaster_login] = { title: c.title, game: c.game_name, viewers: null, started: c.started_at };
    return { login: c.broadcaster_login, extra: c.is_live ? null : (c.game_name ? 'Offline · last played ' + c.game_name : 'Offline'), live: c.is_live };
  }).sort((a, b) => (b.live - a.live) || ((b.login === q) - (a.login === q)));
  // An exact name match goes first.
  lastResults.sort((a, b) => (b.login === q) - (a.login === q));
  ((cj && cj.data) || []).forEach(c => lastResults.push({ cat: true, id: c.id, name: c.name, art: c.box_art_url }));
  renderSugg(lastResults);
}
input.addEventListener('input', () => {
  const v = input.value.trim().toLowerCase();
  if (/[\s,]/.test(v)) { $('#sugg').classList.remove('open'); return; }
  suggQ = v.replace(/^.*twitch\.tv\//, '');
  lastResults = null;
  renderSugg(null);
  clearTimeout(search.t); search.t = setTimeout(() => search(suggQ), 180);
});
input.addEventListener('focus', () => { suggQ = input.value.trim().toLowerCase(); renderSugg(lastResults); });
input.addEventListener('blur', () => setTimeout(() => $('#sugg').classList.remove('open'), 150));
input.addEventListener('keydown', e => {
  const open = $('#sugg').classList.contains('open');
  if (e.key === 'ArrowDown' && open) { e.preventDefault(); suggSel = Math.min(suggItems.length - 1, suggSel + 1); paintSel(); }
  else if (e.key === 'ArrowUp' && open) { e.preventDefault(); suggSel = Math.max(-1, suggSel - 1); paintSel(); }
  else if (e.key === 'Escape') { $('#sugg').classList.remove('open'); input.blur(); }
});
$('#sugg').addEventListener('mousedown', e => e.preventDefault());
$('#sugg').addEventListener('click', e => {
  const r = e.target.closest('.sg'); if (!r) return;
  if (r.dataset.signin) return signIn();
  pickSugg(suggItems[+r.dataset.i]);
});
function catRow(it) { return `<img class="av" style="border-radius:6px;width:28px;height:37px" src="${esc((it.art || '').replace(/\d+x\d+/, '56x75'))}" alt=""><div class="grow"><b>${esc(it.name)}</b><small>Category</small></div>`; }
function pickSugg(it) {
  if (!it) return;
  input.blur();
  if (it.cat) { location.hash = '#/game/' + it.id; input.value = ''; return; }
  if (typeof VIEW !== 'undefined' && VIEW.cur === 'home') { location.hash = '#/channel/' + it.login; input.value = ''; suggQ = ''; renderSugg(null); return; }
  addStream(it.login); input.value = ''; suggQ = ''; lastResults = null; renderSugg(null); }
$('#addForm').addEventListener('submit', e => {
  e.preventDefault();
  if ($('#sugg').classList.contains('open') && suggSel >= 0 && suggItems[suggSel]) return pickSugg(suggItems[suggSel]);
  if (typeof VIEW !== 'undefined' && VIEW.cur === 'home' && input.value.trim()) { location.hash = '#/search/' + encodeURIComponent(input.value.trim()); input.value = ''; input.blur(); return; }
  input.value.split(/[\s,]+/).filter(Boolean).forEach(c => addStream(c));
  input.value = ''; suggQ = ''; renderSugg(null); $('#sugg').classList.remove('open'); input.blur();
});

/* ---------- Following ---------- */
function streamThumb(s, w = 192, h = 108) { return s.thumbnail_url ? s.thumbnail_url.replace('{width}', w).replace('{height}', h) + '?t=' + Math.floor(Date.now() / 120000) : ''; }
function renderFollow() {
  const el = $('#popFollow');
  if (!S.token) {
    el.innerHTML = `<h3>Following</h3><div class="muted" style="padding:4px 8px 12px">Sign in with Twitch to see who you follow is live right now, and add them in one tap.</div>
      <div style="padding:0 8px 6px"><button class="btn" data-signin="1">${ICON.twitch} Sign in with Twitch</button></div>`;
    return;
  }
  el.innerHTML = `<h3>Live now · ${followed.length}<button data-refresh="1">Refresh</button></h3>` + (followed.length ? followed.map(s => {
    const on = tiles.some(t => t.ch === s.user_login);
    return `<div class="row click" data-add="${s.user_login}">
      <img class="thumb" src="${esc(streamThumb(s))}" alt="" loading="lazy">
      <div class="grow"><b>${avatar(s.user_login).replace('class="av ', 'class="av " style="width:18px;height:18px;vertical-align:-4px;margin-right:6px" ')}${esc(s.user_name)}</b><small>${esc(s.game_name || 'Streaming')} · ${kfmt(s.viewer_count)} · ${up(s.started_at)}</small><small title="${esc(s.title)}">${esc(s.title)}</small></div>
      ${on ? '<span class="on-tag">On</span>' : `<span class="ib" style="color:var(--acc)">${ICON.plus}</span>`}
    </div>`;
  }).join('') : '<div class="muted">Nobody you follow is live right now.</div>');
}
$('#popFollow').addEventListener('click', e => {
  if (e.target.closest('[data-signin]')) return signIn();
  if (e.target.closest('[data-refresh]')) { pollFollowed(); return; }
  const r = e.target.closest('[data-add]'); if (!r) return;
  const t = tiles.find(x => x.ch === r.dataset.add);
  if (t) setFocus(t); else addStream(r.dataset.add);
  renderFollow();
});

/* ---------- Groups (with smart auto groups) ---------- */
function setActive(name) {
  S.active = name; store.set('active', name);
  $('#groupLbl').textContent = name ? '★ ' + name : 'Groups';
  $('#bGroups').classList.toggle('on', !!name);
}
function renderGroups() {
  const names = Object.keys(S.groups);
  $('#popGroups').innerHTML = '<h3>Saved groups</h3>' + (names.length ? names.map(g => {
    const G = S.groups[g], n = G.list.filter(c => live[c]).length;
    return `<div class="row click ${S.active === g ? 'sel' : ''}" data-g="${esc(g)}">
      <div class="grow"><b>${esc(g)}</b><small>${S.token ? n + ' of ' + G.list.length + ' live · ' : ''}${esc(G.list.map(nameOf).join(', '))}</small></div>
      <span title="Auto: add people when they go live" style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--ink-3)">Auto<span class="switch ${G.auto ? 'on' : ''}" data-auto="1"></span></span>
      <button class="ib" data-del="1" title="Delete" style="color:var(--ink-3)">${ICON.close}</button></div>`;
  }).join('') : '<div class="muted">No groups yet. Add some streams, then save them here.</div>')
    + `<form class="save" id="saveForm"><input id="saveName" placeholder="${S.active ? 'Save as… (or same name to update)' : 'Save these streams as…'}" maxlength="40"><button>Save</button></form>
       <div class="muted" style="margin-top:6px">With <b>Auto</b> on, loading a group shows whoever is live and adds the others when they go live${S.token ? '' : ' (needs Twitch sign-in)'}.</div>`;
}
$('#popGroups').addEventListener('click', e => {
  const row = e.target.closest('.row[data-g]'); if (!row) return;
  const g = row.dataset.g;
  if (e.target.closest('[data-del]')) { delete S.groups[g]; store.set('groups', S.groups); if (S.active === g) setActive(null); renderGroups(); renderEmpty(); return; }
  if (e.target.closest('[data-auto]')) { S.groups[g].auto = !S.groups[g].auto; store.set('groups', S.groups); renderGroups(); if (S.active === g) smartGroup({}); return; }
  loadGroup(g); closePops();
});
$('#popGroups').addEventListener('submit', e => {
  e.preventDefault();
  const name = $('#saveName').value.trim();
  if (!name || !tiles.length) { toast(tiles.length ? 'Give it a name' : 'Add some streams first'); return; }
  const prev = S.groups[name];
  S.groups[name] = { list: tiles.map(t => t.ch), auto: prev ? prev.auto : false };
  store.set('groups', S.groups); setActive(name);
  renderGroups(); renderEmpty(); toast((prev ? 'Updated ' : 'Saved ') + name);
});
async function loadGroup(g) {
  const G = S.groups[g]; if (!G) return;
  setActive(g); S.dismissed.clear();
  if (G.auto && S.token) { S.loading = true; await pollLive(); S.loading = false; }
  const want = G.auto && S.token ? G.list.filter(c => live[c]) : G.list;
  [...tiles].forEach(t => { if (!want.includes(t.ch)) removeStream(t); });
  want.forEach(ch => addStream(ch, true));
  tiles.sort((a, b) => G.list.indexOf(a.ch) - G.list.indexOf(b.ch));
  afterChange(); setActive(g);
  if (G.auto && S.token) toast(want.length ? `${g}: ${want.length} of ${G.list.length} live. Others join when they go live` : `Nobody in ${g} is live yet. They'll appear when they go live`, null, null, 3500);
  else toast('Loaded ' + g);
}
function smartGroup(was) {
  const G = S.active && S.groups[S.active];
  if (!G || !G.auto || !S.token) return;
  for (const ch of G.list) {
    const on = tiles.some(t => t.ch === ch);
    if (live[ch] && !on && !S.dismissed.has(ch) && tiles.length < 9) { addStream(ch, true); toast(nameOf(ch) + ' went live: added'); }
    if (on && was[ch] && live[ch] === false) {
      const t = tiles.find(x => x.ch === ch);
      toast(nameOf(ch) + ' went offline', 'Remove', () => removeStream(t, true));
    }
  }
}

/* ---------- Empty screen ---------- */
function renderEmpty() { if (typeof homeRefreshSide === 'function') homeRefreshSide(); }

/* ---------- Chat ---------- */
let ws, wsJoined = new Set(), activeTab = 'all';
const emotes = { global: new Map(), ch: {} };   // 7TV + BTTV, code -> image url
const roomOf = {};
function syncChat() {
  const tabs = $('#tabs');
  if (!tabs.querySelector('[data-ch="all"]')) tabs.innerHTML = '<button data-ch="all" class="on">All chats</button>';
  for (const t of tiles.filter(t => !t.vod)) if (!tabs.querySelector(`[data-ch="${t.ch}"]`)) {
    const b = document.createElement('button'); b.dataset.ch = t.ch; b.innerHTML = `<i style="background:${color(t.ch)}"></i>${esc(nameOf(t.ch))}`; tabs.appendChild(b);
  }
  if (activeTab !== 'all' && !tiles.some(t => t.ch === activeTab)) showTab('all');
  const chatTiles = tiles.filter(t => !t.vod);
  $('#filters').innerHTML = chatTiles.length > 1 ? chatTiles.map(t => `<button data-f="${t.ch}" class="${S.chatHide.has(t.ch) ? 'off' : ''}"><i style="background:${color(t.ch)}"></i>${esc(nameOf(t.ch))}</button>`).join('') : '';
  $('#filters').style.display = chatTiles.length > 1 ? '' : 'none';
  if (S.chat) ircSync();
}
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showTab(b.dataset.ch); });
$('#filters').addEventListener('click', e => {
  const b = e.target.closest('[data-f]'); if (!b) return;
  const ch = b.dataset.f;
  S.chatHide.has(ch) ? S.chatHide.delete(ch) : S.chatHide.add(ch);
  b.classList.toggle('off', S.chatHide.has(ch));
  document.querySelectorAll(`#merged .m[data-ch="${ch}"]`).forEach(m => { m.style.display = S.chatHide.has(ch) ? 'none' : ''; });
});
function showTab(ch) {
  activeTab = ch;
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.ch === ch));
  if (ch !== 'all' && !document.getElementById('pane-' + ch)) {
    const d = document.createElement('div'); d.id = 'pane-' + ch;
    d.innerHTML = `<iframe src="https://www.twitch.tv/embed/${ch}/chat?parent=${host}&darkpopout" title="${ch} chat"></iframe>`;
    $('#panes').appendChild(d);
  }
  document.querySelectorAll('#panes > div').forEach(d => d.classList.toggle('on', d.id === (ch === 'all' ? 'mergedPane' : 'pane-' + ch)));
}
function setChat(on) {
  S.chat = on; store.set('chat', on);
  document.body.classList.toggle('chat', on); $('#bChat').classList.toggle('on', on);
  if (on) { syncChat(); showTab(activeTab); loadGlobalEmotes(); }
  setTimeout(layout, 360);
}
async function getJSON(url) { try { const r = await fetch(url); return r.ok ? r.json() : null; } catch { return null; } }
let globalLoaded = false;
async function loadGlobalEmotes() {
  if (globalLoaded) return; globalLoaded = true;
  const [b, s] = await Promise.all([getJSON('https://api.betterttv.net/3/cached/emotes/global'), getJSON('https://7tv.io/v3/emote-sets/global')]);
  (b || []).forEach(e => emotes.global.set(e.code, `https://cdn.betterttv.net/emote/${e.id}/1x`));
  ((s && s.emotes) || []).forEach(e => emotes.global.set(e.name, `https://cdn.7tv.app/emote/${e.id}/1x.webp`));
}
async function loadChannelEmotes(ch, id) {
  if (emotes.ch[ch]) return;
  const map = emotes.ch[ch] = new Map();
  const [b, s] = await Promise.all([getJSON('https://api.betterttv.net/3/cached/users/twitch/' + id), getJSON('https://7tv.io/v3/users/twitch/' + id)]);
  if (b) [...(b.channelEmotes || []), ...(b.sharedEmotes || [])].forEach(e => map.set(e.code, `https://cdn.betterttv.net/emote/${e.id}/1x`));
  ((s && s.emote_set && s.emote_set.emotes) || []).forEach(e => map.set(e.name, `https://cdn.7tv.app/emote/${e.id}/1x.webp`));
}
// Read-only merged chat over Twitch's public chat socket (anonymous, no account needed).
function ircSync() {
  const want = new Set(tiles.filter(t => !t.vod).map(t => t.ch));
  if (!ws || ws.readyState > 1) {
    if (!want.size) return;
    ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    wsJoined = new Set();
    ws.onopen = () => { ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands'); ws.send('PASS SCHMOOPIIE'); ws.send('NICK justinfan' + (10000 + Math.floor(Math.random() * 80000))); ircSync(); };
    ws.onmessage = e => e.data.split('\r\n').forEach(ircLine);
    ws.onclose = () => { if (S.chat && tiles.length) setTimeout(ircSync, 3000); };
    return;
  }
  if (ws.readyState !== 1) return;
  for (const ch of want) if (!wsJoined.has(ch)) { ws.send('JOIN #' + ch); wsJoined.add(ch); }
  for (const ch of wsJoined) if (!want.has(ch)) { ws.send('PART #' + ch); wsJoined.delete(ch); }
}
function ircLine(line) {
  if (!line) return;
  if (line.startsWith('PING')) { ws.send('PONG' + line.slice(4)); return; }
  const m = line.match(/^(?:@(\S+) )?:(\S+?)(?:!\S+)? (PRIVMSG|ROOMSTATE|USERNOTICE) #(\w+)(?: :(.*))?$/);
  if (!m) return;
  const tags = Object.fromEntries((m[1] || '').split(';').map(kv => { const i = kv.indexOf('='); return [kv.slice(0, i), kv.slice(i + 1)]; }));
  const ch = m[4];
  if (m[3] === 'ROOMSTATE' && tags['room-id']) { roomOf[ch] = tags['room-id']; loadChannelEmotes(ch, tags['room-id']); return; }
  if (m[3] === 'USERNOTICE') { const sys = (tags['system-msg'] || '').replace(/\\s/g, ' '); if (sys) addMsg(ch, null, null, sys, '', true); return; }
  addMsg(ch, tags['display-name'] || m[2], tags.color || '#c4b5fd', m[5] || '', tags.emotes || '');
}
function thirdParty(ch, text) {
  const map = emotes.ch[ch];
  return text.split(/(\s+)/).map(w => {
    const url = (map && map.get(w)) || emotes.global.get(w);
    return url ? `<img alt="${esc(w)}" title="${esc(w)}" src="${url}">` : esc(w);
  }).join('');
}
function renderText(ch, text, twEmotes) {
  const chars = [...text];
  const marks = [];
  if (twEmotes) twEmotes.split('/').forEach(part => {
    const [id, spans] = part.split(':');
    (spans || '').split(',').forEach(sp => { const [a, b] = sp.split('-').map(Number); if (!isNaN(a)) marks.push({ a, b, id }); });
  });
  marks.sort((x, y) => x.a - y.a);
  let out = '', i = 0;
  for (const mk of marks) {
    out += thirdParty(ch, chars.slice(i, mk.a).join(''));
    out += `<img alt="${esc(chars.slice(mk.a, mk.b + 1).join(''))}" title="${esc(chars.slice(mk.a, mk.b + 1).join(''))}" src="https://static-cdn.jtvnw.net/emoticons/v2/${encodeURIComponent(mk.id)}/default/dark/1.0">`;
    i = mk.b + 1;
  }
  return out + thirdParty(ch, chars.slice(i).join(''));
}
let hlRe = null;
function buildHl() {
  const words = S.keywords.split(',').map(w => w.trim()).filter(Boolean);
  if (S.me && S.me.login) words.push(S.me.login);
  hlRe = words.length ? new RegExp('(^|[^\\w])(' + words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')(?![\\w])', 'i') : null;
}
let pinnedBottom = true;
const merged = $('#merged');
merged.addEventListener('scroll', () => { pinnedBottom = merged.scrollHeight - merged.scrollTop - merged.clientHeight < 40; if (pinnedBottom) $('#jump').style.display = 'none'; });
$('#jump').onclick = () => { merged.scrollTop = merged.scrollHeight; };
function addMsg(ch, user, ucolor, text, twEmotes, sys) {
  if (text.startsWith('\u0001ACTION ')) text = text.slice(8, -1);
  const d = document.createElement('div'); d.className = 'm'; d.dataset.ch = ch;
  if (sys) d.innerHTML = `<span class="ch" style="background:${color(ch)}">${esc(nameOf(ch))}</span><span class="sys">${esc(text)}</span>`;
  else {
    d.innerHTML = `<span class="ch" style="background:${color(ch)}">${esc(nameOf(ch))}</span><span class="u" style="color:${esc(ucolor)}">${esc(user)}</span>: ${renderText(ch, text, twEmotes)}`;
    if (hlRe && hlRe.test(text)) d.classList.add('hl');
  }
  if (S.chatHide.has(ch)) d.style.display = 'none';
  merged.appendChild(d);
  while (merged.childElementCount > 300) merged.firstElementChild.remove();
  if (pinnedBottom) merged.scrollTop = merged.scrollHeight; else $('#jump').style.display = 'block';
}

/* ---------- Settings ---------- */
function renderMore() {
  $('#popMore').innerHTML = `<h3>Settings</h3>
    ${S.token && S.me ? `<div class="row">${avatar(S.me.login) || ICON.twitch}<div class="grow"><b>${esc(nameOf(S.me.login))}</b><small>Signed in with Twitch</small></div><button class="btn ghost" data-act="signout" style="padding:6px 10px">Sign out</button></div>`
      : `<div class="row"><button class="btn" data-act="signin" style="flex:1;justify-content:center">${ICON.twitch} Sign in with Twitch</button></div>`}
    <div class="sep"></div>
    <div class="row click phone-only" data-act="mixer"><div class="grow"><b>Sound mixer</b></div></div>
    <div class="row click phone-only" data-act="muteall"><div class="grow"><b>Mute all / unmute all</b></div></div>
    <div class="row click phone-only" data-act="theatre"><div class="grow"><b>Theatre mode</b></div></div>
    <div class="row click" data-set="follow"><div class="grow"><b>Sound follows your pick</b><small>Unmuting one stream mutes the others</small></div><div class="switch ${S.follow ? 'on' : ''}"></div></div>
    <div class="row click" data-set="saver"><div class="grow"><b>Data saver in Focus</b><small>Small streams drop to 480p</small></div><div class="switch ${S.saver ? 'on' : ''}"></div></div>
    <div class="row" style="display:block"><b>Highlight in chat</b><small style="display:block;margin-bottom:6px">Words to highlight, separated by commas${S.me ? '. Your name is always highlighted' : ''}</small>
      <input class="field" id="kw" value="${esc(S.keywords)}" placeholder="e.g. daniel, giveaway"></div>
    <div class="row click" data-act="share"><div class="grow"><b>Copy link to these streams</b></div></div>
    <div class="muted" style="margin-top:6px">Keys: <kbd>1</kbd>–<kbd>9</kbd> sound to that stream · <kbd>Space</kbd> pause/play the one you hear · <kbd>G</kbd> next layout · <kbd>T</kbd> theatre · <kbd>C</kbd> chat · <kbd>M</kbd> mute / unmute all</div>`;
}
$('#popMore').addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); const s = e.target.closest('[data-set]');
  if (a) {
    const k = a.dataset.act;
    if (k === 'signin') signIn();
    if (k === 'signout') signOut();
    if (k === 'muteall') { $('#bMute').click(); closePops(); }
    if (k === 'mixer') { closePops(); setTimeout(() => togglePop('#popMixer'), 10); }
    if (k === 'theatre') setTheatre(true);
    if (k === 'share') navigator.clipboard?.writeText(location.href).then(() => toast('Link copied'), () => toast(location.href));
  }
  if (s) { S[s.dataset.set] = !S[s.dataset.set]; store.set(s.dataset.set === 'follow' ? 'follow2' : s.dataset.set, S[s.dataset.set]); s.querySelector('.switch').classList.toggle('on', S[s.dataset.set]); applyQuality(); }
});
$('#popMore').addEventListener('input', e => { if (e.target.id === 'kw') { S.keywords = e.target.value; store.set('keywords', S.keywords); buildHl(); } });

/* ---------- Popovers, top bar, keys ---------- */
function closePops() { document.querySelectorAll('.pop').forEach(p => p.classList.remove('open')); }
function togglePop(id) {
  const p = $(id), open = !p.classList.contains('open');
  closePops();
  if (!open) return;
  ({ '#popGroups': renderGroups, '#popMore': renderMore, '#popMixer': renderMixer, '#popFollow': renderFollow, '#popLayout': renderLayouts })[id]?.();
  p.classList.add('open');
  if (id === '#popFollow') pollFollowed();
}
[['#bGroups', '#popGroups'], ['#bMore', '#popMore'], ['#bMixer', '#popMixer'], ['#bFollow', '#popFollow'], ['#bLayout', '#popLayout']].forEach(([b, p]) => { $(b).onclick = e => {
  e.stopPropagation();
  if (b === '#bFollow' && typeof VIEW !== 'undefined' && VIEW.cur === 'home') { closePops(); location.hash = '#/following'; return; }
  togglePop(p);
}; });
document.addEventListener('click', e => { if (e.target.isConnected && !e.target.closest('.pop') && !e.target.closest('.tb')) closePops(); });
$('#bMute').onclick = () => {
  if (tiles.some(t => !t.muted)) { tiles.forEach(t => { if (!t.muted) setMuted(t, true); }); toast('All muted'); }
  else { tiles.forEach(t => setMuted(t, false, true)); toast('All unmuted'); }
};
$('#bChat').onclick = () => setChat(!S.chat);
$('#bTheatre').onclick = () => setTheatre(!document.body.classList.contains('theatre'));
document.addEventListener('keydown', e => {
  if (e.target.closest('input, select, textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (typeof VIEW !== 'undefined' && VIEW.cur === 'home' && k !== '/' && k !== 'escape') return;
  if (/^[1-9]$/.test(k) && tiles[k - 1]) { const t = tiles[k - 1]; setMuted(t, S.follow ? false : !t.muted); }
  else if (k === 'g') { const i = LAYOUTS.findIndex(x => x[0] === S.layout); setLayout(LAYOUTS[(i + 1) % LAYOUTS.length][0]); toast('Layout: ' + LAYOUTS[(i + 1) % LAYOUTS.length][1]); }
  else if (k === 'c') $('#bChat').click();
  else if (k === 'm') $('#bMute').click();
  else if (k === 't') $('#bTheatre').click();
  else if (k === '/') { e.preventDefault(); input.focus(); }
  else if ((k === 'arrowleft' || k === 'arrowright') && typeof vodTiles === 'function' && vodTiles().length) { e.preventDefault(); vodJump((k === 'arrowleft' ? -1 : 1) * (e.shiftKey ? 30 : 10)); }
  else if (k === ' ') { const t = tiles.find(t => !t.muted) || tiles.find(t => t.ch === S.focus); if (t) { e.preventDefault(); togglePause(t); } }
  else if (k === 'escape') { if (document.querySelector('.pop.open')) closePops(); else if (document.body.classList.contains('theatre')) setTheatre(false); }
});
document.addEventListener('visibilitychange', () => { if (!document.hidden) { pollLive(); pollFollowed(); } });

/* ---------- Start ---------- */
takeTokenFromUrl();
buildHl(); renderLayouts(); setActive(S.active && S.groups[S.active] ? S.active : null);
const fromUrl = (new URLSearchParams(location.search).get('c') || '').split(',').filter(Boolean);
fromUrl.forEach(ch => addStream(ch, true));
afterChange();
setChat(S.chat);
validate().then(ok => {
  renderMore(); renderEmpty(); buildHl();
  if (typeof homeOnAuth === 'function') homeOnAuth(ok);
  if (!ok) return;
  pollLive(); pollFollowed();
  setInterval(pollLive, 60000);
  setInterval(pollFollowed, 120000);
});
