import { adminOperation, parseBody, reply } from './api.js';
import {
  accessLog, adminProvider, checkOrigin, checkPassword, cookie, error, openSession,
  readSession, reserveAttempt, sessionRef, store,
} from './admin-security.js';
import { normalizeUser } from './admin-policy.js';
import { enrollment, matchStep, totpEnabled } from './admin-totp.js';

const unauthorized = 'Usuario o contraseña incorrectos.';
const changed = 'El acceso cambió. Volvé a ingresar.';
const respond = (status, data, sessionCookie) => {
  const response = reply(status, data);
  response.headers['X-Robots-Tag'] = 'noindex, nofollow, noarchive';
  if (sessionCookie) response.headers['Set-Cookie'] = sessionCookie;
  return response;
};

async function login(db, body) {
  const username = normalizeUser(body.username);
  const account = username ? (await db.doc('adminAccounts/' + username).get()).data() : null;
  const attempt = await reserveAttempt(db, 'login:' + (account ? username : 'unknown'));
  const verified = await checkPassword(account, body.password);
  const otp = verified && account.totp ? matchStep(account.totp, body.otp) : null;
  if (!verified || (account.totp && (otp === null || otp <= (account.lastOtpStep ?? -1)))) {
    await db.runTransaction(transaction => {
      accessLog(db, transaction, 'login', account ? username : null, 'failure');
    });
    error(401, verified ? 'Ingresá un código válido de tu aplicación de autenticación.' : unauthorized);
  }
  const token = await openSession(db, username, account, attempt, otp);
  return respond(200, { ok: true }, cookie(token));
}

async function changePassword(db, session, body) {
  const { ref, accountRef, account, username } = session;
  if (typeof body.newPassword !== 'string' || body.newPassword.length < 14
    || body.newPassword.length > 128 || body.newPassword.trim() !== body.newPassword
    || body.newPassword === body.currentPassword) {
    error(400, 'Usá una contraseña nueva de 14 a 128 caracteres, sin espacios en los extremos.');
  }
  await reserveAttempt(db, 'password:' + username);
  if (!(await checkPassword(account, body.currentPassword))) {
    await db.runTransaction(transaction => accessLog(db, transaction, 'password', username, 'failure'));
    error(400, 'La contraseña actual es incorrecta.');
  }
  const version = account.version + 1;
  await db.runTransaction(async transaction => {
    const current = (await transaction.get(accountRef)).data();
    if (!current?.active || current.version !== account.version || (current.passwordLease ?? 0) > Date.now()) {
      error(409, changed);
    }
    transaction.update(accountRef, { version, passwordLease: Date.now() + 2 * 60_000 });
    transaction.delete(ref);
    accessLog(db, transaction, 'password', username, 'started');
  });
  try {
    const provider = adminProvider();
    await provider.updateUser(account.uid, { password: body.newPassword });
    await provider.revokeRefreshTokens(account.uid);
    await db.runTransaction(async transaction => {
      const current = (await transaction.get(accountRef)).data();
      if (current.version !== version) error(409, changed);
      transaction.update(accountRef, { version: version + 1, mustChangePassword: false, passwordLease: 0 });
      accessLog(db, transaction, 'password', username, 'success');
    });
  } catch (failure) {
    await db.runTransaction(transaction => accessLog(db, transaction, 'password', username, 'failure'));
    throw failure;
  }
  return respond(200, { ok: true }, cookie());
}

async function setupTotp(db, session, body, action) {
  const { ref, accountRef, account, username } = session;
  if (!totpEnabled()) error(503, 'La verificación en dos pasos no está configurada en el servidor.');
  if (action === 'totp-start') {
    if (account.totp) error(409, 'La verificación en dos pasos ya está activa.');
    const setup = enrollment();
    await ref.update({ totpPending: setup.encrypted, totpDeadline: Date.now() + 10 * 60_000 });
    return respond(200, { secret: setup.display });
  }
  await reserveAttempt(db, 'totp:' + username);
  await db.runTransaction(async transaction => {
    const active = (await transaction.get(ref)).data();
    const current = (await transaction.get(accountRef)).data();
    if (!active || !current?.active || current.version !== account.version) error(401, changed);
    if (current.totp || !active.totpPending || active.totpDeadline <= Date.now()) error(400, 'Iniciá la configuración de nuevo.');
    const step = matchStep(active.totpPending, body.otp);
    if (step === null) error(400, 'Código inválido. Revisá la hora del dispositivo.');
    transaction.update(accountRef, { totp: active.totpPending, lastOtpStep: step, version: current.version + 1 });
    transaction.delete(ref);
    accessLog(db, transaction, 'totp-enabled', username, 'success');
  });
  return respond(200, { ok: true }, cookie());
}

export async function handleAdminRequest(event) {
  try {
    const method = event.httpMethod;
    const action = event.path.split('/').filter(Boolean).at(-1);
    const headers = event.headers ?? {};
    if (method !== 'GET' && method !== 'POST') return respond(405, { error: 'Método inválido' });
    if (method === 'POST') checkOrigin(headers, event.requestOrigin);
    const db = store();
    const body = method === 'POST' ? parseBody(event) : {};
    if (method === 'POST' && action === 'login') return await login(db, body);
    if (method === 'POST' && action === 'logout') {
      const ref = sessionRef(db, headers);
      if (ref) await db.runTransaction(async transaction => {
        const session = (await transaction.get(ref)).data();
        if (!session) return;
        transaction.delete(ref);
        accessLog(db, transaction, 'logout', session.username, 'success');
      });
      return respond(200, { ok: true }, cookie());
    }
    const session = await readSession(db, headers, action !== 'session');
    if (!session) error(401, 'Iniciá sesión en el panel.');
    const { account, username } = session;
    if (method === 'GET' && action === 'session') return respond(200, {
      username, role: account.role, mustChangePassword: account.mustChangePassword === true,
      totpAvailable: totpEnabled(), totpActive: !!account.totp,
    });
    if (method === 'POST' && action === 'password') return await changePassword(db, session, body);
    if (account.mustChangePassword === true) error(403, 'Cambiá la contraseña inicial para abrir el panel.');
    if (method === 'POST' && ['totp-start', 'totp-confirm'].includes(action)) {
      return await setupTotp(db, session, body, action);
    }
    if (method === 'GET' && action === 'access-history' && account.role === 'superadmin') {
      const logs = await db.collection('adminAccess').orderBy('at', 'desc').limit(50).get();
      return respond(200, { logs: logs.docs.map(doc => ({ id: doc.id, ...doc.data() })) });
    }
    if (method === 'GET' && action === 'action-history' && account.role === 'superadmin') {
      const logs = await db.collection('audit').orderBy('at', 'desc').limit(50).get();
      return respond(200, { logs: logs.docs.map(doc => {
        const { action, actor, at, id: target } = doc.data();
        return { id: doc.id, action, actor, at, target };
      }) });
    }
    const user = { uid: account.uid, superadmin: account.role === 'superadmin' };
    const response = await adminOperation(db, method, action, body, user, event.queryStringParameters);
    response.headers['X-Robots-Tag'] = 'noindex, nofollow, noarchive';
    return response;
  } catch (failure) {
    console.error('[admin]', failure.diagnostic || failure.code || failure.status || 'UNKNOWN');
    return respond(failure.status || 500, {
      error: failure.status ? failure.message : 'No se pudo completar la operación administrativa.',
    });
  }
}
