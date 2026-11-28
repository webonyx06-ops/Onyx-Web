// Auditoría de la clasificación (solo Ultra Staff). Ruta: /api/standings-audit (POST)
//   { action: "preview" }                 → compara puntos viejos y oficiales y lista problemas. No escribe nada.
//   { action: "backup", note? }           → guarda un respaldo + la vista previa en standingsaudits/ (historial de revisiones)
//   { action: "history" }                 → últimas revisiones guardadas
// La clasificación se calcula siempre a partir de los resultados: por eso no hay puntos guardados que reescribir.
import { initAdmin } from "../lib/admin.mjs";
import { json, whoIs, readBody } from "../lib/auth.mjs";
import { auditStandings, backupSnapshot } from "../lib/standings-audit.mjs";

async function load(db) {
  const [t, m, c] = await Promise.all([db.collection("teams").get(), db.collection("matches").get(), db.doc("league/config").get()]);
  return { teams: Object.fromEntries(t.docs.map((d) => [d.id, d.data()])), matches: Object.fromEntries(m.docs.map((d) => [d.id, d.data()])), config: c.exists ? c.data() : {}, players: {} };
}
export async function run(db, who, b) {
  if (!who || !who.ultra) throw Object.assign(new Error("Solo Ultra Staff."), { status: 403 });
  if (b.action === "history") {
    const q = await db.collection("standingsaudits").get();
    return { items: q.docs.map((d) => ({ id: d.id, at: d.data().at, by: d.data().u, note: d.data().note || "", changed: d.data().summary?.changed ?? null })).sort((x, y) => y.at - x.at).slice(0, 20) };
  }
  const raw = await load(db), audit = auditStandings(raw);
  if (b.action === "preview") return audit;
  if (b.action === "backup") {
    const id = "audit_" + Date.now(), now = Date.now();
    await db.doc("standingsaudits/" + id).set({ at: now, by: who.uid, u: who.u || who.uid, note: String(b.note || "").slice(0, 300), backup: backupSnapshot(raw), summary: { changed: audit.changed, issues: audit.issues.length, series: audit.series }, diff: audit.diff, issues: audit.issues.slice(0, 200) });
    return { id, ...audit };
  }
  throw Object.assign(new Error("Acción desconocida."), { status: 400 });
}
export default async function (req) {
  if (req.method !== "POST") return json(405, { error: "Usá POST." });
  try { const admin = initAdmin(), who = await whoIs(req, admin); return json(200, await run(admin.firestore(), who, await readBody(req, 20000))); }
  catch (e) { return json(e.status || 500, { error: e.status ? e.message : "No se pudo completar la auditoría." }); }
}
export const config = { path: "/api/standings-audit" };
