import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fakeDb } from "./helpers/fakedb.mjs";
import { addFixture } from "../netlify/functions/fixture.mjs";

const ultra = { uid: "u", staff: true, ultra: true };
const row = (fecha, a, b, date = "") => ({ fecha, a, b, date, leg: null });
const send = (db, rows, key, extra = {}) => addFixture(db, ultra, { mode: "auto", rows, key, ...extra });

test("modo estricto: rechaza un cruce ya cargado en otra fecha y no deja datos a medias", async () => {
  const db = fakeDb();
  await send(db, [row(1, "onyx", "orion"), row(1, "nexus", "zenith")], "fecha1-ok", { strict: true });
  await assert.rejects(send(db, [row(2, "orion", "onyx")], "fecha2-repetida", { strict: true }), (e) => e.status === 409 && /repetido/i.test(e.message));
  assert.equal(Object.keys(db._coll("matches")).length, 2);
  const ids = await send(db, [row(2, "onyx", "nexus"), row(2, "orion", "zenith")], "fecha2-ok", { strict: true });
  assert.equal(ids.length, 2);
});

test("modo estricto: un equipo no puede jugar dos veces en la misma fecha y el reintento no duplica", async () => {
  const db = fakeDb();
  await assert.rejects(send(db, [row(1, "onyx", "orion"), row(1, "onyx", "nexus")], "doble-cruce", { strict: true }), { status: 409 });
  const ids = await send(db, [row(3, "onyx", "orion")], "reintento", { strict: true });
  assert.deepEqual(await send(db, [row(3, "onyx", "orion")], "reintento", { strict: true }), ids);
  assert.equal(Object.keys(db._coll("matches")).length, 1);
});

test("solo ultra staff puede generar en modo automático", async () => {
  await assert.rejects(addFixture(fakeDb(), { uid: "s", staff: true }, { mode: "auto", rows: [row(1, "onyx", "orion")], key: "sin-permiso", strict: true }), { status: 403 });
});

test("la web carga el generador y expone el botón de fecha individual", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  const app = readFileSync(new URL("../public/js/app.js", import.meta.url), "utf8");
  assert.match(html, /js\/fixture-gen\.mjs/);
  assert.match(app, /data-act="rg-open"/);
  assert.match(app, /act === "rg-open"/);
  assert.match(app, /globalThis\.onyxFixtureGen/);
});
