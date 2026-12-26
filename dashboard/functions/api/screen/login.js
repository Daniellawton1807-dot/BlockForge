import { json, mcSession, readJsonBody, validRequestOrigin } from "../../_utils/downloads-auth.js";

// The Screen Player's "sign in with your Homebase login" (Daniel, 2026-12-20): a friend signs in with the login they use for the Minecraft
// page and gets their own Jellyfin account on the Screen Player, without ever seeing its password. The bridge Worker checks the login
// (with the Minecraft page's limit on wrong guesses) and signs that account in to Jellyfin; the page keeps the token like any Jellyfin sign-in.
export async function onRequest({ request, env }) {
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, { allow: "POST" });
  if (!validRequestOrigin(request)) return json({ error: "Request origin could not be verified." }, 403);
  let body;
  try { body = await readJsonBody(request); } catch { return json({ error: "Could not read the sign-in." }, 400); }
  const username = typeof body?.username === "string" ? body.username.slice(0, 512) : "";
  const password = typeof body?.password === "string" ? body.password.slice(0, 512) : "";
  // Already signed in on the Minecraft page in this browser: use that instead of asking again (2026-12-26). Only the signed cookie says who it is.
  let sessionUser = "";
  if (body?.session === true) {
    const mc = await mcSession(request, env);
    if (!mc?.user) return json({ error: "Not signed in on the dashboard." }, 401);
    sessionUser = mc.user;
  }
  if (!env.ARR_BRIDGE || (!sessionUser && (!username || !password))) return json({ error: "Wrong name or password." }, 401);
  let r;
  try {
    r = await env.ARR_BRIDGE.fetch(new Request("https://homebase-arr-bridge/screenlogin", { method: "POST", headers: { "x-homebase-service": "screenlogin", "content-type": "application/json" },
      body: JSON.stringify({ ...(sessionUser ? { sessionUser } : { username, password }), device: String(body?.device || "").slice(0, 80), ip: request.headers.get("cf-connecting-ip") || "" }) }));
  } catch {
    return json({ error: "Couldn't check that sign-in right now." }, 502);
  }
  const d = await r.json().catch(() => ({}));
  if (r.status === 429) return json({ error: "Too many wrong tries. Wait 15 minutes and try again." }, 429);
  if (r.status === 401) return json({ error: "Wrong name or password." }, 401);
  if (!r.ok || !d.ok) return json({ error: d.error || "Couldn't sign in right now." }, r.status === 403 ? 403 : 502);
  return json({ token: d.token, userId: d.userId, name: d.name });
}
