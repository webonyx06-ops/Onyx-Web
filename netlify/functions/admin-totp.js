import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const key = () => {
  const value = process.env.ADMIN_TOTP_KEY;
  if (!/^[a-f0-9]{64}$/i.test(value ?? '')) throw new Error('Administrative TOTP key is unavailable');
  return Buffer.from(value, 'hex');
};

export const totpEnabled = () => /^[a-f0-9]{64}$/i.test(process.env.ADMIN_TOTP_KEY ?? '');

export function enrollment() {
  const secret = randomBytes(20);
  const display = Array.from({ length: 4 }, (_, block) => {
    const number = secret.readUIntBE(block * 5, 5);
    return Array.from({ length: 8 }, (__, index) => alphabet[Math.floor(number / 32 ** (7 - index)) % 32]).join('');
  }).join('');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const secretCipher = Buffer.concat([cipher.update(secret), cipher.final()]);
  return { display, encrypted: Buffer.concat([iv, cipher.getAuthTag(), secretCipher]).toString('base64') };
}

export function codeForStep(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hash = createHmac('sha1', secret).update(counter).digest();
  const number = hash.readUInt32BE(hash.at(-1) & 15) & 0x7fffffff;
  return String(number % 1_000_000).padStart(6, '0');
}

export function matchStep(encrypted, code, now = Date.now()) {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const data = Buffer.from(encrypted, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key(), data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  const secret = Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
  const step = Math.floor(now / 30_000);
  const input = Buffer.from(code);
  return [step, step - 1, step + 1].find(value =>
    timingSafeEqual(input, Buffer.from(codeForStep(secret, value)))) ?? null;
}
