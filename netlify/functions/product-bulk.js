import { assert } from './domain.js';

export function planProductChanges(products, mode, amount) {
  assert(products.length > 0 && products.length <= 50, 'Seleccioná entre 1 y 50 productos por lote');
  assert((mode === 'price' && Number.isInteger(amount) && amount > -10000 && amount <= 100000)
    || (mode === 'stock' && Number.isInteger(amount) && Math.abs(amount) <= 100000), 'Cambio masivo inválido');
  assert(amount !== 0, 'Indicá un cambio distinto de cero');
  return products.map(p => {
    const price = mode === 'price' ? Math.round(p.price * (10000 + amount) / 10000) : p.price;
    const stock = mode === 'stock' ? p.stock + amount : p.stock;
    assert(mode !== 'stock' || p.trackStock, 'Hay productos sin control de stock');
    assert(Number.isSafeInteger(price) && price > (p.promoPrice || 0) && price <= 1e10,
      'El cambio deja un precio inválido o incompatible con una promoción: ' + p.name);
    assert(Number.isSafeInteger(stock) && stock >= 0 && stock <= 1e9, 'El cambio deja stock inválido: ' + p.name);
    return { id: p.id, name: p.name, beforePrice: p.price, price, beforeStock: p.stock, stock, revision: p.revision ?? 0 };
  });
}
