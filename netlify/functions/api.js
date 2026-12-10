import { createHash } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { store } from './admin-security.js';
import { assert, message } from './domain.js';
import { calculateCheckout } from './checkout.js';
import { businessDay, reportRange, salesMetrics } from './metrics.js';
import { planProductChanges } from './product-bulk.js';
import {
  customerOrder, fingerprint, isPending, publicProduct, stockDebits, validTransition, validateReplay,
} from './commerce.js';

const clean = (value, limit = 200) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const whatsappDefault = '5491155994777';
const key = value => {
  assert(typeof value === 'string' && /^[\w-]{1,100}$/.test(value), 'Identificador inválido');
  return value;
};
export const reply = (statusCode, data) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(data),
});

export function parseBody(event) {
  assert(!event.isBase64Encoded && (event.body?.length ?? 0) <= 24000, 'Solicitud inválida');
  let body;
  try { body = JSON.parse(event.body || '{}'); } catch { assert(false, 'JSON inválido'); }
  assert(body && typeof body === 'object' && !Array.isArray(body), 'Solicitud inválida');
  return body;
}

async function authenticate(headers) {
  const authorization = headers?.authorization ?? headers?.Authorization;
  if (!authorization) return null;
  const token = /^Bearer (\S+)$/i.exec(authorization)?.[1];
  if (!token) return false;
  try {
    return await getAuth().verifyIdToken(token, true);
  } catch (error) {
    if (['auth/argument-error', 'auth/invalid-id-token', 'auth/id-token-expired',
      'auth/id-token-revoked', 'auth/user-disabled', 'auth/user-not-found'].includes(error.code)) return false;
    throw error;
  }
}

const list = async (query, limit = 500) =>
  (await query.limit(limit).get()).docs.map(doc => ({ ...doc.data(), id: doc.id }));

function audit(db, transaction, actor, entry) {
  transaction.create(db.collection('audit').doc(), { ...entry, actor, at: Date.now() });
}

function checkoutInput(body) {
  assert(Array.isArray(body.lines) && body.lines.length > 0 && body.lines.length <= 50, 'Carrito inválido');
  const lines = body.lines.map(line => ({ id: key(line?.id), qty: line?.qty }));
  const { name, phone, address, payment, notes, slot } = {
    name: clean(body.name), phone: clean(body.phone, 40), address: clean(body.address, 300),
    payment: clean(body.payment, 40), notes: clean(body.notes, 500), slot: key(body.slot),
  };
  assert(name && /^[+\d ()-]{8,40}$/.test(phone) && phone.replace(/\D/g, '').length >= 8
    && address && ['Efectivo', 'Transferencia', 'Mercado Pago'].includes(payment), 'Completá los datos de entrega');
  return { lines, name, phone, address, payment, notes, slot };
}

async function priceOrder(db, transaction, settings, user, input) {
  assert(user || settings.guest !== false, 'Iniciá sesión');
  const slotRef = db.doc('slots/' + input.slot);
  const delivery = (await transaction.get(slotRef)).data();
  const products = await readProducts(db, transaction, input.lines);
  const now = Date.now();
  assert(delivery?.active && delivery.start > now && delivery.used < delivery.capacity, 'Horario no disponible');
  const priced = calculateCheckout(input.lines, products, settings, !!user, now);
  const result = { ...priced, slotLabel: delivery.label };
  return { slotRef, now, result, quoteId: fingerprint(result) };
}

async function previewOrder(db, settingsRef, user, body) {
  const input = checkoutInput(body);
  return db.runTransaction(async transaction => {
    const settings = (await transaction.get(settingsRef)).data() || {};
    const { result, quoteId } = await priceOrder(db, transaction, settings, user, input);
    return { ...result, quoteId };
  });
}

async function placeOrder(db, settingsRef, user, body) {
  const nonce = key(body.nonce);
  assert(nonce.length >= 20, 'Clave inválida');
  const input = checkoutInput(body);
  const requestHash = fingerprint(input);
  const id = onlineOrderId(user, nonce);
  const ref = db.doc('orders/' + id);
  const order = await db.runTransaction(async transaction => {
    const existing = (await transaction.get(ref)).data();
    const settings = (await transaction.get(settingsRef)).data() || {};
    const whatsapp = /^\d{10,15}$/.test(settings.whatsapp) ? settings.whatsapp : whatsappDefault;
    if (existing) {
      validateReplay(existing, requestHash);
      return { ...existing, whatsapp: existing.whatsapp || whatsapp };
    }
    const { result, quoteId, slotRef, now } = await priceOrder(db, transaction, settings, user, input);
    if (body.quoteId !== quoteId) {
      throw Object.assign(new Error('Cambió la cotización. Revisá el importe antes de registrar el pedido.'), { status: 409 });
    }
    const order = {
      id, uid: user?.uid || null, ...input, ...result, status: 'pending', paid: false,
      created: now, credited: false, requestHash, whatsapp,
    };
    transaction.create(ref, order);
    transaction.update(slotRef, { used: FieldValue.increment(1) });
    return order;
  });
  return whatsappLink(order);
}

// Preserve the Alpha 0.1 identifier so a retry can find an existing order.
function onlineOrderId(user, nonce) {
  return 'SPA-' + createHash('sha256').update((user?.uid || 'guest') + nonce).digest('hex').slice(0, 20);
}

function whatsappLink(order) {
  const phone = /^\d{10,15}$/.test(order.whatsapp) ? order.whatsapp : whatsappDefault;
  return { id: order.id, url: 'https://wa.me/' + phone + '?text=' + encodeURIComponent(message(order)) };
}

async function recoverOrder(db, user, body) {
  assert(typeof body.nonce === 'string'
    && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(body.nonce), 'Clave inválida');
  const order = (await db.doc('orders/' + onlineOrderId(user, body.nonce)).get()).data();
  assert(order && order.uid === (user?.uid || null) && order.status !== 'cancelled',
    'Todavía no se encontró un pedido para recuperar con esta sesión y este carrito.');
  return whatsappLink(order);
}

async function readProducts(db, transaction, lines) {
  const docs = await Promise.all(lines.map(({ id }) => transaction.get(db.doc('products/' + key(id)))));
  return Object.fromEntries(docs.map(doc => [doc.id, doc.data()]));
}

async function updateStatus(db, body, user) {
  const ref = db.doc('orders/' + key(body.id));
  await db.runTransaction(async transaction => {
    const order = (await transaction.get(ref)).data();
    assert(order, 'Pedido inexistente');
    const next = body.status;
    assert(typeof next === 'string' && validTransition(order.status, next), 'Transición inválida');
    const changed = next !== order.status;
    const confirming = changed && next === 'confirmed';
    const cancelling = changed && next === 'cancelled';
    const paid = order.paid || (body.paid === true && !isPending(next) && next !== 'cancelled');
    const credit = next === 'delivered' && paid && order.uid && !order.credited;
    if (!changed && paid === order.paid && !credit) return;
    const legacyRefund = cancelling && !isPending(order.status) && !Array.isArray(order.stockDebits);
    assert(!legacyRefund, 'Pedido de Alpha 0.1 sin registro de stock. Requiere conciliación antes de cancelar.');

    const stock = confirming
      ? stockDebits(order.lines, await readProducts(db, transaction, order.lines))
      : cancelling ? order.stockDebits || [] : [];
    const slotRef = cancelling ? db.doc('slots/' + key(order.slot)) : null;
    const delivery = slotRef ? (await transaction.get(slotRef)).data() : null;

    for (const { id, qty } of stock) {
      const delta = confirming ? -qty : qty;
      transaction.update(db.doc('products/' + key(id)), {
        stock: FieldValue.increment(delta), revision: FieldValue.increment(1),
      });
      audit(db, transaction, user.uid, { action: 'stock-order', id, orderId: order.id, delta });
    }
    if (delivery?.used > 0) transaction.update(slotRef, { used: FieldValue.increment(-1) });
    if (credit) {
      transaction.set(db.doc('users/' + order.uid), { balance: FieldValue.increment(order.points) }, { merge: true });
      transaction.create(db.doc('ledger/' + order.id), { uid: order.uid, points: order.points, at: Date.now() });
    }
    transaction.update(ref, {
      status: next, paid, credited: !!(order.credited || credit),
      ...(confirming ? { stockDebits: stock } : {}),
    });
    audit(db, transaction, user.uid, {
      action: 'status', id: order.id, from: order.status, to: next, paidBefore: order.paid, paidAfter: paid,
    });
  });
}

async function saveProduct(db, body, user) {
  const ref = body.id ? db.doc('products/' + key(body.id)) : db.collection('products').doc();
  const p = {
    name: clean(body.name), category: clean(body.category), description: clean(body.description, 2000),
    image: clean(body.image, 1000), price: Number(body.price), stock: Number(body.stock),
    trackStock: body.trackStock !== false, active: body.active !== false,
    promoPrice: Number(body.promoPrice || 0), promoStart: Number(body.promoStart || 0),
    promoEnd: Number(body.promoEnd || 0),
  };
  const stockPolicy = {
    minimumStock: Number(body.minimumStock ?? 0),
    brand: clean(body.brand, 100), subcategory: clean(body.subcategory, 100),
    sku: clean(body.sku, 100), barcode: clean(body.barcode, 50),
    featured: body.featured === true,
  };
  const cost = user.superadmin === true && body.cost !== undefined ? Number(body.cost) : undefined;
  assert(Number.isSafeInteger(stockPolicy.minimumStock) && stockPolicy.minimumStock >= 0
    && (cost === undefined || (Number.isSafeInteger(cost) && cost >= 0 && cost <= 1e10)), 'Stock mínimo o costo inválido');
  assert(p.name && Number.isSafeInteger(p.price) && p.price > 0 && p.price <= 1e10
    && Number.isSafeInteger(p.stock) && p.stock >= 0 && p.stock <= 1e9, 'Producto inválido');
  assert(!p.image || /^https:\/\/[^/\s]+/i.test(p.image), 'Imagen HTTPS requerida');
  assert(Number.isSafeInteger(p.promoPrice) && p.promoPrice >= 0
    && (!p.promoPrice || (p.promoPrice < p.price && Number.isSafeInteger(p.promoStart)
    && Number.isSafeInteger(p.promoEnd) && p.promoEnd > p.promoStart)), 'Promoción inválida');
  await db.runTransaction(async transaction => {
    const previous = (await transaction.get(ref)).data();
    const revision = previous?.revision ?? 0;
    assert(!body.id || (previous && body.expectedStock === previous.stock && body.revision === revision),
      'El producto o su stock cambió. Recargá el panel y volvé a editar.');
    transaction.set(ref, { ...p, ...stockPolicy, ...(cost === undefined ? {} : { cost }), revision: revision + 1 }, { merge: true });
    audit(db, transaction, user.uid, { action: 'product', id: ref.id, stockBefore: previous?.stock ?? 0, stockAfter: p.stock });
    if (previous?.price !== p.price || (previous?.promoPrice ?? 0) !== p.promoPrice) {
      transaction.create(ref.collection('priceHistory').doc(), {
        actor: user.uid, at: Date.now(), before: previous?.price ?? null, after: p.price,
        promoBefore: previous?.promoPrice ?? 0, promoAfter: p.promoPrice,
      });
    }
  });
  return ref.id;
}

async function bulkProducts(db, body, user, commit) {
  const category = clean(body.category);
  assert(category, 'Elegí una categoría');
  const query = db.collection('products').where('category', '==', category).limit(51);
  return db.runTransaction(async transaction => {
    const snapshot = await transaction.get(query);
    const products = snapshot.docs.map(doc => ({ ...doc.data(), id: doc.id }));
    const changes = planProductChanges(products, body.mode, body.amount);
    const previewId = fingerprint({ category, mode: body.mode, amount: body.amount, changes });
    if (commit) {
      if (previewId !== body.previewId) {
        throw Object.assign(new Error('Cambió el catálogo. Generá una vista previa nueva.'), { status: 409 });
      }
      for (const change of changes) {
        if (change.price === change.beforePrice && change.stock === change.beforeStock) continue;
        const ref = db.doc('products/' + change.id);
        const { price, stock, revision } = change;
        transaction.update(ref, { price, stock, revision: revision + 1 });
        if (price !== change.beforePrice) {
          const product = products.find(p => p.id === change.id);
          transaction.create(ref.collection('priceHistory').doc(), {
            actor: user.uid, at: Date.now(), before: change.beforePrice, after: price,
            promoBefore: product.promoPrice || 0, promoAfter: product.promoPrice || 0,
          });
        }
        audit(db, transaction, user.uid, { action: 'bulk-products', id: change.id, beforePrice: change.beforePrice,
          afterPrice: price, beforeStock: change.beforeStock, afterStock: stock });
      }
    }
    return { changes, previewId };
  });
}

async function counterSale(db, body, admin, commit) {
  const nonce = key(body.nonce);
  assert(nonce.length >= 20, 'Clave inválida');
  const payment = clean(body.payment, 40);
  assert(['Efectivo', 'Transferencia', 'Mercado Pago'].includes(payment), 'Elegí un medio de pago');
  assert(Array.isArray(body.lines) && body.lines.length > 0 && body.lines.length <= 50, 'Venta sin productos');
  const lines = body.lines.map(line => ({ id: key(line?.id), qty: line?.qty }));
  const email = clean(body.email, 254).toLowerCase();
  const requestHash = fingerprint({ lines, email, payment });
  const id = 'LOCAL-' + fingerprint([admin.uid, nonce]).slice(0, 20);
  const ref = db.doc('orders/' + id);
  // Check replays before resolving the customer again. A deleted Auth account cannot invalidate a registered sale.
  const existing = commit ? (await ref.get()).data() : null;
  if (existing) {
    validateReplay(existing, requestHash);
    return { id, total: existing.total, points: existing.points };
  }
  let uid = null;
  if (email) {
    try {
      const customer = await getAuth().getUserByEmail(email);
      assert(!customer.disabled, 'La cuenta del cliente está deshabilitada');
      uid = customer.uid;
    } catch (error) {
      if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-email') assert(false, 'No se encontró una cuenta con ese correo');
      throw error;
    }
  }
  return db.runTransaction(async transaction => {
    if (commit) {
      const current = (await transaction.get(ref)).data();
      if (current) {
        validateReplay(current, requestHash);
        return { id, total: current.total, points: current.points };
      }
    }
    const settings = (await transaction.get(db.doc('settings/store'))).data() || {};
    const products = await readProducts(db, transaction, lines);
    const now = Date.now();
    const result = calculateCheckout(lines, products, { points: settings.points }, !!uid, now);
    const previewId = fingerprint({ ...result, uid, requestHash });
    if (!commit) return { ...result, previewId };
    if (body.previewId !== previewId) {
      throw Object.assign(new Error('Cambió la cotización. Revisá la venta antes de registrarla.'), { status: 409 });
    }
    const stock = stockDebits(result.lines, products);
    for (const { id: product, qty } of stock) {
      transaction.update(db.doc('products/' + product), {
        stock: FieldValue.increment(-qty), revision: FieldValue.increment(1),
      });
      audit(db, transaction, admin.uid, { action: 'stock-order', id: product, orderId: id, delta: -qty });
    }
    transaction.create(ref, {
      ...result, id, uid, requestHash, payment, channel: 'counter', status: 'delivered',
      paid: true, credited: !!uid, created: now, stockDebits: stock,
    });
    if (uid) {
      transaction.set(db.doc('users/' + uid), { balance: FieldValue.increment(result.points) }, { merge: true });
      transaction.create(db.doc('ledger/' + id), { uid, points: result.points, at: now });
    }
    audit(db, transaction, admin.uid, { action: 'counter-sale', id });
    return { id, total: result.total, points: result.points };
  });
}

export async function handlePublicRequest(event) {
  try {
    const method = event.httpMethod;
    const path = event.path.split('/').filter(Boolean).at(-1);
    if (!['GET', 'POST'].includes(method)) return reply(405, { error: 'Método inválido' });
      if (method === 'GET' && path === 'firebase-config') {
        const config = {
          apiKey: process.env.VITE_FIREBASE_API_KEY,
          authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
          projectId: process.env.VITE_FIREBASE_PROJECT_ID,
          appId: process.env.VITE_FIREBASE_APP_ID,
        };
        if (Object.values(config).some(value => !value?.trim())) {
          return reply(503, { error: 'Falta configurar Firebase web en Netlify Functions.' });
        }
        return reply(200, config);
      }
    const body = method === 'POST' ? parseBody(event) : {};
    const db = store();
    const user = await authenticate(event.headers);
    if (user === false) return reply(401, { error: 'Tu sesión venció o no es válida. Volvé a ingresar.' });
    const settingsRef = db.doc('settings/store');
    if (method === 'GET' && path === 'catalog') {
      const [settingsDoc, products, slots] = await Promise.all([
        settingsRef.get(), list(db.collection('products').where('active', '==', true)),
        list(db.collection('slots').where('start', '>', Date.now())),
      ]);
      const s = settingsDoc.data() || {};
      return reply(200, {
        products: products.map(p => publicProduct(p.id, p)),
        slots: slots.filter(slot => slot.active && slot.used < slot.capacity)
          .map(({ id, label }) => ({ id, label })),
        settings: { guest: s.guest !== false, minimum: s.minimum || 0, shipping: s.shipping || 0,
          freeShipping: s.freeShipping || 0, banner: s.banner || '' },
      });
    }
    if (method === 'GET' && path === 'account') {
      if (!user) return reply(401, { error: 'Iniciá sesión' });
      const [orders, profileDoc, movements] = await Promise.all([
        list(db.collection('orders').where('uid', '==', user.uid).orderBy('created', 'desc'), 100),
        db.doc('users/' + user.uid).get(),
        list(db.collection('ledger').where('uid', '==', user.uid).orderBy('at', 'desc'), 100),
      ]);
      const profile = profileDoc.data() || {};
      const { name, phone, address, balance } = profile;
      return reply(200, { orders: orders.map(customerOrder), profile: { name, phone, address, balance },
        movements: movements.map(({ id, at, points }) => ({ id, at, points })) });
    }
    if (method === 'POST' && path === 'profile') {
      if (!user) return reply(401, { error: 'Iniciá sesión' });
      await db.doc('users/' + user.uid).set({
        name: clean(body.name), phone: clean(body.phone), address: clean(body.address, 300),
      }, { merge: true });
      return reply(200, { ok: true });
    }
    if (method === 'POST' && path === 'quote') return reply(200, await previewOrder(db, settingsRef, user, body));
    if (method === 'POST' && path === 'order') return reply(200, await placeOrder(db, settingsRef, user, body));
    if (method === 'POST' && path === 'recover-order') return reply(200, await recoverOrder(db, user, body));
    return reply(404, { error: 'Ruta inexistente' });
  } catch (error) {
    const route = event.path.split('/').at(-1);
    const code = error.diagnostic || error.code || 'UNKNOWN';
    console.error('[store]', route, code);
    if (route === 'catalog' && !error.status) {
      const reference = error.diagnostic || ({
        5: 'FIRESTORE_NOT_FOUND', 7: 'FIRESTORE_PERMISSION_DENIED', 9: 'FIRESTORE_FAILED_PRECONDITION',
        14: 'FIRESTORE_UNAVAILABLE', 16: 'FIRESTORE_UNAUTHENTICATED',
      })[error.code] || 'CATALOG_UNAVAILABLE';
      return reply(503, { error: 'No pudimos conectar con el catálogo.', reference });
    }
    return reply(error.status || 500, {
      error: error.status ? error.message : 'No se pudo completar la operación. Revisá la configuración.',
    });
  }
}

export async function adminOperation(db, method, path, body, user, query) {
  const settingsRef = db.doc('settings/store');
  if (method === 'GET' && path === 'price-history') {
    const product = db.doc('products/' + key(query?.id));
    return reply(200, { changes: await list(product.collection('priceHistory').orderBy('at', 'desc'), 100) });
  }
  if (method === 'GET' && path === 'admin') {
    const [products, orders, slots, settings] = await Promise.all([
      list(db.collection('products')), list(db.collection('orders').orderBy('created', 'desc')),
      list(db.collection('slots').orderBy('start', 'desc')), settingsRef.get(),
    ]);
    return reply(200, { products: user.superadmin ? products : products.map(({ cost, ...product }) => product),
      orders, slots, settings: settings.data() || {} });
  }
  if (method === 'GET' && path === 'metrics') {
    const today = businessDay();
    const range = reportRange(query?.from, query?.to, today);
    const orders = db.collection('orders');
    const pendingQuery = orders.where('status', 'in', ['pending', 'contacted']);
    const day = reportRange(today, today, today);
    const [cohort, pending, daily, customers, recent, activity] = await Promise.all([
      list(orders.where('created', '>=', range.begin).where('created', '<', range.until)
        .orderBy('created', 'desc'), 501),
      pendingQuery.count().get(),
      orders.where('created', '>=', day.begin).where('created', '<', day.until).count().get(),
      db.collection('users').count().get(),
      list(pendingQuery, 5),
      list(db.collection('audit').orderBy('at', 'desc'), 5),
    ]);
    return reply(200, {
      from: range.from, to: range.to, today, partial: cohort.length > 500,
      pending: pending.data().count, todayOrders: daily.data().count, profiles: customers.data().count,
      recent: recent.map(({ id, created, status }) => ({ id, created, status })),
      activity: activity.map(({ action, at }) => ({ action, at })),
      metrics: cohort.length > 500 ? null : salesMetrics(cohort),
    });
  }
  if (method === 'POST' && path === 'product') return reply(200, { id: await saveProduct(db, body, user) });
  if (method === 'POST' && path === 'bulk-preview') return reply(200, await bulkProducts(db, body, user, false));
  if (method === 'POST' && path === 'bulk-apply') return reply(200, await bulkProducts(db, body, user, true));
  if (method === 'POST' && path === 'counter-preview') return reply(200, await counterSale(db, body, user, false));
  if (method === 'POST' && path === 'counter-register') return reply(200, await counterSale(db, body, user, true));
  if (method === 'POST' && path === 'status') {
    await updateStatus(db, body, user);
    return reply(200, { ok: true });
  }
  if (method === 'POST' && path === 'slot') {
    const start = Number(body.start), end = Number(body.end), capacity = Number(body.capacity);
    assert(Number.isSafeInteger(start) && start > Date.now() && Number.isSafeInteger(end)
      && end > start && end - start <= 86400000 && Number.isSafeInteger(capacity) && capacity > 0
      && capacity <= 10000 && start < Date.now() + 366 * 86400000, 'Horario inválido');
    const format = { timeZone: 'America/Argentina/Buenos_Aires' };
    const label = new Date(start).toLocaleString('es-AR', format) + ' a ' + new Date(end).toLocaleTimeString('es-AR', format);
    const ref = db.doc('slots/' + start + '-' + end);
    await db.runTransaction(async transaction => {
      assert(!(await transaction.get(ref)).exists, 'La franja ya existe');
      transaction.create(ref, { start, end, capacity, used: 0, active: true, label });
      audit(db, transaction, user.uid, { action: 'slot', id: ref.id });
    });
    return reply(200, { ok: true });
  }
  if (method === 'POST' && path === 'settings') {
    if (user.superadmin !== true) return reply(403, { error: 'Solo superadministrador' });
    const s = {
      guest: !!body.guest, minimum: Number(body.minimum || 0), shipping: Number(body.shipping || 0),
      freeShipping: Number(body.freeShipping || 0), banner: clean(body.banner, 300),
      whatsapp: clean(body.whatsapp, 20), points: { step: Number(body.step || 100000), amount: Number(body.amount || 0),
        perUnit: Number(body.perUnit || 0), minimum: Number(body.pointsMinimum || 0), maximum: Number(body.pointsMaximum || 0) },
    };
    assert([s.minimum, s.shipping, s.freeShipping, s.points.amount, s.points.perUnit, s.points.minimum, s.points.maximum]
      .every(n => Number.isSafeInteger(n) && n >= 0 && n <= 1e10)
      && Number.isSafeInteger(s.points.step) && s.points.step > 0 && /^\d{10,15}$/.test(s.whatsapp),
    'Configuración inválida');
    await db.runTransaction(transaction => {
      transaction.set(settingsRef, s, { merge: true });
      audit(db, transaction, user.uid, { action: 'settings', id: settingsRef.id });
    });
    return reply(200, { ok: true });
  }
  return reply(404, { error: 'Ruta inexistente' });
}
