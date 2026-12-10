import { createHash } from 'node:crypto';
import { assert } from './domain.js';

const transitions = {
  pending: ['contacted', 'confirmed', 'cancelled'],
  contacted: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'shipping', 'cancelled'],
  ready: ['delivered', 'cancelled'],
  shipping: ['delivered', 'cancelled'],
  delivered: [],
  cancelled: [],
};

export const isPending = status => status === 'pending' || status === 'contacted';

export function validTransition(from, to) {
  return Object.hasOwn(transitions, from) && (from === to || transitions[from].includes(to));
}

export function stockDebits(lines, products) {
  return lines.flatMap(({ id, qty }) => {
    const product = products[id];
    assert(product, 'Producto inexistente');
    if (!product.trackStock) return [];
    assert(Number.isSafeInteger(product.stock) && product.stock >= qty, 'Stock insuficiente: ' + product.name);
    return [{ id, qty }];
  });
}

export function fingerprint(orderInput) {
  return createHash('sha256').update(JSON.stringify(orderInput)).digest('hex');
}

export function validateReplay(order, requestHash) {
  assert(!order.requestHash || order.requestHash === requestHash,
    'Ya existe un pedido con esta clave. Recuperá el pedido original antes de cambiar sus datos.');
  assert(order.status !== 'cancelled', 'El pedido ya fue cancelado.');
}

export function publicProduct(id, p) {
  const { name, category, subcategory, brand, featured, description, image, price, stock, trackStock, promoPrice, promoStart, promoEnd } = p;
  return {
    id, name, category, subcategory, brand, featured, description, image, price, trackStock, promoPrice, promoStart, promoEnd,
    stock: trackStock ? Math.min(100, stock) : undefined,
  };
}

export function customerOrder(o) {
  const { id, lines, subtotal, shipping, total, slotLabel, status, paid, created, points, credited, channel } = o;
  return { id, lines, subtotal, shipping, total, slotLabel, status, paid, created, points, credited, channel };
}
