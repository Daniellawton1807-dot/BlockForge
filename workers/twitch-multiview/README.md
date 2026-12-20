# Multiview (twitch.danielvault.uk)

Daniel's own Twitch: a home screen (followed, recommended, top categories, top live), Browse, category, channel
(live, past broadcasts, clips), search and Following pages, with everything playing in a multi-stream viewer.
Static files served by a Cloudflare Worker with static assets:

- `public/index.html` markup, `public/app.css` styles
- `public/watch.js` the watching side: tiles (live channels and `vod-<id>` past broadcasts), layouts, mixer, chat, groups, sign-in, search suggestions
- `public/vod.js` past broadcasts: the picker (offline tiles, ⟲ button) and VOD sync. Each VOD's `created_at` gives its real start time, so tiles are lined up by wall-clock time (`pos = W - start + offset`); a 2 s loop corrects drift over 1.5 s, scrubbing one with Twitch's own bar makes it the leader, ±1s nudges are saved per VOD (`mv-vodoff`)
- `public/home.js` the browse side: hash routes `#/`, `#/browse`, `#/browse/live`, `#/game/<id>`, `#/channel/<login>`, `#/search/<q>`, `#/following`, `#/watch`, plus the mini-player
- Bump the `?v=` tags in index.html when changing css/js.
Uses the official Twitch embed player, "Sign in with Twitch" in the browser (implicit flow, public client id only, no secret),
the anonymous Twitch chat socket for the merged chat, and 7TV/BTTV for emotes.

The Twitch app's OAuth Redirect URLs must include `https://twitch.danielvault.uk/`.

Deploy (from this folder):

    PATH=~/.local/node/bin:$PATH CLOUDFLARE_API_TOKEN=$(cat ~/.config/cloudflare-token) CLOUDFLARE_ACCOUNT_ID=9060bb3e6d6bc498813a2e32a44a43a3 npx wrangler@4 deploy

The old Homebase address `/multiview/` redirects here.
