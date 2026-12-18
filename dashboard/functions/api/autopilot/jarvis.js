import { json, readJsonBody } from "../../_utils/downloads-auth.js";
import { fixQueueItem, grabKey, loadState, runAutopilot, saveState, verifyJarvisToken } from "../../_utils/autopilot.js";

// Jarvis's door into Autopilot (Daniel, 2026-12-18: "anything need me?", "import it", "find another" by voice).
// No cookie: Jarvis sends its own token and the bridge Worker, the only place JARVIS_TOKEN lives, confirms it.
// POST {action: "status"} | {action: "run"} | {action: "fix", fix, serviceKey, queueId} | {action: "picked", title}
function brief(state) {
  const run = state.lastRun || {};
  return {
    at: run.at || null, trigger: run.trigger || null,
    fixed: run.fixed ?? null, checked: run.checked ?? null, waiting: run.waiting ?? null, notes: run.notes || [],
    needsYou: (run.needsYou || []).slice(0, 20),
    rules: state.settings?.rules || {},
    watch: (state.watch || []).map(w => ({ title: w.title, serviceKey: w.serviceKey, id: w.id })),
    log: (state.log || []).slice(0, 10)
  };
}

export async function onRequestPost({ request, env }) {
  if (!await verifyJarvisToken(env, request.headers.get("x-jarvis-token") || "")) return json({ error: "Not allowed." }, 403);
  let body;
  try { body = await readJsonBody(request, 2048); } catch { return json({ error: "Could not read the request." }, 400); }
  try {
    if (body?.action === "status") return json(brief(await loadState(env)));
    if (body?.action === "run") return json(brief(await runAutopilot(env, "jarvis")));
    if (body?.action === "fix") {
      const queueId = Number(body.queueId);
      if (!["research", "remove", "usenet", "import"].includes(body.fix) || typeof body.serviceKey !== "string" || !Number.isSafeInteger(queueId) || queueId <= 0) return json({ error: "That fix isn't available." }, 400);
      return json({ ok: true, message: await fixQueueItem(env, body.serviceKey, queueId, body.fix) });
    }
    if (body?.action === "picked") {   // a release Jarvis grabbed by hand: same protection as the Media hub's picker
      const title = String(body.title || "").slice(0, 700);
      if (!title) return json({ error: "No title." }, 400);
      const state = await loadState(env); state.manualGrabs[grabKey(title)] = Date.now(); await saveState(env, state);
      return json({ ok: true });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (error) {
    return json({ error: error?.message || "Autopilot couldn't finish." }, 502);
  }
}
