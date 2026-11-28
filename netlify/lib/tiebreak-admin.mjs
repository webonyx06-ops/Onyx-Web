// Tercer partido (desempate) de un enfrentamiento: automático, manual y reservado.
// Un enfrentamiento = misma fecha + mismos dos equipos. Máximo 3 partidos oficiales; el 3.º solo cuenta si va 1-1.
// Reservas: tiebreakreserves/<clave> (solo el servidor las lee; NO son partidos, no se muestran ni cuentan como jugados).
import { createHash } from "node:crypto";
const fail = (status, text) => { throw Object.assign(new Error(text), { status }); };
const sha = (v) => createHash("sha256").update(typeof v === "string" ? v : JSON.stringify(v)).digest("hex");
export const reserveKey = (fecha, a, b) => "tbr_" + sha([+fecha, ...[a, b].sort()]).slice(0, 24);
export const canManage = (who) => !!(who && (who.ultra || who.role === "admin"));
const validTime = (v) => v === "" || (typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) && new Date(v + "Z").toISOString().slice(0, 16) === v);

// Estado de un enfrentamiento a partir de los partidos de esa fecha.
export function readSeries(docs, a, b) {
  const key = [a, b].sort();
  const games = docs.filter((d) => { const m = d.data(); return key.includes(m.a) && key.includes(m.b) && m.a !== m.b; });
  const existing = games.find((d) => d.data().leg === "desempate") || null;
  const pair = games.filter((d) => d.data().leg !== "desempate");
  const winners = pair.map((d) => d.data()).filter((m) => m.status === "played" && m.ra != null && m.rb != null && +m.ra !== +m.rb).map((m) => (+m.ra > +m.rb ? m.a : m.b));
  const state = pair.length !== 2 || winners.length < 2 ? "incomplete" : new Set(winners).size === 2 ? "tied" : "decided";
  const id = existing ? existing.id : pair.length === 2 ? "tb_" + sha(pair.map((d) => d.id).sort()).slice(0, 24) : null;
  return { key, pair, existing, state, id };
}

// Crea (si hace falta) o cancela la reserva según el resultado real. Idempotente.
export async function ensureTiebreak(db, fecha, a, b, who) {
  return db.runTransaction(async (tx) => {
    const round = await tx.get(db.collection("matches").where("fecha", "==", fecha));
    const S = readSeries(round.docs, a, b);
    const rref = db.doc("tiebreakreserves/" + reserveKey(fecha, a, b)), rs = await tx.get(rref), R = rs.exists ? rs.data() : null;
    const ref = S.id ? db.doc("matches/" + S.id) : null, taken = ref && !S.existing ? (await tx.get(ref)).exists : false;
    if (S.state === "decided") {
      const cancel = !!(R && R.status === "reserved");
      if (cancel) tx.update(rref, { status: "cancelled", cancelledAt: Date.now() });
      // Se corrigió a 2-0: un tercer partido sin resultado ya no corresponde y se retira. Si ya se jugó, hace falta revisión administrativa.
      const ex = S.existing, played = ex && ex.data().status === "played";
      if (ex && !played) tx.delete(ex.ref || db.doc("matches/" + ex.id));
      return { state: "decided", id: null, cancelled: cancel, removed: ex && !played ? ex.id : null, review: !!played };
    }
    if (S.state !== "tied") return { state: "incomplete", id: null };
    if (S.existing) { if (R && R.status === "reserved") tx.update(rref, { status: "used", matchId: S.id }); return { state: "tied", id: S.id, created: false }; }
    if (taken) fail(409, "El identificador del desempate ya está en uso.");
    const first = S.pair[0].data(), res = R && R.status === "reserved" ? R : null;
    tx.set(ref, { fecha, a: S.key[0], b: S.key[1], leg: "desempate", status: "pending", ra: null, rb: null, ot: false, noShow: null, date: res?.date || "", map: res?.map || first.deciderMap || null, initialSide: first.deciderSide || null, stats: {}, auto: true, adminNote: res?.note || "", createdBy: who.uid });
    if (res) tx.update(rref, { status: "used", matchId: S.id, usedAt: Date.now() });
    return { state: "tied", id: S.id, created: true };
  });
}

// Revisa todos los enfrentamientos con resultados y crea o cancela lo que corresponda. Solo staff.
export async function syncTiebreaks(db, who) {
  if (!who || !who.staff) fail(403, "Solo staff.");
  const all = await db.collection("matches").get(), seen = new Map();
  for (const d of all.docs) { const m = d.data(); if (m.leg === "desempate" || !m.a || !m.b || m.a === m.b) continue; seen.set(+m.fecha + "|" + [m.a, m.b].sort().join("~"), [+m.fecha, m.a, m.b]); }
  const created = [], cancelled = [], pending = [], removed = [], review = [];
  for (const [fecha, a, b] of seen.values()) {
    const r = await ensureTiebreak(db, fecha, a, b, who);
    if (r.created) created.push(r.id); else if (r.state === "tied" && r.id) pending.push(r.id);
    if (r.cancelled) cancelled.push(reserveKey(fecha, a, b));
    if (r.removed) removed.push(r.removed);
    if (r.review) review.push({ fecha, a, b });
  }
  return { created, cancelled, pending, removed, review, checked: seen.size };
}

// Admin / Ultra Staff: crea el tercer partido ahora o lo reserva para más adelante.
export async function createManualTiebreak(db, who, { mid, map = null, date = "", note = "", reserve = false } = {}) {
  if (!canManage(who)) fail(403, "Solo Admin y Ultra Staff pueden crear desempates.");
  if (typeof mid !== "string" || !/^[A-Za-z0-9_\-]{1,40}$/.test(mid)) fail(400, "Partido inválido.");
  if (!validTime(date || "")) fail(400, "El horario no es válido.");
  map = map ? String(map).slice(0, 30) : null; note = String(note || "").slice(0, 300);
  return db.runTransaction(async (tx) => {
    const src = await tx.get(db.doc("matches/" + mid)); if (!src.exists) fail(404, "Ese partido no existe.");
    const m = src.data(), round = await tx.get(db.collection("matches").where("fecha", "==", m.fecha));
    const S = readSeries(round.docs, m.a, m.b);
    const rref = db.doc("tiebreakreserves/" + reserveKey(m.fecha, m.a, m.b)), rs = await tx.get(rref);
    if (S.existing) fail(409, "Este enfrentamiento ya tiene su tercer partido.");
    if (S.state === "decided") fail(409, "El enfrentamiento terminó 2-0: no corresponde un desempate.");
    if (S.state === "tied" || (!reserve && S.pair.length === 2)) {
      const ref = db.doc("matches/" + S.id); if ((await tx.get(ref)).exists) fail(409, "El identificador del desempate ya está en uso.");
      tx.set(ref, { fecha: m.fecha, a: S.key[0], b: S.key[1], leg: "desempate", status: "pending", ra: null, rb: null, ot: false, noShow: null, date, map: map || m.deciderMap || null, initialSide: m.deciderSide || null, stats: {}, manual: true, adminNote: note, createdBy: who.uid });
      if (rs.exists && rs.data().status === "reserved") tx.update(rref, { status: "used", matchId: S.id, usedAt: Date.now() });
      return { id: S.id, created: true, reserved: false };
    }
    if (!reserve) fail(409, "El enfrentamiento todavía no tiene sus dos partidos (ida y vuelta).");
    tx.set(rref, { fecha: m.fecha, a: S.key[0], b: S.key[1], map, date, note, status: "reserved", by: who.uid, at: Date.now() });
    return { id: null, created: false, reserved: true };
  });
}
