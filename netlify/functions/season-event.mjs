// Evento de temporada (Navidad). Ruta: /api/season-event
//   GET  → configuración pública + si está activo ahora (hora de Buenos Aires). Sin datos de usuarios.
//   POST → solo Ultra Staff: { config } guarda · { action: "reset" } restaura la identidad original (apagado).
// No toca datos de usuarios, perfiles, tienda ni nada competitivo.
import { initAdmin } from "../lib/admin.mjs";
import { json, whoIs, readBody } from "../lib/auth.mjs";
import { normSeason, isActive, defaultSeason } from "../../public/js/season-fx.mjs";

const REF = "sys/seasonevent";
export async function run(db, who, method, body, now = Date.now()) {
  if (method === "GET") {
    const d = await db.doc(REF).get();
    const config = normSeason(d.exists ? d.data() : null);
    return { config, active: isActive(config, now), now, configured: d.exists };
  }
  if (!who || !who.ultra) throw Object.assign(new Error("Solo Ultra Staff."), { status: 403 });
  const cur = (await db.doc(REF).get()).data();
  const next = body && body.action === "reset" ? defaultSeason() : normSeason({ ...normSeason(cur), ...(body && body.config) });
  await db.doc(REF).set({ ...next, updatedAt: now, updatedBy: who.uid });
  await db.collection("audit").doc().set({ at: now, uid: who.uid, u: who.u, role: who.role, txt: body && body.action === "reset" ? "Restauró la identidad original (Navidad apagada)" : `Configuró Navidad (${next.enabled ? "activada" : "apagada"}, hasta ${next.to || "sin fecha"})` });
  return { config: next, active: isActive(next, now), now, configured: true };
}
export default async function (req) {
  try {
    const admin = initAdmin(), db = admin.firestore();
    if (req.method === "GET") return json(200, await run(db, null, "GET"), { "cache-control": "public, max-age=30" });
    if (req.method !== "POST") return json(405, { error: "Método no permitido." });
    const who = await whoIs(req, admin);
    return json(200, await run(db, who, "POST", await readBody(req, 4000)));
  } catch (e) { return json(e.status || 500, { error: e.status ? e.message : "No se pudo completar la operación." }); }
}
export const config = { path: "/api/season-event" };
