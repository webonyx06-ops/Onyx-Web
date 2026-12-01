// Todo postulado figura como jugador libre con sus datos (pague o no); fichable solo cuando está habilitado.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeDb } from "./helpers/fakedb.mjs";
import { submitApplication, decideApplication, backfillApplicants, readAnswers } from "../netlify/lib/applications.mjs";
import { market } from "../netlify/functions/market.mjs";
import { fields } from "../netlify/lib/survey-fields.mjs";

const staff = { staff: true, ultra: true, uid: "admin", u: "admin", role: "ultra" };
const answers = (riot, extra = {}) => readAnswers({ ...Object.fromEntries(fields.map(([k]) => [k, "Sí"])), riot, principal: "Centinela", discord: "jugador", rango: "Platino 2", ...extra });
const players = (db) => Object.entries(db._coll("players"));

test("al postularse figura como jugador libre con sus datos, sin pagar ni esperar aprobación", async () => {
  const db = fakeDb();
  const id = "234567890123456789";
  await submitApplication(db, answers("Prueba#AR1"), id);
  const [[pid, p]] = players(db);
  assert.equal(p.team, null); assert.equal(p.marketEligible, true); assert.equal(p.competitive, false);
  assert.equal(p.ign, "Prueba#AR1"); assert.equal(p.role, "Centinela"); assert.equal(p.rank, "Platino 2"); assert.equal(p.recruitId, id);
  assert.equal(p.recruitment.discord, "jugador");
  assert.equal(db._get("recruits/" + id).pid, pid);
  await submitApplication(db, answers("Prueba#AR1", { rango: "Diamante 1" }), id); // reenvío: se actualiza, no se duplica
  assert.equal(players(db).length, 1); assert.equal(players(db)[0][1].recruitment.discord, "jugador");
});

test("un duplicado de una ficha existente no frena la postulación ni la pisa", async () => {
  const db = fakeDb({ "players/a": { name: "Existente", ign: "Hielo#SUR", team: "onyx", value: 3000 } });
  await submitApplication(db, answers("Hielo#SUR"), "234567890123456780");
  assert.equal(players(db).length, 1); assert.equal(players(db)[0][1].team, "onyx");
  assert.equal(db._get("recruits/234567890123456780").status, "pending", "la postulación se guarda igual");
});

test("rechazar oculta al postulado de los libres; volver a postularse lo muestra de nuevo", async () => {
  const db = fakeDb();
  const id = "234567890123456781";
  await submitApplication(db, answers("Otro#AR2"), id);
  await decideApplication(db, id, "reject", staff);
  assert.equal(players(db)[0][1].marketEligible, false);
  await submitApplication(db, answers("Otro#AR2"), id);
  assert.equal(players(db)[0][1].marketEligible, true);
});

test("aprobar y verificar el pago lo habilita (sin duplicar la ficha)", async () => {
  const id = "234567890123456782";
  const db = fakeDb({ ["recruitjobs/receipt_" + id]: { hash: "h1", state: "sent" } });
  await submitApplication(db, answers("Pago#AR3"), id);
  await db.doc("recruits/" + id).update({ receiptState: "sent", paymentState: "submitted", method: "paypal" });
  const pid = await decideApplication(db, id, "approve", staff);
  assert.equal(pid, null); assert.equal(players(db)[0][1].competitive, false);
  await decideApplication(db, id, "verify", { ...staff, receiptHash: "h1" });
  assert.equal(players(db).length, 1); assert.equal(players(db)[0][1].competitive, true);
});

test("postulados anteriores: se publican una sola vez, sin tocar los rechazados ni los duplicados", async () => {
  const row = (riot, status) => ({ riot, discord: "d", rango: "Oro 1", principal: "Flex", status, updated: 1, created: 1 });
  const db = fakeDb({
    "recruits/234567890123456791": row("Viejo#AR1", "pending"), "recruits/234567890123456792": row("Viejo#AR2", "approved"),
    "recruits/234567890123456793": row("Viejo#AR3", "rejected"), "players/x": { name: "X", ign: "Viejo#AR2", team: null, value: 2000 },
  });
  const r = await backfillApplicants(db);
  assert.equal(r.created.length, 1); assert.equal(r.rejected, 1);
  assert.equal(players(db).length, 2);
  assert.equal((await backfillApplicants(db)).created.length, 0, "idempotente");
});

test("no se puede fichar a un postulado sin habilitar; un jugador anterior al sistema sí", async () => {
  const mk = (pid, extra) => fakeDb({ ["players/" + pid]: { name: "J", ign: "J#1", team: null, value: 1500, marketVersion: 0, ...extra }, "teams/onyx": { name: "ONYX", coins: 9000 } });
  const args = (pid) => ({ action: "manual", key: "fichaje1", pid, from: null, to: "onyx", version: 0, amt: 0 });
  await assert.rejects(market(mk("p1", { competitive: false, recruitId: "1" }), staff, args("p1")), (e) => e.status === 409 && /habilitado/.test(e.message));
  const ok = await market(mk("p2", {}), staff, args("p2")).then(() => true, (e) => e.message);
  assert.equal(ok, true, String(ok));
});

test("la web marca a los postulados sin habilitar y Ultra tiene el botón para los anteriores", async () => {
  const { readFileSync } = await import("node:fs");
  const app = readFileSync(new URL("../public/js/app.js", import.meta.url), "utf8");
  assert.match(app, /Postulado · sin habilitar/); assert.match(app, /data-act="bf-open"/); assert.match(app, /action: "backfillApplicants"/);
});
