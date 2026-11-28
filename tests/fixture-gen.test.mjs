import test from "node:test";
import assert from "node:assert/strict";
import { generateRound, generateSeason, validateFixed, totalRounds } from "../netlify/lib/fixture-gen.mjs";

const T11 = ["onyx","orion","nexus","zenith","vortex","zyriax","kyrox","a8","a9","a10","a11"];

test("11 equipos: 11 fechas, 5 cruces por fecha, 55 en total, sin repetir", () => {
  for (const seed of [1, 7, 42, 99, 12345]) {
    const r = generateSeason({ teams: T11, seed });
    assert.ok(r.ok, r.reason);
    assert.equal(r.rounds.length, 11);
    assert.equal(r.matches, 55);
    r.rounds.forEach((x) => assert.equal(x.pairs.length, 5));
    assert.ok(validateFixed(T11, r.rounds).ok);
    const byes = r.rounds.map((x) => x.bye);
    assert.equal(new Set(byes).size, 11, "cada equipo descansa una vez");
    const per = {}; r.rounds.forEach((x) => x.pairs.forEach(([a, b]) => { per[a] = (per[a] || 0) + 1; per[b] = (per[b] || 0) + 1; }));
    T11.forEach((t) => assert.equal(per[t], 10));
  }
});

test("fecha por fecha: se puede completar la temporada generando de a una", () => {
  let fixed = [];
  for (let f = 1; f <= 11; f++) {
    const r = generateRound({ teams: T11, fixed, fecha: f, seed: f * 31 });
    assert.ok(r.ok, `fecha ${f}: ${r.reason}`);
    fixed.push({ fecha: f, pairs: r.pairs, bye: r.bye });
  }
  assert.ok(validateFixed(T11, fixed).ok);
});

test("fechas no consecutivas: genera la 5 y luego la 2 respetando lo fijado", () => {
  let fixed = [];
  for (const f of [5, 2, 9]) {
    const r = generateRound({ teams: T11, fixed, fecha: f, seed: f });
    assert.ok(r.ok, r.reason);
    fixed.push({ fecha: f, pairs: r.pairs, bye: r.bye });
  }
  assert.ok(validateFixed(T11, fixed).ok);
  assert.ok(generateSeason({ teams: T11, fixed, seed: 3 }).ok);
});

test("regenerar una fecha da cruces distintos y sigue siendo válido; no toca las demás", () => {
  const base = generateSeason({ teams: T11, seed: 5 }).rounds.filter((r) => r.fecha <= 4); // 1-3 fijas + la 4 a regenerar
  const others = base.filter((r) => r.fecha !== 4);
  const again = generateRound({ teams: T11, fixed: base, fecha: 4, seed: 77 });
  assert.ok(again.ok, again.reason);
  const key = (p) => p.map(([a, b]) => [a, b].sort().join("~")).sort().join("|");
  assert.notEqual(key(again.pairs), key(base.find((r) => r.fecha === 4).pairs));
  assert.ok(validateFixed(T11, [...others, { fecha: 4, pairs: again.pairs, bye: again.bye }]).ok);
});

test("informa el motivo si la fecha no tiene alternativa", () => {
  const T4 = ["a", "b", "c", "d"];
  const base = generateSeason({ teams: T4, seed: 1 }).rounds; // 3 fechas, 1 sola factorización posible por fecha restante
  const r = generateRound({ teams: T4, fixed: base, fecha: 3, seed: 2 });
  assert.equal(r.ok, false);
  assert.match(r.reason, /No existe otra combinación|Ninguna combinación/);
});

test("detecta cruces repetidos, dos partidos en una fecha y auto-cruces", () => {
  const e = validateFixed(["a","b","c","d"], [{ fecha: 1, pairs: [["a","b"],["a","c"]] }, { fecha: 2, pairs: [["b","a"],["c","c"]] }]);
  assert.equal(e.ok, false);
  assert.ok(e.errors.some((x) => /dos veces/.test(x)));
  assert.ok(e.errors.some((x) => /repetido/.test(x)));
  assert.ok(e.errors.some((x) => /sí mismo/.test(x)));
});

test("totalRounds", () => { assert.equal(totalRounds(11), 11); assert.equal(totalRounds(8), 7); });
