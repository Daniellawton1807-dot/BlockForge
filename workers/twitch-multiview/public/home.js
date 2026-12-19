// Multiview: the Twitch-style home (Home, Browse, Category, Channel, Search, Following) and the mini-player.
// Uses globals from watch.js: helix, users, live, followed, loadUsers, addStream, tiles, S, toast, esc, kfmt, up, nameOf, avatar…

const VIEW = { cur: 'home', route: '' };
const LANGS = [['', 'All languages'], ['en', 'English'], ['es', 'Spanish'], ['de', 'German'], ['fr', 'French'], ['pt', 'Portuguese'], ['it', 'Italian'], ['ja', 'Japanese'], ['ko', 'Korean'], ['ru', 'Russian'], ['pl', 'Polish'], ['tr', 'Turkish'], ['zh', 'Chinese']];
if (S.lang === undefined) S.lang = store.get('lang', (navigator.language || 'en').slice(0, 2).toLowerCase() === 'en' ? 'en' : '');
const page = $('#page');
let renderSeq = 0, moreObserver = null;
const langQ = () => (S.lang ? '&language=' + S.lang : '');
const thumb = (url, w = 440, h = 248) => (url || '').replace('{width}', w).replace('{height}', h).replace('%{width}', w).replace('%{height}', h) + (url && url.includes('{width}') ? '?t=' + Math.floor(Date.now() / 300000) : '');
const boxArt = (url, w = 188, h = 250) => (url || '').replace('{width}', w).replace('{height}', h).replace(/-\d+x\d+\./, `-${w}x${h}.`);
const ago = iso => { const d = (Date.now() - Date.parse(iso)) / 86400000; return d < 1 ? 'Today' : d < 2 ? 'Yesterday' : d < 30 ? Math.floor(d) + ' days ago' : new Date(iso).toLocaleDateString(); };
const vodLen = s => s.replace(/(\d+)h(\d+)m(\d+)s/, (_, h, m, x) => `${h}:${m.padStart(2, '0')}:${x.padStart(2, '0')}`).replace(/^(\d+)m(\d+)s$/, (_, m, x) => `${m}:${x.padStart(2, '0')}`);

/* ---------- Views ---------- */
function setView(v) {
  if (VIEW.cur === v) return;
  VIEW.cur = v;
  document.body.classList.toggle('view-home', v === 'home');
  document.body.classList.toggle('view-watch', v === 'watch');
  closePops();
  if (v === 'watch' && document.body.classList.contains('theatre')) setTheatre(false);
  [60, 420].forEach(ms => setTimeout(layout, ms));
  homeTilesChanged();
}
function homeTilesChanged() {
  const n = tiles.length;
  document.body.classList.toggle('has-tiles', n > 0);
  $('#bWatching .lbl').textContent = 'Watching ' + n;
  $('#miniTitle').textContent = n === 1 ? 'Watching ' + (tiles[0].vod ? 'a past broadcast' : nameOf(tiles[0].ch)) : 'Watching ' + n + ' streams';
  if (!n && VIEW.cur === 'watch') location.hash = '#/';
  document.querySelectorAll('.card[data-login]').forEach(c => c.classList.toggle('on', tiles.some(t => t.ch === c.dataset.login)));
}
function watchNow(login) {
  const t = tiles.find(x => x.ch === login);
  if (t) setFocus(t); else if (!addStream(login, true)) return;
  location.hash = '#/watch';
}
function addOnly(login) {
  const label = login.startsWith('vod-') ? 'the past broadcast' : nameOf(login);
  if (tiles.some(t => t.ch === login)) { toast(label + ' is already on'); return; }
  if (addStream(login, true)) toast(`Added ${label}, watching ${tiles.length}`, 'Watch', () => { location.hash = '#/watch'; });
}

/* ---------- Router ---------- */
function route() {
  const h = location.hash || '';
  if (h === '#/watch') { if (!tiles.length) { location.replace('#/'); return; } setView('watch'); return; }
  setView('home');
  const [, kind, arg] = h.match(/^#\/([a-z]+)\/?(.*)$/) || [];
  VIEW.route = kind || 'home';
  document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('on', b.dataset.nav === (kind === 'browse' ? 'browse' : kind === 'following' ? 'following' : !kind ? 'home' : '')));
  const seq = ++renderSeq;
  if (moreObserver) { moreObserver.disconnect(); moreObserver = null; }
  $('#homeScroll').scrollTop = 0;
  VIEW.withToken = !!S.token;
  if (!S.token) return renderSignedOut();
  const r = { home: pageHome, browse: pageBrowse, game: pageGame, channel: pageChannel, search: pageSearch, following: pageFollowing }[kind || 'home'];
  (r || pageHome)(decodeURIComponent(arg || ''), seq).catch(e => { if (seq === renderSeq) page.innerHTML = `<div class="emptymsg">Couldn't load this page. <button class="lnk" onclick="route()">Try again</button></div>`; console.error(e); });
}
addEventListener('hashchange', route);
function homeOnAuth(ok) { homeRefreshSide(); if (!ok || !VIEW.withToken) route(); }
const stale = seq => seq !== renderSeq;

/* ---------- Building blocks ---------- */
function skeleton(n = 8) { return `<div class="cards">${'<div class="card sk"><div class="th"></div><div class="info"><span class="av"></span><div><b></b><span></span></div></div></div>'.repeat(n)}</div>`; }
function streamCard(s) {
  const login = s.user_login, on = tiles.some(t => t.ch === login);
  const tags = (s.tags || []).slice(0, 3).map(t => `<span class="tag">${esc(t)}</span>`).join('') + (s.is_mature ? '<span class="tag m">18+</span>' : '');
  return `<article class="card ${on ? 'on' : ''}" data-login="${esc(login)}" tabindex="0">
    <div class="th"><img src="${esc(thumb(s.thumbnail_url))}" alt="" loading="lazy"><span class="lvb">LIVE</span><span class="vw">${kfmt(s.viewer_count)} viewers</span><span class="ut">${up(s.started_at)}</span>
      <button class="add" data-add="${esc(login)}" title="Add to multiview">${ICON.plus}</button><span class="ontag">Watching</span></div>
    <div class="info"><a href="#/channel/${esc(login)}" class="avl">${avatar(login) || '<span class="av"></span>'}</a>
      <div class="txt"><b title="${esc(s.title)}">${esc(s.title)}</b><a href="#/channel/${esc(login)}" class="n">${esc(s.user_name)}</a>
      ${s.game_id ? `<a href="#/game/${esc(s.game_id)}" class="g">${esc(s.game_name)}</a>` : ''}<div class="tags">${tags}</div></div></div>
  </article>`;
}
function catCard(g) {
  return `<a class="cat" href="#/game/${esc(g.id)}" title="${esc(g.name)}"><img src="${esc(boxArt(g.box_art_url))}" alt="" loading="lazy"><b>${esc(g.name)}</b></a>`;
}
function section(title, body, link, sub) {
  return `<section class="sec"><header><h2>${title}</h2>${sub ? `<small>${sub}</small>` : ''}${link ? `<a href="${link[0]}" class="lnk">${link[1]}</a>` : ''}</header>${body}</section>`;
}
function langSelect() { return `<select class="lang" aria-label="Language">${LANGS.map(([k, n]) => `<option value="${k}" ${S.lang === k ? 'selected' : ''}>${n}</option>`).join('')}</select>`; }
page.addEventListener('change', e => { if (e.target.classList.contains('lang')) { S.lang = e.target.value; store.set('lang', S.lang); route(); } });
async function withUsers(streams) { await loadUsers(streams.map(s => s.user_login)); return streams; }
function remember_live(streams) { streams.forEach(s => { live[s.user_login] = { title: s.title, game: s.game_name, viewers: s.viewer_count, started: s.started_at, thumb: s.thumbnail_url }; }); }
// A grid that loads more when you scroll to the bottom.
function infinite(seq, el, fetchPage, render) {
  let cursor = null, busy = false, done = false;
  const sentinel = document.createElement('div'); sentinel.className = 'sentinel'; el.after(sentinel);
  const next = async () => {
    if (busy || done || stale(seq)) return;
    busy = true; sentinel.classList.add('busy');
    const r = await fetchPage(cursor);
    busy = false; sentinel.classList.remove('busy');
    if (stale(seq) || !r) return;
    cursor = r.pagination && r.pagination.cursor;
    el.insertAdjacentHTML('beforeend', await render(r.data));
    if (!cursor || !r.data.length) { done = true; sentinel.remove(); }
    else if (sentinel.getBoundingClientRect().top < innerHeight + 600) next();
  };
  moreObserver = new IntersectionObserver(es => { if (es.some(x => x.isIntersecting)) next(); }, { root: $('#homeScroll'), rootMargin: '600px' });
  moreObserver.observe(sentinel);
  return next();
}

/* ---------- Pages ---------- */
function renderSignedOut() {
  page.innerHTML = `<div class="hero">
    <h1>Your Twitch home</h1>
    <p>Sign in with Twitch to see who you follow is live, recommendations, categories and search, all playing in Multiview.</p>
    <button class="btn" onclick="signIn()">${ICON.twitch} Sign in with Twitch</button>
    ${S.recent.length ? `<h4>Recent</h4><div class="chips">${S.recent.slice(0, 10).map(c => `<button class="chip noav" onclick="watchNow('${esc(c)}')">${esc(c)}</button>`).join('')}</div>` : ''}
    <p class="muted" style="margin-top:20px">Without signing in you can still type a channel name in the box above and press Enter.</p>
  </div>`;
}

async function pageHome(_, seq) {
  page.innerHTML = section('Live channels you follow', skeleton(4)) + section('Recommended for you', skeleton(4));
  if (!followed.length) await pollFollowed();
  if (stale(seq)) return;
  const fol = followed.slice();
  const folLogins = new Set(fol.map(s => s.user_login));
  // Recommendations: the categories your follows are streaming in, minus the people you already follow.
  const counts = {};
  fol.forEach(s => { if (s.game_id) counts[s.game_id] = (counts[s.game_id] || 0) + 1 + Math.log10(1 + s.viewer_count) / 10; });
  let gameIds = Object.entries(counts).sort((a, b) => b[1] - a[1]).map(x => x[0]).slice(0, 3);
  const [topGames, topStreams] = await Promise.all([helix('games/top?first=24'), helix('streams?first=24' + langQ())]);
  if (stale(seq)) return;
  if (!gameIds.length && topGames) gameIds = topGames.data.slice(0, 3).map(g => g.id);
  const recJ = gameIds.length ? await helix('streams?first=60' + langQ() + gameIds.map(id => '&game_id=' + id).join('')) : null;
  if (stale(seq)) return;
  const rec = ((recJ && recJ.data) || []).filter(s => !folLogins.has(s.user_login));
  const all = [...fol, ...rec, ...((topStreams && topStreams.data) || [])];
  remember_live(all);
  await withUsers(all);
  if (stale(seq)) return;
  const byGame = id => rec.filter(s => s.game_id === id);
  const names = gameIds.map(id => (rec.find(s => s.game_id === id) || fol.find(s => s.game_id === id) || {}).game_name).filter(Boolean);
  let html = '';
  const groups = Object.keys(S.groups);
  if (groups.length) html += section('Your groups', `<div class="chips left">${groups.map(g => `<button class="chip noav" data-group="${esc(g)}">★ ${esc(g)}${S.groups[g].auto ? ' · auto' : ''}<small>${S.groups[g].list.filter(c => live[c]).length} live</small></button>`).join('')}</div>`);
  html += fol.length
    ? section('Live channels you follow', `<div class="cards">${fol.slice(0, 8).map(streamCard).join('')}</div>`, fol.length > 8 ? ['#/following', `Show all ${fol.length}`] : ['#/following', 'All followed'])
    : section('Live channels you follow', '<div class="emptymsg">Nobody you follow is live right now.</div>', ['#/following', 'All followed']);
  if (rec.length) {
    const mixed = []; const lists = gameIds.map(byGame);
    for (let i = 0; mixed.length < 8 && i < 20; i++) lists.forEach(l => { if (l[i] && mixed.length < 8) mixed.push(l[i]); });
    html += section('Recommended for you', `<div class="cards">${mixed.map(streamCard).join('')}</div>`, null, names.length ? 'Popular in ' + names.join(', ') : '');
  }
  if (topGames) html += section('Top categories', `<div class="cats row">${topGames.data.map(catCard).join('')}</div>`, ['#/browse', 'Browse all']);
  gameIds.slice(0, 2).forEach(id => {
    const list = byGame(id).slice(8, 16).length >= 4 ? byGame(id).slice(4, 12) : byGame(id).slice(0, 8);
    const name = (list[0] || {}).game_name;
    if (list.length >= 4 && name) html += section(`Popular in <a href="#/game/${esc(id)}">${esc(name)}</a>`, `<div class="cards">${list.slice(0, 4).map(streamCard).join('')}</div>`, ['#/game/' + id, 'See all']);
  });
  if (topStreams) html += section('Top live channels', `<div class="cards" id="topGrid">${topStreams.data.map(streamCard).join('')}</div>`, null, langSelect());
  page.innerHTML = html;
  const grid = $('#topGrid');
  if (grid && topStreams.pagination && topStreams.pagination.cursor) {
    let first = true;
    infinite(seq, grid, c => first ? (first = false, Promise.resolve({ data: [], pagination: topStreams.pagination })) : helix('streams?first=24' + langQ() + '&after=' + c),
      async d => { remember_live(d); await withUsers(d); return d.map(streamCard).join(''); });
  }
}

async function pageBrowse(tab, seq) {
  tab = tab === 'live' ? 'live' : 'categories';
  page.innerHTML = `<div class="pagehead"><h1>Browse</h1><div class="tabs"><a href="#/browse" class="${tab === 'categories' ? 'on' : ''}">Categories</a><a href="#/browse/live" class="${tab === 'live' ? 'on' : ''}">Live channels</a></div>${tab === 'live' ? langSelect() : ''}</div><div id="bgrid" class="${tab === 'live' ? 'cards' : 'cats'}"></div>`;
  const grid = $('#bgrid');
  if (tab === 'categories') await infinite(seq, grid, c => helix('games/top?first=60' + (c ? '&after=' + c : '')), d => d.map(catCard).join(''));
  else await infinite(seq, grid, c => helix('streams?first=30' + langQ() + (c ? '&after=' + c : '')), async d => { remember_live(d); await withUsers(d); return d.map(streamCard).join(''); });
}

async function pageGame(id, seq) {
  page.innerHTML = `<div class="gamehead sk"><div class="art"></div><div><h1>&nbsp;</h1></div></div>` + skeleton(8);
  const g = await helix('games?id=' + encodeURIComponent(id));
  if (stale(seq)) return;
  const game = g && g.data[0];
  if (!game) { page.innerHTML = '<div class="emptymsg">That category was not found.</div>'; return; }
  page.innerHTML = `<div class="gamehead"><img class="art" src="${esc(boxArt(game.box_art_url, 144, 192))}" alt=""><div><h1>${esc(game.name)}</h1><div class="headrow">${langSelect()}</div></div></div><div class="cards" id="ggrid"></div>`;
  document.title = game.name + ' · Multiview';
  await infinite(seq, $('#ggrid'), c => helix('streams?first=30&game_id=' + encodeURIComponent(id) + langQ() + (c ? '&after=' + c : '')),
    async d => { if (!d.length && !$('#ggrid').children.length) return '<div class="emptymsg">Nobody is live in this category right now' + (S.lang ? ' in this language' : '') + '.</div>'; remember_live(d); await withUsers(d); return d.map(streamCard).join(''); });
}

async function pageSearch(q, seq) {
  page.innerHTML = `<div class="pagehead"><h1>Results for “${esc(q)}”</h1></div>` + skeleton(6);
  const [ch, cat] = await Promise.all([helix('search/channels?first=40&query=' + encodeURIComponent(q)), helix('search/categories?first=12&query=' + encodeURIComponent(q))]);
  if (stale(seq)) return;
  const chans = ((ch && ch.data) || []).sort((a, b) => b.is_live - a.is_live);
  chans.forEach(c => { users[c.broadcaster_login] = { ...(users[c.broadcaster_login] || {}), name: c.display_name, avatar: c.thumbnail_url, id: c.id }; });
  let html = `<div class="pagehead"><h1>Results for “${esc(q)}”</h1></div>`;
  if (cat && cat.data.length) html += section('Categories', `<div class="cats row">${cat.data.map(catCard).join('')}</div>`);
  html += section('Channels', chans.length ? `<div class="list">${chans.map(c => `
    <a class="lrow" href="#/channel/${esc(c.broadcaster_login)}">${avatar(c.broadcaster_login, c.is_live ? 'live' : '')}
      <div class="grow"><b>${esc(c.display_name)}</b><small>${c.is_live ? `<span class="red">● Live</span> · ${esc(c.game_name || '')}` : esc(c.game_name ? 'Last streamed ' + c.game_name : 'Offline')}</small>${c.title ? `<small class="dim">${esc(c.title)}</small>` : ''}</div>
      ${c.is_live ? `<button class="btn sm" data-watch="${esc(c.broadcaster_login)}">Watch</button><button class="ib2" data-add="${esc(c.broadcaster_login)}" title="Add to multiview">${ICON.plus}</button>` : ''}
    </a>`).join('')}</div>` : '<div class="emptymsg">No channels found.</div>');
  page.innerHTML = html;
}

async function pageChannel(login, seq) {
  login = login.toLowerCase();
  page.innerHTML = `<div class="chanhead sk"><span class="av big"></span><div><h1>&nbsp;</h1></div></div>` + skeleton(4);
  const u = await helix('users?login=' + encodeURIComponent(login));
  if (stale(seq)) return;
  const user = u && u.data[0];
  if (!user) { page.innerHTML = '<div class="emptymsg">That channel was not found.</div>'; return; }
  users[login] = { name: user.display_name, avatar: user.profile_image_url, id: user.id };
  const [st, info, fol, vods, clips] = await Promise.all([
    helix('streams?user_id=' + user.id),
    helix('channels?broadcaster_id=' + user.id),
    helix('channels/followers?first=1&broadcaster_id=' + user.id),
    helix('videos?first=12&type=archive&user_id=' + user.id),
    helix('clips?first=12&broadcaster_id=' + user.id + '&started_at=' + new Date(Date.now() - 30 * 86400000).toISOString()),
  ]);
  if (stale(seq)) return;
  const s = st && st.data[0], ch = info && info.data[0];
  if (s) remember_live([s]);
  document.title = user.display_name + ' · Multiview';
  let html = `<div class="chanhead">${avatar(login, s ? 'live big' : 'big')}
    <div class="grow"><h1>${esc(user.display_name)}${user.broadcaster_type === 'partner' ? ' <span class="verified" title="Partner">✓</span>' : ''}</h1>
      <small>${fol && fol.total != null ? kfmt(fol.total) + ' followers' : ''}${ch && ch.game_name ? ` · ${s ? 'Streaming' : 'Last streamed'} <a href="#/game/${esc(ch.game_id)}">${esc(ch.game_name)}</a>` : ''}</small>
      ${user.description ? `<p>${esc(user.description)}</p>` : ''}</div>
    <div class="acts">${s ? `<button class="btn" data-watch="${esc(login)}">Watch</button><button class="btn ghost" data-add="${esc(login)}">${ICON.plus} Add to multiview</button>` : ''}<a class="btn ghost" href="https://www.twitch.tv/${esc(login)}" target="_blank" rel="noopener">Open on Twitch</a></div></div>`;
  if (s) html += `<div class="livebig" data-login="${esc(login)}"><img src="${esc(thumb(s.thumbnail_url, 960, 540))}" alt=""><div class="ov"><span class="lvb">LIVE</span><b>${esc(s.title)}</b><small>${esc(s.game_name)} · ${kfmt(s.viewer_count)} viewers · live for ${up(s.started_at)}</small><span class="play">▶ Watch</span></div></div>`;
  else html += `<div class="offline">${user.offline_image_url ? `<img src="${esc(user.offline_image_url)}" alt="">` : ''}<span>${esc(user.display_name)} is offline</span></div>`;
  const vlist = (vods && vods.data) || [];
  html += section('Recent broadcasts', vlist.length ? `<div class="cards">${vlist.map(v => `
    <article class="card vod" data-vod="${esc(v.id)}" tabindex="0"><div class="th"><img src="${esc(thumb(v.thumbnail_url || '', 440, 248)) || ''}" alt="" loading="lazy" onerror="this.style.visibility='hidden'"><span class="vw">${esc(vodLen(v.duration))}</span><span class="ut">${esc(ago(v.created_at))}</span>
      <button class="add" data-addvod="${esc(v.id)}" title="Add to multiview">${ICON.plus}</button></div>
      <div class="info"><div class="txt"><b title="${esc(v.title)}">${esc(v.title)}</b><span class="n">${kfmt(v.view_count)} views</span></div></div></article>`).join('')}</div>` : '<div class="emptymsg">No past broadcasts (they may be turned off or for subscribers only).</div>');
  const clist = ((clips && clips.data) || []).sort((a, b) => b.view_count - a.view_count);
  html += section('Popular clips', clist.length ? `<div class="cards">${clist.map(c => `
    <article class="card clip" data-clip="${esc(c.id)}" data-title="${esc(c.title)}" tabindex="0"><div class="th"><img src="${esc(c.thumbnail_url)}" alt="" loading="lazy"><span class="vw">${Math.round(c.duration)}s</span><span class="ut">${esc(ago(c.created_at))}</span></div>
      <div class="info"><div class="txt"><b title="${esc(c.title)}">${esc(c.title)}</b><span class="n">${kfmt(c.view_count)} views · clipped by ${esc(c.creator_name)}</span></div></div></article>`).join('')}</div>` : '<div class="emptymsg">No clips in the last 30 days.</div>', null, 'Last 30 days');
  page.innerHTML = html;
}

async function pageFollowing(_, seq) {
  page.innerHTML = `<div class="pagehead"><h1>Following</h1></div>` + skeleton(8);
  if (!S.me) await validate();
  if (!S.me) return renderSignedOut();
  await pollFollowed();
  if (stale(seq)) return;
  const fol = followed.slice();
  await withUsers(fol);
  // Everyone you follow (live or not), up to 500.
  let all = [], cursor = '';
  for (let i = 0; i < 5; i++) {
    const j = await helix('channels/followed?first=100&user_id=' + S.me.id + (cursor ? '&after=' + cursor : ''));
    if (!j || stale(seq)) break;
    all = all.concat(j.data);
    cursor = j.pagination && j.pagination.cursor;
    if (!cursor) break;
  }
  if (stale(seq)) return;
  await loadUsers(all.map(c => c.broadcaster_login));
  if (stale(seq)) return;
  const liveSet = new Set(fol.map(s => s.user_login));
  const offline = all.filter(c => !liveSet.has(c.broadcaster_login)).sort((a, b) => a.broadcaster_name.localeCompare(b.broadcaster_name));
  page.innerHTML = `<div class="pagehead"><h1>Following</h1></div>`
    + section(`Live · ${fol.length}`, fol.length ? `<div class="cards">${fol.map(streamCard).join('')}</div>` : '<div class="emptymsg">Nobody you follow is live right now.</div>')
    + section(`Offline · ${offline.length}`, `<div class="people">${offline.map(c => `<a class="person" href="#/channel/${esc(c.broadcaster_login)}">${avatar(c.broadcaster_login) || '<span class="av"></span>'}<b>${esc(c.broadcaster_name)}</b></a>`).join('')}</div>`);
}

/* ---------- Clicks on cards ---------- */
page.addEventListener('click', e => {
  const t = e.target;
  const add = t.closest('[data-add]'); if (add) { e.preventDefault(); e.stopPropagation(); addOnly(add.dataset.add); return; }
  const addv = t.closest('[data-addvod]'); if (addv) { e.preventDefault(); e.stopPropagation(); addOnly('vod-' + addv.dataset.addvod); return; }
  const grp = t.closest('[data-group]'); if (grp) { loadGroup(grp.dataset.group).then(() => { if (tiles.length) location.hash = '#/watch'; }); return; }
  const w = t.closest('[data-watch]'); if (w) { e.preventDefault(); watchNow(w.dataset.watch); return; }
  if (t.closest('a')) return;
  const clip = t.closest('[data-clip]'); if (clip) { openClip(clip.dataset.clip, clip.dataset.title); return; }
  const vod = t.closest('[data-vod]'); if (vod) { watchNow('vod-' + vod.dataset.vod); return; }
  const card = t.closest('[data-login]'); if (card) watchNow(card.dataset.login);
});
page.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('.card')) e.target.click(); });

/* ---------- Clips pop-up ---------- */
function openClip(id, title) {
  const m = $('#modal');
  m.innerHTML = `<div class="box"><div class="frame16"><iframe src="https://clips.twitch.tv/embed?clip=${encodeURIComponent(id)}&parent=${host}&autoplay=true" allowfullscreen allow="autoplay; fullscreen"></iframe></div>
    <div class="mrow"><b>${esc(title || '')}</b><button class="btn ghost sm" id="mClose">Close</button></div></div>`;
  m.classList.add('open');
}
function closeClip() { const m = $('#modal'); m.classList.remove('open'); m.innerHTML = ''; }
$('#modal').addEventListener('click', e => { if (e.target.id === 'modal' || e.target.id === 'mClose') closeClip(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modal').classList.contains('open')) closeClip(); });

/* ---------- Followed channels sidebar ---------- */
function homeRefreshSide() {
  const el = $('#side');
  if (!S.token) { el.innerHTML = ''; return; }
  el.innerHTML = `<h3>Followed channels</h3>` + (followed.length ? followed.map(s => `
    <a class="srow" href="#/channel/${esc(s.user_login)}" data-sidewatch="${esc(s.user_login)}" title="${esc(s.user_name)}: ${esc(s.title)}">${avatar(s.user_login) || '<span class="av"></span>'}
      <div class="grow"><b>${esc(s.user_name)}</b><small>${esc(s.game_name || '')}</small></div><span class="vc"><i></i>${kfmt(s.viewer_count)}</span></a>`).join('')
    : '<div class="muted">Nobody you follow is live.</div>') + `<a class="lnk" href="#/following" style="display:block;padding:8px 10px">See all</a>`;
}
$('#side').addEventListener('click', e => { const r = e.target.closest('[data-sidewatch]'); if (r && !e.metaKey) { e.preventDefault(); watchNow(r.dataset.sidewatch); } });

/* ---------- Top bar + mini-player ---------- */
document.querySelectorAll('[data-nav]').forEach(b => b.addEventListener('click', () => { location.hash = { home: '#/', browse: '#/browse', following: '#/following' }[b.dataset.nav]; }));
$('#bWatching').onclick = () => { location.hash = '#/watch'; };
$('#bHome').onclick = () => { location.hash = '#/'; };
$('#miniExpand').onclick = () => { location.hash = '#/watch'; };
$('#miniClose').onclick = () => { [...tiles].forEach(t => removeStream(t)); };
document.querySelector('.brand').addEventListener('click', e => { e.preventDefault(); location.hash = '#/'; });

/* ---------- Start ---------- */
if (!location.hash.startsWith('#/')) history.replaceState(null, '', location.pathname + location.search + (tiles.length ? '#/watch' : '#/'));
document.body.classList.add('view-' + VIEW.cur);
VIEW.cur = '';
route();
homeTilesChanged();
