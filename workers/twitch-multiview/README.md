# Multiview (twitch.danielvault.uk)

Watch several Twitch streams at once. A single static page (`public/index.html`) served by a Cloudflare Worker with static assets.
Uses the official Twitch embed player, "Sign in with Twitch" in the browser (implicit flow, public client id only, no secret),
the anonymous Twitch chat socket for the merged chat, and 7TV/BTTV for emotes.

The Twitch app's OAuth Redirect URLs must include `https://twitch.danielvault.uk/`.

Deploy (from this folder):

    PATH=~/.local/node/bin:$PATH CLOUDFLARE_API_TOKEN=$(cat ~/.config/cloudflare-token) CLOUDFLARE_ACCOUNT_ID=9060bb3e6d6bc498813a2e32a44a43a3 npx wrangler@4 deploy

The old Homebase address `/multiview/` redirects here.
