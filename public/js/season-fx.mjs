// ONYX CHRISTMAS 2026 · THE SEASON OF LEGENDS — motor global de ambientación.
// Un solo motor para todas las páginas (nieve, luces, partículas, aurora) controlado desde Ultra Staff.
// La lógica pura va arriba (la usan el servidor y los tests); el DOM, abajo, solo corre en el navegador.
export const EVENT_NAME = "ONYX CHRISTMAS 2026 — THE SEASON OF LEGENDS";
export const BA_OFFSET = "-03:00"; // Buenos Aires no usa horario de verano
export const DEFAULT_END = "2027-01-06T23:59"; // hora de Buenos Aires
export const MODES = ["full", "balanced", "performance", "reduced", "off"];

export const defaultSeason = () => ({ enabled: false, from: "", to: DEFAULT_END, snow: true, intensity: 60, logo: true, lights: true, garlands: true, aurora: true, particles: true, discreetAdmin: true });
const bool = (v, d) => (typeof v === "boolean" ? v : d);
const local = (v, d) => (v === "" ? "" : typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(v) && !Number.isNaN(Date.parse(v + ":00" + BA_OFFSET)) ? v : d);
export function normSeason(c) {
  const d = defaultSeason(); c = c && typeof c === "object" ? c : {};
  const n = Number(c.intensity);
  return { enabled: bool(c.enabled, d.enabled), from: local(c.from, d.from), to: local(c.to, d.to), snow: bool(c.snow, d.snow), intensity: Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : d.intensity,
    logo: bool(c.logo, d.logo), lights: bool(c.lights, d.lights), garlands: bool(c.garlands, d.garlands), aurora: bool(c.aurora, d.aurora), particles: bool(c.particles, d.particles), discreetAdmin: bool(c.discreetAdmin, d.discreetAdmin) };
}
const at = (local) => Date.parse(local + ":00" + BA_OFFSET);
// ¿Está activo el evento? Activado a mano y dentro de la ventana [desde, hasta] en hora de Buenos Aires.
// Cuando pasa la fecha de fin vuelve solo a la identidad original (no hace falta tocar nada).
export function isActive(cfg, now = Date.now()) {
  const c = normSeason(cfg);
  if (!c.enabled) return false;
  if (c.from && now < at(c.from)) return false;
  if (c.to && now > at(c.to)) return false;
  return true;
}
// Calidad gráfica según el modo, el tamaño de pantalla y la potencia del equipo.
export function quality({ mode = "balanced", width = 1280, reduced = false, hidden = false, cores = 8, intensity = 60, cfg = {} } = {}) {
  const off = { flakes: 0, gold: 0, layers: 0, aurora: false, lights: false, garlands: false, motion: false, fps: 0 };
  if (!MODES.includes(mode) || mode === "off") return { ...off, mode: "off" };
  const still = mode === "reduced" || reduced;
  const k = Math.max(0, Math.min(1, intensity / 100));
  const size = width < 700 ? 0.45 : width < 1100 ? 0.7 : 1, power = cores <= 2 ? 0.5 : cores <= 4 ? 0.75 : 1;
  const base = mode === "full" ? 140 : mode === "balanced" ? 80 : 36;
  const flakes = still || hidden || cfg.snow === false ? 0 : Math.round(base * k * size * power);
  return { mode: still ? "reduced" : mode, flakes, gold: still || hidden || cfg.particles === false ? 0 : mode === "performance" ? 0 : Math.round((mode === "full" ? 28 : 14) * k * size * power),
    layers: mode === "performance" ? 1 : mode === "balanced" ? 2 : 3, aurora: !still && mode !== "performance" && cfg.aurora !== false, lights: cfg.lights !== false, garlands: cfg.garlands !== false,
    motion: !still, fps: mode === "performance" ? 30 : 60 };
}
// En paneles de gestión la decoración baja de intensidad para no estorbar.
export const ADMIN_VIEWS = ["admin", "ultra", "staff", "panel"];
export const discreet = (cfg, view) => cfg.discreetAdmin !== false && ADMIN_VIEWS.some((v) => String(view || "").toLowerCase().includes(v));

// ---------- navegador ----------
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } } };
const MODE_LABEL = { full: "Completo", balanced: "Equilibrado", performance: "Rendimiento", reduced: "Movimiento reducido", off: "Desactivar" };

async function start() {
  const params = new URLSearchParams(location.search), preview = params.get("xmasPreview") === "1";
  let cfg = defaultSeason(), active = false;
  try { const r = await fetch("/api/season-event", { cache: "no-store" }); if (r.ok) { const d = await r.json(); cfg = normSeason(d.config); active = !!d.active; } } catch { /* sin red: identidad original */ }
  if (preview) active = true;
  document.documentElement.dataset.xmas = active ? "on" : "off";
  document.dispatchEvent(new CustomEvent("onyx:xmas", { detail: { active } }));
  if (!active) return;
  const root = document.documentElement, reducedMq = matchMedia("(prefers-reduced-motion: reduce)");
  let mode = store.get("onyx_fx_mode"); if (!MODES.includes(mode)) mode = "balanced";
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const layer = el("div", "xm-layer"); layer.setAttribute("aria-hidden", "true");
  const aurora = el("div", "xm-aurora"), frost = el("div", "xm-frost");
  const garland = el("div", "xm-garland", garlandSvg());
  const canvas = el("canvas", "xm-canvas"), ctx = canvas.getContext("2d");
  layer.append(aurora, frost, canvas, garland);
  document.body.prepend(layer);
  const menu = settingsMenu(el, () => mode, (m) => { mode = m; store.set("onyx_fx_mode", m); apply(); });
  document.body.append(menu.button, menu.panel);

  let flakes = [], gold = [], raf = 0, last = 0, slow = 0, q = quality({});
  const dpr = () => Math.min(devicePixelRatio || 1, 1.5);
  function size() { const r = dpr(); canvas.width = Math.round(innerWidth * r); canvas.height = Math.round(innerHeight * r); }
  function seed() {
    const W = canvas.width, H = canvas.height, L = Math.max(1, q.layers);
    flakes = Array.from({ length: q.flakes }, (_, i) => { const z = i % L, d = (z + 1) / L; return { x: Math.random() * W, y: Math.random() * H, r: (0.6 + Math.random() * 1.6) * (0.55 + d * 1.1) * dpr(), v: (0.25 + Math.random() * 0.6) * (0.5 + d * 1.2) * dpr(), w: Math.random() * 6.28, a: 0.25 + d * 0.6 }; });
    gold = Array.from({ length: q.gold }, () => ({ x: Math.random() * W, y: Math.random() * H, r: (0.8 + Math.random() * 1.4) * dpr(), v: (0.1 + Math.random() * 0.25) * dpr(), t: Math.random() * 6.28 }));
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const minGap = q.fps === 30 ? 33 : 0, dt = t - last; if (dt < minGap) return; last = t;
    // calidad adaptativa: si el equipo no da abasto, se reducen partículas en vez de trabarse
    if (dt > 34) slow++; else slow = Math.max(0, slow - 1);
    if (slow > 45 && flakes.length > 20) { flakes.length = Math.floor(flakes.length * 0.7); gold.length = Math.floor(gold.length * 0.5); slow = 0; }
    const W = canvas.width, H = canvas.height; ctx.clearRect(0, 0, W, H);
    for (const f of flakes) { f.y += f.v; f.w += 0.012; f.x += Math.sin(f.w) * 0.35 * f.v; if (f.y > H + 6) { f.y = -6; f.x = Math.random() * W; } ctx.fillStyle = `rgba(235,244,255,${f.a})`; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill(); }
    for (const g of gold) { g.y -= g.v; g.t += 0.03; if (g.y < -6) { g.y = H + 6; g.x = Math.random() * W; } ctx.fillStyle = `rgba(245,198,107,${0.25 + 0.5 * Math.abs(Math.sin(g.t))})`; ctx.beginPath(); ctx.arc(g.x, g.y, g.r, 0, 6.283); ctx.fill(); }
  }
  function stop() { cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, canvas.width, canvas.height); }
  function apply() {
    const view = location.hash.slice(1), dim = discreet(cfg, view);
    q = quality({ mode, width: innerWidth, reduced: reducedMq.matches, hidden: document.hidden, cores: navigator.hardwareConcurrency || 8, intensity: dim ? cfg.intensity * 0.35 : cfg.intensity, cfg });
    root.dataset.xmasMode = q.mode; root.classList.toggle("xm-on", q.mode !== "off"); root.classList.toggle("xm-still", !q.motion); root.classList.toggle("xm-discreet", dim);
    root.classList.toggle("xm-no-aurora", !q.aurora); root.classList.toggle("xm-no-lights", !q.lights); root.classList.toggle("xm-no-garland", !q.garlands); root.classList.toggle("xm-no-logo", cfg.logo === false);
    menu.sync(); stop(); size(); seed();
    if (q.mode !== "off" && (flakes.length || gold.length)) raf = requestAnimationFrame(frame);
  }
  // pausa fuera de pantalla / pestaña oculta, y limpieza al cambiar de tamaño
  document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); else apply(); });
  addEventListener("resize", () => { clearTimeout(apply.t); apply.t = setTimeout(apply, 150); });
  addEventListener("hashchange", apply); reducedMq.addEventListener?.("change", apply);
  decorateLogo(cfg); banner(el); apply();
  if (document.querySelector("#inicio") && cfg.logo !== false) intro();
}

// Encabezado temporal de la portada (no reemplaza ninguna sección: se suma arriba del hero).
function banner(el) {
  const hero = document.querySelector("#inicio .hero-copy"); if (!hero || hero.querySelector(".xm-banner")) return;
  const b = el("div", "xm-banner", `<span>ONYX Christmas 2026</span><strong>LA TEMPORADA DE LAS LEYENDAS</strong>`); hero.prepend(b);
}
function garlandSvg() {
  const bulbs = Array.from({ length: 22 }, (_, i) => { const x = (i + 0.5) * (100 / 22), y = 6 + 5 * Math.sin((i / 22) * Math.PI * 4); return `<circle class="xm-bulb" cx="${x.toFixed(2)}%" cy="${y.toFixed(2)}" r="3.2" style="--i:${i}" data-c="${i % 4}"/>`; }).join("");
  return `<svg width="100%" height="26" preserveAspectRatio="none" aria-hidden="true"><path d="M0 6 Q 12.5 16 25 6 T 50 6 T 75 6 T 100 6" transform="scale(1)" vector-effect="non-scaling-stroke" class="xm-wire" pathLength="100"/>${bulbs}</svg>`;
}
function settingsMenu(el, getMode, setMode) {
  const button = el("button", "xm-fx-btn", "Ambientación"); button.type = "button"; button.setAttribute("aria-haspopup", "dialog"); button.setAttribute("aria-expanded", "false");
  const panel = el("div", "xm-fx-panel"); panel.hidden = true; panel.setAttribute("role", "dialog"); panel.setAttribute("aria-label", "Ambientación navideña");
  panel.innerHTML = `<strong>${EVENT_NAME}</strong><small>Elegí cuánto movimiento querés. Se guarda en este dispositivo.</small>` + MODES.map((m) => `<label><input type="radio" name="xmfx" value="${m}">${MODE_LABEL[m]}</label>`).join("");
  button.addEventListener("click", () => { panel.hidden = !panel.hidden; button.setAttribute("aria-expanded", String(!panel.hidden)); });
  panel.addEventListener("change", (e) => { if (e.target.name === "xmfx") setMode(e.target.value); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !panel.hidden) { panel.hidden = true; button.setAttribute("aria-expanded", "false"); button.focus(); } });
  return { button, panel, sync() { panel.querySelectorAll("input").forEach((i) => { i.checked = i.value === getMode(); }); } };
}
// Logo navideño: se conserva el logo original (con sus 11 estrellas, sin tocar el archivo) y se le superponen escarcha y destellos.
function decorateLogo(cfg) {
  if (cfg.logo === false) return;
  document.querySelectorAll('img[src*="onyx-logo"]').forEach((img) => {
    const p = img.parentElement; if (!p || p.classList.contains("xm-logo")) return;
    p.classList.add("xm-logo"); const g = document.createElement("span"); g.className = "xm-glints"; g.setAttribute("aria-hidden", "true"); g.innerHTML = "<i></i><i></i><i></i><i></i>"; p.append(g);
  });
}
// Presentación breve (una vez por sesión, no bloquea nada: el sitio ya está usable debajo).
function intro() {
  let seen = false; try { seen = sessionStorage.getItem("onyx_xm_intro") === "1"; sessionStorage.setItem("onyx_xm_intro", "1"); } catch { /* sin sessionStorage */ }
  if (seen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const o = document.createElement("div"); o.className = "xm-intro"; o.setAttribute("aria-hidden", "true");
  o.innerHTML = `<img src="/assets/onyx-logo.png" alt=""><b>${EVENT_NAME}</b>`; document.body.append(o); setTimeout(() => o.remove(), 3200);
}
if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start(); }
