import test from 'node:test';
import assert from 'node:assert/strict';
import { attemptWindow, idleTime, normalizeUser, sessionValid } from '../netlify/functions/admin-policy.js';
import { codeForStep, enrollment, matchStep } from '../netlify/functions/admin-totp.js';

test('el nombre de usuario se normaliza sin admitir rutas', () => {
  assert.equal(normalizeUser(' Fernando '), 'fernando');
  assert.equal(normalizeUser('fernando/a'), null);
  assert.equal(normalizeUser({ username: 'fernando' }), null);
});

test('el sexto intento se bloquea hasta el fin de la ventana', () => {
  let state;
  for (let index = 0; index < 5; index++) state = attemptWindow(state, 100 + index);
  assert.equal(state.count, 5);
  assert.equal(attemptWindow(state, state.until - 1), null);
  assert.equal(attemptWindow(state, state.until).count, 1);
});

test('una sesión exige rol administrativo, versión vigente y actividad reciente', () => {
  const account = { active: true, role: 'superadmin', version: 2 };
  const session = { version: 2, lastSeen: 100, expires: idleTime * 3 };
  assert.equal(sessionValid(session, account, idleTime), true);
  assert.equal(sessionValid(session, account, idleTime + 100), false);
  assert.equal(sessionValid({ ...session, expires: 901 }, account, 901), false);
  assert.equal(sessionValid(session, { ...account, version: 3 }, 110), false);
  assert.equal(sessionValid(session, { ...account, active: false }, 110), false);
  assert.equal(sessionValid(session, { ...account, role: 'client' }, 110), false);
  assert.equal(sessionValid(session, { ...account, passwordLease: 1000 }, 110), false);
});

test('TOTP genera el valor esperado para el vector de 59 segundos', () => {
  assert.equal(codeForStep(Buffer.from('12345678901234567890'), 1), '287082');
});

test('se puede enrolar una clave TOTP y validar un código dentro de la ventana', () => {
  const previous = process.env.ADMIN_TOTP_KEY;
  process.env.ADMIN_TOTP_KEY = 'ab'.repeat(32);
  try {
    const setup = enrollment();
    assert.match(setup.display, /^[A-Z2-7]{32}$/);
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    const bits = [...setup.display].map(char => alphabet.indexOf(char).toString(2).padStart(5, '0')).join('');
    const secret = Buffer.from(bits.match(/.{8}/g).map(byte => Number.parseInt(byte, 2)));
    const code = codeForStep(secret, 501);
    assert.equal(matchStep(setup.encrypted, code, 500 * 30000), 501);
    assert.equal(matchStep(setup.encrypted, code, 500 * 30000 + 3 * 30000), null);
    assert.equal(matchStep(setup.encrypted, 'abc'), null);
  } finally {
    if (previous === undefined) delete process.env.ADMIN_TOTP_KEY;
    else process.env.ADMIN_TOTP_KEY = previous;
  }
});
