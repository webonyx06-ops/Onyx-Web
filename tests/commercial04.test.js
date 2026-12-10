import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateCheckout } from '../netlify/functions/checkout.js';
import { businessDay, reportRange, salesMetrics } from '../netlify/functions/metrics.js';
import { planProductChanges } from '../netlify/functions/product-bulk.js';

const item = { id: 'a', name: 'Producto de prueba', active: true, price: 8000, stock: 2, trackStock: true };

test('la cotización calcula importes y puntos desde el catálogo y las reglas', () => {
  const input = [{ id: 'a', qty: 2, price: 5 }];
  const settings = { shipping: 1500, freeShipping: 16000, minimum: 10000, points: { step: 5000, amount: 3 } };
  const quote = calculateCheckout(input, { a: item }, settings, true, 0);
  assert.equal(quote.total, 16000);
  assert.equal(quote.points, 9);
  assert.equal(calculateCheckout(input, { a: item }, { ...settings, freeShipping: 20000 }, false, 0).total, 17500);
  assert.equal(calculateCheckout(input, { a: item }, settings, false, 0).points, 0);
  assert.throws(() => calculateCheckout([{ id: 'a', qty: 1 }], { a: item }, settings, true, 0), /mínima/);
});

test('precio porcentual y stock masivo calculan solo cambios válidos', () => {
  assert.equal(planProductChanges([item], 'price', 500)[0].price, 8400);
  assert.equal(planProductChanges([item], 'stock', -2)[0].stock, 0);
  assert.throws(() => planProductChanges([item], 'stock', -3), /stock inválido/);
  assert.throws(() => planProductChanges([{ ...item, promoPrice: 7500 }], 'price', -1000), /promoción/);
});

test('Club Spa acumula puntos por importe y unidades y respeta mínimo y tope', () => {
  const lines = [{ id: 'a', qty: 2 }];
  const points = { step: 8000, amount: 3, perUnit: 2, minimum: 16000, maximum: 8 };
  assert.equal(calculateCheckout(lines, { a: item }, { points }, true, 0).points, 8);
  assert.equal(calculateCheckout(lines, { a: item }, { points: { ...points, minimum: 17000 } }, true, 0).points, 0);
  assert.equal(calculateCheckout(lines, { a: item }, { points: { ...points, maximum: 0 } }, true, 0).points, 10);
});

test('el cierre diario utiliza Buenos Aires y rechaza fechas imposibles', () => {
  assert.equal(businessDay(Date.parse('2026-12-10T01:00:00Z')), '2026-12-09');
  assert.equal(reportRange('2026-12-09', '2026-12-09', '2026-12-09').begin, Date.parse('2026-12-09T03:00:00Z'));
  assert.throws(() => reportRange('2026-11-31', '2026-12-09', '2026-12-09'), /inválida/);
});

test('la facturación y el ticket promedio excluyen pagos cancelados o sin entrega', () => {
  const base = { created: Date.parse('2026-12-09T14:00:00Z'), uid: 'buyer', lines: [{ id: 'a', name: item.name, qty: 2 }], total: 16000 };
  const delivered = { ...base, status: 'delivered', paid: true, credited: true, points: 9 };
  const totals = salesMetrics([delivered, delivered, { ...base, status: 'confirmed', paid: true }, { ...base, status: 'cancelled', paid: true }]);
  assert.equal(totals.revenue, 32000);
  assert.equal(totals.average, 16000);
  assert.equal(totals.issued, 18);
  assert.equal(totals.returning, 1);
  assert.equal(totals.topProducts[0].units, 4);
});
