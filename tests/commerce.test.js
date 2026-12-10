import test from 'node:test';
import assert from 'node:assert/strict';
import { customerOrder, fingerprint, publicProduct, stockDebits, validTransition, validateReplay } from '../netlify/functions/commerce.js';

test('permite registrar contacto sin confirmar y restringe saltos de estado', () => {
  assert.equal(validTransition('pending', 'contacted'), true);
  assert.equal(validTransition('contacted', 'confirmed'), true);
  assert.equal(validTransition('pending', 'delivered'), false);
  assert.equal(validTransition('delivered', 'cancelled'), false);
  assert.equal(validTransition('__proto__', 'constructor'), false);
});

test('el descuento registra solo productos controlados y sus cantidades', () => {
  const products = { a: { trackStock: true, stock: 3 }, b: { trackStock: false, stock: 0 } };
  assert.deepEqual(stockDebits([{ id: 'a', qty: 3 }, { id: 'b', qty: 10 }], products), [{ id: 'a', qty: 3 }]);
  assert.throws(() => stockDebits([{ id: 'a', qty: 4 }], products), /Stock insuficiente/);
});

test('una repetición acepta los datos originales y rechaza cambios o pedidos cancelados', () => {
  const requestHash = fingerprint({ slot: 'uno', qty: 1 });
  assert.doesNotThrow(() => validateReplay({ requestHash, status: 'pending' }, requestHash));
  assert.throws(() => validateReplay({ requestHash }, fingerprint({ slot: 'uno', qty: 2 })), /pedido original/);
  assert.throws(() => validateReplay({ requestHash, status: 'cancelled' }, requestHash), /cancelado/);
  assert.doesNotThrow(() => validateReplay({ status: 'pending' }, requestHash));
});

test('las respuestas públicas omiten campos privados, incluso campos nuevos', () => {
  const product = publicProduct('a', { name: 'Jabón', price: 300, stock: 150, trackStock: true, cost: 100, supplier: 'Privado' });
  assert.equal(product.stock, 100);
  assert.equal(Object.hasOwn(product, 'cost'), false);
  assert.equal(Object.hasOwn(product, 'supplier'), false);
  const order = customerOrder({ id: 'SPA-a', lines: [], requestHash: 'hash', stockDebits: [], internalNotes: 'Privado' });
  assert.equal(order.id, 'SPA-a');
  for (const field of ['requestHash', 'stockDebits', 'internalNotes']) assert.equal(Object.hasOwn(order, field), false);
});
