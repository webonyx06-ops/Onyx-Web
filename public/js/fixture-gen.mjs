// Generador de fixture todos contra todos (una vuelta) con validación de viabilidad.
// Funciones puras: no tocan la base de datos. `fixed` = fechas ya definidas que no se pueden mover
// (publicadas, bloqueadas o con resultados): [{ fecha, pairs: [[a,b],...], bye?: "key" }].
const pk = (a, b) => (a < b ? a + "~" + b : b + "~" + a);
export const totalRounds = (n) => (n % 2 ? n : n - 1);
export function mulberry(seed = Date.now()) {
  let t = seed >>> 0;
  return () => { t += 0x6d2b79f5; let r = Math.imul(t ^ (t >>> 15), 1 | t); r ^= r + Math.imul(r ^ (r >>> 7), 61 | r); return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (arr, rnd) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Todas las ligas de una vuelta: cada par juega una vez, cada equipo descansa a lo sumo una vez (n impar).
export function validateFixed(teams, fixed) {
  const T = new Set(teams), used = new Set(), byes = new Set(), fechas = new Set(), errors = [];
  for (const r of fixed) {
    if (fechas.has(r.fecha)) errors.push(`La fecha ${r.fecha} está repetida.`);
    fechas.add(r.fecha);
    const seen = new Set();
    for (const [a, b] of r.pairs) {
      if (a === b) errors.push(`Fecha ${r.fecha}: ${a} contra sí mismo.`);
      if (!T.has(a) || !T.has(b)) errors.push(`Fecha ${r.fecha}: equipo desconocido en ${a} vs ${b}.`);
      if (seen.has(a) || seen.has(b)) errors.push(`Fecha ${r.fecha}: un equipo juega dos veces.`);
      seen.add(a); seen.add(b);
      if (used.has(pk(a, b))) errors.push(`Cruce repetido: ${a} vs ${b} (fecha ${r.fecha}).`);
      used.add(pk(a, b));
    }
    const unseen = teams.filter((t) => !seen.has(t)), bye = r.bye ?? (teams.length % 2 && unseen.length === 1 ? unseen[0] : null);
    if (teams.length % 2 && bye) { if (byes.has(bye)) errors.push(`${bye} descansa dos veces (fecha ${r.fecha}).`); byes.add(bye); }
  }
  return { ok: !errors.length, errors, used, byes };
}

// Busca un emparejamiento completo de una fecha con los cruces libres. Devuelve [pairs, bye] o null.
function* matchings(teams, free, byesUsed, rnd, needBye) {
  const order = shuffle(teams, rnd);
  function* rec(left, pairs, bye) {
    if (!left.length) { yield [pairs, bye]; return; }
    const a = left[0], rest = left.slice(1);
    if (needBye && bye === null && !byesUsed.has(a)) yield* rec(rest, pairs, a);
    for (const b of shuffle(rest, rnd)) {
      if (!free.has(pk(a, b))) continue;
      yield* rec(rest.filter((x) => x !== b), [...pairs, [a, b]], bye);
    }
  }
  yield* rec(order, [], null);
}

// ¿Se pueden completar las fechas restantes? Búsqueda con tope de nodos.
function completable(teams, free, byesUsed, rounds, rnd, budget) {
  if (!rounds) return true;
  const needBye = teams.length % 2 === 1;
  for (const [pairs, bye] of matchings(teams, free, byesUsed, rnd, needBye)) {
    if (budget.n-- <= 0) return null; // sin respuesta
    const f2 = new Set(free); pairs.forEach(([a, b]) => f2.delete(pk(a, b)));
    const b2 = new Set(byesUsed); if (bye) b2.add(bye);
    const r = completable(teams, f2, b2, rounds - 1, rnd, budget);
    if (r) return true;
    if (r === null) return null;
  }
  return false;
}

// Genera la fecha `fecha` sin romper la posibilidad de completar la temporada.
export function generateRound({ teams, fixed = [], fecha, seed, maxNodes = 60000 }) {
  const n = teams.length;
  if (n < 2) return { ok: false, reason: "Hacen falta al menos 2 equipos." };
  const v = validateFixed(teams, fixed.filter((r) => r.fecha !== fecha));
  if (!v.ok) return { ok: false, reason: v.errors.join(" ") };
  const total = totalRounds(n);
  if (!Number.isInteger(fecha) || fecha < 1 || fecha > total) return { ok: false, reason: `La fecha debe estar entre 1 y ${total}.` };
  const fixedOthers = fixed.filter((r) => r.fecha !== fecha);
  const free = new Set();
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (!v.used.has(pk(teams[i], teams[j]))) free.add(pk(teams[i], teams[j]));
  const left = total - fixedOthers.length - 1;
  if (left < 0) return { ok: false, reason: "No quedan fechas libres." };
  const rnd = mulberry(seed ?? Date.now()), needBye = n % 2 === 1, prev = fixed.find((r) => r.fecha === fecha);
  const prevKey = prev ? prev.pairs.map(([a, b]) => pk(a, b)).sort().join("|") : null;
  let tried = 0, sameOnly = false;
  const budget = { n: maxNodes };
  for (const [pairs, bye] of matchings(teams, free, v.byes, rnd, needBye)) {
    if (budget.n <= 0) break;
    tried++;
    const key = pairs.map(([a, b]) => pk(a, b)).sort().join("|");
    if (key === prevKey) { sameOnly = true; continue; }
    const f2 = new Set(free); pairs.forEach(([a, b]) => f2.delete(pk(a, b)));
    const b2 = new Set(v.byes); if (bye) b2.add(bye);
    const r = completable(teams, f2, b2, left, rnd, budget);
    if (r) return { ok: true, fecha, pairs: pairs.map(([a, b]) => (rnd() < 0.5 ? [a, b] : [b, a])), bye: bye || null, tried };
  }
  return { ok: false, reason: sameOnly || prev ? "No existe otra combinación válida distinta para esta fecha que permita completar la temporada." : budget.n <= 0 ? "No se pudo comprobar la viabilidad a tiempo: probá de nuevo." : "Ninguna combinación de esta fecha permite completar la temporada con los cruces ya fijados." };
}

// Temporada completa (equivalente a generar las fechas en orden con las ya fijadas respetadas).
export function generateSeason({ teams, fixed = [], seed }) {
  const total = totalRounds(teams.length), rounds = [...fixed], rnd = mulberry(seed ?? Date.now());
  for (let f = 1; f <= total; f++) {
    if (rounds.some((r) => r.fecha === f)) continue;
    const r = generateRound({ teams, fixed: rounds, fecha: f, seed: Math.floor(rnd() * 2 ** 31) });
    if (!r.ok) return { ok: false, reason: `Fecha ${f}: ${r.reason}`, rounds };
    rounds.push({ fecha: f, pairs: r.pairs, bye: r.bye });
  }
  rounds.sort((a, b) => a.fecha - b.fecha);
  return { ok: true, rounds, matches: rounds.reduce((s, r) => s + r.pairs.length, 0) };
}

// La web (app.js es un script clásico) lo usa desde globalThis; el servidor lo importa.
globalThis.onyxFixtureGen = { generateRound, generateSeason, validateFixed, totalRounds };
