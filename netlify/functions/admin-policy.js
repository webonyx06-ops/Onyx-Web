const MINUTE = 60_000;
export const idleTime = 20 * MINUTE;
export const sessionTime = 8 * 60 * MINUTE;
const blockTime = 15 * MINUTE;
const attemptLimit = 5;
export const normalizeUser = value => typeof value === 'string' && /^[a-z0-9._-]{3,32}$/i.test(value.trim())
  ? value.trim().toLowerCase() : null;

export function attemptWindow(record, now) {
  if (record?.until > now && record.count >= attemptLimit) return null;
  if (record?.until > now) return { until: record.until, count: record.count + 1, window: record.window };
  return { until: now + blockTime, count: 1, window: now };
}

export function sessionValid(session, account, now) {
  return !!(session && account?.active === true && ['admin', 'superadmin'].includes(account.role)
    && account.version === session.version && session.expires > now && !(account.passwordLease > now)
    && session.lastSeen <= now && now - session.lastSeen < idleTime);
}

