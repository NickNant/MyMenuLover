import express from 'express';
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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const SLIPS_DIR = path.resolve(__dirname, 'uploads', 'slips');
const MENU_DIR = path.resolve(__dirname, 'uploads', 'menu');
const INDEX_FILE = path.join(SLIPS_DIR, 'index.json');
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB

fs.mkdirSync(SLIPS_DIR, { recursive: true });
fs.mkdirSync(MENU_DIR, { recursive: true });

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
