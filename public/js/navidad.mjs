// ONYX Christmas Event 2026 · diseño propio (no hay lista previa de decoraciones).
// Lógica pura arriba (se prueba con npm test); el DOM abajo solo corre en el navegador.
export const SEASON = { from: [12, 1], to: [1, 6] }; // 1 de diciembre al 6 de enero
export const DOORS = 24;
export const DECORATIONS = [
  "Luces del borde superior", "Nieve cayendo", "Árbol con adornos", "Destellos al tocar el árbol",
  "Regalo animado", "Calendario de adviento", "Cuenta regresiva a Nochebuena", "Botón para activar y apagar",
];
const md = (d) => [d.getMonth() + 1, d.getDate()];
const cmp = (a, b) => a[0] - b[0] || a[1] - b[1];
// ?navidad=1 fuerza la decoración (para probarla fuera de fecha); ?navidad=0 la apaga.
export function isSeason(date = new Date(), force = null) {
  if (force === "0") return false;
  if (force === "1") return true;
  const m = md(date);
  return cmp(m, SEASON.from) >= 0 || cmp(m, SEASON.to) <= 0;
}
export function particleCount({ width = 1280, reducedMotion = false, hidden = false } = {}) {
  if (reducedMotion || hidden) return 0;
  return width < 700 ? 36 : width < 1100 ? 64 : 90;
}
// Una puerta se puede abrir si ya llegó su día de diciembre (todas desde el 24 en adelante).
export function doorState(day, date = new Date(), opened = []) {
  const m = date.getMonth() + 1, today = m === 12 ? date.getDate() : (m === 1 && date.getDate() <= 6 ? DOORS : 0);
  return opened.includes(day) ? "open" : day <= today ? "ready" : "locked";
}
export const daysToChristmasEve = (date = new Date()) => {
  const y = date.getMonth() === 11 && date.getDate() > 24 ? date.getFullYear() + 1 : date.getFullYear();
  const t = new Date(y, 11, 24), s = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.max(0, Math.round((t - s) / 864e5));
};
export const MESSAGES = Array.from({ length: DOORS }, (_, i) => `Día ${i + 1}: ¡Feliz camino a Navidad, ONYX!`);

// ---------- navegador ----------
const TREE_SVG = `<svg viewBox="0 0 64 80" width="44" height="56" aria-hidden="true"><defs><linearGradient id="nvg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f7a4d"/><stop offset="1" stop-color="#0d3b2a"/></linearGradient><radialGradient id="nvb" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".25" stop-color="#e0a22f"/><stop offset="1" stop-color="#7a4f0c"/></radialGradient></defs><path d="M32 6 18 28h8L12 48h10L6 68h52L42 48h10L38 28h8Z" fill="url(#nvg)"/><rect x="28" y="68" width="8" height="8" fill="#5b3a1e"/><path class="nv-star" d="m32 0 2.4 5 5.4.7-4 3.7 1 5.4-4.8-2.7-4.8 2.7 1-5.4-4-3.7 5.4-.7Z" fill="#f5c66b"/><circle class="nv-ball" cx="24" cy="44" r="3.4" fill="url(#nvb)"/><circle class="nv-ball" cx="40" cy="56" r="3.4" fill="url(#nvb)"/><circle class="nv-ball" cx="30" cy="32" r="3" fill="url(#nvb)"/></svg>`;
const GIFT_SVG = `<svg viewBox="0 0 40 40" width="30" height="30" aria-hidden="true"><rect x="5" y="16" width="30" height="20" rx="2" fill="#7a1f2b"/><rect x="3" y="11" width="34" height="8" rx="2" fill="#9b2a3a"/><rect x="18" y="11" width="4" height="25" fill="#f5c66b"/><path d="M20 11c-8-8-14-2-8 0ZM20 11c8-8 14-2 8 0Z" fill="none" stroke="#f5c66b" stroke-width="2.2"/></svg>`;
function build() {
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} } };
  const root = document.documentElement, reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

  const tree = el("button", "nv-tree", TREE_SVG); tree.type = "button"; tree.setAttribute("aria-label", "Árbol de Navidad: tocá para ver destellos");
  const gift = el("span", "nv-gift", GIFT_SVG); gift.setAttribute("aria-hidden", "true");
  const cal = el("button", "nv-cal", "Calendario navideño"); cal.type = "button";
  const count = el("span", "nv-count"); count.setAttribute("role", "status");
  const panel = el("dialog", "nv-panel");
  document.body.append(tree, gift, cal, count, panel);

  function sparkle(x, y) {
    if (reduced.matches) return;
    for (let i = 0; i < 10; i++) {
      const s = el("b", "nv-spark", "✦"); s.style.left = x + "px"; s.style.top = y + "px";
      s.style.setProperty("--dx", (Math.random() * 120 - 60) + "px"); s.style.setProperty("--dy", (-20 - Math.random() * 90) + "px");
      document.body.append(s); setTimeout(() => s.remove(), 900);
    }
  }
  tree.addEventListener("click", () => { const r = tree.getBoundingClientRect(); sparkle(r.left + r.width / 2, r.top + 10); });

  function renderPanel() {
    const opened = JSON.parse(store.get("onyx:navidad:doors") || "[]"), now = new Date();
    panel.innerHTML = `<form method="dialog"><h2>Calendario de adviento ONYX</h2><p>${daysToChristmasEve(now)} días para Nochebuena.</p><div class="nv-doors"></div><button>Cerrar</button></form>`;
    const grid = panel.querySelector(".nv-doors");
    for (let d = 1; d <= DOORS; d++) {
      const st = doorState(d, now, opened), b = el("button", "nv-door " + st, String(d)); b.type = "button"; b.disabled = st === "locked";
      b.setAttribute("aria-label", `Puerta ${d}, ${st === "locked" ? "todavía cerrada" : st === "open" ? "abierta" : "lista para abrir"}`);
      b.addEventListener("click", () => { if (!opened.includes(d)) { opened.push(d); store.set("onyx:navidad:doors", JSON.stringify(opened)); } b.className = "nv-door open"; b.title = MESSAGES[d - 1]; panel.querySelector("p").textContent = MESSAGES[d - 1]; const r = b.getBoundingClientRect(); sparkle(r.left + 12, r.top); });
      grid.append(b);
    }
  }
  cal.addEventListener("click", () => { renderPanel(); panel.showModal(); });

  // La nieve, las luces y las partículas las maneja el motor global (season-fx.mjs): acá no se duplican.
  function apply() { root.classList.toggle("nv-on", true); root.classList.toggle("nv-still", reduced.matches); count.textContent = `${daysToChristmasEve()} días para Nochebuena`; }
  reduced.addEventListener?.("change", apply);
  apply();
}
// Espera a que el motor global confirme si el evento está activo (lo decide Ultra Staff, no el calendario).
function start() {
  const root = document.documentElement, go = (active) => { if (active) build(); };
  if (root.dataset.xmas) go(root.dataset.xmas === "on");
  else document.addEventListener("onyx:xmas", (e) => go(!!(e.detail && e.detail.active)), { once: true });
}
if (typeof document !== "undefined") { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start(); }
