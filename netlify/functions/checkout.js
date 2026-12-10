import { assert, points, quote } from './domain.js';

export function calculateCheckout(lines, products, settings, authenticated, now) {
  const priced = quote(lines, products, now);
  const subtotal = priced.reduce((sum, line) => sum + line.total, 0);
  assert(Number.isSafeInteger(subtotal) && subtotal >= (settings.minimum || 0), 'Compra mínima no alcanzada o importe inválido');
  const shipping = settings.freeShipping && subtotal >= settings.freeShipping ? 0 : settings.shipping || 0;
  const total = subtotal + shipping;
  const units = priced.reduce((sum, line) => sum + line.qty, 0);
  const earned = authenticated ? points(subtotal, settings.points || {}, units) : 0;
  assert(Number.isSafeInteger(total) && Number.isSafeInteger(earned), 'Importe o puntos fuera de rango');
  return { lines: priced, subtotal, shipping, total, points: earned };
}
