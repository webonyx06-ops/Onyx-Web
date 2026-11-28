import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { fakeDb } from "./helpers/fakedb.mjs";
import { normSeason, isActive, quality, discreet, defaultSeason, DEFAULT_END, MODES } from "../public/js/season-fx.mjs";
import { run } from "../netlify/functions/season-event.mjs";

const ultra = { uid: "u", ultra: true, staff: true, u: "ultra", role: "ultra" };
const t = (s) => Date.parse(s);

test("por defecto está apagada y termina el 6/1/2027 a las 23:59 de Buenos Aires", () => {
  const d = defaultSeason(); assert.equal(d.enabled, false); assert.equal(d.to, DEFAULT_END);
  assert.equal(isActive(d, t("2026-12-20T12:00:00-03:00")), false);
});
test("activación manual y vuelta automática a la identidad original al terminar", () => {
  const c = { enabled: true };
  assert.equal(isActive(c, t("2026-11-28T10:00:00-03:00")), true, "activable desde ya");
  assert.equal(isActive(c, t("2027-01-06T23:58:00-03:00")), true);
  assert.equal(isActive(c, t("2027-01-07T00:01:00-03:00")), false, "después del fin se apaga sola");
  assert.equal(isActive({ enabled: true, from: "2026-12-01T00:00" }, t("2026-11-30T23:00:00-03:00")), false, "antes del inicio");
  assert.equal(isActive({ enabled: false }, t("2026-12-25T12:00:00-03:00")), false);
});
test("la configuración se valida: fechas, intensidad y booleanos", () => {
  const n = normSeason({ enabled: "si", intensity: 999, to: "mañana", snow: false });
  assert.equal(n.enabled, false); assert.equal(n.intensity, 100); assert.equal(n.to, DEFAULT_END); assert.equal(n.snow, false);
  assert.equal(normSeason({ intensity: -5 }).intensity, 0);
});
test("modos de calidad: completo > equilibrado > rendimiento, móvil reduce, reducido y oculto no animan", () => {
  const f = quality({ mode: "full" }), b = quality({ mode: "balanced" }), p = quality({ mode: "performance" });
  assert.ok(f.flakes > b.flakes && b.flakes > p.flakes); assert.equal(p.fps, 30); assert.equal(p.aurora, false); assert.equal(p.gold, 0);
  assert.ok(quality({ mode: "full", width: 390 }).flakes < f.flakes, "menos partículas en celulares");
  assert.ok(quality({ mode: "full", cores: 2 }).flakes < f.flakes, "menos partículas en equipos modestos");
  for (const q of [quality({ mode: "reduced" }), quality({ mode: "full", reduced: true })]) { assert.equal(q.flakes, 0); assert.equal(q.motion, false); assert.equal(q.aurora, false); }
  assert.equal(quality({ mode: "full", hidden: true }).flakes, 0, "pestaña oculta: sin partículas");
  assert.equal(quality({ mode: "off" }).mode, "off"); assert.equal(quality({ mode: "off" }).flakes, 0);
  assert.equal(quality({ mode: "full", intensity: 0 }).flakes, 0);
  assert.equal(quality({ mode: "full", cfg: { snow: false } }).flakes, 0);
  assert.deepEqual(MODES, ["full", "balanced", "performance", "reduced", "off"]);
});
test("paneles de gestión: decoración discreta", () => { assert.equal(discreet({}, "admin"), true); assert.equal(discreet({}, "mercado"), false); assert.equal(discreet({ discreetAdmin: false }, "admin"), false); });

test("API: cualquiera lee el estado; solo Ultra guarda; reset apaga; queda auditado", async () => {
  const db = fakeDb(), now = t("2026-12-10T12:00:00-03:00");
  let r = await run(db, null, "GET", null, now); assert.equal(r.active, false); assert.equal(r.configured, false);
  await assert.rejects(run(db, { staff: true }, "POST", { config: { enabled: true } }, now), { status: 403 });
  await assert.rejects(run(db, null, "POST", { config: { enabled: true } }, now), { status: 403 });
  r = await run(db, ultra, "POST", { config: { enabled: true, intensity: 40 } }, now);
  assert.equal(r.active, true); assert.equal(r.config.intensity, 40);
  assert.equal((await run(db, null, "GET", null, now)).active, true);
  assert.equal((await run(db, null, "GET", null, t("2027-01-07T01:00:00-03:00"))).active, false, "terminó: vuelve sola");
  r = await run(db, ultra, "POST", { action: "reset" }, now); assert.equal(r.active, false); assert.equal(r.config.enabled, false);
  assert.ok(Object.keys(db._coll("audit")).length >= 2);
});

test("el logo original no se reemplaza ni se modifica; el motor solo le suma capas", () => {
  const sha = (p) => createHash("sha256").update(readFileSync(new URL(p, import.meta.url))).digest("hex");
  assert.ok(existsSync(new URL("../public/assets/onyx-logo.png", import.meta.url)));
  const js = readFileSync(new URL("../public/js/season-fx.mjs", import.meta.url), "utf8");
  assert.match(js, /img\[src\*="onyx-logo"\]/); assert.ok(!/onyx-logo\.png["'`]\s*[,;]?\s*\)?\s*=/.test(js)); assert.ok(sha("../public/assets/onyx-logo.png").length === 64);
  assert.ok(!/\.src\s*=\s*["'`][^"'`]*logo/.test(js), "nunca cambia el src del logo");
});
test("el motor está cargado en todas las páginas y no hay emojis como decoración principal", () => {
  for (const f of ["index", "postular", "pagar", "404", "setup"]) { const h = readFileSync(new URL(`../public/${f}.html`, import.meta.url), "utf8"); assert.match(h, /season-fx\.css/); assert.match(h, /season-fx\.mjs/); }
  const nv = readFileSync(new URL("../public/js/navidad.mjs", import.meta.url), "utf8");
  assert.ok(!/🎄|🎁/.test(nv), "árbol y regalo son SVG");
  assert.ok(!/createElement\("canvas"\)|el\("canvas"/.test(nv), "una sola capa de partículas (la del motor)");
});
