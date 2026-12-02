import { createHmac, timingSafeEqual } from 'node:crypto';

function sign(text, secret) {
  return createHmac('sha256', secret).update(text).digest('base64url');
}

function sameText(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function signToken(payload, secret, ttlSeconds, nowMs = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(nowMs / 1000) + ttlSeconds })).toString('base64url');
  return `${body}.${sign(body, secret)}`;
}

export function readToken(token, secret, nowMs = Date.now()) {
  const [body, signature] = String(token || '').split('.');
  if (!body || !signature || !sameText(signature, sign(body, secret))) {
    return null;
  }
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return payload.exp * 1000 > nowMs ? payload : null;
  } catch {
    return null;
  }
}

export function checkInitData(initData, botToken, maxAgeSeconds = 86400, nowMs = Date.now()) {
  if (!initData || !botToken) {
    return null;
  }
  const params = new URLSearchParams(initData);
  const hash = params.get('hash');
  params.delete('hash');
  if (!hash) {
    return null;
  }
  const text = [...params.entries()]
    .map(([key, value]) => `${key}=${value}`)
    .sort()
    .join('\n');
  const key = createHmac('sha256', 'WebAppData').update(botToken).digest();
  const expected = createHmac('sha256', key).update(text).digest('hex');
  if (!sameText(hash, expected)) {
    return null;
  }
  const age = nowMs / 1000 - Number(params.get('auth_date'));
  if (!(age >= 0 && age <= maxAgeSeconds)) {
    return null;
  }
  try {
    const user = JSON.parse(params.get('user'));
    return user && Number.isInteger(user.id) ? user : null;
  } catch {
    return null;
  }
}

export function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index > 0) {
      cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
    }
  }
  return cookies;
}

export function loginLink(config, userId) {
  return `${config.publicUrl}/login?t=${signToken({ uid: userId }, config.sessionSecret, 600)}`;
}
