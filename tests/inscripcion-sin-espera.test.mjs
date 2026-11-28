// Pago y comprobante disponibles sin esperar la aprobación; pago verificado, aprobación y roles son procesos separados.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeDb } from "./helpers/fakedb.mjs";
import { decideApplication } from "../netlify/lib/applications.mjs";
import { syncRoles, guild } from "../netlify/lib/community-sync.mjs";
import { normPayment, DEFAULT_PAYMENT, savePayment } from "../netlify/lib/payment-config.mjs";

const id = "123456789012345678", staff = { staff: true, ultra: true, uid: "admin", u: "admin", role: "ultra", receiptHash: "h1" };
const row = (extra = {}) => ({ status: "pending", discordId: id, discord: "test", riot: "Test#AR", rango: "Platino", peak: "Diamante", principal: "Centinela", pais: "AR", horarios: "noche", receiptState: "sent", paymentState: "submitted", method: "paypal", ...extra });
const seed = (extra) => fakeDb({ ["recruits/" + id]: row(extra), ["recruitjobs/receipt_" + id]: { hash: "h1", state: "sent" } });
const has = (db, p) => { try { return db._get(p) != null; } catch { return false; } };

test("verificar el pago ANTES de aprobar: queda pagado, sin ficha pública, sin mercado y con rol de pago", async () => {
  const db = seed();
  const pid = await decideApplication(db, id, "verify", staff);
  const r = db._get("recruits/" + id);
  assert.equal(r.paid, true); assert.equal(r.status, "pending"); assert.equal(r.paymentState, "verified");
  assert.ok(!has(db, "players/" + pid), "sin aprobación no hay ficha de jugador");
  assert.ok(!has(db, "communityjobs/free_" + pid), "no se publica como jugador libre");
  assert.ok(has(db, "communityjobs/roles_" + pid), "se encola la sincronización de roles");
  assert.ok(has(db, "recruitjobs/invite_" + id), "la invitación existe de todos modos");
});

test("aprobar DESPUÉS de verificar el pago: recién ahí se crea la ficha y se encola el mercado", async () => {
  const db = seed();
  await decideApplication(db, id, "verify", staff);
  const pid = await decideApplication(db, id, "approve", staff);
  assert.ok(pid && has(db, "players/" + pid));
  assert.ok(has(db, "communityjobs/free_" + pid));
  const r = db._get("recruits/" + id);
  assert.equal(r.status, "approved"); assert.equal(r.paid, true); assert.equal(r.paymentState, "verified");
});

test("aprobar primero y verificar después sigue funcionando; aprobar sin pago no crea ficha", async () => {
  const db = seed();
  assert.equal(await decideApplication(db, id, "approve", staff), null);
  assert.equal(db._get("recruits/" + id).paymentState, "submitted", "aprobar no pisa el estado del comprobante");
  const pid = await decideApplication(db, id, "verify", staff);
  assert.ok(has(db, "players/" + pid)); assert.ok(has(db, "communityjobs/free_" + pid));
});

test("una solicitud rechazada no puede verificarse, y un comprobante viejo no sirve", async () => {
  await assert.rejects(decideApplication(seed({ status: "rejected" }), id, "verify", staff), { status: 409 });
  await assert.rejects(decideApplication(seed(), id, "verify", { ...staff, receiptHash: "otro" }), { status: 409 });
  await assert.rejects(decideApplication(seed({ receiptState: "pending" }), id, "verify", staff), { status: 409 });
});

function discord() {
  const roles = ["223456789012345678", "223456789012345679", "223456789012345680"], team = "223456789012345681", top = "223456789012345689", bot = "323456789012345679";
  Object.assign(process.env, { DISCORD_GUILD_ID: guild, DISCORD_ROLE_PAID_ID: roles[0], DISCORD_ROLE_PLAYER_ID: roles[1], DISCORD_ROLE_VERIFIED_ID: roles[2] });
  const member = { user: { id }, roles: [] }, puts = [];
  const call = async (method, path) => {
    if (path === "/users/@me") return { id: bot };
    if (path.endsWith("/members/" + bot)) return { roles: [top] };
    if (method === "GET" && path.endsWith("/roles")) return [...roles, team, top].map((r) => ({ id: r, position: r === top ? 10 : 2, permissions: r === top ? "268435456" : "0" }));
    if (path.includes("/roles/")) { const r = path.split("/").at(-1); if (method === "PUT") { puts.push(r); member.roles.push(r); } return; }
    throw new Error("llamada inesperada " + method + " " + path);
  };
  return { roles, team, member, puts, call };
}

test("roles: pago verificado → solo Pago Verificado; aprobada + pagada → Player, Verificado y el equipo", async () => {
  const d = discord(), db = fakeDb({ "bot/config": { teams: { onyx: { role: d.team } } } });
  await syncRoles(db, d.call, { status: "pending", paid: true }, { team: "onyx" }, d.member);
  assert.deepEqual(d.puts, [d.roles[0]]);
  await syncRoles(db, d.call, { status: "approved", paid: true }, { team: "onyx" }, d.member);
  assert.deepEqual([...d.puts].sort(), [...d.roles, d.team].sort());
  await assert.rejects(syncRoles(db, d.call, { status: "approved", paid: false }, null, d.member), { status: 409 });
});

test("configuración del pago: valores actuales por defecto, validación y solo Ultra Staff", async () => {
  const base = normPayment({});
  assert.equal(base.amount, DEFAULT_PAYMENT.amount); assert.equal(base.currency, "ARS"); assert.equal(base.methods.alias.value, "abril.pilla");
  assert.equal(base.refundPolicy, "", "no se inventa una política de devolución");
  assert.throws(() => normPayment({ amount: -1 }), { status: 400 });
  assert.throws(() => normPayment({ amount: 10.5 }), { status: 400 });
  assert.throws(() => normPayment({ currency: "pesos" }), { status: 400 });
  assert.throws(() => normPayment({ methods: { paypal: { url: "http://evil.example/x" } } }), { status: 400 });
  assert.throws(() => normPayment({ methods: { paypal: { url: "https://paypal.me.evil.com/x" } } }), { status: 400 });
  const off = normPayment({ methods: { alias: { enabled: false } } }); assert.equal(off.methods.alias.enabled, false);
  const db = fakeDb();
  await assert.rejects(savePayment(db, { staff: true }, { amount: 5000 }), { status: 403 });
  const saved = await savePayment(db, staff, { amount: 5000, refundPolicy: "Texto aprobado por la administración." });
  assert.equal(saved.amount, 5000); assert.equal(db._get("sys/paymentconfig").refundPolicy, "Texto aprobado por la administración.");
  assert.equal(normPayment(db._get("sys/paymentconfig")).methods.alias.value, "abril.pilla", "lo no editado se conserva");
});
