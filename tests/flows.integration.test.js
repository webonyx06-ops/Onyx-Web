import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { registerHooks } from 'node:module';

const modules = {
  'firebase-admin/app': 'export const cert = data => data; const apps = []; export const getApps = () => apps; export const initializeApp = (options, name) => { const app = { options, name }; apps.push(app); return app; };',
  'firebase-admin/auth': 'export const getAuth = () => ({ verifyIdToken: async token => { if (token === "admin-test") return { uid: "cashier" }; if (token !== "customer-test") throw Error("Invalid fixture token"); return { uid: "buyer" }; }, updateUser: async () => {}, revokeRefreshTokens: async () => {}, getUserByEmail: async email => { if (email !== "buyer@example.test") throw Object.assign(Error(), { code: "auth/user-not-found" }); return { uid: "buyer" }; } });',
  'firebase-admin/firestore': 'export const FieldValue = { increment: delta => ({ delta }) }; export const getFirestore = () => globalThis.testDb;',
};
registerHooks({
  resolve(name, context, next) {
    if (!Object.hasOwn(modules, name)) return next(name, context);
    return { url: 'data:text/javascript,' + encodeURIComponent(modules[name]), shortCircuit: true };
  },
});

function memoryDatabase() {
  let auto = 0;
  const docs = new Map();
  const snapshot = ref => ({
    id: ref.id, ref, exists: docs.has(ref.path), data: () => structuredClone(docs.get(ref.path)),
  });
  const doc = path => ({ id: path.split('/').at(-1), path, get: async () => snapshot(doc(path)),
    set: async (data, options) => write(doc(path), data, options?.merge),
    collection: child => collection(path + '/' + child) });
  const check = (actual, op, target) => ({
    '==': () => actual === target, '>': () => actual > target, '>=': () => actual >= target,
    '<': () => actual < target, in: () => target.includes(actual),
  })[op]();
  function collection(path, predicates = [], comparison = null, max = Infinity) {
    const fetch = () => [...docs.keys()].filter(key => key.startsWith(path + '/') && !key.slice(path.length + 1).includes('/'))
      .filter(key => predicates.every(([field, op, value]) => check(docs.get(key)[field], op, value)))
      .sort(comparison || undefined).slice(0, max).map(key => snapshot(doc(key)));
    return {
      doc: id => doc(path + '/' + (id ?? String(++auto))),
      where: (...filters) => collection(path, [...predicates, filters], comparison, max),
      orderBy: (field, direction) => collection(path, predicates, (a, b) =>
        (docs.get(a)[field] - docs.get(b)[field]) * (direction === 'desc' ? -1 : 1), max),
      limit: limit => collection(path, predicates, comparison, limit),
      get: async () => ({ docs: fetch() }),
      count: () => ({ get: async () => ({ data: () => ({ count: fetch().length }) }) }),
    };
  }
  const write = (ref, data, merge) => {
    const previous = docs.get(ref.path);
    const patch = Object.fromEntries(Object.entries(data).map(([field, value]) => [
      field, value && Object.hasOwn(value, 'delta') ? (previous?.[field] || 0) + value.delta : value,
    ]));
    docs.set(ref.path, merge ? { ...previous, ...patch } : patch);
  };
  return {
    docs, doc, collection,
    async runTransaction(run) {
      const pending = [];
      const result = await run({
        get: ref => ref.get(),
        create: (ref, data) => pending.push(() => { assert(!docs.has(ref.path)); write(ref, data, false); }),
        update: (ref, data) => pending.push(() => { assert(docs.has(ref.path)); write(ref, data, true); }),
        set: (ref, data, options) => pending.push(() => write(ref, data, options?.merge)),
        delete: ref => pending.push(() => docs.delete(ref.path)),
      });
      pending.forEach(command => command());
      return result;
    },
  };
}

const db = globalThis.testDb = memoryDatabase();
process.env.FIREBASE_SERVICE_ACCOUNT_JSON = '{"project_id":"commercial-fixture"}';
process.env.ADMIN_ORIGIN = 'https://test.example';
const { default: publicApi, config: publicRoute } = await import('../netlify/endpoints/api.js');
const { default: privateApi, config: privateRoute } = await import('../netlify/endpoints/admin-api.js');
const token = 'b'.repeat(64);
const adminHeaders = { cookie: '__Host-spa_admi=' + token, origin: 'https://test.example' };
const customerHeaders = { authorization: 'Bearer customer-test' };
const seed = () => {
  const now = Date.now();
  db.docs.clear();
  db.docs.set('adminAccounts/fernando', { uid: 'cashier', active: true, role: 'superadmin', version: 1 });
  db.docs.set('adminSessions/' + createHash('sha256').update(token).digest('hex'), {
    username: 'fernando', lastSeen: now, expires: now + 1e6, version: 1,
  });
  db.docs.set('products/a', { name: 'Jabón de prueba', active: true, trackStock: true, stock: 6, price: 8000, category: 'Prueba' });
  db.docs.set('slots/a', { label: 'Turno de prueba', start: now + 3600000, active: true, used: 0, capacity: 1 });
  db.docs.set('settings/store', { points: { step: 8000, amount: 3 }, shipping: 1000 });
};
const send = async (handler, path, method, headers, payload) => {
  const request = new Request('https://test.example' + path, { method, headers, body: JSON.stringify(payload) });
  const response = await handler(request);
  return { status: response.status, ...await response.json() };
};
const customer = (path, body) => send(publicApi, '/api/' + path, body ? 'POST' : 'GET', customerHeaders, body);
const admin = (path, body) => send(privateApi, '/api/admi/' + path, body ? 'POST' : 'GET', adminHeaders, body);

test('las funciones modernas mantienen rutas separadas y la cookie de cierre', async () => {
  seed();
  assert.equal(publicRoute.path, '/api/:action');
  assert.equal(privateRoute.path, '/api/admi/:action');
  const unauthorized = await privateApi(new Request('https://test.example/api/admi/session'));
  assert.equal(unauthorized.status, 401);
  const logout = await privateApi(new Request('https://test.example/api/admi/logout', {
    method: 'POST', headers: adminHeaders, body: '{}',
  }));
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get('set-cookie'), /Secure; HttpOnly; SameSite=Strict; Max-Age=0/);
  assert.equal((await admin('session')).status, 401);
});

test('el origen de administración exige el mismo dominio en Origin y URL', async () => {
  seed();
  process.env.ADMIN_ORIGIN = ' https://test.example/ ';
  try {
    const sendFrom = (target, origin) => privateApi(new Request(target + '/api/admi/logout', {
      method: 'POST', headers: origin === undefined ? {} : { origin }, body: '{}',
    }));
    assert.equal((await sendFrom('https://test.example', 'null')).status, 403);
    assert.equal((await sendFrom('https://test.example', undefined)).status, 403);
    assert.equal((await sendFrom('https://test.example', 'https://foreign.example')).status, 403);
    assert.equal((await sendFrom('https://foreign.example', 'https://test.example')).status, 403);
    assert.equal((await sendFrom('https://test.example', 'https://test.example')).status, 200);
  } finally {
    process.env.ADMIN_ORIGIN = 'https://test.example';
  }
});

test('catálogo diferencia un resultado vacío de un fallo de Firestore y muestra un alta activa', async () => {
  seed();
  db.docs.delete('products/a');
  assert.deepEqual((await customer('catalog')).products, []);
  const saved = await admin('product', { name: 'Prueba local', price: 1200, stock: 2, active: true });
  assert.equal(saved.status, 200);
  assert.equal((await customer('catalog')).products[0].id, saved.id);
  const original = db.collection;
  db.collection = () => { throw Object.assign(new Error('detalle privado de prueba'), { code: 7 }); };
  try {
    assert.deepEqual(await customer('catalog'), {
      status: 503, error: 'No pudimos conectar con el catálogo.', reference: 'FIRESTORE_PERMISSION_DENIED',
    });
  } finally { db.collection = original; }
});

test('Fernando ingresa sin TOTP, rota la contraseña y vuelve al dashboard con otra sesión', async () => {
  seed();
  const originalFetch = globalThis.fetch;
  process.env.ADMIN_FIREBASE_SERVICE_ACCOUNT_JSON = '{"project_id":"admin-fixture"}';
  process.env.ADMIN_FIREBASE_API_KEY = 'fixture';
  db.docs.get('adminAccounts/fernando').mustChangePassword = true;
  globalThis.fetch = async () => Response.json({ localId: 'cashier', idToken: 'admin-test' });
  try {
    const post = (action, payload, cookie) => privateApi(new Request('https://test.example/api/admi/' + action, {
      method: 'POST',
      headers: { origin: 'https://test.example', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(payload),
    }));
    const sessionCookie = response => response.headers.get('set-cookie').split(';')[0];
    const get = (action, cookie) => privateApi(new Request('https://test.example/api/admi/' + action, { headers: { cookie } }));
    const login = await post('login', { username: 'Fernando', password: 'fixture-temporal' });
    assert.equal(login.status, 200);
    const first = sessionCookie(login);
    assert.equal((await (await get('session', first)).json()).mustChangePassword, true);
    assert.equal((await get('admin', first)).status, 403);
    const rotation = await post('password', {
      currentPassword: 'fixture-temporal', newPassword: 'fixture-nueva-123',
    }, first);
    assert.equal(rotation.status, 200);
    assert.equal((await get('session', first)).status, 401);
    const again = await post('login', { username: 'Fernando', password: 'fixture-nueva-123' });
    assert.equal(again.status, 200);
    const dashboard = await get('admin', sessionCookie(again));
    assert.equal(dashboard.status, 200);
    assert.equal((await dashboard.json()).products.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
    delete process.env.ADMIN_FIREBASE_SERVICE_ACCOUNT_JSON;
    delete process.env.ADMIN_FIREBASE_API_KEY;
  }
});

test('Netlify solo descubre las dos entradas y no los módulos compartidos', () => {
  const config = readFileSync(new URL('../netlify.toml', import.meta.url), 'utf8');
  const functions = config.split('[functions]')[1].split(/\r?\n\[/)[0];
  assert.match(functions, /^directory = "netlify\/endpoints"$/m);
  assert.deepEqual(readdirSync(new URL('../netlify/endpoints/', import.meta.url)).sort(), ['admin-api.js', 'api.js']);
});

test('la configuración web devuelve solo cuatro campos públicos y falla si falta uno', async () => {
  const env = {
    VITE_FIREBASE_API_KEY: 'public-test-key',
    VITE_FIREBASE_AUTH_DOMAIN: 'tienda.example.test',
    VITE_FIREBASE_PROJECT_ID: 'tienda-test',
    VITE_FIREBASE_APP_ID: 'test-app',
    ADMIN_FIREBASE_API_KEY: 'admin-test-key',
    ADMIN_FIREBASE_SERVICE_ACCOUNT_JSON: 'private-test-value',
  };
  const previous = Object.fromEntries(Object.keys(env).map(name => [name, process.env[name]]));
  try {
    Object.assign(process.env, env);
    assert.deepEqual(await customer('firebase-config'), {
      status: 200, apiKey: 'public-test-key', authDomain: 'tienda.example.test',
      projectId: 'tienda-test', appId: 'test-app',
    });
    delete process.env.VITE_FIREBASE_APP_ID;
    assert.equal((await customer('firebase-config')).status, 503);
  } finally {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test('cotización, pedido, WhatsApp, inventario, pago, movimientos y estadísticas usan los handlers reales', async () => {
  seed();
  const profile = { name: 'Cliente de prueba', phone: '1155555555', address: 'Dirección de prueba' };
  assert.equal((await customer('profile', profile)).status, 200);
  const input = { ...profile, slot: 'a', payment: 'Efectivo', nonce: '17c5c770-df6d-46be-ad02-f932cb38762b', lines: [{ id: 'a', qty: 2 }] };
  const preview = await customer('quote', input);
  assert.equal(preview.status, 200);
  assert.equal(preview.total, 17000);
  assert.equal(preview.points, 6);
  assert.equal((await customer('order', { ...input, quoteId: 'stale' })).status, 409);
  assert.equal(db.docs.get('slots/a').used, 0);
  const registered = await customer('order', { ...input, quoteId: preview.quoteId });
  assert.equal(registered.status, 200);
  assert.match(decodeURIComponent(registered.url), /Jabón de prueba × 2/);
  assert.equal((await customer('order', { ...input, quoteId: preview.quoteId })).id, registered.id);
  assert.equal(db.docs.get('slots/a').used, 1);
  assert.equal((await customer('recover-order', { nonce: input.nonce })).id, registered.id);
  assert.equal((await send(publicApi, '/api/recover-order', 'POST', {}, { nonce: input.nonce })).status, 400);
  assert.equal(db.docs.get('products/a').stock, 6);
  assert.equal((await admin('admin')).orders[0].id, registered.id);
  for (const status of ['confirmed', 'preparing', 'shipping', 'delivered', 'delivered']) {
    assert.equal((await admin('status', { id: registered.id, status, paid: status === 'delivered' })).status, 200);
  }
  assert.equal(db.docs.get('products/a').stock, 4);
  assert.equal(db.docs.get('users/buyer').balance, 6);
  const account = await customer('account');
  assert.equal(account.orders[0].status, 'delivered');
  assert.equal(account.movements.length, 1);
  assert.equal((await admin('metrics')).metrics.revenue, 17000);
});

test('la edición masiva detecta revisiones y registra el precio confirmado', async () => {
  seed();
  const body = { category: 'Prueba', mode: 'price', amount: 500 };
  const stale = await admin('bulk-preview', body);
  db.docs.get('products/a').revision = 1;
  assert.equal((await admin('bulk-apply', { ...body, previewId: stale.previewId })).status, 409);
  const current = await admin('bulk-preview', body);
  assert.equal((await admin('bulk-apply', { ...body, previewId: current.previewId })).status, 200);
  assert.equal(db.docs.get('products/a').price, 8400);
  assert.equal([...db.docs.keys()].filter(key => key.startsWith('products/a/priceHistory/')).length, 1);
});

test('venta presencial usa el mismo stock e historial y no acredita dos veces', async () => {
  seed();
  const body = { lines: [{ id: 'a', qty: 1 }], nonce: 'counter-test-0123456789', payment: 'Transferencia', email: 'buyer@example.test' };
  const preview = await admin('counter-preview', body);
  assert.equal(preview.total, 8000);
  const order = await admin('counter-register', { ...body, previewId: preview.previewId });
  assert.equal(order.status, 200);
  assert.equal((await admin('counter-register', { ...body, previewId: preview.previewId })).id, order.id);
  assert.equal(db.docs.get('products/a').stock, 5);
  assert.equal(db.docs.get('users/buyer').balance, 3);
  assert.equal((await customer('account')).orders[0].channel, 'counter');
});
