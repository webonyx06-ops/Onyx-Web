// Auditoría de la clasificación: compara los puntos "viejos" (por mapa) con los oficiales (por enfrentamiento BO3)
// y detecta series incompletas, desempates pendientes, duplicados y ajustes manuales. SOLO LEE: no modifica nada.
import { build, teamKeysFrom } from "./league.mjs";

const LEGACY = { w: 3, otw: 2, otl: 1, l: 0 };
const groupKey = (m) => `${+m.fecha || 1}|${[m.a, m.b].sort().join("~")}`;

export function auditStandings(raw) {
  const L = build({ ...raw, players: raw.players || {}, config: raw.config || {} });
  // Puntos viejos: cada mapa individual otorgaba puntos (lo que se corrige).
  const legacyCfg = { ...LEGACY, ...((raw.config || {}).points || {}) };
  const old = Object.fromEntries(L.keys.map((k) => [k, { k, pts: 0, maps: 0 }]));
  for (const m of L.played) {
    if (m.ra == null || m.rb == null || +m.ra === +m.rb) continue;
    const aw = +m.ra > +m.rb;
    const pa = m.ot ? (aw ? legacyCfg.otw : legacyCfg.otl) : (aw ? legacyCfg.w : legacyCfg.l);
    const pb = m.ot ? (aw ? legacyCfg.otl : legacyCfg.otw) : (aw ? legacyCfg.l : legacyCfg.w);
    old[m.a].pts += pa; old[m.b].pts += pb; old[m.a].maps++; old[m.b].maps++;
  }
  const oldRows = Object.values(old).sort((x, y) => y.pts - x.pts || x.k.localeCompare(y.k)).map((r, i) => ({ ...r, pos: i + 1 }));
  const oldPos = Object.fromEntries(oldRows.map((r) => [r.k, r.pos]));
  const oldPts = Object.fromEntries(oldRows.map((r) => [r.k, r.pts]));
  const next = L.real.map((r) => ({ k: r.k, pos: r.pos, pts: r.pts, pj: r.pj, fg: r.g + r.gp, fp: r.pp + r.p }));
  const diff = next.map((r) => ({ k: r.k, oldPts: oldPts[r.k] ?? 0, newPts: r.pts, delta: r.pts - (oldPts[r.k] ?? 0), oldPos: oldPos[r.k], newPos: r.pos, pj: r.pj }));

  // Problemas por enfrentamiento
  const groups = new Map();
  for (const m of L.ms) { const g = groups.get(groupKey(m)) || { fecha: m.fecha, a: [m.a, m.b].sort()[0], b: [m.a, m.b].sort()[1], regular: [], decider: [] }; g[m.leg === "desempate" ? "decider" : "regular"].push(m); groups.set(groupKey(m), g); }
  const issues = [];
  const add = (type, g, text) => issues.push({ type, fecha: g.fecha, a: g.a, b: g.b, text });
  const played = (m) => m.status === "played" && m.ra != null && m.rb != null && +m.ra !== +m.rb;
  const winner = (m) => (+m.ra > +m.rb ? m.a : m.b);
  for (const g of groups.values()) {
    const done = g.regular.filter(played), wins = done.map(winner);
    if (g.regular.length > 2) add("extra", g, `Tiene ${g.regular.length} partidos normales (el máximo es 2 + el desempate). No se asocian automáticamente.`);
    if (g.decider.length > 1) add("duplicado", g, `Tiene ${g.decider.length} desempates: debe haber uno solo.`);
    if (g.regular.length === 1) add("incompleto", g, "Solo tiene un partido cargado: no suma puntos hasta completarse.");
    else if (g.regular.length >= 2 && done.length < 2 && done.length > 0) add("incompleto", g, "Hay un partido jugado y otro pendiente: sin puntos hasta terminar.");
    if (done.length === 2 && new Set(wins).size === 2) {
      const d = g.decider[0];
      if (!d) add("desempate-pendiente", g, "Quedó 1-1 y todavía no tiene tercer partido.");
      else if (!played(d)) add("desempate-pendiente", g, "Quedó 1-1 y el tercer partido está pendiente: sin puntos.");
    }
    if (done.length === 2 && new Set(wins).size === 1 && g.decider.length) add("desempate-sobrante", g, g.decider.some(played) ? "Terminó 2-0 pero el desempate ya tiene resultado: requiere revisión administrativa antes de anularlo." : "Terminó 2-0 y tiene un desempate que no corresponde.");
  }
  const per = new Map();
  for (const g of groups.values()) for (const k of [g.a, g.b]) { const key = g.fecha + "|" + k; per.set(key, (per.get(key) || 0) + 1); }
  for (const [key, n] of per) if (n > 1) { const [fecha, k] = key.split("|"); issues.push({ type: "doble-fecha", fecha: +fecha, a: k, b: null, text: `${k} tiene ${n} enfrentamientos distintos en la misma fecha.` }); }
  const adj = L.keys.filter((k) => ["pts", "g", "gp", "pp", "p", "rf", "rc", "kills", "ast"].some((f) => +((L.teams[k].adj || {})[f] || 0))).map((k) => ({ k, adj: L.teams[k].adj }));
  adj.forEach((x) => issues.push({ type: "ajuste-manual", fecha: null, a: x.k, b: null, text: "Tiene ajustes manuales en la tabla (sanciones u otros). No se tocan: revisalos a mano." }));
  const legacyLossZero = legacyCfg.l === 0 ? L.played.filter((m) => !m.noShow && m.ra != null && +m.ra !== +m.rb && !m.ot).length : 0;
  return { teams: L.keys.length, playedMaps: L.played.length, series: groups.size, old: oldRows, next, diff, issues, adjustments: adj, legacyLossZero, changed: diff.filter((d) => d.delta !== 0 || d.oldPos !== d.newPos).length };
}

// Foto de respaldo (sin estadísticas pesadas) para poder volver atrás.
export function backupSnapshot(raw) {
  return {
    teams: Object.fromEntries(Object.entries(raw.teams || {}).map(([k, t]) => [k, { adj: t.adj || null, order: t.order ?? null, name: t.name || null }])),
    matches: Object.entries(raw.matches || {}).map(([id, m]) => ({ id, fecha: m.fecha, a: m.a, b: m.b, leg: m.leg || null, status: m.status, ra: m.ra ?? null, rb: m.rb ?? null, ot: !!m.ot, noShow: m.noShow || null })),
    points: (raw.config || {}).points || null, credited: (raw.config || {}).credited || [],
  };
}
export { teamKeysFrom };
