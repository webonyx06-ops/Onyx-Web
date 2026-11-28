import test from "node:test";
import assert from "node:assert/strict";
import "../public/js/series.js";
import { fakeDb } from "./helpers/fakedb.mjs";
import { syncTiebreaks, createManualTiebreak, reserveKey } from "../netlify/lib/tiebreak-admin.mjs";

const staff = { uid: "s1", staff: true, role: "staff" }, ultra = { uid: "u1", staff: true, ultra: true, role: "ultra" }, admin = { uid: "a1", staff: true, role: "admin" };
const game = (id, fecha, a, b, ra, rb, leg) => ({ ["matches/" + id]: { fecha, a, b, leg, status: ra == null ? "pending" : "played", ra: ra ?? null, rb: rb ?? null, stats: {} } });
const tbs = (db) => Object.entries(db._coll("matches")).filter(([, m]) => m.leg === "desempate");

test("2-0: finaliza sin desempate (y no genera nada al repetir la revisión)", async () => {
  const db = fakeDb({ ...game("m1", 1, "onyx", "orion", 13, 11, "ida"), ...game("m2", 1, "orion", "onyx", 8, 13, "vuelta") });
  const r = await syncTiebreaks(db, staff);
  assert.deepEqual(r.created, []);
  assert.equal(tbs(db).length, 0);
});

test("1-1: crea un único tercer partido, mismos equipos y fecha, y no lo duplica", async () => {
  const db = fakeDb({ ...game("m1", 2, "onyx", "orion", 13, 11, "ida"), ...game("m2", 2, "orion", "onyx", 13, 9, "vuelta") });
  const first = await syncTiebreaks(db, staff);
  assert.equal(first.created.length, 1);
  const [[id, m]] = tbs(db);
  assert.equal(m.fecha, 2); assert.deepEqual([m.a, m.b].sort(), ["onyx", "orion"]); assert.equal(m.status, "pending"); assert.equal(m.ra, null);
  const again = await syncTiebreaks(db, staff);
  assert.deepEqual(again.created, []); assert.deepEqual(again.pending, [id]);
  assert.equal(tbs(db).length, 1);
});

test("incompleto (solo un partido jugado): no se crea nada y nadie suma puntos", async () => {
  const db = fakeDb({ ...game("m1", 3, "onyx", "orion", 13, 9, "ida"), ...game("m2", 3, "orion", "onyx", null, null, "vuelta") });
  assert.deepEqual((await syncTiebreaks(db, staff)).created, []);
  assert.equal(tbs(db).length, 0);
  const ms = Object.values(db._coll("matches"));
  assert.equal(globalThis.onyxSeries(ms).filter((x) => Math.max(x.ra, x.rb) === 2).length, 0);
});

test("puntos: el tercer partido pendiente no suma; al jugarse el perdedor del 1-2 queda con 1 y el ganador con 3", async () => {
  const db = fakeDb({ ...game("m1", 4, "onyx", "orion", 13, 11, "ida"), ...game("m2", 4, "orion", "onyx", 13, 9, "vuelta") });
  await syncTiebreaks(db, staff);
  let [s] = globalThis.onyxSeries(Object.values(db._coll("matches")));
  assert.equal(Math.max(s.ra, s.rb), 1);
  const [[id]] = tbs(db);
  await db.doc("matches/" + id).update({ status: "played", ra: 10, rb: 13 });
  [s] = globalThis.onyxSeries(Object.values(db._coll("matches")));
  assert.equal(s.ra + s.rb, 3); // 2-1 en mapas
  assert.equal(tbs(db).length, 1);
});

test("reserva: si termina 2-0 se cancela; si termina 1-1 se habilita con su mapa y horario", async () => {
  const base = { ...game("m1", 5, "onyx", "orion", 13, 11, "ida"), ...game("m2", 5, "orion", "onyx", null, null, "vuelta") };
  const db = fakeDb(base);
  const r = await createManualTiebreak(db, admin, { mid: "m1", map: "Ascent", date: "2026-12-10T21:00", reserve: true });
  assert.equal(r.reserved, true); assert.equal(tbs(db).length, 0, "una reserva no es un partido");
  await db.doc("matches/m2").update({ status: "played", ra: 8, rb: 13 }); // 2-0 de ONYX
  const c = await syncTiebreaks(db, ultra);
  assert.equal(c.cancelled.length, 1); assert.equal(tbs(db).length, 0);
  assert.equal(db._get("tiebreakreserves/" + reserveKey(5, "onyx", "orion")).status, "cancelled");

  const db2 = fakeDb(base);
  await createManualTiebreak(db2, ultra, { mid: "m1", map: "Ascent", date: "2026-12-10T21:00", reserve: true });
  await db2.doc("matches/m2").update({ status: "played", ra: 13, rb: 8 }); // 1-1
  const ok = await syncTiebreaks(db2, staff);
  assert.equal(ok.created.length, 1);
  const [[, t]] = tbs(db2);
  assert.equal(t.map, "Ascent"); assert.equal(t.date, "2026-12-10T21:00"); assert.equal(t.status, "pending");
});

test("creación manual: solo admin/ultra, no con 2-0, no dos veces, y valida el horario", async () => {
  const tied = { ...game("m1", 6, "onyx", "orion", 13, 11, "ida"), ...game("m2", 6, "orion", "onyx", 13, 9, "vuelta") };
  await assert.rejects(createManualTiebreak(fakeDb(tied), staff, { mid: "m1" }), { status: 403 });
  await assert.rejects(createManualTiebreak(fakeDb(tied), ultra, { mid: "m1", date: "mañana" }), { status: 400 });
  const db = fakeDb(tied);
  const r = await createManualTiebreak(db, ultra, { mid: "m1", map: "Lotus", date: "2026-12-11T22:00", note: "Acordado con capitanes" });
  assert.equal(r.created, true);
  await assert.rejects(createManualTiebreak(db, admin, { mid: "m1" }), { status: 409 });
  assert.equal(tbs(db).length, 1);
  const straight = fakeDb({ ...game("m1", 7, "onyx", "orion", 13, 11, "ida"), ...game("m2", 7, "orion", "onyx", 7, 13, "vuelta") });
  await assert.rejects(createManualTiebreak(straight, ultra, { mid: "m1" }), (e) => e.status === 409 && /2-0/.test(e.message));
  const noPair = fakeDb(game("m1", 8, "onyx", "orion", 13, 11, "ida"));
  await assert.rejects(createManualTiebreak(noPair, ultra, { mid: "m1" }), { status: 409 });
});

test("la revisión automática la puede pedir cualquier staff, pero no un capitán", async () => {
  await assert.rejects(syncTiebreaks(fakeDb(), { uid: "c", captain: true }), { status: 403 });
});

test("la web tiene el botón de desempate y la revisión automática tras cargar un resultado", async () => {
  const { readFileSync } = await import("node:fs");
  const app = readFileSync(new URL("../public/js/app.js", import.meta.url), "utf8");
  assert.match(app, /CREAR PARTIDO DE DESEMPATE/);
  assert.match(app, /act === "tb-new"/);
  assert.match(app, /syncTiebreaksSoon\(\)/);
  assert.match(app, /action: "tiebreakManual"/);
});

test("corregido de 1-1 a 2-0: el tercer partido sin resultado se retira; si ya se jugó, queda para revisión", async () => {
  const db = fakeDb({ ...game("m1", 9, "onyx", "orion", 13, 11, "ida"), ...game("m2", 9, "orion", "onyx", 13, 9, "vuelta") });
  await syncTiebreaks(db, staff);
  assert.equal(tbs(db).length, 1);
  await db.doc("matches/m2").update({ ra: 8, rb: 13 }); // ahora gana ONYX los dos
  const r = await syncTiebreaks(db, staff);
  assert.equal(r.removed.length, 1); assert.equal(tbs(db).length, 0);
  assert.equal((await syncTiebreaks(db, staff)).removed.length, 0, "idempotente");

  const db2 = fakeDb({ ...game("m1", 9, "onyx", "orion", 13, 11, "ida"), ...game("m2", 9, "orion", "onyx", 13, 9, "vuelta") });
  await syncTiebreaks(db2, staff);
  const [[id]] = tbs(db2);
  await db2.doc("matches/" + id).update({ status: "played", ra: 13, rb: 10 });
  await db2.doc("matches/m2").update({ ra: 8, rb: 13 });
  const r2 = await syncTiebreaks(db2, staff);
  assert.equal(r2.removed.length, 0); assert.equal(r2.review.length, 1); assert.equal(tbs(db2).length, 1, "no se anula solo");
});
