// Signed-in detail for the Home page: live network speeds, which containers use the most CPU or memory, and the last day of readings.
// The readings are taken every 5 minutes by the bridge Worker (sampleMetrics) and kept in KV, so they exist even when nobody has Homebase open.
import { json, loginConfigured, validSession } from "../../_utils/downloads-auth.js";

const num = v => { const n = Number(v); return Number.isFinite(n) ? n : 0; };

export async function onRequest({ env, request }) {
  if (request.method !== "GET") return json({ code: "method_not_allowed", error: "Method not allowed." }, 405);
  if (!loginConfigured(env)) return json({ code: "login_setup_required", error: "Dashboard login has not been configured." }, 503);
  if (!await validSession(request, env)) return json({ code: "login_required", error: "Sign in to see server detail." }, 401);
  const what = new URL(request.url).searchParams.get("what");
  if (!["net", "cpu", "mem"].includes(what)) return json({ code: "invalid_request", error: "Ask for net, cpu or mem." }, 400);

  // Glances' network and container readings are behind Cloudflare Access on the public address, so ask through the private bridge.
  if (!env.ARR_BRIDGE) return json({ code: "binding_missing", error: "Private bridge is not bound." }, 503);
  const get = async path => {
    const r = await env.ARR_BRIDGE.fetch(new Request("https://homebase-arr-bridge/api/4/" + path, { headers: { "x-homebase-service": "glances" } }));
    if (!r.ok) throw new Error("Glances " + path + " returned HTTP " + r.status + ".");
    return r.json();
  };
  try {
    if (what === "net") {
      // Glances sits in its own network namespace, so the real card is read by Jarvis (host network): live down and up
      const r = await env.ARR_BRIDGE.fetch(new Request("https://homebase-arr-bridge/netrate", { headers: { "x-homebase-service": "jarvis" } }));
      if (!r.ok) throw new Error("Network readings returned HTTP " + r.status + ".");
      const n = await r.json();
      return json({ iface: String(n.iface || ""), downBps: num(n.downBps), upBps: num(n.upBps), at: Date.now() });
    }
    const [containers, history] = await Promise.all([
      get("containers"),
      env.ARR_BRIDGE ? env.ARR_BRIDGE.fetch(new Request("https://homebase-arr-bridge/metrics", { headers: { "x-homebase-service": "autopilot" } })).then(r => r.ok ? r.json() : { points: [] }).catch(() => ({ points: [] })) : { points: [] }
    ]);
    const rows = (Array.isArray(containers) ? containers : []).map(c => ({ name: String(c.name || ""), cpu: Math.round(num((c.cpu && c.cpu.total) ?? c.cpu_percent) * 10) / 10, memBytes: num(c.memory_usage || (c.memory && c.memory.usage)) }));
    rows.sort((a, b) => what === "cpu" ? b.cpu - a.cpu : b.memBytes - a.memBytes);
    const points = (history.points || []).map(p => ({ t: p.t, v: what === "cpu" ? p.cpu : p.mem })).filter(p => Number.isFinite(p.v));
    return json({ top: rows.slice(0, 5), points });
  } catch (error) {
    return json({ code: "glances_unavailable", error: error instanceof Error ? error.message : "Glances did not answer." }, 502);
  }
}
