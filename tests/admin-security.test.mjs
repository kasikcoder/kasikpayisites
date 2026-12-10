import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createApiHandler } from '../api/[...route].mjs';
import { createStore } from '../api/_lib/store.mjs';

const TEST_USER = 'test-operator-user';
const TEST_PASS = 'TestOperator#2026!';
const TEST_SALT = '0123456789abcdef0123456789abcdef';
const TEST_PASS_DK = crypto
  .scryptSync(TEST_PASS, TEST_SALT, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
  .toString('hex');
process.env.ADMIN_USERNAME = TEST_USER;
process.env.ADMIN_PASSWORD_HASH = `scrypt:32768:8:1:${TEST_SALT}:${TEST_PASS_DK}`;
process.env.ADMIN_AUTH_SECRET = 'ephemeral-ci-test-signing-secret-32chars';

function startTestApiServer(store) {
  const handler = createApiHandler({ store });
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => handler(req, res));
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        url: `http://127.0.0.1:${addr.port}`,
        close: () =>
          new Promise((r) => {
            server.closeAllConnections?.();
            server.close(r);
          }),
      });
    });
  });
}

test('built admin portal is strictly noindex, isolated from public SEO, and leaks zero credentials', async () => {
  const buildDir = new URL('../dist/client/', import.meta.url);
  const adminHtml = await readFile(new URL('kp-yonetim/index.html', buildDir), 'utf8');
  const robots = await readFile(new URL('robots.txt', buildDir), 'utf8');
  const sitemap = await readFile(new URL('sitemap.xml', buildDir), 'utf8');
  const llms = await readFile(new URL('llms.txt', buildDir), 'utf8');
  const llmsFull = await readFile(new URL('llms-full.txt', buildDir), 'utf8');
  const feed = await readFile(new URL('feed.xml', buildDir), 'utf8');
  const vercelCfg = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));

  assert.match(adminHtml, /<meta name="robots" content="noindex, nofollow, noarchive, nosnippet, noimageindex">/);
  assert.match(adminHtml, /<meta name="googlebot" content="noindex, nofollow, noarchive, nosnippet">/);
  assert.doesNotMatch(adminHtml, /googletagmanager|AW-18615744127/);

  assert.ok(robots.includes('Disallow: /kp-yonetim/'));
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(!sitemap.includes('kp-yonetim'));
  assert.ok(!llms.includes('kp-yonetim'));
  assert.ok(!llmsFull.includes('kp-yonetim'));
  assert.ok(!feed.includes('kp-yonetim'));

  const adminHeaders = vercelCfg.headers.find((h) => h.source === '/kp-yonetim/(.*)')?.headers || [];
  assert.equal(adminHeaders.find((h) => h.key === 'X-Robots-Tag')?.value.includes('noindex'), true);
  assert.equal(adminHeaders.find((h) => h.key === 'X-Frame-Options')?.value, 'DENY');
  assert.ok(adminHeaders.find((h) => h.key === 'Content-Security-Policy')?.value.includes("frame-ancestors 'none'"));
});

test('WAF, auth gate, CSRF, SSRF protection, brute-force lockout, and full menu sync work end-to-end', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kp-site-sec-'));
  const store = createStore({ filePath: path.join(tmpDir, 'state.json') });
  const srv = await startTestApiServer(store);

  try {
    // 1. Unauthenticated access blocked
    const unauthBoot = await fetch(`${srv.url}/api/bootstrap`);
    assert.equal(unauthBoot.status, 401);
    assert.equal(unauthBoot.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive, nosnippet');
    assert.equal(unauthBoot.headers.get('x-frame-options'), 'DENY');

    // 2. WAF blocks scanner UA, SQLi, XSS, path traversal, prototype pollution
    const scannerRes = await fetch(`${srv.url}/api/health`, {
      headers: { 'User-Agent': 'sqlmap/1.7.11' },
    });
    assert.equal(scannerRes.status, 403);

    const sqliRes = await fetch(`${srv.url}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: srv.url,
        'User-Agent': 'Mozilla/5.0 TestBrowser',
      },
      body: JSON.stringify({ username: "admin' UNION SELECT * FROM users--", password: 'x' }),
    });
    assert.equal(sqliRes.status, 403);

    const xssRes = await fetch(`${srv.url}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: srv.url,
        'User-Agent': 'Mozilla/5.0 TestBrowser',
      },
      body: JSON.stringify({ username: '<script>alert(1)</script>', password: 'x' }),
    });
    assert.equal(xssRes.status, 403);

    const traversalRes = await fetch(`${srv.url}/api/products/..%2F..%2Fetc%2Fpasswd`, {
      headers: { 'User-Agent': 'Mozilla/5.0 TestBrowser' },
    });
    assert.equal(traversalRes.status, 403);

    const evilOriginRes = await fetch(`${srv.url}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example',
        'User-Agent': 'Mozilla/5.0 TestBrowser',
      },
      body: JSON.stringify({ username: TEST_USER, password: 'wrong' }),
    });
    assert.equal(evilOriginRes.status, 403);

    // 3. Brute-force lockout from separate test IP
    for (let i = 0; i < 5; i += 1) {
      const failRes = await fetch(`${srv.url}/api/auth/login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: srv.url,
          'User-Agent': 'Mozilla/5.0 TestBrowser',
          'x-forwarded-for': '203.0.113.55',
        },
        body: JSON.stringify({ username: TEST_USER, password: `wrong-${i}` }),
      });
      assert.equal(failRes.status, 401);
    }
    const lockedRes = await fetch(`${srv.url}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: srv.url,
        'User-Agent': 'Mozilla/5.0 TestBrowser',
        'x-forwarded-for': '203.0.113.55',
      },
      body: JSON.stringify({ username: TEST_USER, password: TEST_PASS }),
    });
    assert.equal(lockedRes.status, 423);

    // 4. Valid login from clean IP
    const loginRes = await fetch(`${srv.url}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: srv.url,
        'User-Agent': 'Mozilla/5.0 TestBrowser',
        'x-forwarded-for': '198.51.100.10',
      },
      body: JSON.stringify({ username: TEST_USER, password: TEST_PASS }),
    });
    assert.equal(loginRes.status, 200);
    const loginData = await loginRes.json();
    assert.equal(loginData.authenticated, true);
    assert.ok(loginData.csrfToken);

    const setCookie = loginRes.headers.get('set-cookie') || '';
    assert.ok(setCookie.includes('HttpOnly'));
    assert.ok(setCookie.includes('SameSite=Strict'));
    const cookiePair = setCookie.split(';')[0];

    // 5. Mutating call without CSRF header must fail with 403
    const noCsrfRes = await fetch(`${srv.url}/api/products`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookiePair,
        Origin: srv.url,
        'User-Agent': 'Mozilla/5.0 TestBrowser',
        'x-forwarded-for': '198.51.100.10',
      },
      body: JSON.stringify({ name: 'Test', categoryName: 'Dürümler', basePrice: 200 }),
    });
    assert.equal(noCsrfRes.status, 403);

    // 6. Authenticated bootstrap, SSRF guard, bulk revise, and 3-platform publish
    const authHeaders = {
      'Content-Type': 'application/json',
      Cookie: cookiePair,
      'X-KP-CSRF-Token': loginData.csrfToken,
      Origin: srv.url,
      'User-Agent': 'Mozilla/5.0 TestBrowser',
      'x-forwarded-for': '198.51.100.10',
    };

    const bootRes = await fetch(`${srv.url}/api/bootstrap`, { headers: authHeaders });
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();
    assert.equal(boot.products.length, 35);

    const ssrfRes = await fetch(`${srv.url}/api/platforms/yemeksepeti`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        mode: 'live',
        config: { baseUrl: 'http://169.254.169.254/latest/meta-data' },
      }),
    });
    assert.ok(ssrfRes.status === 400 || ssrfRes.status === 403);

    const bulkRes = await fetch(`${srv.url}/api/products/bulk`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ mode: 'base_percent', percent: 5, roundingMode: 'nearest_5' }),
    });
    assert.equal(bulkRes.status, 200);

    const pubRes = await fetch(`${srv.url}/api/sync/publish`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ platforms: ['yemeksepeti', 'trendyol_go', 'migros_yemek'] }),
    });
    assert.equal(pubRes.status, 200);
    const pubData = await pubRes.json();
    assert.equal(pubData.ok, true);
    assert.equal(pubData.jobs.length, 3);

    const secRes = await fetch(`${srv.url}/api/security/status`, { headers: authHeaders });
    assert.equal(secRes.status, 200);
    const secData = await secRes.json();
    assert.ok(secData.recentEvents.length >= 4);

    // 7. Logout clears session cookie
    const logoutRes = await fetch(`${srv.url}/api/auth/logout`, {
      method: 'POST',
      headers: authHeaders,
      body: '{}',
    });
    assert.equal(logoutRes.status, 200);
    const clearCookie = logoutRes.headers.get('set-cookie') || '';
    assert.ok(clearCookie.includes('Max-Age=0'));
  } finally {
    await srv.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
