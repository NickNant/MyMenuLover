import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

interface SlipMetadata {
  fileName: string;
  orderId: string;
  table: string;
  amount: number;
  url: string;
  uploadedAt: string;
  sizeBytes: number;
}

interface StoredAdminPass {
  salt: string;
  hash: string;
  createdAt: string;
}

interface AdminSnapshot {
  menuItems: unknown[];
  tables: unknown[];
  kitchenOrders: unknown[];
  payments: unknown[];
  categorySales: unknown[];
  dailyRevenue: number;
  orderCount: number;
  topDishCount: number;
  slips: SlipMetadata[];
  dailyReports: unknown[];
  expenses: unknown[];
  supplyOrders: unknown[];
  businessDate: string | null;
  syncedAt: string | null;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const SLIPS_DIR = path.resolve(__dirname, 'uploads', 'slips');
const MENU_DIR = path.resolve(__dirname, 'uploads', 'menu');
const SERVER_DATA_DIR = path.resolve(__dirname, 'server_data');
const INDEX_FILE = path.join(SLIPS_DIR, 'index.json');
const MOBILE_ADMIN_PASS_FILE = path.join(SERVER_DATA_DIR, 'mobile-admin-pass.json');
const ADMIN_SNAPSHOT_FILE = path.join(SERVER_DATA_DIR, 'admin-snapshot.json');
const PAYMENT_QR_CONFIG_FILE = path.join(SERVER_DATA_DIR, 'payment-qr.json');
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB
const MOBILE_ADMIN_TOKEN_TTL_SEC = 8 * 60 * 60; // 8 hours
const LOGIN_RATE_WINDOW_MS = 60 * 1000;
const LOGIN_RATE_MAX_FAILS = 8;
const ADMIN_EMAIL = 'sutthinant@gmail.com';

const SESSION_SECRET: Buffer =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
    ? Buffer.from(process.env.SESSION_SECRET, 'utf-8')
    : crypto.randomBytes(32);

function readFirebaseProjectId(): string {
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8'));
    return typeof parsed?.projectId === 'string' ? parsed.projectId : '';
  } catch {
    return '';
  }
}

const FIREBASE_PROJECT_ID = readFirebaseProjectId();

fs.mkdirSync(SLIPS_DIR, { recursive: true });
fs.mkdirSync(MENU_DIR, { recursive: true });
fs.mkdirSync(SERVER_DATA_DIR, { recursive: true });

function getEnvMobileAdminPassword(): string {
  const val = process.env.MOBILE_ADMIN_PASSWORD;
  return typeof val === 'string' ? val.trim() : '';
}

function readStoredAdminPass(): StoredAdminPass | null {
  try {
    if (!fs.existsSync(MOBILE_ADMIN_PASS_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(MOBILE_ADMIN_PASS_FILE, 'utf-8'));
    if (
      parsed &&
      typeof parsed.salt === 'string' &&
      typeof parsed.hash === 'string' &&
      /^[a-f0-9]+$/i.test(parsed.salt) &&
      /^[a-f0-9]+$/i.test(parsed.hash)
    ) {
      return parsed as StoredAdminPass;
    }
    return null;
  } catch {
    return null;
  }
}

function isMobileAdminConfigured(): boolean {
  return getEnvMobileAdminPassword().length > 0 || readStoredAdminPass() !== null;
}

function verifyMobileAdminPassword(candidate: string): boolean {
  const envPass = getEnvMobileAdminPassword();
  if (envPass.length > 0) {
    const a = crypto.createHash('sha256').update(candidate, 'utf-8').digest();
    const b = crypto.createHash('sha256').update(envPass, 'utf-8').digest();
    return crypto.timingSafeEqual(a, b);
  }
  const stored = readStoredAdminPass();
  if (!stored) return false;
  const saltBuf = Buffer.from(stored.salt, 'hex');
  const expectedBuf = Buffer.from(stored.hash, 'hex');
  if (expectedBuf.length !== 64) return false;
  const derivedBuf = crypto.scryptSync(candidate, saltBuf, 64);
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

function signMobileAdminToken(): { token: string; expiresAt: number } {
  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = nowSec + MOBILE_ADMIN_TOKEN_TTL_SEC;
  const payload = Buffer.from(
    JSON.stringify({ role: 'mobile_admin', iat: nowSec, exp: expiresAt }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyMobileAdminToken(token: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    const nowSec = Math.floor(Date.now() / 1000);
    return (
      parsed &&
      parsed.role === 'mobile_admin' &&
      typeof parsed.exp === 'number' &&
      parsed.exp > nowSec
    );
  } catch {
    return false;
  }
}

let cachedGoogleCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedCertsExpiresAt && Object.keys(cachedGoogleCerts).length > 0) {
    return cachedGoogleCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to fetch Google signing certs');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  cachedGoogleCerts = certs;
  cachedCertsExpiresAt = Date.now() + ttlSec * 1000;
  return certs;
}

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 && token.length < 4096 ? token : null;
}

async function verifyAdminFirebaseIdToken(token: string): Promise<boolean> {
  if (!FIREBASE_PROJECT_ID) return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return false;
    const certs = await getGooglePublicCerts();
    const certPem = certs[header.kid];
    if (!certPem) return false;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const sigBuf = Buffer.from(parts[2], 'base64url');
    if (!verifier.verify(certPem, sigBuf)) return false;

    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return false;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return false;
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) return false;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return false;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return false;
    return payload.email_verified === true && payload.email === ADMIN_EMAIL;
  } catch {
    return false;
  }
}

const loginFailures = new Map<string, number[]>();

function isLoginRateLimited(ip: string): boolean {
  const now = Date.now();
  const list = (loginFailures.get(ip) ?? []).filter((ts) => now - ts < LOGIN_RATE_WINDOW_MS);
  loginFailures.set(ip, list);
  return list.length >= LOGIN_RATE_MAX_FAILS;
}

function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const list = (loginFailures.get(ip) ?? []).filter((ts) => now - ts < LOGIN_RATE_WINDOW_MS);
  list.push(now);
  loginFailures.set(ip, list);
}

function clearLoginFailures(ip: string): void {
  loginFailures.delete(ip);
}

function readAdminSnapshot(): AdminSnapshot {
  const empty: AdminSnapshot = {
    menuItems: [],
    tables: [],
    kitchenOrders: [],
    payments: [],
    categorySales: [],
    dailyRevenue: 0,
    orderCount: 0,
    topDishCount: 0,
    slips: [],
    dailyReports: [],
    expenses: [],
    supplyOrders: [],
    businessDate: null,
    syncedAt: null,
  };
  try {
    if (!fs.existsSync(ADMIN_SNAPSHOT_FILE)) return empty;
    const parsed = JSON.parse(fs.readFileSync(ADMIN_SNAPSHOT_FILE, 'utf-8'));
    if (!parsed || typeof parsed !== 'object') return empty;
    return {
      menuItems: Array.isArray(parsed.menuItems) ? parsed.menuItems : [],
      tables: Array.isArray(parsed.tables) ? parsed.tables : [],
      kitchenOrders: Array.isArray(parsed.kitchenOrders) ? parsed.kitchenOrders : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      categorySales: Array.isArray(parsed.categorySales) ? parsed.categorySales : [],
      dailyRevenue: typeof parsed.dailyRevenue === 'number' ? parsed.dailyRevenue : 0,
      orderCount: typeof parsed.orderCount === 'number' ? parsed.orderCount : 0,
      topDishCount: typeof parsed.topDishCount === 'number' ? parsed.topDishCount : 0,
      slips: Array.isArray(parsed.slips) ? parsed.slips : [],
      dailyReports: Array.isArray(parsed.dailyReports) ? parsed.dailyReports : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      supplyOrders: Array.isArray(parsed.supplyOrders) ? parsed.supplyOrders : [],
      businessDate: typeof parsed.businessDate === 'string' ? parsed.businessDate : null,
      syncedAt: typeof parsed.syncedAt === 'string' ? parsed.syncedAt : null,
    };
  } catch {
    return empty;
  }
}

function writeAdminSnapshot(snapshot: AdminSnapshot): void {
  fs.writeFileSync(ADMIN_SNAPSHOT_FILE, JSON.stringify(snapshot), 'utf-8');
}

interface StoredPaymentQrConfig {
  promptPayId: string;
  accountName: string;
  updatedAt: string;
}

function normalizeServerPromptPayId(raw: string): { type: 'mobile' | 'national_id' | 'ewallet'; digits: string } | null {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('0')) {
    return { type: 'mobile', digits };
  }
  if (digits.length === 11 && digits.startsWith('66')) {
    return { type: 'mobile', digits: `0${digits.slice(2)}` };
  }
  if (digits.length === 13) {
    return { type: 'national_id', digits };
  }
  if (digits.length === 15) {
    return { type: 'ewallet', digits };
  }
  return null;
}

function serverCrc16CcittFalse(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function serverTlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function buildServerPromptPayPayload(rawId: string, amount?: number): string | null {
  const parsed = normalizeServerPromptPayId(rawId);
  if (!parsed) return null;

  const targetSubTag =
    parsed.type === 'mobile'
      ? serverTlv('01', `0066${parsed.digits.slice(1)}`)
      : parsed.type === 'national_id'
        ? serverTlv('02', parsed.digits)
        : serverTlv('03', parsed.digits);

  const merchantInfo = serverTlv('00', 'A000000677010111') + targetSubTag;
  const hasAmount = typeof amount === 'number' && Number.isFinite(amount) && amount > 0;

  let payload =
    serverTlv('00', '01') +
    serverTlv('01', hasAmount ? '12' : '11') +
    serverTlv('29', merchantInfo) +
    serverTlv('58', 'TH') +
    serverTlv('53', '764');

  if (hasAmount) {
    payload += serverTlv('54', amount.toFixed(2));
  }
  payload += '6304';
  return payload + serverCrc16CcittFalse(payload);
}

function readPaymentQrConfig(): StoredPaymentQrConfig | null {
  try {
    if (!fs.existsSync(PAYMENT_QR_CONFIG_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(PAYMENT_QR_CONFIG_FILE, 'utf-8'));
    if (
      parsed &&
      typeof parsed.promptPayId === 'string' &&
      typeof parsed.accountName === 'string'
    ) {
      return {
        promptPayId: parsed.promptPayId,
        accountName: parsed.accountName.trim() || 'พอใจ คาเฟ่',
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writePaymentQrConfig(cfg: StoredPaymentQrConfig): void {
  const tmpFile = `${PAYMENT_QR_CONFIG_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(cfg), 'utf-8');
  fs.renameSync(tmpFile, PAYMENT_QR_CONFIG_FILE);
}

function sanitizeNumber(val: unknown, max = 100000000): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(max, num);
}

function sanitizeSnapshotPayload(raw: Record<string, unknown>): AdminSnapshot {
  const boundArr = (val: unknown, maxLen: number) =>
    Array.isArray(val) ? val.slice(0, maxLen) : [];
  const rawSlips = boundArr(raw.slips, 100).filter(
    (s): s is SlipMetadata =>
      Boolean(s) &&
      typeof s === 'object' &&
      typeof (s as SlipMetadata).fileName === 'string' &&
      typeof (s as SlipMetadata).url === 'string'
  );
  const rawBusinessDate = typeof raw.businessDate === 'string' ? raw.businessDate.trim() : '';
  return {
    menuItems: boundArr(raw.menuItems, 100),
    tables: boundArr(raw.tables, 60),
    kitchenOrders: boundArr(raw.kitchenOrders, 100),
    payments: boundArr(raw.payments, 100),
    categorySales: boundArr(raw.categorySales, 20),
    dailyRevenue: sanitizeNumber(raw.dailyRevenue),
    orderCount: sanitizeNumber(raw.orderCount, 10000000),
    topDishCount: sanitizeNumber(raw.topDishCount, 10000000),
    slips: rawSlips,
    dailyReports: boundArr(raw.dailyReports, 120),
    expenses: boundArr(raw.expenses, 300),
    supplyOrders: boundArr(raw.supplyOrders, 300),
    businessDate: /^\d{4}-\d{2}-\d{2}$/.test(rawBusinessDate) ? rawBusinessDate : null,
    syncedAt: new Date().toISOString(),
  };
}

function readManifest(): SlipMetadata[] {
  try {
    if (!fs.existsSync(INDEX_FILE)) return [];
    const raw = fs.readFileSync(INDEX_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SlipMetadata =>
        item &&
        typeof item.fileName === 'string' &&
        fs.existsSync(path.join(SLIPS_DIR, path.basename(item.fileName)))
    );
  } catch {
    return [];
  }
}

function writeManifest(list: SlipMetadata[]): void {
  fs.writeFileSync(INDEX_FILE, JSON.stringify(list, null, 2), 'utf-8');
}

function sanitizeSegment(input: string, fallback: string): string {
  const cleaned = input.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return cleaned || fallback;
}

function detectImageExtension(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

function getSafeSlipPath(rawName: string): string | null {
  return getSafeFileInDir(SLIPS_DIR, rawName);
}

function getSafeFileInDir(dir: string, rawName: string): string | null {
  const base = path.basename(rawName);
  if (!/^[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/i.test(base)) {
    return null;
  }
  const fullPath = path.resolve(dir, base);
  if (!fullPath.startsWith(dir + path.sep)) {
    return null;
  }
  return fullPath;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '14mb' }));

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', folder: 'uploads/slips' });
  });

  // Mobile admin password status (never leaks secrets)
  app.get('/api/mobile-admin/status', (_req, res) => {
    const snap = readAdminSnapshot();
    res.json({
      configured: isMobileAdminConfigured(),
      hasSnapshot: snap.syncedAt !== null,
      syncedAt: snap.syncedAt,
    });
  });

  // One-time first-run mobile admin password setup (only works when env var & stored hash are both absent)
  app.post('/api/mobile-admin/setup', (req, res) => {
    if (isMobileAdminConfigured()) {
      res.status(409).json({ error: 'ตั้งรหัสผ่านแอดมินมือถือไว้แล้ว กรุณาเข้าสู่ระบบด้วยรหัสผ่าน' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (password.length < 4 || password.length > 64) {
      res.status(400).json({ error: 'รหัสผ่านต้องมี 4-64 ตัวอักษร' });
      return;
    }
    try {
      const salt = crypto.randomBytes(16);
      const derived = crypto.scryptSync(password, salt, 64);
      const record: StoredAdminPass = {
        salt: salt.toString('hex'),
        hash: derived.toString('hex'),
        createdAt: new Date().toISOString(),
      };
      // Atomic exclusive write prevents overwriting if two requests race
      fs.writeFileSync(MOBILE_ADMIN_PASS_FILE, JSON.stringify(record), {
        encoding: 'utf-8',
        flag: 'wx',
      });
      const { token, expiresAt } = signMobileAdminToken();
      res.status(201).json({ ok: true, token, expiresAt });
    } catch (err) {
      if ((err as NodeJS.ErrnoException)?.code === 'EEXIST') {
        res.status(409).json({ error: 'ตั้งรหัสผ่านแอดมินมือถือไว้แล้ว' });
        return;
      }
      res.status(500).json({ error: 'ไม่สามารถบันทึกรหัสผ่านได้ กรุณาลองใหม่' });
    }
  });

  // Mobile admin password login (rate-limited, timing-safe check)
  app.post('/api/mobile-admin/login', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isLoginRateLimited(clientIp)) {
      res.status(429).json({ error: 'กรอกผิดหลายครั้ง กรุณารอสักครู่แล้วลองใหม่' });
      return;
    }
    if (!isMobileAdminConfigured()) {
      res.status(409).json({ error: 'ยังไม่ได้ตั้งค่ารหัสผ่านแอดมินมือถือ' });
      return;
    }
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    if (!password || !verifyMobileAdminPassword(password)) {
      recordLoginFailure(clientIp);
      res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' });
      return;
    }
    clearLoginFailures(clientIp);
    const { token, expiresAt } = signMobileAdminToken();
    res.json({ ok: true, token, expiresAt });
  });

  app.post('/api/mobile-admin/logout', (_req, res) => {
    res.json({ ok: true });
  });

  // Verified Google Admin pushes sanitized live Firestore snapshot (no promptPayId)
  app.post('/api/admin-sync/snapshot', async (req, res) => {
    const bearer = extractBearerToken(req.headers.authorization);
    if (!bearer) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const ok = await verifyAdminFirebaseIdToken(bearer);
    if (!ok) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    if (!body) {
      res.status(400).json({ error: 'Invalid snapshot payload' });
      return;
    }
    try {
      const sanitized = sanitizeSnapshotPayload(body);
      writeAdminSnapshot(sanitized);
      res.json({ ok: true, syncedAt: sanitized.syncedAt });
    } catch {
      res.status(500).json({ error: 'Failed to save snapshot' });
    }
  });

  // Verified Google Admin syncs PromptPay ID server-side so guest mobile QR can render dynamic payment QR safely
  app.post('/api/admin-sync/payment-config', async (req, res) => {
    const bearer = extractBearerToken(req.headers.authorization);
    if (!bearer) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const ok = await verifyAdminFirebaseIdToken(bearer);
    if (!ok) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : null;
    if (!body) {
      res.status(400).json({ error: 'Invalid payment config payload' });
      return;
    }
    const rawId = typeof body.promptPayId === 'string' ? body.promptPayId.trim() : '';
    const parsed = rawId ? normalizeServerPromptPayId(rawId) : null;
    if (rawId && !parsed) {
      res.status(400).json({ error: 'Invalid PromptPay ID format' });
      return;
    }
    const accountName =
      typeof body.accountName === 'string' && body.accountName.trim()
        ? body.accountName.trim().slice(0, 80)
        : 'พอใจ คาเฟ่';
    try {
      const cfg: StoredPaymentQrConfig = {
        promptPayId: parsed ? parsed.digits : '',
        accountName,
        updatedAt: new Date().toISOString(),
      };
      writePaymentQrConfig(cfg);
      res.json({ ok: true, configured: cfg.promptPayId.length > 0 });
    } catch {
      res.status(500).json({ error: 'Failed to save payment config' });
    }
  });

  // Public endpoint returning EMVCo Thai QR Payment payload for guest mobile customers
  const handlePaymentQrRequest = (rawInput: unknown, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const rawAmount = Number(rawInput ?? 0);
    if (!Number.isFinite(rawAmount) || rawAmount < 0 || rawAmount > 10000000) {
      res.status(400).json({ error: 'Invalid amount' });
      return;
    }
    const cfg = readPaymentQrConfig();
    if (!cfg || !cfg.promptPayId) {
      res.json({
        ok: true,
        configured: false,
        accountName: cfg?.accountName || 'พอใจ คาเฟ่',
        payload: null,
      });
      return;
    }
    const payload = buildServerPromptPayPayload(cfg.promptPayId, rawAmount > 0 ? rawAmount : undefined);
    res.json({
      ok: true,
      configured: Boolean(payload),
      accountName: cfg.accountName,
      payload,
    });
  };

  app.get('/api/payment-qr', (req, res) => {
    handlePaymentQrRequest(req.query.amount, res);
  });

  app.post('/api/payment-qr', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : {};
    handlePaymentQrRequest(body.amount, res);
  });

  // Mobile admin reads latest authoritative snapshot (accepts HMAC mobile-admin token OR verified Google Admin token)
  app.get('/api/mobile-admin/snapshot', async (req, res) => {
    const bearer = extractBearerToken(req.headers.authorization);
    if (!bearer) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }
    const authorized =
      verifyMobileAdminToken(bearer) || (await verifyAdminFirebaseIdToken(bearer));
    if (!authorized) {
      res.status(401).json({ error: 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่' });
      return;
    }
    const snap = readAdminSnapshot();
    const diskSlips = readManifest();
    const slipMap = new Map<string, SlipMetadata>();
    for (const s of diskSlips) slipMap.set(s.fileName, s);
    for (const s of snap.slips) {
      if (!slipMap.has(s.fileName)) slipMap.set(s.fileName, s);
    }
    res.json({
      ok: true,
      snapshot: {
        ...snap,
        slips: Array.from(slipMap.values()),
      },
    });
  });

  // Serve saved payment slip photos safely
  app.get('/uploads/slips/:fileName', (req, res) => {
    const safePath = getSafeSlipPath(req.params.fileName);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Slip file not found' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(safePath);
  });

  // List all saved payment slips
  app.get('/api/slips', (_req, res) => {
    const list = readManifest();
    res.json({ folder: 'uploads/slips', slips: list });
  });

  // Upload & persist a payment slip photo into uploads/slips/
  app.post('/api/slips', (req, res) => {
    try {
      const body = req.body ?? {};
      const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
      const orderId = sanitizeSegment(String(body.orderId ?? ''), 'ORD');
      const tableLabel = typeof body.table === 'string' ? body.table.trim().slice(0, 40) : 'โต๊ะ';
      const tableCode = sanitizeSegment(String(body.tableCode ?? ''), 'TBL');
      const amount = Number.isFinite(Number(body.amount)) ? Math.max(0, Number(body.amount)) : 0;

      const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WebP เท่านั้น' });
        return;
      }

      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'ขนาดไฟล์รูปภาพต้องไม่เกิน 8 MB' });
        return;
      }

      const detected = detectImageExtension(buffer);
      if (!detected) {
        res.status(400).json({ error: 'ไฟล์ที่อัปโหลดไม่ใช่รูปภาพที่ถูกต้อง' });
        return;
      }

      const timestamp = Date.now();
      const fileName = `slip-${orderId}-${tableCode}-${timestamp}.${detected.ext}`;
      const targetPath = path.join(SLIPS_DIR, fileName);
      fs.writeFileSync(targetPath, buffer);

      const url = `/uploads/slips/${fileName}`;
      const entry: SlipMetadata = {
        fileName,
        orderId,
        table: tableLabel,
        amount,
        url,
        uploadedAt: new Date(timestamp).toISOString(),
        sizeBytes: buffer.length,
      };

      const manifest = readManifest();
      manifest.unshift(entry);
      writeManifest(manifest);

      const protocol = req.protocol;
      const host = req.get('host') || '';
      const fullUrl = host ? `${protocol}://${host}${url}` : url;

      res.status(201).json({
        ok: true,
        folder: 'uploads/slips',
        slip: { ...entry, fullUrl },
      });
    } catch {
      res.status(500).json({ error: 'ไม่สามารถบันทึกรูปภาพสลิปได้ กรุณาลองใหม่อีกครั้ง' });
    }
  });

  // Delete a saved payment slip
  app.delete('/api/slips/:fileName', (req, res) => {
    const safePath = getSafeSlipPath(req.params.fileName);
    if (!safePath) {
      res.status(400).json({ error: 'Invalid file name' });
      return;
    }
    const baseName = path.basename(safePath);
    if (fs.existsSync(safePath)) {
      fs.unlinkSync(safePath);
    }
    const manifest = readManifest().filter((item) => item.fileName !== baseName);
    writeManifest(manifest);
    res.json({ ok: true, deleted: baseName });
  });

  // Serve uploaded menu photos safely
  app.get('/uploads/menu/:fileName', (req, res) => {
    const safePath = getSafeFileInDir(MENU_DIR, req.params.fileName);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Menu image not found' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(safePath);
  });

  // Upload & persist a menu item image into uploads/menu/
  app.post('/api/menu-images', (req, res) => {
    try {
      const body = req.body ?? {};
      const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
      const match = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
      if (!match) {
        res.status(400).json({ error: 'รองรับเฉพาะไฟล์รูปภาพ JPG, PNG หรือ WebP เท่านั้น' });
        return;
      }

      const buffer = Buffer.from(match[2], 'base64');
      if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: 'ขนาดไฟล์รูปภาพต้องไม่เกิน 8 MB' });
        return;
      }

      const detected = detectImageExtension(buffer);
      if (!detected) {
        res.status(400).json({ error: 'ไฟล์ที่อัปโหลดไม่ใช่รูปภาพที่ถูกต้อง' });
        return;
      }

      const fileName = `menu-${Date.now()}.${detected.ext}`;
      fs.writeFileSync(path.join(MENU_DIR, fileName), buffer);
      res.status(201).json({ ok: true, url: `/uploads/menu/${fileName}`, fileName });
    } catch {
      res.status(500).json({ error: 'ไม่สามารถบันทึกรูปเมนูได้ กรุณาลองใหม่อีกครั้ง' });
    }
  });

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api|\/uploads).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Porjai Cafe server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
