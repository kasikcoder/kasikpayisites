import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';

export const SESSION_COOKIE_NAME = 'kp_admin_session';
export const CSRF_HEADER_NAME = 'x-kp-csrf-token';
export const SESSION_TTL_SECONDS = 28800; // 8 hours

const DEFAULT_USER_SHA256 =
  '0e411aed643360ca9ed727c9a6ee100eff05ffd40e0fbbaefc982de6cb81f851';
const DEFAULT_PASS_HASH =
  'scrypt:32768:8:1:fc5aeafaaefcc5e774c73af3bcd3d8f1:a3c95e9b4e53101abfcda00f5f5651eee56f1f0a9c394ff0cdb85d6137bbbee363d220e4f28ad4bfafda017ef8d25d20c99a41fce2c45025f596106cf6d52455';

const SESSION_KEY_TMP_PATH = '/tmp/.kp-session.key';
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQ = 90;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 5;

const BANNED_UA_REGEX =
  /\b(sqlmap|nikto|nmap|masscan|gobuster|dirbuster|nuclei|acunetix|nessus|wpscan|zgrab)\b/i;

const PATH_TRAVERSAL_REGEX = /(\.\.[/\\]|%2e%2e|\0)/i;

const SQLI_REGEX =
  /(\bunion\s+(?:all\s+)?select\b|;\s*drop\s+table\b|'\s*or\s+1\s*=\s*1\b|\bsleep\s*\(|\bbenchmark\s*\()/i;

const XSS_REGEX = /(<script\b|javascript:|on(?:error|load)\s*=)/i;

const PROTOTYPE_POLLUTION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

const ipRateStore = new Map();
const loginFailureStore = new Map();

function isServerlessEnv() {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT
  );
}

function sha256Hex(str) {
  return crypto.createHash('sha256').update(String(str ?? ''), 'utf8').digest('hex');
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function readOrCreateSessionKey(keyPath) {
  const dir = path.dirname(keyPath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });

  if (!fs.existsSync(keyPath)) {
    const generated = crypto.randomBytes(32);
    try {
      fs.writeFileSync(keyPath, generated.toString('hex'), {
        encoding: 'utf8',
        mode: 0o600,
        flag: 'wx',
      });
    } catch (err) {
      if (err?.code !== 'EEXIST') {
        throw err;
      }
    }
  }

  try {
    fs.chmodSync(keyPath, 0o600);
  } catch {
    // Ignore chmod failures on filesystems that do not support POSIX permissions
  }

  const raw = fs.readFileSync(keyPath, 'utf8').trim();
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  const buf = Buffer.from(raw, 'base64');
  if (buf.length >= 32) {
    return buf.subarray(0, 32);
  }
  throw new Error('Geçersiz oturum imzalama anahtarı.');
}

let cachedSessionSecret = null;

function getSessionSecret() {
  const envSecret = String(process.env.ADMIN_AUTH_SECRET || '').trim();
  if (envSecret.length >= 16) {
    return crypto.createHash('sha256').update(`kp-session-v1:${envSecret}`, 'utf8').digest();
  }

  if (cachedSessionSecret) {
    return cachedSessionSecret;
  }

  const localPath = isServerlessEnv()
    ? SESSION_KEY_TMP_PATH
    : path.join(path.resolve(process.cwd(), '.data'), '.session.key');

  try {
    cachedSessionSecret = readOrCreateSessionKey(localPath);
  } catch (err) {
    if (
      localPath !== SESSION_KEY_TMP_PATH &&
      (err?.code === 'EROFS' ||
        err?.code === 'EACCES' ||
        err?.code === 'EPERM' ||
        err?.code === 'ENOENT')
    ) {
      cachedSessionSecret = readOrCreateSessionKey(SESSION_KEY_TMP_PATH);
    } else {
      throw err;
    }
  }

  return cachedSessionSecret;
}

export function getClientIp(req) {
  const xff = req?.headers?.['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  const realIp = req?.headers?.['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim();
  }
  return String(req?.socket?.remoteAddress || '127.0.0.1').trim();
}

function computeUaHash(req) {
  const ua = String(req?.headers?.['user-agent'] || '');
  return sha256Hex(ua).slice(0, 24);
}

export function applySecurityHeaders(res) {
  if (!res || typeof res.setHeader !== 'function') {
    return;
  }
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
}

function verifyScryptHash(password, storedHash) {
  const parts = String(storedHash || '').split(':');
  if (parts.length !== 6 || parts[0] !== 'scrypt') {
    return false;
  }
  const N = Number(parts[1]);
  const r = Number(parts[2]);
  const p = Number(parts[3]);
  const salt = parts[4];
  const expectedHex = parts[5];

  if (!Number.isFinite(N) || !Number.isFinite(r) || !Number.isFinite(p) || !salt || !expectedHex) {
    return false;
  }
  if (!/^[0-9a-fA-F]+$/.test(expectedHex) || expectedHex.length % 2 !== 0) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password ?? ''), salt, expectedBuf.length, {
    N,
    r,
    p,
    maxmem: 64 * 1024 * 1024,
  });

  if (derivedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

/**
 * Validates admin username and password in constant time without storing plaintext credentials.
 */
export function validateCredentials(username, password) {
  const envUser = String(process.env.ADMIN_USERNAME || '').trim();
  const expectedUserHash = envUser ? sha256Hex(envUser) : DEFAULT_USER_SHA256;
  const candidateUserHash = sha256Hex(String(username ?? '').trim());

  const expectedHashBuf = Buffer.from(expectedUserHash, 'hex');
  const candidateHashBuf = Buffer.from(candidateUserHash, 'hex');
  const userMatches =
    expectedHashBuf.length === candidateHashBuf.length &&
    crypto.timingSafeEqual(expectedHashBuf, candidateHashBuf);

  const storedPassHash = String(process.env.ADMIN_PASSWORD_HASH || '').trim() || DEFAULT_PASS_HASH;
  // Always execute scrypt even when username does not match to prevent timing enumeration
  const passMatches = verifyScryptHash(String(password ?? ''), storedPassHash);

  return userMatches && passMatches;
}

function toBase64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const normalized = String(str || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64');
}

export function createSessionToken(username, req) {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload = {
    sub: sha256Hex(String(username || 'admin')).slice(0, 16),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
    jti: crypto.randomUUID(),
    csrf: crypto.randomBytes(24).toString('base64url'),
    uaHash: computeUaHash(req),
  };

  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const secret = getSessionSecret();
  const sigB64 = toBase64Url(crypto.createHmac('sha256', secret).update(payloadB64).digest());

  return {
    token: `${payloadB64}.${sigB64}`,
    payload,
  };
}

export function parseCookies(cookieHeader) {
  const cookies = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader.trim()) {
    return cookies;
  }
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(rawVal);
    } catch {
      cookies[key] = rawVal;
    }
  }
  return cookies;
}

export function verifySessionToken(tokenOrReq, maybeReq) {
  let token = '';
  let req = maybeReq;

  if (typeof tokenOrReq === 'string') {
    token = tokenOrReq;
  } else if (tokenOrReq && typeof tokenOrReq === 'object') {
    req = tokenOrReq;
    const cookies = parseCookies(req?.headers?.cookie);
    token = cookies[SESSION_COOKIE_NAME] || '';
  }

  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'missing_token', session: null };
  }

  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) {
    return { valid: false, reason: 'malformed_token', session: null };
  }

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64 || sigB64.includes('.')) {
    return { valid: false, reason: 'malformed_token', session: null };
  }

  const secret = getSessionSecret();
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest();
  let providedSig;
  try {
    providedSig = fromBase64Url(sigB64);
  } catch {
    return { valid: false, reason: 'invalid_signature', session: null };
  }

  if (
    providedSig.length !== expectedSig.length ||
    !crypto.timingSafeEqual(providedSig, expectedSig)
  ) {
    return { valid: false, reason: 'invalid_signature', session: null };
  }

  let payload;
  try {
    payload = JSON.parse(fromBase64Url(payloadB64).toString('utf8'));
  } catch {
    return { valid: false, reason: 'invalid_payload', session: null };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload || typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    return { valid: false, reason: 'expired_token', session: null };
  }

  if (req) {
    const expectedUaHash = computeUaHash(req);
    if (!timingSafeEqualStr(payload.uaHash || '', expectedUaHash)) {
      return { valid: false, reason: 'ua_mismatch', session: null };
    }
  }

  return { valid: true, reason: null, session: payload };
}

function isHttpsRequest(req) {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return proto === 'https' || Boolean(req?.socket?.encrypted);
}

export function buildSessionCookie(token, req) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    `Max-Age=${SESSION_TTL_SECONDS}`,
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function clearSessionCookie(req) {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'HttpOnly',
    'SameSite=Strict',
    'Path=/',
    'Max-Age=0',
  ];
  if (isHttpsRequest(req)) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

function getRequestHost(req) {
  const rawHost = String(
    req?.headers?.['x-forwarded-host'] || req?.headers?.host || ''
  )
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!rawHost) return '';
  if (rawHost.startsWith('[')) {
    const endIdx = rawHost.indexOf(']');
    return endIdx > 0 ? rawHost.slice(1, endIdx) : rawHost;
  }
  return rawHost.replace(/:\d+$/, '');
}

function isAllowedOriginHostname(originHostname, reqHost) {
  if (!originHostname) return false;
  const normOrigin = originHostname.toLowerCase();

  if (normOrigin === 'kasikpayi.com' || normOrigin === 'www.kasikpayi.com') {
    return !reqHost || reqHost === 'kasikpayi.com' || reqHost === 'www.kasikpayi.com';
  }
  if (normOrigin === 'localhost' || normOrigin === '127.0.0.1') {
    return !reqHost || reqHost === 'localhost' || reqHost === '127.0.0.1';
  }
  if (normOrigin.endsWith('.vercel.app') && reqHost && reqHost.endsWith('.vercel.app')) {
    return normOrigin === reqHost;
  }
  return false;
}

export function verifyOriginHeader(req) {
  const secFetchSite = String(req?.headers?.['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') {
    return { ok: false, reason: 'cross_site_fetch_rejected' };
  }

  const reqHost = getRequestHost(req);
  const originHeader = req?.headers?.origin;
  const refererHeader = req?.headers?.referer;

  if (typeof originHeader === 'string' && originHeader.trim()) {
    if (originHeader.trim().toLowerCase() === 'null') {
      return { ok: false, reason: 'null_origin_rejected' };
    }
    try {
      const parsed = new URL(originHeader.trim());
      if (!isAllowedOriginHostname(parsed.hostname, reqHost)) {
        return { ok: false, reason: 'origin_host_mismatch' };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: 'invalid_origin_header' };
    }
  }

  if (typeof refererHeader === 'string' && refererHeader.trim()) {
    try {
      const parsed = new URL(refererHeader.trim());
      if (!isAllowedOriginHostname(parsed.hostname, reqHost)) {
        return { ok: false, reason: 'referer_host_mismatch' };
      }
      return { ok: true };
    } catch {
      return { ok: false, reason: 'invalid_referer_header' };
    }
  }

  return { ok: true };
}

export function verifyCsrfAndOrigin(req, session) {
  const originCheck = verifyOriginHeader(req);
  if (!originCheck.ok) {
    return originCheck;
  }

  if (!session || !session.csrf) {
    return { ok: false, reason: 'missing_session_csrf' };
  }

  const headerToken = req?.headers?.[CSRF_HEADER_NAME] || req?.headers?.['X-KP-CSRF-Token'];
  if (typeof headerToken !== 'string' || !headerToken.trim()) {
    return { ok: false, reason: 'missing_csrf_header' };
  }

  if (!timingSafeEqualStr(headerToken.trim(), String(session.csrf))) {
    return { ok: false, reason: 'csrf_token_mismatch' };
  }

  return { ok: true };
}

function isPrivateIpAddress(ip) {
  const cleaned = String(ip || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!cleaned) return true;

  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }

  if (net.isIPv6(cleaned)) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd') || cleaned.startsWith('fe80')) {
      return true;
    }
    if (cleaned.startsWith('::ffff:')) {
      return isPrivateIpAddress(cleaned.slice(7));
    }
    return false;
  }

  return false;
}

/**
 * Validates external URLs (baseUrl, callbackUrl) against SSRF in live mode.
 */
export function validateExternalUrlSsrf(rawUrl) {
  if (rawUrl == null || String(rawUrl).trim() === '') {
    return { ok: true };
  }
  const str = String(rawUrl).trim();
  if (/^file:/i.test(str)) {
    return { ok: false, reason: 'file_protocol_blocked' };
  }
  let parsed;
  try {
    parsed = new URL(str);
  } catch {
    return { ok: false, reason: 'invalid_url' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'unsupported_protocol' };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '169.254.169.254' ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return { ok: false, reason: 'private_host_blocked' };
  }

  if (isPrivateIpAddress(host)) {
    return { ok: false, reason: 'private_ip_blocked' };
  }

  if (
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('127.') ||
    host.startsWith('169.254.')
  ) {
    return { ok: false, reason: 'private_ip_prefix_blocked' };
  }

  return { ok: true };
}

function pruneMapIfLarge(map, maxSize = 5000) {
  if (map.size <= maxSize) return;
  const now = Date.now();
  for (const [k, v] of map.entries()) {
    if (v?.resetAt && v.resetAt <= now && (!v.lockedUntil || v.lockedUntil <= now)) {
      map.delete(k);
    }
    if (map.size <= maxSize * 0.75) break;
  }
  while (map.size > maxSize) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function checkIpRateLimit(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  let entry = ipRateStore.get(ip);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    pruneMapIfLarge(ipRateStore);
    ipRateStore.set(ip, entry);
  }
  entry.count += 1;
  if (entry.count > RATE_LIMIT_MAX_REQ) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, RATE_LIMIT_MAX_REQ - entry.count),
  };
}

export function checkLoginRateLimit(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = loginFailureStore.get(ip);
  if (!entry) {
    return { allowed: true, delayMs: 0, retryAfterSec: 0, attempts: 0 };
  }
  if (entry.lockedUntil && entry.lockedUntil > now) {
    const retryAfterSec = Math.max(1, Math.ceil((entry.lockedUntil - now) / 1000));
    return {
      allowed: false,
      status: 423,
      retryAfterSec,
      lockedUntil: new Date(entry.lockedUntil).toISOString(),
      attempts: entry.count,
    };
  }
  if (entry.resetAt <= now) {
    loginFailureStore.delete(ip);
    return { allowed: true, delayMs: 0, retryAfterSec: 0, attempts: 0 };
  }
  const delayMs = entry.count > 0 ? Math.min(800, 100 * 2 ** (entry.count - 1)) : 0;
  return { allowed: true, delayMs, retryAfterSec: 0, attempts: entry.count };
}

export function recordLoginFailure(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  let entry = loginFailureStore.get(ip);
  if (!entry || (entry.resetAt <= now && (!entry.lockedUntil || entry.lockedUntil <= now))) {
    entry = { count: 0, resetAt: now + LOGIN_WINDOW_MS, lockedUntil: 0 };
  }
  entry.count += 1;
  if (entry.count >= LOGIN_MAX_FAILURES) {
    entry.lockedUntil = now + LOGIN_LOCKOUT_MS;
  }
  pruneMapIfLarge(loginFailureStore);
  loginFailureStore.set(ip, entry);
  return {
    attempts: entry.count,
    locked: entry.lockedUntil > now,
    lockedUntil: entry.lockedUntil ? new Date(entry.lockedUntil).toISOString() : null,
  };
}

export function clearLoginFailures(req) {
  const ip = getClientIp(req);
  loginFailureStore.delete(ip);
}

function inspectValueRecursive(value, depth = 0) {
  if (depth > 25 || value == null) {
    return null;
  }
  if (typeof value === 'string') {
    if (PATH_TRAVERSAL_REGEX.test(value)) {
      return { rule: 'path_traversal', status: 403, detail: 'Yol geçişi (path traversal) engellendi.' };
    }
    if (SQLI_REGEX.test(value)) {
      return { rule: 'sqli', status: 403, detail: 'Şüpheli SQL enjeksiyonu kalıbı engellendi.' };
    }
    if (XSS_REGEX.test(value)) {
      return { rule: 'xss', status: 403, detail: 'Şüpheli XSS yükü engellendi.' };
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = inspectValueRecursive(item, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === 'object') {
    const keys = Object.getOwnPropertyNames(value);
    for (const k of keys) {
      if (PROTOTYPE_POLLUTION_KEYS.has(k)) {
        return {
          rule: 'prototype_pollution',
          status: 403,
          detail: `Yasaklı prototip anahtarı tespit edildi: ${k}`,
        };
      }
      const keyHit = inspectValueRecursive(k, depth + 1);
      if (keyHit) return keyHit;
      const valHit = inspectValueRecursive(value[k], depth + 1);
      if (valHit) return valHit;
    }
  }
  return null;
}

/**
 * WAF request inspection: scanner UAs, rate limiting, path traversal, prototype pollution,
 * SQLi, XSS, and SSRF checks for live mode platform URLs.
 */
export function inspectRequestWaf(req, body = null, options = {}) {
  const ua = String(req?.headers?.['user-agent'] || '');
  if (BANNED_UA_REGEX.test(ua)) {
    return {
      allowed: false,
      status: 403,
      rule: 'banned_user_agent',
      message: 'Güvenlik politikası: Tarayıcı/scanner istemcisi engellendi.',
    };
  }

  if (options.skipRateLimit !== true) {
    const rate = checkIpRateLimit(req);
    if (!rate.allowed) {
      return {
        allowed: false,
        status: 429,
        retryAfterSec: rate.retryAfterSec,
        rule: 'rate_limit',
        message: 'Çok fazla istek gönderildi. Lütfen kısa süre sonra tekrar deneyin.',
      };
    }
  }

  const rawUrl = String(req?.url || '');
  let decodedUrl = rawUrl;
  try {
    decodedUrl = decodeURIComponent(rawUrl);
  } catch {
    // Keep rawUrl if malformed percent-encoding
  }

  for (const urlSample of [rawUrl, decodedUrl]) {
    if (PATH_TRAVERSAL_REGEX.test(urlSample)) {
      return {
        allowed: false,
        status: 403,
        rule: 'path_traversal',
        message: 'Güvenlik politikası: Geçersiz yol parametresi engellendi.',
      };
    }
    if (SQLI_REGEX.test(urlSample)) {
      return {
        allowed: false,
        status: 403,
        rule: 'sqli',
        message: 'Güvenlik politikası: Şüpheli sorgu ifadesi engellendi.',
      };
    }
    if (XSS_REGEX.test(urlSample)) {
      return {
        allowed: false,
        status: 403,
        rule: 'xss',
        message: 'Güvenlik politikası: Şüpheli betik ifadesi engellendi.',
      };
    }
  }

  if (body != null) {
    const bodyHit = inspectValueRecursive(body);
    if (bodyHit) {
      return {
        allowed: false,
        status: bodyHit.status,
        rule: bodyHit.rule,
        message: `Güvenlik politikası: ${bodyHit.detail}`,
      };
    }

    if (typeof body === 'object' && body.mode === 'live') {
      const cfg = body.config && typeof body.config === 'object' ? body.config : body;
      for (const field of ['baseUrl', 'callbackUrl']) {
        if (cfg[field]) {
          const ssrf = validateExternalUrlSsrf(cfg[field]);
          if (!ssrf.ok) {
            return {
              allowed: false,
              status: 403,
              rule: 'ssrf_blocked',
              message: `Güvenlik politikası: Canlı modda iç/özel ağ URL adresi kullanılamaz (${field}: ${ssrf.reason}).`,
            };
          }
        }
      }
    }
  }

  return { allowed: true };
}

export function getSecurityConfigSummary() {
  return {
    authMode: 'scrypt-hmac-cookie',
    sessionCookie: SESSION_COOKIE_NAME,
    csrfHeader: CSRF_HEADER_NAME,
    sessionTtlSeconds: SESSION_TTL_SECONDS,
    rateLimitPerMinute: RATE_LIMIT_MAX_REQ,
    loginMaxFailures: LOGIN_MAX_FAILURES,
    loginLockoutSeconds: LOGIN_LOCKOUT_MS / 1000,
    customEnvCredentials: Boolean(
      process.env.ADMIN_USERNAME || process.env.ADMIN_PASSWORD_HASH
    ),
    persistentEnvSecret: String(process.env.ADMIN_AUTH_SECRET || '').trim().length >= 16,
  };
}
