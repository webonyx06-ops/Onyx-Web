const $ = id => document.getElementById(id), notice = $("notice");
const say = t => { notice.textContent = t; };
const copy = async (text, ok) => { try { await navigator.clipboard.writeText(text); say(ok); } catch { say("Copiá esto: " + text); } };
fetch("/api/recruitment?identity=1", { cache: "no-store" }).then(r => r.json()).then(d => {
  const p = d.payment, app = d.application;
  if (!d.user) { $("gateText").textContent = "Conectá tu Discord desde tu postulación para ver los métodos de pago."; return; }
  if (!app) { $("gateText").textContent = "Primero completá la encuesta de postulación: apenas la envíes se habilitan los métodos de pago."; return; }
  if (app.status === "rejected") { $("gateText").textContent = "Tu postulación fue rechazada. Contactá al staff."; return; }
  if (app.paid) { $("gateText").textContent = "Tu pago ya fue verificado. ¡Gracias por apoyar a ONYX Leagues!"; return; }
  if (!p) return;
  $("gate").hidden = true; $("methods").hidden = false;
  const money = new Intl.NumberFormat("es-AR").format(p.amount) + " " + p.currency;
  $("amount").textContent = "Importe de inscripción vigente: " + money; $("curr").textContent = p.currency; $("aliasAmount").textContent = money;
  const m = p.methods;
  $("mpBox").hidden = !m.mercadopago.enabled;
  if (m.alias.enabled && m.alias.value) {
    $("aliasBox").hidden = false; $("aliasValue").textContent = m.alias.value;
    $("copy").onclick = () => copy(m.alias.value, "Alias copiado.");
    $("copyData").onclick = () => copy("Alias: " + m.alias.value + "\nImporte: " + money + "\nConcepto: Inscripción ONYX League", "Datos de transferencia copiados.");
  }
  if (m.paypal.enabled && m.paypal.url) { $("ppBox").hidden = false; $("paypalLink").href = m.paypal.url; }
  [["instr", "instrBox", p.instructions], ["cond", "condBox", p.conditions], ["ref", "refBox", p.refundPolicy]].forEach(([t, box, v]) => { if (v) { $(t).textContent = v; $(box).hidden = false; } });
  if (p.contact) {
    if (/^https:\/\//.test(p.contact)) { $("staffLink").href = p.contact; $("staffLink").hidden = false; } else { $("staffText").textContent = "Contacto del staff: " + p.contact; $("staffText").hidden = false; }
  }
}).catch(() => {});
$("checkout").onclick = async () => {
  const b = $("checkout"); b.disabled = true;
  try {
    const r = await fetch("/api/recruitment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "checkout" }) });
    const d = await r.json(); if (!r.ok) throw new Error(d.error);
    location.assign(d.url);
  } catch (e) { say(e.message); b.disabled = false; }
};
