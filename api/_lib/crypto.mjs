import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const MASTER_KEY_TMP_PATH = '/tmp/.kp-master.key';
const SECRET_PREFIX = 'enc:v1:';

const EXPLICIT_SECRET_KEYS = new Set([
  'apiSecret',
  'password',
  'secretKey',
  'apiKey',
  'token',
  'accessToken',
  'refreshToken',
  'clientSecret',
  'webhookSecret',
  'privateKey',
  'encryptionKey',
  'secret',
]);

const NON_SECRET_KEYS = new Set([
  'supplierId',
  'storeId',
  'storeGroupId',
  'menuId',
  'chainCode',
  'posVendorId',
  'platformVendorId',
  'globalEntityId',
  'environment',
  'baseUrl',
  'username',
  'callbackUrl',
  'publicImageBaseUrl',
  'agentName',
  'executorUser',
  'aesAlgorithm',
  'ivMode',
]);

function isServerlessEnv() {
  return Boolean(
    process.env.VERCEL ||
      process.env.VERCEL_ENV ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT
  );
}

/**
 * Determines whether a credential config key holds sensitive secret material.
 */
export function isSecretField(key) {
  if (NON_SECRET_KEYS.has(key)) {
    return false;
  }
  if (EXPLICIT_SECRET_KEYS.has(key)) {
    return true;
  }
  return /secret|password|apikey|api_key|token|privatekey/i.test(key);
}

/**
 * Checks whether a string value is already encrypted with the local AES-GCM envelope.
 */
export function isEncryptedSecret(value) {
  return typeof value === 'string' && value.startsWith(SECRET_PREFIX);
}

function parseKeyBuffer(raw) {
  if (raw.length === 32) {
    return raw;
  }
  const text = raw.toString('utf8').trim();
  if (/^[0-9a-fA-F]{64}$/.test(text)) {
    return Buffer.from(text, 'hex');
  }
  const b64 = Buffer.from(text, 'base64');
  if (b64.length === 32) {
    return b64;
  }
  throw new Error('Geçersiz yerel anahtar dosyası biçimi (.kp-master.key).');
}

function readOrCreateKeyAtPath(keyPath) {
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

  return parseKeyBuffer(fs.readFileSync(keyPath));
}

/**
 * Loads or initializes the 256-bit master key.
 * Uses process.env.ADMIN_AUTH_SECRET if present, otherwise persists to dataDir or /tmp/.kp-master.key (0600).
 */
function loadOrCreateMasterKey(dataDir) {
  const envSecret = String(process.env.ADMIN_AUTH_SECRET || '').trim();
  if (envSecret) {
    return crypto
      .createHash('sha256')
      .update(`kp-master-key-v1:${envSecret}`, 'utf8')
      .digest();
  }

  const candidatePath = dataDir
    ? path.join(path.resolve(dataDir), '.kp-master.key')
    : isServerlessEnv()
      ? MASTER_KEY_TMP_PATH
      : path.join(path.resolve(process.cwd(), '.data'), '.kp-master.key');

  try {
    return readOrCreateKeyAtPath(candidatePath);
  } catch (err) {
    if (
      candidatePath !== MASTER_KEY_TMP_PATH &&
      (err?.code === 'EROFS' ||
        err?.code === 'EACCES' ||
        err?.code === 'EPERM' ||
        err?.code === 'ENOENT')
    ) {
      return readOrCreateKeyAtPath(MASTER_KEY_TMP_PATH);
    }
    throw err;
  }
}

/**
 * Encrypts a plaintext secret using AES-256-GCM.
 */
export function encryptSecret(plaintext, dataDir) {
  if (plaintext == null || plaintext === '') {
    return '';
  }
  const text = String(plaintext);
  if (isEncryptedSecret(text)) {
    return text;
  }

  const key = loadOrCreateMasterKey(dataDir);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${SECRET_PREFIX}${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

/**
 * Decrypts an AES-256-GCM encrypted secret stored by encryptSecret().
 */
export function decryptSecret(ciphertext, dataDir) {
  if (ciphertext == null || ciphertext === '') {
    return '';
  }
  const text = String(ciphertext);
  if (!isEncryptedSecret(text)) {
    throw new Error('Şifrelenmiş veri biçimi geçersiz.');
  }

  const parts = text.slice(SECRET_PREFIX.length).split(':');
  if (parts.length !== 3) {
    throw new Error('Şifrelenmiş veri parçaları eksik veya bozuk.');
  }

  const [ivB64, tagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(dataB64, 'base64');

  const key = loadOrCreateMasterKey(dataDir);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Masks sensitive keys in a platform credentials object for safe API responses.
 */
export function maskCredentials(credsObj = {}) {
  if (!credsObj || typeof credsObj !== 'object') {
    return {};
  }

  const masked = {};
  for (const [key, value] of Object.entries(credsObj)) {
    if (!isSecretField(key)) {
      masked[key] = value;
      continue;
    }

    if (
      value &&
      typeof value === 'object' &&
      'hasValue' in value &&
      'preview' in value
    ) {
      masked[key] = {
        hasValue: Boolean(value.hasValue),
        preview: String(value.preview ?? ''),
      };
      continue;
    }

    const strVal = value == null ? '' : String(value);
    if (!strVal) {
      masked[key] = { hasValue: false, preview: '' };
      continue;
    }

    const preview = strVal.length > 4 ? `••••${strVal.slice(-4)}` : '••••';
    masked[key] = { hasValue: true, preview };
  }

  return masked;
}

/**
 * Encrypts all secret fields inside a platform config object before persistence.
 */
export function encryptConfigSecrets(credsObj = {}, dataDir) {
  if (!credsObj || typeof credsObj !== 'object') {
    return {};
  }
  const out = {};
  for (const [key, value] of Object.entries(credsObj)) {
    if (isSecretField(key)) {
      const strVal = value == null ? '' : String(value);
      out[key] = strVal ? encryptSecret(strVal, dataDir) : '';
    } else {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Decrypts all secret fields inside a persisted platform config object.
 */
export function decryptConfigSecrets(credsObj = {}, dataDir) {
  if (!credsObj || typeof credsObj !== 'object') {
    return {};
  }
  const out = {};
  for (const [key, value] of Object.entries(credsObj)) {
    if (isSecretField(key) && isEncryptedSecret(value)) {
      out[key] = decryptSecret(value, dataDir);
    } else {
      out[key] = value;
    }
  }
  return out;
}

function getAesKeyLength(algorithm) {
  const normalized = String(algorithm || 'aes-256-cbc').toLowerCase();
  if (normalized === 'aes-256-cbc') {
    return { algorithm: 'aes-256-cbc', keyLength: 32 };
  }
  if (normalized === 'aes-128-cbc') {
    return { algorithm: 'aes-128-cbc', keyLength: 16 };
  }
  if (normalized === 'aes-192-cbc') {
    return { algorithm: 'aes-192-cbc', keyLength: 24 };
  }
  throw new Error(`Desteklenmeyen Migros AES algoritması: ${algorithm}`);
}

function deriveMigrosKey(secretKey, keyLength) {
  if (!secretKey || (typeof secretKey === 'string' && secretKey.length === 0)) {
    throw new Error('Migros Yemek şifreleme anahtarı tanımlı değil.');
  }

  if (Buffer.isBuffer(secretKey)) {
    if (secretKey.length === keyLength) {
      return secretKey;
    }
    return crypto.createHash('sha256').update(secretKey).digest().subarray(0, keyLength);
  }

  const keyStr = String(secretKey);
  const utf8Buf = Buffer.from(keyStr, 'utf8');
  if (utf8Buf.length === keyLength) {
    return utf8Buf;
  }
  return crypto.createHash('sha256').update(utf8Buf).digest().subarray(0, keyLength);
}

function resolveMigrosIv(ivMode, key) {
  const mode = String(ivMode || 'zero').toLowerCase();
  if (mode === 'zero') {
    return { mode: 'zero', iv: Buffer.alloc(16, 0) };
  }
  if (mode === 'key') {
    return { mode: 'key', iv: key.subarray(0, 16) };
  }
  if (mode === 'random') {
    return { mode: 'random', iv: crypto.randomBytes(16) };
  }
  throw new Error(`Desteklenmeyen Migros IV modu: ${ivMode}`);
}

/**
 * Encrypts a JSON payload for Migros Yemek Rijndael-AES API and wraps it as { value: base64Ciphertext }.
 */
export function encryptMigrosPayload(
  jsonObj,
  secretKey,
  options = { algorithm: 'aes-256-cbc', ivMode: 'zero' }
) {
  const { algorithm, keyLength } = getAesKeyLength(options?.algorithm);
  const key = deriveMigrosKey(secretKey, keyLength);
  const { mode, iv } = resolveMigrosIv(options?.ivMode, key);

  const plaintext = typeof jsonObj === 'string' ? jsonObj : JSON.stringify(jsonObj);
  const cipher = crypto.createCipheriv(algorithm, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);

  const outputBuf = mode === 'random' ? Buffer.concat([iv, encrypted]) : encrypted;
  return { value: outputBuf.toString('base64') };
}

/**
 * Unwraps { value: base64Ciphertext } or raw base64 string and decrypts Migros Yemek payload.
 */
export function decryptMigrosPayload(
  base64Str,
  secretKey,
  options = { algorithm: 'aes-256-cbc', ivMode: 'zero' }
) {
  let encoded = base64Str;
  if (encoded && typeof encoded === 'object' && 'value' in encoded) {
    encoded = encoded.value;
  } else if (typeof encoded === 'string' && encoded.trim().startsWith('{')) {
    try {
      const parsedWrapper = JSON.parse(encoded);
      if (parsedWrapper && typeof parsedWrapper === 'object' && 'value' in parsedWrapper) {
        encoded = parsedWrapper.value;
      }
    } catch {
      // Not a JSON wrapper, treat as raw base64 string
    }
  }

  if (typeof encoded !== 'string' || !encoded.trim()) {
    throw new Error('Çözülecek Migros Yemek şifreli verisi boş veya geçersiz.');
  }

  const { algorithm, keyLength } = getAesKeyLength(options?.algorithm);
  const key = deriveMigrosKey(secretKey, keyLength);
  const mode = String(options?.ivMode || 'zero').toLowerCase();
  const rawBuf = Buffer.from(encoded.trim(), 'base64');

  let iv;
  let ciphertextBuf;
  if (mode === 'random') {
    if (rawBuf.length < 16) {
      throw new Error('Migros Yemek şifreli verisi IV için çok kısa.');
    }
    iv = rawBuf.subarray(0, 16);
    ciphertextBuf = rawBuf.subarray(16);
  } else {
    iv = resolveMigrosIv(mode, key).iv;
    ciphertextBuf = rawBuf;
  }

  const decipher = crypto.createDecipheriv(algorithm, key, iv);
  const decrypted = Buffer.concat([decipher.update(ciphertextBuf), decipher.final()]).toString(
    'utf8'
  );

  try {
    return JSON.parse(decrypted);
  } catch {
    return decrypted;
  }
}
