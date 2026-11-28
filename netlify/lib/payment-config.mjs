// Configuración del pago de inscripción. Los valores por defecto son los que ya usaba la plataforma;
// Ultra Staff puede cambiarlos (sys/paymentconfig). Nada de esto marca un pago como verificado.
export const DEFAULT_PAYMENT = Object.freeze({
  amount: 3000, currency: "ARS",
  methods: { mercadopago: { enabled: true }, alias: { enabled: true, value: "abril.pilla" }, paypal: { enabled: true, url: "https://paypal.me/zerinhoprogamer2005" } },
  instructions: "", conditions: "", refundPolicy: "", contact: "",
});
const text = (v, max) => (typeof v === "string" ? v.replace(/\r/g, "").trim().slice(0, max) : "");
const fail = (m) => { throw Object.assign(new Error(m), { status: 400 }); };

export function normPayment(input, base = DEFAULT_PAYMENT) {
  const c = input && typeof input === "object" ? input : {}, m = c.methods || {}, b = base.methods;
  const amount = c.amount === undefined ? base.amount : Number(c.amount);
  if (!Number.isInteger(amount) || amount < 1 || amount > 10000000) fail("El importe debe ser un número entero mayor que 0.");
  const currency = c.currency === undefined ? base.currency : String(c.currency).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) fail("La moneda debe tener 3 letras (ej. ARS).");
  const alias = m.alias && m.alias.value !== undefined ? text(m.alias.value, 60) : b.alias.value;
  if (alias && !/^[\w.\-]{3,60}$/.test(alias)) fail("El alias solo puede tener letras, números, puntos y guiones.");
  const pp = m.paypal && m.paypal.url !== undefined ? text(m.paypal.url, 200) : b.paypal.url;
  if (pp) { let u; try { u = new URL(pp); } catch { fail("El enlace de PayPal no es válido."); } if (u.protocol !== "https:" || !/(^|\.)paypal\.(me|com)$/.test(u.hostname) || u.username || u.password) fail("El enlace de PayPal debe ser https://paypal.me/... o https://www.paypal.com/..."); }
  const on = (k, d) => (m[k] && typeof m[k].enabled === "boolean" ? m[k].enabled : d);
  return {
    amount, currency,
    methods: { mercadopago: { enabled: on("mercadopago", b.mercadopago.enabled) }, alias: { enabled: on("alias", b.alias.enabled) && !!alias, value: alias }, paypal: { enabled: on("paypal", b.paypal.enabled) && !!pp, url: pp } },
    instructions: c.instructions === undefined ? base.instructions : text(c.instructions, 1500),
    conditions: c.conditions === undefined ? base.conditions : text(c.conditions, 1500),
    refundPolicy: c.refundPolicy === undefined ? base.refundPolicy : text(c.refundPolicy, 1500),
    contact: c.contact === undefined ? base.contact : text(c.contact, 300),
  };
}
export async function loadPayment(db) {
  try { const d = await db.doc("sys/paymentconfig").get(); return d.exists ? normPayment(d.data()) : normPayment({}); } catch { return normPayment({}); }
}
export const savePayment = async (db, who, input) => {
  if (!who || !who.ultra) throw Object.assign(new Error("Solo Ultra Staff."), { status: 403 });
  const cur = await loadPayment(db), next = normPayment(input, cur);
  await db.doc("sys/paymentconfig").set({ ...next, updatedAt: Date.now(), updatedBy: who.uid });
  await db.collection("audit").doc().set({ at: Date.now(), uid: who.uid, u: who.u, role: who.role, txt: `Cambió la configuración del pago de inscripción (${next.amount} ${next.currency})` });
  return next;
};
