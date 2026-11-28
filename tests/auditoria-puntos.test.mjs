import test from "node:test";
import assert from "node:assert/strict";
import { fakeDb } from "./helpers/fakedb.mjs";
import { auditStandings } from "../netlify/lib/standings-audit.mjs";
import { run } from "../netlify/functions/standings-audit.mjs";

const mm = (fecha, a, b, ra, rb, leg, extra = {}) => ({ fecha, a, b, leg, status: ra == null ? "pending" : "played", ra: ra ?? null, rb: rb ?? null, ot: false, stats: {}, ...extra });
const raw = (matches, teams = {}) => ({ teams, matches, config: {}, players: {} });
const ultra = { uid: "u", ultra: true, staff: true, u: "ultra" };

test("2-0: el sistema viejo daba 6 al ganador y 0 al perdedor; el oficial da 3 y 1", () => {
  const a = auditStandings(raw({ m1: mm(1, "onyx", "orion", 13, 11, "ida"), m2: mm(1, "orion", "onyx", 8, 13, "vuelta") }));
  const d = Object.fromEntries(a.diff.map((x) => [x.k, x]));
  assert.equal(d.onyx.oldPts, 6); assert.equal(d.onyx.newPts, 3);
  assert.equal(d.orion.oldPts, 0); assert.equal(d.orion.newPts, 1);
  assert.equal(a.issues.length, 0);
});

test("1-1 sin tercer partido: 0 puntos oficiales y se informa; con el desempate jugado se reparte 3/1", () => {
  const base = { m1: mm(2, "onyx", "orion", 13, 11, "ida"), m2: mm(2, "orion", "onyx", 13, 9, "vuelta") };
  let a = auditStandings(raw(base));
  assert.ok(a.issues.some((i) => i.type === "desempate-pendiente"));
  assert.equal(a.diff.find((x) => x.k === "onyx").newPts, 0);
  a = auditStandings(raw({ ...base, tb: mm(2, "onyx", "orion", 10, 13, "desempate") }));
  assert.equal(a.diff.find((x) => x.k === "orion").newPts, 3);
  assert.equal(a.diff.find((x) => x.k === "onyx").newPts, 1);
});

test("detecta incompleto, 2-0 con desempate, tres partidos normales y ajustes manuales, sin modificar nada", () => {
  const data = raw({
    a1: mm(1, "onyx", "orion", 13, 9, "ida"), a2: mm(1, "orion", "onyx", null, null, "vuelta"),
    b1: mm(2, "nexus", "zenith", 13, 5, "ida"), b2: mm(2, "zenith", "nexus", 6, 13, "vuelta"), b3: mm(2, "nexus", "zenith", null, null, "desempate"),
    c1: mm(3, "vortex", "zyriax", 13, 5), c2: mm(3, "zyriax", "vortex", 13, 8), c3: mm(3, "vortex", "zyriax", 13, 1),
  }, { onyx: { adj: { pts: -2 } } });
  const before = JSON.stringify(data);
  const a = auditStandings(data);
  const types = a.issues.map((i) => i.type);
  for (const t of ["incompleto", "desempate-sobrante", "extra", "ajuste-manual"]) assert.ok(types.includes(t), t);
  assert.equal(JSON.stringify(data), before);
});

test("endpoint: solo ultra; la vista previa no escribe; el respaldo guarda foto y queda en el historial", async () => {
  const db = fakeDb({ "matches/m1": mm(1, "onyx", "orion", 13, 11, "ida"), "matches/m2": mm(1, "orion", "onyx", 8, 13, "vuelta") });
  await assert.rejects(run(db, { uid: "s", staff: true }, { action: "preview" }), { status: 403 });
  const p = await run(db, ultra, { action: "preview" });
  assert.equal(p.series, 1); assert.equal(Object.keys(db._coll("standingsaudits")).length, 0);
  const b = await run(db, ultra, { action: "backup", note: "antes de corregir" });
  const saved = db._get("standingsaudits/" + b.id);
  assert.equal(saved.backup.matches.length, 2); assert.equal(saved.note, "antes de corregir");
  assert.equal(Object.keys(db._coll("matches")).length, 2);
  assert.equal((await run(db, ultra, { action: "history" })).items.length, 1);
});

test("la web tiene el botón de auditoría y la nueva tabla por fechas, mapas y rondas", async () => {
  const { readFileSync } = await import("node:fs");
  const app = readFileSync(new URL("../public/js/app.js", import.meta.url), "utf8");
  assert.match(app, /data-act="au-open"/); assert.match(app, /\/api\/standings-audit/);
  for (const col of ['["fg","FG"]', '["mg","MG"]', '["mdif","DM"]', '["pct","%V"]']) assert.ok(app.includes(col), col);
  assert.ok(!app.includes('["gp","VP"]'), "ya no hay columnas de prórroga");
  assert.match(app, /onyxPoints\.win/);
});
