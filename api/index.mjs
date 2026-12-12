import fs from 'node:fs';
import path from 'node:path';
import {
  executePublish,
  getAdapter,
  listPlatformCapabilities,
  previewSync,
} from './_lib/adapters/index.mjs';
import { computeItemSyncHash, computeStructuralHash } from './_lib/pricing.mjs';
import {
  applySecurityHeaders,
  buildSessionCookie,
  checkLoginRateLimit,
  clearLoginFailures,
  clearSessionCookie,
  createSessionToken,
  getClientIp,
  getSecurityConfigSummary,
  inspectRequestWaf,
  recordLoginFailure,
  validateCredentials,
  validateExternalUrlSsrf,
  verifyCsrfAndOrigin,
  verifyOriginHeader,
  verifySessionToken,
} from './_lib/security.mjs';
import { SEED_PRODUCTS } from './_lib/seedData.mjs';
import { getDefaultStore } from './_lib/store.mjs';

const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024;
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.end(body);
}

function sendError(res, err) {
  const status = Number(err?.statusCode || err?.status || 500);
  const safeStatus = status >= 400 && status < 600 ? status : 500;
  sendJson(res, safeStatus, {
    ok: false,
    error: err?.message || 'Beklenmeyen sunucu hatası.',
    code: err?.code || 'INTERNAL_ERROR',
  });
}

async function readJsonBody(req) {
  if (req.body !== undefined) {
    if (req.body === null || req.body === '') {
      return {};
    }
    if (typeof req.body === 'string') {
      if (Buffer.byteLength(req.body, 'utf8') > MAX_JSON_BODY_BYTES) {
        const err = new Error('İstek gövdesi izin verilen boyutu aşıyor.');
        err.statusCode = 413;
        throw err;
      }
      try {
        return JSON.parse(req.body);
      } catch {
        const err = new Error('Geçersiz JSON gövdesi.');
        err.statusCode = 400;
        throw err;
      }
    }
    if (Buffer.isBuffer(req.body)) {
      if (req.body.length > MAX_JSON_BODY_BYTES) {
        const err = new Error('İstek gövdesi izin verilen boyutu aşıyor.');
        err.statusCode = 413;
        throw err;
      }
      const raw = req.body.toString('utf8').trim();
      if (!raw) return {};
      try {
        return JSON.parse(raw);
      } catch {
        const err = new Error('Geçersiz JSON gövdesi.');
        err.statusCode = 400;
        throw err;
      }
    }
    if (typeof req.body === 'object') {
      return req.body;
    }
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_JSON_BODY_BYTES) {
      const err = new Error('İstek gövdesi izin verilen boyutu aşıyor.');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error('Geçersiz JSON gövdesi.');
    err.statusCode = 400;
    throw err;
  }
}

function scanAvailableImages(customImagesDir) {
  const candidates = [
    customImagesDir,
    path.resolve(import.meta.dirname, '../../public/kp-media'),
    path.resolve(process.cwd(), 'public/kp-media'),
  ].filter(Boolean);

  for (const dir of candidates) {
    try {
      if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
        const files = fs
          .readdirSync(dir)
          .filter((f) => /\.(png|jpe?g|webp)$/i.test(f) && f.toLowerCase() !== 'logo.png')
          .sort((a, b) => a.localeCompare(b, 'tr-TR'));
        if (files.length > 0) {
          return files.map((filename) => ({
            file: `kp-media/${filename}`,
            filename,
            url: `/kp-media/${filename}`,
          }));
        }
      }
    } catch {
      // Try next candidate
    }
  }

  // Fallback for serverless bundles where public/ is served by CDN edge
  return SEED_PRODUCTS.filter((p) => p.imageFile)
    .map((p) => {
      const filename = path.posix.basename(p.imageFile);
      return {
        file: p.imageFile,
        filename,
        url: `/${p.imageFile}`,
      };
    })
    .sort((a, b) => a.filename.localeCompare(b.filename, 'tr-TR'));
}

function formatPriceDisplay(val) {
  if (val == null || !Number.isFinite(Number(val))) return '—';
  return `${Number(val).toLocaleString('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₺`;
}

function formatDiffSummaryForUi(preview, products) {
  const productById = new Map(products.map((p) => [p.id, p]));
  const items = [];
  let apiReadyCount = 0;
  let portalCount = 0;

  for (const [platformKey, plan] of Object.entries(preview.platforms || {})) {
    for (const item of plan.items || []) {
      if (item.changeKind === 'unchanged') continue;
      const prod = productById.get(item.productId);
      const mapping = prod?.mappings?.[platformKey];
      const requiresPortal = item.deliveryChannel === 'panel_required';
      const kind =
        item.changeKind === 'structural' || item.changeKind === 'new_item'
          ? 'structural'
          : 'price_status';

      if (requiresPortal) portalCount += 1;
      else apiReadyCount += 1;

      const isFirstSync = !mapping?.lastSyncedHash && !mapping?.lastSyncedAt;
      const prevActive = mapping?.metadata?.lastSyncedActive;
      const oldValueDisplay = isFirstSync
        ? 'Yayınlanmadı'
        : `${formatPriceDisplay(mapping?.lastSyncedPrice)} (${prevActive === false ? 'Kapalı' : 'Açık'})`;
      const newValueDisplay = `${formatPriceDisplay(item.effectivePrice)} (${item.isActive ? 'Açık' : 'Kapalı'})`;

      items.push({
        platformKey,
        productId: item.productId,
        sku: item.sku,
        productName: item.name,
        categoryName: item.categoryName,
        changeKind: item.changeKind,
        deliveryChannel: item.deliveryChannel,
        kind,
        requiresPortal,
        oldValueDisplay,
        newValueDisplay,
        reason: item.reason,
      });
    }
  }

  return {
    totalChanges: items.length,
    apiReadyCount,
    portalCount,
    items,
  };
}

function buildExportPayloadsMap(products, platformConfigs) {
  const map = {};
  for (const cfg of platformConfigs) {
    const adapter = getAdapter(cfg.platform);
    const exported = adapter.exportPortalPayload(products, cfg, 'json');
    try {
      map[cfg.platform] = JSON.parse(exported.content);
    } catch {
      map[cfg.platform] = exported.content;
    }
  }
  return map;
}

async function applyBaselineForPlatform(store, platformKey) {
  const products = await store.listProducts();
  const ts = new Date().toISOString();
  let mappedCount = 0;

  for (const product of products) {
    const mapping = product.mappings?.[platformKey];
    if (!mapping) continue;
    const effectivePrice = Number(mapping.effectivePrice ?? product.basePrice);
    const effectiveActive = Boolean(product.isActive) && Boolean(mapping.enabled);
    const syncHash = computeItemSyncHash({
      name: product.name,
      description: product.description,
      effectivePrice,
      isActive: effectiveActive,
      imageFile: product.imageFile,
      portionLabel: product.portionLabel,
      modifierGroups: product.modifierGroups,
    });
    const structuralHash =
      product.structuralHash ||
      computeStructuralHash({
        name: product.name,
        description: product.description,
        imageFile: product.imageFile,
        portionLabel: product.portionLabel,
        modifierGroups: product.modifierGroups,
      });

    const remoteItemId = mapping.remoteItemId || product.sku;
    const prevMeta =
      mapping.metadata && typeof mapping.metadata === 'object' ? mapping.metadata : {};

    await store.updateMappingSyncResult(
      { productId: product.id, platform: platformKey },
      {
        remoteItemId,
        remoteCategoryId: mapping.remoteCategoryId || product.categorySlug,
        syncStatus: mapping.enabled ? 'synced' : 'disabled',
        lastSyncedHash: syncHash,
        lastSyncedStructuralHash: structuralHash,
        lastSyncedPrice: effectivePrice,
        lastSyncedAt: ts,
        lastError: null,
        metadata: {
          ...prevMeta,
          lastSyncedActive: effectiveActive,
          baselineMappedAt: ts,
        },
      }
    );
    mappedCount += 1;
  }

  return mappedCount;
}

function normalizeApiPathname(req) {
  const hostHeader = req?.headers?.['x-forwarded-host'] || req?.headers?.host || '127.0.0.1';
  const url = new URL(req.url || '/', `http://${hostHeader}`);
  let pathname = url.pathname;
  const rewrittenPath = url.searchParams.get('__kp_path');
  if (rewrittenPath !== null) {
    url.searchParams.delete('__kp_path');
    const cleanSub = String(rewrittenPath).replace(/^\/+/, '');
    pathname = cleanSub ? `/api/${cleanSub}` : '/api';
  }
  if (!pathname.startsWith('/api')) {
    pathname = `/api${pathname.startsWith('/') ? '' : '/'}${pathname}`;
  }
  if (pathname.length > 1 && pathname.endsWith('/')) {
    pathname = pathname.slice(0, -1);
  }
  return { url, pathname };
}

async function logSecurityEventSafe(store, evt) {
  try {
    await store.recordSecurityEvent(evt);
  } catch {
    // Do not break request flow if security audit persistence fails
  }
}

export function createApiHandler(options = {}) {
  const store = options.store || getDefaultStore();
  const imagesDir = options.imagesDir;

  return async function handleApiRequest(req, res) {
    applySecurityHeaders(res);

    const method = String(req.method || 'GET').toUpperCase();
    const { url, pathname } = normalizeApiPathname(req);
    const ip = getClientIp(req);

    try {
      // Pre-body WAF inspection (scanner UA, IP rate limit, URL path/query signatures)
      const preWaf = inspectRequestWaf(req, null);
      if (!preWaf.allowed) {
        if (preWaf.status === 429 && preWaf.retryAfterSec) {
          res.setHeader('Retry-After', String(preWaf.retryAfterSec));
        }
        await logSecurityEventSafe(store, {
          type: 'waf_blocked',
          severity: preWaf.status === 429 ? 'warn' : 'high',
          ip,
          path: pathname,
          method,
          rule: preWaf.rule,
          message: preWaf.message,
        });
        return sendJson(res, preWaf.status, {
          ok: false,
          error: preWaf.message,
          code: preWaf.rule.toUpperCase(),
        });
      }

      // 1. Public Health Route
      if (method === 'GET' && pathname === '/api/health') {
        const storage = store.getStorageInfo();
        return sendJson(res, 200, {
          ok: true,
          status: 'healthy',
          storageBackend: storage.backend,
          timestamp: new Date().toISOString(),
        });
      }

      // 2. Public Auth Status Route
      if (method === 'GET' && pathname === '/api/auth/me') {
        const verification = verifySessionToken(req);
        if (!verification.valid) {
          return sendJson(res, 200, {
            ok: true,
            authenticated: false,
            user: null,
            csrfToken: null,
          });
        }
        return sendJson(res, 200, {
          ok: true,
          authenticated: true,
          user: {
            id: verification.session.sub,
            expiresAt: new Date(verification.session.exp * 1000).toISOString(),
          },
          csrfToken: verification.session.csrf,
        });
      }

      // 3. Public Auth Login Route
      if (method === 'POST' && pathname === '/api/auth/login') {
        const originCheck = verifyOriginHeader(req);
        if (!originCheck.ok) {
          await logSecurityEventSafe(store, {
            type: 'origin_rejected',
            severity: 'high',
            ip,
            path: pathname,
            method,
            rule: originCheck.reason,
            message: 'Giriş isteğinde kaynak (Origin/Referer) doğrulaması reddedildi.',
          });
          return sendJson(res, 403, {
            ok: false,
            error: 'Kaynak doğrulaması başarısız.',
            code: originCheck.reason.toUpperCase(),
          });
        }

        const contentType = String(req.headers?.['content-type'] || '').toLowerCase();
        if (!contentType.includes('application/json')) {
          return sendJson(res, 415, {
            ok: false,
            error: 'Content-Type application/json olmalıdır.',
            code: 'UNSUPPORTED_MEDIA_TYPE',
          });
        }

        const lockCheck = checkLoginRateLimit(req);
        if (!lockCheck.allowed) {
          res.setHeader('Retry-After', String(lockCheck.retryAfterSec));
          await logSecurityEventSafe(store, {
            type: 'login_locked',
            severity: 'high',
            ip,
            path: pathname,
            method,
            rule: 'brute_force_lockout',
            message: `Kilitli IP adresinden giriş denemesi (${lockCheck.attempts} başarısız deneme).`,
          });
          return sendJson(res, 423, {
            ok: false,
            error: 'Çok fazla başarısız giriş denemesi. Erişim geçici olarak kilitlendi.',
            code: 'ACCOUNT_LOCKED',
            retryAfterSec: lockCheck.retryAfterSec,
            lockedUntil: lockCheck.lockedUntil,
          });
        }

        if (lockCheck.delayMs > 0) {
          await sleep(lockCheck.delayMs);
        }

        const body = await readJsonBody(req);
        const bodyWaf = inspectRequestWaf(req, body, { skipRateLimit: true });
        if (!bodyWaf.allowed) {
          await logSecurityEventSafe(store, {
            type: 'waf_blocked',
            severity: 'high',
            ip,
            path: pathname,
            method,
            rule: bodyWaf.rule,
            message: bodyWaf.message,
          });
          return sendJson(res, bodyWaf.status, {
            ok: false,
            error: bodyWaf.message,
            code: bodyWaf.rule.toUpperCase(),
          });
        }

        const valid = validateCredentials(body?.username, body?.password);
        if (!valid) {
          const failState = recordLoginFailure(req);
          await logSecurityEventSafe(store, {
            type: 'login_failed',
            severity: failState.locked ? 'high' : 'warn',
            ip,
            path: pathname,
            method,
            rule: failState.locked ? 'brute_force_lockout' : 'invalid_credentials',
            message: `Başarısız giriş denemesi (${failState.attempts}/5).`,
          });
          return sendJson(res, 401, {
            ok: false,
            error: 'Kullanıcı adı veya parola hatalı.',
            code: 'INVALID_CREDENTIALS',
            locked: failState.locked,
            lockedUntil: failState.lockedUntil,
          });
        }

        clearLoginFailures(req);
        const { token, payload } = createSessionToken(body.username, req);
        res.setHeader('Set-Cookie', buildSessionCookie(token, req));
        await logSecurityEventSafe(store, {
          type: 'login_success',
          severity: 'info',
          ip,
          path: pathname,
          method,
          message: 'Yönetici oturumu başarıyla başlatıldı.',
        });

        return sendJson(res, 200, {
          ok: true,
          authenticated: true,
          user: {
            id: payload.sub,
            expiresAt: new Date(payload.exp * 1000).toISOString(),
          },
          csrfToken: payload.csrf,
        });
      }

      // 4. Public Auth Logout Route
      if (method === 'POST' && pathname === '/api/auth/logout') {
        const originCheck = verifyOriginHeader(req);
        if (!originCheck.ok) {
          return sendJson(res, 403, {
            ok: false,
            error: 'Kaynak doğrulaması başarısız.',
            code: originCheck.reason.toUpperCase(),
          });
        }
        res.setHeader('Set-Cookie', clearSessionCookie(req));
        return sendJson(res, 200, { ok: true, authenticated: false });
      }

      // 5. Public Platform Webhooks (WAF-protected)
      if (pathname.startsWith('/api/webhooks/')) {
        let body = null;
        if (MUTATING_METHODS.has(method)) {
          body = await readJsonBody(req);
          const bodyWaf = inspectRequestWaf(req, body, { skipRateLimit: true });
          if (!bodyWaf.allowed) {
            await logSecurityEventSafe(store, {
              type: 'waf_blocked',
              severity: 'high',
              ip,
              path: pathname,
              method,
              rule: bodyWaf.rule,
              message: bodyWaf.message,
            });
            return sendJson(res, bodyWaf.status, {
              ok: false,
              error: bodyWaf.message,
              code: bodyWaf.rule.toUpperCase(),
            });
          }
        }

        if (method === 'POST' && pathname === '/api/webhooks/yemeksepeti/catalog-callback') {
          const evt = await store.recordWebhookEvent('yemeksepeti', 'catalog_callback', body);
          return sendJson(res, 200, { ok: true, eventId: evt.id });
        }

        const ysMenuImportMatch = pathname.match(/^\/api\/webhooks\/yemeksepeti\/menuimport\/([^/]+)$/);
        if (ysMenuImportMatch && method === 'GET') {
          const remoteId = decodeURIComponent(ysMenuImportMatch[1]);
          const evt = await store.recordWebhookEvent('yemeksepeti', 'menu_import_trigger', {
            remoteId,
            vendorCode: url.searchParams.get('vendorCode'),
            menuImportId: url.searchParams.get('menuImportId'),
            status: 'accepted',
          });
          return sendJson(res, 202, { ok: true, status: 'accepted', eventId: evt.id });
        }

        const ysOrderMatch = pathname.match(/^\/api\/webhooks\/yemeksepeti\/order\/([^/]+)$/);
        if (ysOrderMatch && method === 'POST') {
          const remoteId = decodeURIComponent(ysOrderMatch[1]);
          const evt = await store.recordWebhookEvent('yemeksepeti', 'order_received', {
            remoteId,
            ...body,
          });
          return sendJson(res, 202, { ok: true, eventId: evt.id });
        }

        if (method === 'POST' && pathname === '/api/webhooks/trendyol/order') {
          const evt = await store.recordWebhookEvent('trendyol_go', 'order_received', body);
          return sendJson(res, 200, { ok: true, eventId: evt.id });
        }

        if (method === 'POST' && pathname === '/api/webhooks/migros/order') {
          const evt = await store.recordWebhookEvent('migros_yemek', 'order_received', body);
          return sendJson(res, 200, { ok: true, eventId: evt.id });
        }

        return sendJson(res, 404, { ok: false, error: 'Webhook uç noktası bulunamadı.' });
      }

      // 6. Authentication Gate for all protected routes
      const auth = verifySessionToken(req);
      if (!auth.valid) {
        return sendJson(res, 401, {
          ok: false,
          error: 'Bu işlem için yönetici oturumu gereklidir.',
          code: 'UNAUTHORIZED',
          reason: auth.reason,
        });
      }

      // 7. CSRF + Origin Gate + Body WAF for mutating authenticated endpoints
      let parsedBody = null;
      if (MUTATING_METHODS.has(method)) {
        const csrfCheck = verifyCsrfAndOrigin(req, auth.session);
        if (!csrfCheck.ok) {
          await logSecurityEventSafe(store, {
            type: 'csrf_rejected',
            severity: 'high',
            ip,
            path: pathname,
            method,
            rule: csrfCheck.reason,
            message: `CSRF/Origin doğrulaması reddedildi: ${csrfCheck.reason}`,
          });
          return sendJson(res, 403, {
            ok: false,
            error: 'Güvenlik doğrulaması (CSRF / Origin) başarısız.',
            code: csrfCheck.reason.toUpperCase(),
          });
        }

        parsedBody = await readJsonBody(req);
        const bodyWaf = inspectRequestWaf(req, parsedBody, { skipRateLimit: true });
        if (!bodyWaf.allowed) {
          await logSecurityEventSafe(store, {
            type: 'waf_blocked',
            severity: 'high',
            ip,
            path: pathname,
            method,
            rule: bodyWaf.rule,
            message: bodyWaf.message,
          });
          return sendJson(res, bodyWaf.status, {
            ok: false,
            error: bodyWaf.message,
            code: bodyWaf.rule.toUpperCase(),
          });
        }
      }

      // 8. Bootstrap
      if (method === 'GET' && pathname === '/api/bootstrap') {
        const base = await store.getBootstrapData();
        const preview = previewSync(base.products, base.platforms);
        const diff = formatDiffSummaryForUi(preview, base.products);
        const exportPayloads = buildExportPayloadsMap(base.products, base.platforms);
        return sendJson(res, 200, {
          ...base,
          capabilities: listPlatformCapabilities(),
          availableImages: scanAvailableImages(imagesDir),
          diff,
          preview,
          exportPayloads,
          security: getSecurityConfigSummary(),
          storage: store.getStorageInfo(),
        });
      }

      // 9. Security Status
      if (method === 'GET' && pathname === '/api/security/status') {
        return sendJson(res, 200, {
          ok: true,
          config: getSecurityConfigSummary(),
          storage: store.getStorageInfo(),
          recentEvents: await store.listSecurityEvents(50),
        });
      }

      // 10. Products CRUD + Bulk
      if (method === 'GET' && pathname === '/api/products') {
        return sendJson(res, 200, {
          categories: await store.listCategories(),
          products: await store.listProducts(),
        });
      }

      if (method === 'POST' && pathname === '/api/products') {
        const product = await store.createProduct(parsedBody);
        await store.createRevision(`Yeni ürün eklendi: ${product.name}`, null, 'product_create');
        return sendJson(res, 201, { ok: true, product });
      }

      if (
        method === 'POST' &&
        (pathname === '/api/products/bulk' || pathname === '/api/products/bulk-revise')
      ) {
        const result = await store.bulkRevise(parsedBody);
        return sendJson(res, 200, {
          ok: true,
          ...result,
          products: await store.listProducts(),
        });
      }

      const prodMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
      if (prodMatch) {
        const id = decodeURIComponent(prodMatch[1]);
        if (method === 'GET') {
          const product = await store.getProduct(id);
          if (!product) {
            return sendJson(res, 404, { ok: false, error: 'Ürün bulunamadı.' });
          }
          return sendJson(res, 200, { ok: true, product });
        }
        if (method === 'PATCH' || method === 'PUT') {
          const product = await store.updateProduct(id, parsedBody);
          return sendJson(res, 200, { ok: true, product });
        }
        if (method === 'DELETE') {
          const deleted = await store.deleteProduct(id);
          await store.createRevision(`Ürün silindi: ${deleted.name}`, null, 'product_delete');
          return sendJson(res, 200, { ok: true, ...deleted });
        }
      }

      // 11. Categories
      if (method === 'GET' && pathname === '/api/categories') {
        return sendJson(res, 200, { categories: await store.listCategories() });
      }
      if (method === 'POST' && pathname === '/api/categories') {
        const category = await store.createCategory(parsedBody);
        return sendJson(res, 201, { ok: true, category });
      }
      const catMatch = pathname.match(/^\/api\/categories\/([^/]+)$/);
      if (catMatch && (method === 'PATCH' || method === 'PUT')) {
        const category = await store.updateCategory(decodeURIComponent(catMatch[1]), parsedBody);
        return sendJson(res, 200, { ok: true, category });
      }

      // 12. Platforms
      if (method === 'GET' && pathname === '/api/platforms') {
        return sendJson(res, 200, {
          platforms: await store.listPlatforms(false),
          capabilities: listPlatformCapabilities(),
        });
      }

      const platMatch = pathname.match(/^\/api\/platforms\/([^/]+)$/);
      if (platMatch && (method === 'PATCH' || method === 'PUT')) {
        const platform = decodeURIComponent(platMatch[1]);
        const currentList = await store.listPlatforms(true);
        const currentCfg = currentList.find((c) => c.platform === platform);
        const effectiveMode = parsedBody?.mode ?? currentCfg?.mode ?? 'sandbox';

        if (effectiveMode === 'live') {
          const nextBaseUrl = parsedBody?.config?.baseUrl ?? currentCfg?.config?.baseUrl;
          const nextCallbackUrl =
            parsedBody?.config?.callbackUrl ?? currentCfg?.config?.callbackUrl;
          for (const [label, candidate] of [
            ['baseUrl', nextBaseUrl],
            ['callbackUrl', nextCallbackUrl],
          ]) {
            if (candidate) {
              const ssrf = validateExternalUrlSsrf(candidate);
              if (!ssrf.ok) {
                await logSecurityEventSafe(store, {
                  type: 'waf_blocked',
                  severity: 'high',
                  ip,
                  path: pathname,
                  method,
                  rule: 'ssrf_blocked',
                  message: `Canlı modda geçersiz ${label} engellendi (${ssrf.reason}).`,
                });
                return sendJson(res, 403, {
                  ok: false,
                  error: `Güvenlik politikası: Canlı modda iç/özel ağ URL adresi kullanılamaz (${label}: ${ssrf.reason}).`,
                  code: 'SSRF_BLOCKED',
                });
              }
            }
          }
        }

        const updated = await store.updatePlatform(platform, parsedBody);
        return sendJson(res, 200, { ok: true, platform: updated });
      }

      const platTestMatch = pathname.match(/^\/api\/platforms\/([^/]+)\/test$/);
      if (platTestMatch && method === 'POST') {
        const platform = decodeURIComponent(platTestMatch[1]);
        const configs = await store.listPlatforms(true);
        const cfg = configs.find((c) => c.platform === platform);
        if (!cfg) {
          return sendJson(res, 404, { ok: false, error: 'Platform bulunamadı.' });
        }
        const adapter = getAdapter(platform);
        const result = await adapter.testConnection(cfg);
        let mappedCount = 0;
        if (result.ok && parsedBody?.mapBaseline === true) {
          mappedCount = await applyBaselineForPlatform(store, platform);
        }
        return sendJson(res, 200, {
          ...result,
          mappedCount,
        });
      }

      const platBaselineMatch = pathname.match(/^\/api\/platforms\/([^/]+)\/baseline$/);
      if (platBaselineMatch && method === 'POST') {
        const platform = decodeURIComponent(platBaselineMatch[1]);
        const configs = await store.listPlatforms(false);
        if (!configs.some((c) => c.platform === platform)) {
          return sendJson(res, 404, { ok: false, error: 'Platform bulunamadı.' });
        }
        const mappedCount = await applyBaselineForPlatform(store, platform);
        await store.createRevision(
          `${platform} mevcut menü eşleştirmesi (baseline) alındı`,
          null,
          'baseline_map'
        );
        return sendJson(res, 200, {
          ok: true,
          platform,
          mappedCount,
          message: `${mappedCount} ürün ${platform} için başlangıç (mevcut canlı menü) olarak eşleştirildi. Artık fiyat/durum değişiklikleri API adayı olarak işaretlenir.`,
        });
      }

      // 13. Sync Preview & Publish & Export
      if (method === 'POST' && pathname === '/api/sync/preview') {
        const products = await store.listProducts();
        const platforms = await store.listPlatforms(false);
        const selected = Array.isArray(parsedBody?.platforms) ? parsedBody.platforms : null;
        const preview = previewSync(products, platforms, selected);
        const diff = formatDiffSummaryForUi(preview, products);
        const exportPayloads = buildExportPayloadsMap(products, platforms);
        return sendJson(res, 200, { ok: true, preview, diff, exportPayloads });
      }

      if (method === 'POST' && pathname === '/api/sync/publish') {
        const allProducts = await store.listProducts();
        const filterIds =
          Array.isArray(parsedBody?.productIds) && parsedBody.productIds.length > 0
            ? new Set(parsedBody.productIds.map((id) => Number(id)))
            : null;
        const products = filterIds
          ? allProducts.filter((p) => filterIds.has(Number(p.id)))
          : allProducts;
        const platformsWithSecrets = await store.listPlatforms(true);
        const selected =
          Array.isArray(parsedBody?.platforms) && parsedBody.platforms.length > 0
            ? parsedBody.platforms
            : platformsWithSecrets.map((p) => p.platform);

        const previewBefore = previewSync(products, platformsWithSecrets, selected);
        const execResult = await executePublish(
          products,
          platformsWithSecrets,
          selected,
          parsedBody || {}
        );

        const createdJobs = [];
        const productById = new Map(products.map((p) => [p.id, p]));
        const nowTs = new Date().toISOString();

        for (const [platformKey, platRes] of Object.entries(execResult.results || {})) {
          const plan = previewBefore.platforms?.[platformKey];
          const planItemByProd = new Map((plan?.items || []).map((i) => [i.productId, i]));
          const syncedSet = new Set(platRes.syncedProductIds || []);
          const panelSet = new Set(platRes.panelPendingProductIds || []);
          const failedMap = new Map(
            (platRes.failedItems || []).map((f) => [f.productId, f.error || 'Hata'])
          );

          const jobItems = [];

          for (const pid of syncedSet) {
            const prod = productById.get(pid);
            const planItem = planItemByProd.get(pid);
            const mapping = prod?.mappings?.[platformKey];
            if (!prod || !mapping) continue;

            const effectivePrice = Number(planItem?.effectivePrice ?? mapping.effectivePrice);
            const effectiveActive = Boolean(
              planItem?.isActive ?? (prod.isActive && mapping.enabled)
            );
            const syncHash =
              planItem?.syncHash ||
              computeItemSyncHash({
                name: prod.name,
                description: prod.description,
                effectivePrice,
                isActive: effectiveActive,
                imageFile: prod.imageFile,
                portionLabel: prod.portionLabel,
                modifierGroups: prod.modifierGroups,
              });
            const structuralHash =
              planItem?.structuralHash || prod.structuralHash || computeStructuralHash(prod);
            const prevMeta =
              mapping.metadata && typeof mapping.metadata === 'object' ? mapping.metadata : {};

            await store.updateMappingSyncResult(mapping.id, {
              remoteItemId: mapping.remoteItemId || prod.sku,
              syncStatus: 'synced',
              lastSyncedHash: syncHash,
              lastSyncedStructuralHash: structuralHash,
              lastSyncedPrice: effectivePrice,
              lastSyncedAt: nowTs,
              lastError: null,
              metadata: {
                ...prevMeta,
                lastSyncedActive: effectiveActive,
                lastRemoteJobId: platRes.remoteJobId || null,
                lastMode: platRes.mode,
              },
            });

            jobItems.push({
              productId: prod.id,
              mappingId: mapping.id,
              productName: prod.name,
              action: planItem?.changeKind || 'sync',
              effectivePrice,
              status: 'success',
              remoteItemId: mapping.remoteItemId || prod.sku,
              syncHash,
            });
          }

          for (const pid of panelSet) {
            const prod = productById.get(pid);
            const planItem = planItemByProd.get(pid);
            const mapping = prod?.mappings?.[platformKey];
            if (!prod || !mapping) continue;

            await store.updateMappingSyncResult(mapping.id, {
              syncStatus: 'pending_panel',
              lastError: null,
            });

            jobItems.push({
              productId: prod.id,
              mappingId: mapping.id,
              productName: prod.name,
              action: 'panel_required',
              effectivePrice: Number(planItem?.effectivePrice ?? mapping.effectivePrice),
              status: 'panel_pending',
              remoteItemId: mapping.remoteItemId || null,
              details: { reason: planItem?.reason || 'Panel onayı veya export gerekir' },
            });
          }

          for (const [pid, errMsg] of failedMap.entries()) {
            const prod = productById.get(pid);
            const mapping = prod?.mappings?.[platformKey];
            if (!prod || !mapping) continue;

            await store.updateMappingSyncResult(mapping.id, {
              syncStatus: 'error',
              lastError: errMsg,
            });

            jobItems.push({
              productId: prod.id,
              mappingId: mapping.id,
              productName: prod.name,
              action: 'error',
              effectivePrice: Number(mapping.effectivePrice),
              status: 'failed',
              errorMessage: errMsg,
            });
          }

          let jobStatus = 'completed';
          if (failedMap.size > 0 && syncedSet.size === 0 && panelSet.size === 0) {
            jobStatus = 'failed';
          } else if (failedMap.size > 0 || panelSet.size > 0) {
            jobStatus = 'partial';
          }

          const created = await store.createSyncJob({
            platform: platformKey,
            jobType: 'menu_publish',
            mode: platRes.mode || 'sandbox',
            status: jobStatus,
            totalItems: jobItems.length,
            successCount: syncedSet.size,
            errorCount: failedMap.size,
            requestPayload: plan?.generatedPayloadPreview || null,
            responsePayload: {
              remoteJobId: platRes.remoteJobId || null,
              logs: platRes.logs || [],
              panelPendingCount: panelSet.size,
              panelInstructions: platRes.panelInstructions || [],
            },
            errorMessage:
              failedMap.size > 0 ? `${failedMap.size} ürün yayında hata aldı.` : null,
            items: jobItems,
          });
          createdJobs.push(created);
        }

        const { totalSynced, totalPanelPending, totalFailed } = execResult.summary;
        const message = `Yayın tamamlandı: ${totalSynced} API güncellemesi, ${totalPanelPending} panel/export bekleyen, ${totalFailed} hata.`;
        return sendJson(res, 200, {
          ok: execResult.ok,
          message,
          summary: execResult.summary,
          results: execResult.results,
          jobs: createdJobs,
        });
      }

      const exportMatch = pathname.match(/^\/api\/sync\/export\/([^/]+)$/);
      if (exportMatch && method === 'GET') {
        const platform = decodeURIComponent(exportMatch[1]);
        const format = String(url.searchParams.get('format') || 'json').toLowerCase();
        const products = await store.listProducts();
        const configs = await store.listPlatforms(false);
        const cfg = configs.find((c) => c.platform === platform);
        if (!cfg) {
          return sendJson(res, 404, { ok: false, error: 'Platform bulunamadı.' });
        }
        const adapter = getAdapter(platform);
        const exported = adapter.exportPortalPayload(products, cfg, format);
        const isCsv = format === 'csv';
        const body =
          isCsv && !String(exported.content).startsWith('\uFEFF')
            ? `\uFEFF${exported.content}`
            : exported.content;

        res.statusCode = 200;
        res.setHeader(
          'Content-Type',
          exported.contentType ||
            exported.mimeType ||
            (isCsv ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8')
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${exported.filename || `kasikpayi-${platform}.${isCsv ? 'csv' : 'json'}`}"`
        );
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        return res.end(body);
      }

      // 14. History & Revisions
      if (method === 'GET' && pathname === '/api/history') {
        const revisions = await store.listRevisions(50);
        return sendJson(res, 200, {
          jobs: await store.listSyncJobs(50),
          revisions: revisions.map(({ snapshot: _s, ...meta }) => meta),
          webhookEvents: await store.listWebhookEvents(50),
        });
      }

      const revRestoreMatch = pathname.match(/^\/api\/revisions\/([^/]+)\/restore$/);
      if (revRestoreMatch && method === 'POST') {
        const id = decodeURIComponent(revRestoreMatch[1]);
        const restored = await store.restoreRevision(id);
        return sendJson(res, 200, { ok: true, ...restored });
      }

      return sendJson(res, 404, { ok: false, error: 'API uç noktası bulunamadı.' });
    } catch (err) {
      return sendError(res, err);
    }
  };
}

let defaultHandler = null;

export default async function handler(req, res) {
  if (!defaultHandler) {
    defaultHandler = createApiHandler();
  }
  return defaultHandler(req, res);
}
