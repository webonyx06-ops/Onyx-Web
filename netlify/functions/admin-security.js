import { createHash, randomBytes } from 'node:crypto';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

import { attemptWindow, sessionValid, sessionTime } from './admin-policy.js';

const cookieName = '__Host-spa_admi';
const digest = value => createHash('sha256').update(value).digest('hex');

export function app(name, env) {
  const existing = getApps().find(item => item.name === name);
  if (existing) return existing;
  const raw = process.env[env];
  if (!raw?.trim()) throw Object.assign(new Error('Missing Firebase configuration'), { diagnostic: env + '_MISSING' });
  let config;
  try { config = JSON.parse(raw.trim()); }
  catch { throw Object.assign(new Error('Invalid Firebase JSON'), { diagnostic: env + '_INVALID_JSON' }); }
  try {
    if (typeof config?.project_id !== 'string' || !config.project_id ||
      (name === '[DEFAULT]' && process.env.VITE_FIREBASE_PROJECT_ID?.trim()
        && process.env.VITE_FIREBASE_PROJECT_ID.trim() !== config.project_id)) {
      throw new Error('Firebase project mismatch');
    }
    return initializeApp({ credential: cert(config), projectId: config.project_id }, name);
  } catch {
    throw Object.assign(new Error('Invalid Firebase account'), { diagnostic: env + '_INVALID_ACCOUNT' });
  }
}

export const store = () => getFirestore(app('[DEFAULT]', 'FIREBASE_SERVICE_ACCOUNT_JSON'));
export function adminProvider() {
  const admin = app('administrators', 'ADMIN_FIREBASE_SERVICE_ACCOUNT_JSON');
  if (admin.options.projectId === app('[DEFAULT]', 'FIREBASE_SERVICE_ACCOUNT_JSON').options.projectId) {
    throw new Error('Administrative Firebase project must be separate');
  }
  return getAuth(admin);
}

export function error(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function cookie(token = '') {
  return `${cookieName}=${token}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${token ? sessionTime / 1000 : 0}`;
}

export function sessionRef(db, headers) {
  const values = (headers.cookie ?? headers.Cookie ?? '').split(';').map(value => value.trim());
  const token = values.find(value => value.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  return /^[a-f0-9]{64}$/.test(token ?? '') ? db.doc('adminSessions/' + digest(token)) : null;
}

export function accessLog(db, transaction, action, user, outcome) {
  transaction.create(db.collection('adminAccess').doc(), { action, user, outcome, at: Date.now() });
}

export async function reserveAttempt(db, scope) {
  const ref = db.doc('adminAttempts/' + digest(scope));
  const window = await db.runTransaction(async transaction => {
    const next = attemptWindow((await transaction.get(ref)).data(), Date.now());
    if (next) transaction.set(ref, next);
    return next?.window;
  });
  if (window === undefined) error(429, 'Demasiados intentos. Volvé a probar en 15 minutos.');
  return { ref, window };
}

export async function checkPassword(account, password) {
  if (!account || account.active !== true || typeof password !== 'string' || !password || password.length > 256) return false;
  const provider = adminProvider();
  const apiKey = process.env.ADMIN_FIREBASE_API_KEY;
  if (!apiKey) throw new Error('Missing administrative API key');
  const url = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + encodeURIComponent(apiKey);
  const result = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: account.email, password, returnSecureToken: true }),
    signal: AbortSignal.timeout(8000),
  });
  const data = await result.json();
  if (!result.ok) {
    const code = data.error?.message;
    if (['INVALID_LOGIN_CREDENTIALS', 'INVALID_PASSWORD', 'EMAIL_NOT_FOUND', 'USER_DISABLED'].includes(code)) return false;
    if (code === 'TOO_MANY_ATTEMPTS_TRY_LATER') error(429, 'El proveedor bloqueó temporalmente el ingreso.');
    throw new Error('Administrative identity provider unavailable');
  }
  const decoded = await provider.verifyIdToken(data.idToken, true);
  return data.localId === account.uid && decoded.uid === account.uid;
}

export async function openSession(db, username, account, attempt, otpStep) {
  const token = randomBytes(32).toString('hex');
  const session = db.doc('adminSessions/' + digest(token));
  const now = Date.now();
  await db.runTransaction(async transaction => {
    const accountRef = db.doc('adminAccounts/' + username);
    const current = (await transaction.get(accountRef)).data();
    const attempts = (await transaction.get(attempt.ref)).data();
    if (!current?.active || current.version !== account.version || current.passwordLease > now) error(401, 'Volvé a ingresar.');
    if (current.totp) {
      if (otpStep === null || otpStep <= (current.lastOtpStep ?? -1)) error(401, 'Código de verificación inválido o ya utilizado.');
      transaction.update(accountRef, { lastOtpStep: otpStep });
    }
    transaction.create(session, {
      username, version: current.version, expires: now + sessionTime, lastSeen: now,
      purgeAt: new Date(now + sessionTime),
    });
    if (attempts?.window === attempt.window) transaction.delete(attempt.ref);
    accessLog(db, transaction, 'login', username, 'success');
  });
  return token;
}

export async function readSession(db, headers, touch = true) {
  const ref = sessionRef(db, headers);
  if (!ref) return null;
  return db.runTransaction(async transaction => {
    const session = (await transaction.get(ref)).data();
    if (!session) return null;
    const accountRef = db.doc('adminAccounts/' + session.username);
    const account = (await transaction.get(accountRef)).data();
    const now = Date.now();
    if (!sessionValid(session, account, now)) return null;
    if (touch) transaction.update(ref, { lastSeen: now });
    return { ref, accountRef, account, username: session.username };
  });
}

export function checkOrigin(headers, requestOrigin) {
  const origin = headers.origin ?? headers.Origin;
  const configured = process.env.ADMIN_ORIGIN?.trim() || 'https://elspadetuhogar1.netlify.app';
  let allowed;
  try {
    const parsed = new URL(configured);
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password
      && parsed.pathname === '/' && !parsed.search && !parsed.hash) allowed = parsed.origin;
  } catch { /* La configuración inválida se rechaza abajo. */ }
  if (!allowed) {
    throw Object.assign(new Error('Invalid admin origin configuration'), { diagnostic: 'ADMIN_ORIGIN_INVALID' });
  }
  if (origin !== allowed || requestOrigin !== allowed) error(403, 'Origen inválido para el panel.');
}
