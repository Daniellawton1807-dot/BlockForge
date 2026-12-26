# How Homebase fits together

A map for whoever works on this next (people or AI sessions), so nobody has to rediscover it.
No secret values live here or anywhere in this public repo, only the names of Cloudflare secrets.

## Pages and files

| URL | Files | What it is |
| --- | --- | --- |
| `/` | `index.html`, `aurora/home.js`, `aurora.css` | **Home** (Midnight Aurora, switched on 2026-12-12). Details under `/aurora/` below |
| `/classic/` | `classic/index.html`, `overview.js`, `style.css`, `hub.css`, `cinema.css` | The previous Overview, kept as a fallback |
| `/media/` | `media/index.html`, `hub-media.js` | Media hub: For You, Coming up, Library, Needs attention, Downloads, Autopilot, search, title sheets |
| `/media/next/` | `media/next/index.html`, `media.js`, `media.css` | **New Media hub, preview** (Aurora redesign). Discover (continue watching, new episodes, picks), the Library poster wall with filters and sort, Coming up (a column per day), Downloads as a flowing "river" with pause/top/remove/find-another, a Needs-you swipe inbox (swipe right = Autopilot finds another release, left = not now for a day) with Autopilot's status and timeline, posters that grow into their page (View Transitions), `/` spotlight search that also requests, and Play-on-a-TV from every poster (`/api/tv/cmd`). Same APIs as `/media/`. `tools.js` carries the heavier tools across: a show's seasons and episodes (play, get, choose a release, delete a file, live download progress), the release picker, Fix the import, the Autopilot tab (rule switches, stall time, run now, log) with the storage planner (drives, forecast, suggestions, confirmed delete), and under Needs you the server checks (Jarvis upkeep), subtitles and quality, and app connections. Posters share one size and column count (`layout()` sets `--mn-n`), and every "because you watched" row has exactly that many posters (topped up from other picks) so rows fill the page. Test: `~/webdisplays/tests/media-next-test.js`. |
| `/media/classic/` | `media/classic/index.html`, `media.js` | The previous media page, kept as a fallback |
| `/report/` | `report/index.html`, `report.js` | Weekly report: added, Autopilot fixes, disk forecast, app health (`/api/report`, `/api/health`) |
| `/remote/` | `remote/index.html`, `remote.js` | TV remote: now playing, transport, commands, D-pad/touchpad |
| `/screen/` | `screen/index.html`, `player.html`, `jf.js`, `screen.css` | Screen Player for the WebDisplays screens in Minecraft: a big-button Jellyfin picker and player. Every place has its own address (`?series=`, `?view=`, `?q=`, `player.html?id=`) so the screen sync carries everyone to the same page. Each person signs in to Jellyfin once in their own browser (token in that browser's localStorage, never in an address). Talks to `jellyfin.danielvault.uk` directly (CORS is open); no Homebase API. Admin (`?admin=1`): asks for the account's password again (10 min, per tab), then hides titles from the Screen Player for everyone signed in as that account; the list is kept in the account's Jellyfin display preferences (`screenplayer` client, `hidden`), not in the page. Soft hiding: the titles are still in Jellyfin itself. The admin page refuses to take a password on a shared in-world screen; the ordinary sign-in allows it. Tests: `~/webdisplays/tests/screen-player-test.js` |
| `/mum/` | `mum/index.html`, `mum.js`, `mum.css`, manifest + icons | Mum's request page (not linked anywhere), installed on her Samsung as a home-screen app |
| `/jarvis/` | `jarvis/index.html`, `jarvis.js`, `jarvis.css`, `reactor.js`, `v3.js`, `v3.css`, manifest + icons | Jarvis, Daniel's voice assistant. Its own look and own app, deliberately not linked from the nav. Replies carry a `view` that its response stage draws (see `app/views.py` on the server). Layouts since 2026-12-02: `reactor.js` (the moving reactor, `window.jarvisReactor`), `v3.js`/`v3.css` (tabs, "you asked" card, Today tiles, laptop TV panel, phone listening screen) read what `jarvis.js` shares through `jarvis:event`, `jarvis:today`, `jarvis:asked`, `jarvis:answered` and `window.jarvisPage`; edit those hooks together. The page sends a random `x-jarvis-device` id so each screen has its own conversation |
| `/pitwall/` | `pitwall/index.html` | Sign-in hand-off for Pitwall (F1 TV multiviewer). The app itself is served by `/api/pitwall/` from the server (`~/f1/web`, not in this repo), because the Homebase cookie only reaches `/api` |
| `/multiview/` | `multiview/index.html` (redirect stub), `multiview/test/` | Redirects to **https://twitch.danielvault.uk/** (Multiview, Twitch multi-stream viewer), which is its own Worker with static assets in `workers/twitch-multiview/` (see its README). `multiview/test/` is the old stream-sync experiment |
| `/aurora/` (redirects to `/`) | `aurora/home.js`, `aurora.css` | **The new Home** (was the preview) (Midnight Aurora redesign, 2026-12-12). Same data as `/` (Glances, health, TVs, downloads, Autopilot, Jellyfin, Minecraft, drives) as a living scene: the background mood follows the hour and what is happening (alert, watching, downloading, Minecraft, calm), rings, a live rail, an app dock, a `/` jump palette and a bottom tab bar on phones. `aurora.css` is the shared design system (tokens, glass, rings, dock, palette, `@view-transition`); pages opt in with `<body class="au">`. The old Overview moved to `/classic/` when Daniel said the Home was done. Round 2 (same day): banner controls (pause/±30 s/seek bar/TV switcher through `/api/tv/cmd` and `/api/tv/api/seek`), rings open a detail sheet, loading shimmer, pull-to-refresh + haptics, software-transcode warning, a live network card, an F1 countdown card (OpenF1 sessions through `/api/pitwall/of1/v1/sessions`). New server pieces: the bridge Worker's `*/5` cron also runs `sampleMetrics` (Glances CPU/memory/network/top containers into KV key `metrics-history`, 288 points = 24 h, readable via the bridge `autopilot` service path `metrics`), and the signed-in Pages route `GET /api/metrics/detail?what=net|cpu|mem` (live rates, top containers, history). The banner asks tvbot for `?type=Backdrop&h=1080` (the default image is a 300 px poster). Test: `~/webdisplays/tests/aurora-test.js` (fake data, 4 situations, desktop + phone). |
| shared | `cinema.css` | The "Cinema" look (warm charcoal, amber accent, serif headings, rise-in animation), loaded after `hub.css`; also the Overview hero (`#ovHero`, filled by `overview.js`) |
| shared | `hub.js`, `hub.css` | `window.Hub`: sign-in gate, theme, icons, sheet (closes on Back), toast, `api()`, skeletons, rails |

No build step. **Cache busting is manual:** bump the `?v=` on the `<script>`/`<link>` tags in the HTML when you change a JS/CSS file, or browsers keep the old one.
Everything is rendered with `textContent`, never `innerHTML` from data.

## Server side (Cloudflare Pages Functions, `functions/api/`)

All of these except `/api/metrics` need the Homebase session cookie (`functions/_utils/downloads-auth.js`).

| Route | Purpose |
| --- | --- |
| `downloads/login`, `logout`, `session` | One shared Homebase sign-in, HMAC cookie on `/api` |
| `downloads` | GET: qBittorrent + SABnzbd queues, merged with the Sonarr/Radarr queues (stage: downloading, waiting to import, importing, import blocked, imported) and recent history. POST: pause/resume/remove/replace/top (move to the front: qBittorrent `topPrio`, SABnzbd `switch` to position 0) |
| `media/config`, `library`, `search`, `add`, `details`, `manage`, `releases`, `recent`, `calendar` | Sonarr (3 instances) and Radarr, via the bridge |
| `tv/[[path]]` | The TV remote, proxied to tvbot via the bridge. Allowed: GET `api/status`, `api/foryou`, `api/library`, `api/discover`, `api/locate`, `img/{id}`; POST `api/key`, `api/type`, `api/seek`, `api/playhere`, `cmd`. Minecraft: `api/minecraft` (status/actions), `api/minecraft/mods` (the server's mods newest first, plus mods taken off in the last 60 days), `api/minecraft/mod?id=` and `api/minecraft/modzip?ids=a.b.c|all=1` stream jar/zip downloads straight through; POST `api/minecraft/upload` (`uploadMod`, owner or Minecraft-only friend; name in `X-Mod-Name`, `?replace=1` to overwrite, up to 100 MB) streams a .jar through the bridge (FixedLengthStream, so tvbot gets a length) and tvbot checks it's a zip, warns if it isn't NeoForge, and writes it into the mods folder (mounted read-write at `/mcmods`), logging who added it (never buffered; the bridge passes `content-disposition`/`content-length`). tvbot reads the mods folder read-only at `/mcmods` and keeps `data/mcmods.json` to spot removals |
| `autopilot` | GET rules, last check, log; POST `{action:"run"}` checks now, `{action:"settings", rules}` switches rules |
| `autopilot/jarvis` | Jarvis's own door (no cookie): POST with `x-jarvis-token`, which the Worker's autopilot `verify` checks against `JARVIS_TOKEN`. Actions `status`, `run`, `fix` (same fixes as Needs you), `picked` (a release Jarvis grabbed: manualGrabs protection) |
| `autopilot/run` | The scheduled run (POST with `x-autopilot-token`, no cookie; the Worker confirms the token) |
| `report` | GET: last 7 days of imports (Sonarr/Radarr history), who watched what (tvbot watchdata), Autopilot log, media-drive forecast and cleanup size. Read-only |
| `storage` | GET drives, fill-up forecast and suggestions (`?summary=1`: drives + forecast only, for the Overview tile); POST `{action:"delete", confirm:true, items}` removes picked titles with their files |
| `mc/login`, `session`, `logout` | The Minecraft page's sign-in. Daniel's Homebase login gets the normal full session; a Minecraft-only friend (names and passwords only in the bridge Worker's secret `MC_LOGINS`, JSON `[{"user","pass"}]`, wrong tries limited to 8 per 15 min per address in KV) gets cookie `homebase_mc` (scope `minecraft`, 90 days, Path `/api`), which `tv/[[path]]` accepts only for `api/minecraft*` routes (`MINECRAFT_ONLY`) and every other route refuses. A friend's sign-in also clears Daniel's full session in that browser. The page hides the rest of the menu for a friend. To add or remove a friend: `wrangler secret put MC_LOGINS` |
| `mum/setup`, `home`, `search`, `request` | Mum's page. Own cookie (`homebase_mum`, path `/api/mum`, ~13 months, renews itself), set once by Daniel's sign-in on her phone; it can't open the rest of Homebase |
| `jarvis/[[path]]` | Jarvis's API, via the bridge (`x-homebase-service: jarvis`). `upkeep` (GET status, POST `{action: check}` or `{action: fix, id}`) is the server checks on Needs attention: after a restart, app connection tests, drive health and forecast, updates, recent changes (Jarvis `app/upkeep.py`); Jarvis answers it on the Homebase sign-in without its PIN. Streams `events`; `POST vision` forwards one JPEG (max 768 KiB) and its question for transient screen analysis. Jarvis also needs its own PIN |
| `jarvis/attach`, `jarvis/claude/file/<job>/<name>`, `jarvis/claude/jobs` | Attachments for Jarvis (2026-12-18): one file per POST, streamed through Pages and the bridge (95 MB max, `x-file-name`), held by Jarvis for the next request; and downloads of files a Claude Code job made; `claude/jobs` (GET list, POST {id, action: reply|stop, text}) feeds the page's CLAUDE panel. Page side: 📎 button, paste, drag-and-drop, tray above the command bar, `files` view. Test: `~/webdisplays/tests/jarvis-attach-test.js` |
| `pitwall/[[path]]` | Pitwall Web, via the bridge (`x-homebase-service: pitwall`): app files, F1 TV catalogue, OpenF1 (server-side login), live-timing and device-bus streams. GET/POST only; signed-out page loads redirect to `/pitwall/` |
| `metrics` | Glances, public by design (Glances only sees the system disk) |

`/api/health` requires the Homebase session. Sonarr and Radarr are checked through the private ARR bridge using their configured protected API keys; Jarvis, tvbot and Pitwall are checked through the same bridge (any answer from the app counts, Jarvis replies "enter your PIN" without a session); other published apps are checked at their public URLs. Results include `up`, `reachable`, and a `state` such as `online`, `auth_failed`, `not_configured`, `login_required`, `redirected`, `degraded`, or `unreachable`. This avoids treating Sonarr's web login page as its API health. Mocked safety tests live in `dashboard/tests/media-safety.test.mjs` and can be run with `node --test dashboard/tests/media-safety.test.mjs`.

## The private bridge

Home services are never exposed to the internet for Homebase. Pages calls the Worker
`workers/homebase-arr-bridge` through the `ARR_BRIDGE` service binding, and the Worker reaches
`192.168.8.150` over **Workers VPC** services on the home Cloudflare Tunnel:

| Binding | Service | Port |
| --- | --- | --- |
| `VPC_SONARR_DANIEL` / `_MUM` / `_EXTRA` | Sonarr | 8989 / 8990 / 8991 |
| `VPC_RADARR` | Radarr | 7878 |
| `VPC_TVBOT` (`homebase-tvbot`) | tvbot | 8765 |
| `VPC_JARVIS` (`homebase-jarvis`) | Jarvis | 8770 |
| `VPC_PITWALL` (`homebase-pitwall`) | Pitwall Web (secret `PITWALL_TOKEN`) | 8774 |

The Worker also has a KV namespace `AUTOPILOT` (`homebase-autopilot`) and a cron trigger every 15 minutes, see Autopilot below. A second cron (every 5 minutes) asks the Pitwall server `GET /notify/due` for F1 sessions starting within ~12 minutes and pushes them (type `f1`, opens `/pitwall/`); the Pages Function refuses `notify`/`setup` paths so browsers can't trigger it.

The Worker only forwards allow-listed paths (`SAFE_PATHS` in `src/index.js`). **A new tvbot route
needs adding in three places:** tvbot itself, `SAFE_PATHS.tvbot` in the bridge, and `ROUTES` in
`functions/api/tv/[[path]].js`. Then redeploy the Worker:

```sh
cd workers/homebase-arr-bridge && npx wrangler deploy   # needs CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
```

Pages itself deploys automatically from `main` (branches get preview URLs, but previews have no secrets,
so sign-in doesn't work there).

Daniel's private Alexa skill calls its own Worker, `workers/jarvis-alexa` (public on workers.dev, because Amazon has to reach it). It only forwards requests Amazon signed for his skill, to Jarvis's `/api/alexa`, using its own token (secret `ALEXA_TOKEN`) and the same `homebase-jarvis` VPC service. The skill's model is in `workers/jarvis-alexa/skill/`: edit `src/phrases.js`, then run `build-model.mjs`.

Jarvis's code is on the server in `~/vault-claude/jarvis` (see `PROGRESS.md` there), not in this repo. Its token is the Worker secret `JARVIS_TOKEN`, so it isn't a Pages secret.

**Jarvis screen share and laptop companion:** `/jarvis/` asks the browser to share a chosen screen/window only after a direct click. It does not record video; one resized frame is sent only when Daniel asks a question. Pages and the private bridge forward it to Jarvis `/api/vision`; Jarvis calls the configured Anthropic vision model and does not save the image or add it to chat history. The model provider receives the frame. The macOS source helper is `tools/jarvis-companion-macos/`; it binds only to loopback, pairs with a five-minute one-time code, keeps the resulting bearer token in memory on the helper and tab-scoped `sessionStorage` in the browser, and accepts only configured app/site aliases. It has no shell, file, mouse, or keyboard actions. Start it manually on the Mac to enable those actions; stopping it or hiding the Jarvis tab ends access/sharing.

## Cloudflare secrets (Pages, production)

`HOMEBASE_DOWNLOADS_*` (sign-in), `SONARR_DANIEL_API_KEY`, `SONARR_MUM_API_KEY`, `SONARR_EXTRA_API_KEY`,
`RADARR_API_KEY`, `SABNZBD_API_KEY`, qBittorrent credentials, and `TVBOT_TOKEN`. tvbot rejects a wrong
token with 401 (shown as "tvbot rejected Homebase's token"). Secrets only apply to deployments made
after they're saved, so retry the latest deployment after changing one.

## tvbot (not in this repo)

A small Python service on the server (`~/tvbot`, Docker, port 8765) that drives the TVs (Fire TVs over adb, the
Apple TV over pyatv) and talks to Jellyfin. Routes Homebase uses:

**New shows download episode by episode, not as a season pack** (2026-11-09). Seerr's own search is off on all three Sonarr servers
(`preventSearch`). tvbot's `requestflow.py` watches Seerr every 15 s: it searches each wanted, aired episode in order once Seerr has put
the show in Sonarr, and sends Mum's requests to her Sonarr (her Seerr account has no auto-approve for TV, so they wait as pending until tvbot
points them at server 1 and approves). Homebase's own add paths (`api/media/add.js`, `_utils/mum.js`) do the same through
`searchEpisodesOneByOne` in `_utils/arr.js`. Sonarr keys for this live in tvbot's `config.json` under `sonarr`.

- `GET /api/status?tv=` now playing; `GET /api/foryou` recommendations from watch history (Seerr), with poster and backdrop
- `GET /api/discover` Seerr trending (or `?q=` a search), trimmed to poster cards (`&details=1` adds genres, network, seasons, status, trailer, released); `GET /api/foryou?user=Mum` her picks
  (only users in config `foryou_users`, default Mum)
- `GET /api/mumfilms` folders in Mum's films (and ones being shared); `POST /api/sharefilm {folder}` shares one of Daniel's
- `GET /api/watchdata` every film/series per Jellyfin user (except Admin): played, % watched, started. Each user only
  sees their own libraries, so "watched by everyone" means everyone who can see it. Cached 10 min. Pages calls it
  directly from `functions/api/storage.js` (bridge `SAFE_PATHS` allows it), not through `/api/tv`
- `GET /api/locate?ref=&season=&episode=` Jellyfin item id; `ref` is `tvdb:<id>`, `tmdb:<id>` or a name
- `POST /cmd {text}` plain English ("play tvdb:428163 season 5 episode 1 in the living room")
- `POST /api/playhere {ref, season, episode, kind: app|web, device: iphone|ipad|android}` arms a two-minute
  server-side watcher that sends PlayNow to that device's Jellyfin app once it connects (resuming), never a TV

Play by id, not title: Jellyfin names both the UK and US "The Traitors" just "The Traitors".

## Media hub behaviour worth knowing

- *Needs attention → Subtitles and quality:* `GET /api/tv/api/librarycheck` (tvbot reads every episode's and film's streams from Jellyfin as Daniel, cached an hour; `?refresh=1` from "Refresh all checks"). Counts English subtitle tracks (embedded or external) and video height. Not counted in the attention badge.

- **Play:** "This device" on a phone opens the Jellyfin iOS app (`org.jellyfin.expo://`) and tvbot starts playback.
  On a computer it opens the title's Jellyfin page, because browsers won't autoplay in an unclicked tab.
  Picking a TV sends `play …` to tvbot.
- **Downloads** refresh in place (no fade) and show Grabbed → Downloading → Importing → Imported.
  The show sheet follows its episodes' downloads live every 3 s while open.
- **After a request** the sheet turns into the title's manage view; grabbing a release jumps to Downloads and highlights it.

## Autopilot (`functions/_utils/autopilot.js`, `functions/api/storage.js`)

Plan: `AUTOPILOT.md` in Daniel's vault folder. **Self-healing downloads**, every 15 minutes (Worker cron → `POST /api/autopilot/run`)
or "Check now" on the Autopilot tab. Its "needs you" items carry `serviceKey`/`queueId`/`downloadId`, so Needs attention offers one-tap
**Fix import**, **Find another** (blocklist + capped search, `POST /api/autopilot {action:"fix",fix:"research"}`) and **Remove** (`fix:"remove"`); blocked
downloads get the same buttons. Rules:
- *Stalled:* a qBittorrent torrent in `stalledDL`/`metaDL` with no activity for 60 min, or a failed job → Sonarr/Radarr
  `DELETE queue/{id}?removeFromClient&blocklist&skipRedownload=false` (blocklist, then they search again). Skipped when
  qBittorrent is disconnected or every torrent is stalled at once (VPN down), which is listed under Needs you instead.
- *Import blocked:* "not an upgrade" → removed from client and queue (no blocklist); sample/no video/suspicious file →
  blocklist and replace; anything else → Needs you, in plain English (`plainReason`, also used on Downloads rows).
- *Auto import* (`autoImport`): an import Sonarr/Radarr can't match → Autopilot does the Manual Import itself (`manualImport()`): a
  file goes to the queued episode when it is the only one, or when the S01E02 in its name matches an episode of that download; a film
  takes its largest file when that clearly dominates. Samples and ambiguous files are never guessed (→ Needs you after 2 tries).
  Torrents: Sonarr/Radarr look a download up by its hash exactly as stored (upper case), so `manualImport` uses `rawDownloadId`; the lower-cased `downloadId` finds no files (fixed 2026-11-29, test `autoimport.test.mjs`).
  Locked/unreachable files → `ProcessMonitoredDownloads` (up to 4 tries); "already imported" leftovers are removed from the queue.
- *Duplicate copies:* Sonarr's `episodeTitleRequired: always` holds a new episode's import while its title is TBA, and meanwhile keeps
  grabbing better releases, so one episode can sit in the queue 3 times. Once every copy has finished, Autopilot keeps the best
  (`qualityRank`: resolution, WEB/Blu-ray over HDTV, custom-format score, size), removes the rest, and imports it unless the library
  already has the same or better.
- *Retry failed* (`retryFailed`): a failed download (broken Usenet repair, unpack, dead torrent, stalled) is blocklisted and Autopilot
  searches for a different release itself, up to 3 failures per episode/film in 72 h (counted from Sonarr/Radarr history; releases taken down from Usenet, "cannot be completed", don't count and have their own cap of 10); after
  that it rests and the re-search rule tries again later. Sonarr/Radarr's own `autoRedownloadFailed` is switched off by Autopilot
  (`ensureRedownloadOff`, restored if the rule is turned off) so it is the only thing retrying. Failures from before it first looked
  are ignored; a failed upgrade attempt on something already in the library is ignored too (and hidden on the Downloads page).
- *Re-search:* monitored, aired, missing episodes/films → `EpisodeSearch`/`MoviesSearch` after 1 h, 6 h, 1 day, 3 days,
  then weekly; at most 10 per instance per run. At most 6 queue removals per run. Library files are never deleted.
- *Daily shows by date* (`functions/_utils/dailydates.js`, step 3b of `runAutopilot`): uploaders such as Deep71 on 1337x name a daily show "EastEnders 26th Nov 2026 1080", which
  Sonarr reads as season 20 and rejects as "Unknown Series" (episode search finds nothing, season search lists them all rejected). For *monitored* `seriesType: daily` series
  Autopilot takes the missing episodes that aired in the last 14 days, runs the season release search, reads the date after the show's name, and POSTs `api/v3/release` with
  `shouldOverride`, `seriesId`, `episodeIds`, quality and language (Sonarr 4.0.19 accepts this, it is what Interactive Search's override does). The existing *Auto import* rule then imports
  the file if Sonarr cannot. At most 4 per run; episodes with nothing readable yet wait 3 h, 6 h, 1 day, 3 days (`dailyTried`). Tests: `dashboard/tests/dailydates.test.mjs`.
- State (rule switches, last 150 log entries, back-off) is one JSON value in KV, read and written through the bridge
  (`x-homebase-service: autopilot`, paths `state` GET/PUT and `verify`). The Worker has no public route, so only Pages reaches it.
- The cron needs the Worker secret `AUTOPILOT_TOKEN`; without it the schedule does nothing.

**Drive figures (one rule everywhere, Homebase and Jarvis):** used = size minus free, and 1 TB = 1024 GB, as Windows and Sonarr show it.

**Storage planner:** drives come from Sonarr/Radarr `diskspace` (grouped by size, so `/Server`, `/movies`… are one drive);
the forecast is the last 30 days of `downloadFolderImported` sizes. Suggestions (finished by everyone who can see it,
not started in 90+ days, the same show in two Sonarrs, oversized) skip anything imported in the last 30 days or aired in
the last 60. Nothing is removed until Daniel ticks titles and confirms in a sheet.

## Mum's request page (`functions/_utils/mum.js`)

Recommended (tvbot `api/foryou?user=Mum`: her Jellyfin history minus Zayah's library and kids' genres, plus anchors
like The Night Agent, Reacher and Tyler Perry; drama/soap/action/crime boosted, every third pick a film; tuned in
`FORYOU_PROFILES` in tvbot), trending
(tvbot `api/discover`, Seerr trending) and search (tvbot `api/discover?q=`). Request adds shows to **Sonarr Mum**
(its `/mum tv` root, her usual quality profile, monitor all, search now) and films to **Radarr** with the
`/Server/Media/Movies - Mum` root folder. Cards and the details sheet show genres, network or UK streaming service, seasons/episodes and
whether a show is returning, ended or cancelled, runtime, and a YouTube trailer (tvbot `details=1` on `api/foryou` and
`api/discover`, Seerr details cached a day). Titles that aren't out yet (no digital/disc release, or not aired) are
hidden so nothing unreleased gets requested. Status per title: request / coming soon / on your TV. A film Daniel already has can't go into Radarr
twice, so Request asks tvbot (`POST api/sharefilm {folder}`) to hardlink its folder from `Movies - Daniel` into
`Movies - Mum` (same NTFS drive: instant, no extra space; copies only if a link fails) and rescan her Jellyfin
films library. tvbot mounts the drive's `Media` folder at `/library` for this. Private films never appear.

## Checking a change

There are no automated tests. What has worked: serve `dashboard/` with Playwright, mock the `/api/*`
responses (`page.route`), and screenshot each view at 1440×900 and 390×844 in dark and light themes,
checking for console errors and horizontal overflow (`document.documentElement.scrollWidth > innerWidth`).

**Screen Player and HEVC:** `jf.js` `can()` offers HEVC (incl. 10-bit) to Jellyfin only when the browser reports it can decode it, so Jellyfin can direct-play or remux it. Otherwise 4K HEVC is transcoded on the server CPU (the Skylake iGPU cannot hardware-decode 10-bit HEVC).

**Media hub preview (`/media/next/`) back ends added 2026-12-12:**
- *Tell me when it's ready*: `functions/_utils/watchlist.js` + Autopilot rule `watchlist`; list in KV state `watch`, edited with `POST /api/autopilot {action:"watch", op:"add"|"remove"}`; sends a push whose URL is `/media/next/#title/<serviceKey>/<id>` (change `HUB` when the hub replaces `/media/`).
- *Deep links*: `#title/<serviceKey>/<id>` opens a title sheet.
- *Play on Minecraft screen*: Play-on menus call `/api/jarvis/streamer/play` (Jarvis `streamer_play` tool; needs a Screen Player open).
- *Slow downloads while someone streams*: `/api/jarvis/throttle` (Jarvis `app/throttle.py`, off by default).
- *1080p copy of a 4K film*: `/api/jarvis/twin` (Jarvis `app/twin.py`; cron runs `jarvis/host/twin-worker.py` overnight, which runs an ffmpeg container). Code lives in `~/vault-claude/jarvis`, not this repo.

**Remote (Aurora, live at `/remote/` since 2026-12-12; previous Remote at `/remote/old/`; assets stay in `remote/next/`):** `remote/index.html`, `remote/next/{remote.js,remote.css}`; volume slider via tvbot `GET/POST api/volume` (exact level only for the Living Room Samsung, which tvbot controls directly over the home network since 2026-12-22, no longer through SmartThings; others keep the buttons); same `tv/[[path]]` calls as `/remote/`, plus tvbot `GET api/status` now returns `audio`, `subs`, `chapters`, `segments` (Jellyfin intro/outro marks), `audioIndex`, `subIndex`, `sleepAt`; `POST api/track {tv, kind: "audio"|"subtitle", index}` and `POST api/sleep {tv, minutes}` (in-memory timer in tvbot, lost on restart). Saved shortcuts live in the browser (`rm_short`). Test: `~/webdisplays/tests/remote-next-test.js`.

**Minecraft (Aurora, live at `/minecraft/` since 2026-12-12; previous page at `/minecraft/old/`; assets stay in `minecraft/next/`):** `minecraft/index.html`, `minecraft/next/{minecraft.js,minecraft.css}`; same `tv/[[path]]` Minecraft calls plus tvbot `GET api/minecraft/history` (24 h of five-minute samples, sampler thread in `~/tvbot/mcextra.py`), `api/minecraft/players` (who played when, parsed from the server's log files, mounted read-only into tvbot at `/mclogs`), `api/minecraft/backups` (backup zips, mounted read-only at `/mcbackups`). POST `api/minecraft` also takes `message {player,text}`, `kick {player}`, `warnrestart {minutes}` (in-game countdown, `save-all`, restart; in memory), `cancelrestart`, `setjoin {address}` (stored in tvbot `data/mc-join.json`). A Minecraft-only friend can now only POST `action: "start"` (everything else returns 403 `owner_only`). Test: `~/webdisplays/tests/minecraft-next-test.js`.

**Report (Aurora, live at `/report/` since 2026-12-12; previous at `/report/old/`; assets stay in `report/next/`):** `report/index.html`, `report/next/{report.js,report.css}`; `GET /api/report?days=7|14|30` now returns this period and the one before it (`added.prev`, `watched.prev`, `autopilot.prevTotal`), daily arrivals, plays (tvbot `GET api/activity?days=N`: per-person plays from Jellyfin last-played dates, cached 10 min), per-day server readings (bridge KV `metrics-daily`, rolled up in `sampleMetrics`, 40 days, via path `metrics-daily`), photo backup status (Jarvis `GET /api/photos`, written hourly by `~/bin/photos-status.sh` from a read-only Immich query and the nightly copy log) and plain-English `headline`, `wins`, `worries` (`functions/_utils/report.js`, tested in `tests/report.test.mjs`). Server readings only exist from 2026-12-12 on. Test: `~/webdisplays/tests/report-next-test.js`.

**Network speed (2026-12-12 fix):** Glances runs in a bridge network, so its `eth0` is its own container's, not the server's (the real card is `eno1`). Live download/upload now comes from Jarvis (`GET /api/netrate`, `app/netrate.py`, host network, rate over a 4 s window) via bridge path `netrate`; `functions/api/metrics/detail.js?what=net` and the bridge's 5-minute sampler both use it. Glances is still used for CPU, memory and containers.

**Cache gotcha (2026-12-12):** Cloudflare serves every static file with `max-age=14400` (4 hours) whatever `_headers` says, so a script keeps running from the browser cache until its `?v=` tag in the page HTML changes. After editing `media/next/*`, `remote/next/*`, `minecraft/next/*`, `report/next/*` or `aurora/*`, bump the tag in the page that loads it (`media/index.html`, `remote/index.html`, `minecraft/index.html`, `report/index.html`, `index.html`), not in the `next/index.html` redirect stubs.

**Cloudflare KV budget (free plan: 1,000 writes and 100,000 reads a day):** the bridge writes KV once per 5-minute sample (key `metrics-history`, holding the 24 h points and the per-day rollups together: 288 a day) plus Autopilot's state every 15 minutes (96 a day), about 390 a day in all. Keep new features from adding steady writes; if a daily total is needed, put it inside an existing document. Check usage with the GraphQL `kvOperationsAdaptiveGroups` query (the Cloudflare token can read it).

**Remote console (2026-12-19):** `/remote/` is one console for the chosen TV: the now-playing card beside a Siri-style remote (`remote/next/remote.js`, `remote.css`): clickpad (edge zones by angle, glow, hold-to-repeat) or touchpad, back/home/play/mute, a volume rocker (+ the level slider when the TV can report it), power (hold for the sleep timer), keyboard, apps (`api/apps`, `api/openapp`), menu. Presses go over one WebSocket, `GET /api/tv/ws`: the Pages Function checks the sign-in and origin, then hands the upgrade to the bridge (`remoteSocket`), which sends `{id, tv, keys}` to tvbot `/api/key` in order (tvbot now takes `keys: [...]`, up to 20), merges a burst, and answers `{id, ok, reply, ms}`; `{ping}` every 40 s while visible. If the socket can't open (or drops, e.g. Workers Free CPU limits), presses go as plain requests, sent at once, with any that pile up batched. The link line under the pad says Live · N ms or Standard connection. Test: `~/webdisplays/tests/remote-console-test.js`.

**Screen Player Homebase sign-in (2026-12-20):** (26 Dec 2026: names ignore capitals; `POST /api/screen/login {session:true}` signs in from the `homebase_mc` cookie, so a Minecraft-page sign-in in the same browser carries over; signing in on a shared in-world screen is allowed without a warning, the admin page still refuses there.) the Screen Player's sign-in tries `POST /api/screen/login` first (`functions/api/screen/login.js`): the bridge (`screenLogin`, service `screenlogin`) checks a Minecraft-page login the same way as `mclogin` (MC_LOGINS, the same wrong-guess limit) and signs in that friend's own Jellyfin account from the Worker secret `SCREEN_JELLYFIN` (`{"<homebase user, lower case>": {"user", "pass"}}`); the page keeps the token like a Jellyfin sign-in. Anything else falls through to Jellyfin's own login as before. Aaron: Jellyfin user `Aaron` (hidden, not admin, all of Movies - Daniel, plus only the shows Daniel picks (26 Dec 2026): Jellyfin limits the account to items tagged `aaron-ok`, carried by the films library and each allowed show; change them on the server with `docker exec -i -w /app tvbot python3 - list|add|remove "Show" < ~/tvbot/aaronshows.py`, lockout off since its password is random and known to no one; a copy for re-setting the secret is in `~/.config/jellyfin-aaron.json`, chmod 600). His Screen Player hidden-titles list was copied from Daniel's.
