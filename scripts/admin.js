import { adminProvider, store } from '../netlify/functions/admin-security.js';

const username = 'fernando';
const uid = 'spa-admi-fernando';
const email = 'fernando@administracion.elspadetuhogar.invalid';
const db = store();
const provider = adminProvider();
const ref = db.doc('adminAccounts/' + username);
const existing = (await ref.get()).data();
if (process.argv.includes('--check-ready')) {
  if (!existing?.active || existing.role !== 'superadmin' || existing.mustChangePassword !== false
    || (existing.passwordLease ?? 0) > Date.now() || (await provider.getUser(existing.uid)).disabled) {
    throw new Error('Fernando debe completar el cambio de contraseña antes de publicar.');
  }
  console.log('La cuenta inicial ya cambió su contraseña.');
  process.exit(0);
}
if (existing) throw new Error('La cuenta administrativa ya existe. Esta utilidad no cambia contraseñas.');
if (process.stdin.isTTY) throw new Error('Ingresá la contraseña por entrada estándar mediante un prompt enmascarado.');
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
if (password.length < 8 || password.length > 128 || /[\r\n]/.test(password)) {
  throw new Error('La contraseña inicial debe tener entre 8 y 128 caracteres.');
}
try {
  await provider.createUser({ uid, email, password, displayName: 'Fernando' });
} catch (error) {
  if (error.code !== 'auth/uid-already-exists' || (await provider.getUser(uid)).email !== email) throw error;
}
await ref.create({ uid, email, active: true, role: 'superadmin', version: 1, mustChangePassword: true });
console.log('Fernando quedó habilitado como superadministrador. El primer ingreso exige cambiar la contraseña.');
