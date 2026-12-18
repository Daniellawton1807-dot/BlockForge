import { json, loginConfigured, readJsonBody, validRequestOrigin, validSession } from "../../_utils/downloads-auth.js";

// Jarvis (~/vault-claude/jarvis on the server), through the private bridge. Needs the Homebase sign-in;
// Jarvis then asks for its own PIN. The bridge Worker holds the token, so it never reaches this code or the browser.
const ROUTES = { GET: /^(state|events|today|brain|settings|upkeep|throttle|twin|tts\/[a-f0-9]{40}|img\/[A-Za-z0-9]{1,64}|claude\/file\/[\w-]{8,40}\/[^/]{1,200}|claude\/jobs)$/, POST: /^(pin|chat|confirm|stt|vision|tts|control|settings|upkeep|throttle|twin|streamer\/play|attach|claude\/jobs)$/ };
// attach: one file for Jarvis (📎, paste or drop on the Jarvis page, 2026-12-18), streamed through, 95 MB at most. claude/file: one Claude made.
const ATTACH_MAX = 95 * 1024 * 1024;
// upkeep: the server checks on Needs attention (Daniel, 2026-12-03). Jarvis answers it on the Homebase sign-in alone, without his PIN.

// each phone or browser's own conversation with Jarvis (Daniel, 2026-12-02): a random id the page keeps, nothing personal
function deviceId(request) {
  const id = request.headers.get("x-jarvis-device") || "";
  return /^[A-Za-z0-9-]{8,64}$/.test(id) ? id : "";
}

export async function onRequest({ request, env, params }) {
  const method = request.method.toUpperCase();
  if (!ROUTES[method]) return json({ code: "method_not_allowed", error: "Method not allowed." }, 405, { allow: "GET, POST" });
  if (method === "POST" && !validRequestOrigin(request)) return json({ code: "invalid_origin", error: "Request origin was rejected." }, 403);
  if (!loginConfigured(env)) return json({ code: "login_setup_required", error: "Dashboard login has not been configured." }, 503);
  if (!await validSession(request, env)) return json({ code: "login_required", error: "Sign in to use Jarvis." }, 401);

  const path = (Array.isArray(params.path) ? params.path : [String(params.path || "")]).join("/");
  if (!ROUTES[method].test(path)) return json({ code: "not_found", error: "Not available." }, 404);
  if (!env.ARR_BRIDGE) return json({ code: "binding_missing", error: "Private bridge is not bound." }, 503);

  let body;
  if (method === "POST" && path === "attach") {
    const size = Number(request.headers.get("content-length") || 0);
    if (!size || size > ATTACH_MAX) return json({ code: "too_large", error: "Files can be up to 95 MB." }, 413);
    body = request.body;
  } else if (method === "POST" && ["stt", "vision"].includes(path)) {
    body = await request.arrayBuffer();
    const maximum = path === "vision" ? 786432 : 1048576;
    if (body.byteLength > maximum) return json({ code: "too_large", error: path === "vision" ? "That screen image is too large." : "That recording is too long." }, 413);
  } else if (method === "POST") {
    try { body = JSON.stringify(await readJsonBody(request, 4096)); }
    catch { return json({ code: "invalid_request", error: "Could not read that." }, 400); }
  }
  let response;
  try {
    response = await env.ARR_BRIDGE.fetch(new Request("https://homebase-arr-bridge/" + path.split("/").map(encodeURIComponent).join("/"), {
      method,
      headers: {
        "x-homebase-service": "jarvis",
        "x-jarvis-session": request.headers.get("x-jarvis-session") || "",
        "x-jarvis-device": deviceId(request),
        "accept": request.headers.get("accept") || "application/json",
        ...(request.headers.get("range") ? { range: request.headers.get("range") } : {}),
        ...(path === "vision" && request.headers.get("x-jarvis-question") ? { "x-jarvis-question": request.headers.get("x-jarvis-question").slice(0, 1000) } : {}),
        ...(path === "vision" && request.headers.get("x-jarvis-model") ? { "x-jarvis-model": request.headers.get("x-jarvis-model").slice(0, 16) } : {}),
        ...(path === "attach" ? { "x-file-name": (request.headers.get("x-file-name") || "file").slice(0, 400), "content-length": request.headers.get("content-length") } : {}),
        ...(body ? { "content-type": path === "stt" ? "audio/wav" : path === "vision" ? "image/jpeg" : path === "attach" ? (request.headers.get("content-type") || "application/octet-stream").slice(0, 100) : "application/json" } : {})
      },
      body
    }));
  } catch {
    return json({ code: "jarvis_unavailable", error: "Jarvis isn't reachable right now." }, 503);
  }
  const headers = new Headers({ "cache-control": response.headers.get("cache-control") || "no-store", "x-content-type-options": "nosniff" });
  for (const name of ["content-type", "content-length", "content-range", "accept-ranges"]) {
    const value = response.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(response.body, { status: response.status, headers });
}
