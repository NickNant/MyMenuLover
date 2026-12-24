import QRCode from 'qrcode';

export type PromptPayIdType = 'mobile' | 'national_id' | 'ewallet';

export interface ParsedPromptPayId {
  type: PromptPayIdType;
  digits: string;
  label: string;
}

/**
 * Computes CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) required by EMVCo / BOT PromptPay QR.
 */
export function crc16CcittFalse(payload: string): string {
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

function tlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function parsePromptPayId(raw: string): ParsedPromptPayId | null {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return null;

  // Thai mobile: 0XXXXXXXXX (10 digits) or 66XXXXXXXXX (11 digits)
  if (digits.length === 10 && digits.startsWith('0')) {
    return { type: 'mobile', digits, label: 'เบอร์มือถือ' };
  }
  if (digits.length === 11 && digits.startsWith('66')) {
    return { type: 'mobile', digits: `0${digits.slice(2)}`, label: 'เบอร์มือถือ' };
  }
  // National ID / Tax ID: 13 digits
  if (digits.length === 13) {
    return { type: 'national_id', digits, label: 'เลขบัตร / นิติบุคคล' };
  }
  // e-Wallet ID: 15 digits
  if (digits.length === 15) {
    return { type: 'ewallet', digits, label: 'e-Wallet ID' };
  }
  return null;
}

export function formatPromptPayId(raw: string): string {
  const parsed = parsePromptPayId(raw);
  if (!parsed) return raw.trim();
  const d = parsed.digits;
  if (parsed.type === 'mobile') {
    return `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}`;
  }
  if (parsed.type === 'national_id') {
    return `${d.slice(0, 1)}-${d.slice(1, 5)}-${d.slice(5, 10)}-${d.slice(10, 12)}-${d.slice(12)}`;
  }
  return d.replace(/(\d{3})(\d{4})(\d{4})(\d{4})/, '$1-$2-$3-$4');
}

/**
 * Generates an official Bank of Thailand / EMVCo Thai QR Payment (PromptPay) payload string.
 */
export function generatePromptPayPayload(rawId: string, amount?: number): string | null {
  const parsed = parsePromptPayId(rawId);
  if (!parsed) return null;

  let targetSubTag: string;
  if (parsed.type === 'mobile') {
    const formatted = `0066${parsed.digits.slice(1)}`;
    targetSubTag = tlv('01', formatted);
  } else if (parsed.type === 'national_id') {
    targetSubTag = tlv('02', parsed.digits);
  } else {
    targetSubTag = tlv('03', parsed.digits);
  }

  const merchantInfo = tlv('00', 'A000000677010111') + targetSubTag;
  const hasAmount = typeof amount === 'number' && Number.isFinite(amount) && amount > 0;

  let payload =
    tlv('00', '01') + // Payload Format Indicator
    tlv('01', hasAmount ? '12' : '11') + // 12 = Dynamic (locked amount), 11 = Static
    tlv('29', merchantInfo) + // PromptPay Merchant Account Info
    tlv('58', 'TH') + // Country Code
    tlv('53', '764'); // Currency Code (THB)

  if (hasAmount) {
    payload += tlv('54', amount.toFixed(2));
  }

  payload += '6304';
  const crc = crc16CcittFalse(payload);
  return payload + crc;
}

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return typeof window !== 'undefined' ? window.location.origin : '';
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function buildTableOrderUrl(baseUrl: string, tableCode: string): string {
  const cleanBase = normalizeBaseUrl(baseUrl);
  return `${cleanBase}/?table=${encodeURIComponent(tableCode)}`;
}

interface DownloadQrOptions {
  filename: string;
  title?: string;
  subtitle?: string;
  footer?: string;
  headerBg?: string;
  darkColor?: string;
}

/**
 * Generates a high-resolution scannable PNG (with optional standee / PromptPay banner) and triggers download.
 */
export async function downloadQrPng(
  value: string,
  options: DownloadQrOptions
): Promise<void> {
  const qrSize = 680;
  const paddingX = 64;
  const headerH = options.title ? 120 : 48;
  const footerH = options.subtitle || options.footer ? 140 : 48;
  const canvasW = qrSize + paddingX * 2;
  const canvasH = headerH + qrSize + footerH;

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, value, {
    width: qrSize,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: {
      dark: options.darkColor ?? '#000000',
      light: '#FFFFFF',
    },
  });

  const out = document.createElement('canvas');
  out.width = canvasW;
  out.height = canvasH;
  const ctx = out.getContext('2d');
  if (!ctx) return;

  // White card background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Header band
  if (options.title) {
    ctx.fillStyle = options.headerBg ?? '#142450';
    ctx.fillRect(0, 0, canvasW, headerH);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 38px "Noto Sans Thai", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.title, canvasW / 2, headerH / 2);
  }

  // Crisp QR code
  ctx.drawImage(qrCanvas, paddingX, headerH, qrSize, qrSize);

  // Footer text
  if (options.subtitle || options.footer) {
    let y = headerH + qrSize + 44;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (options.subtitle) {
      ctx.fillStyle = '#142450';
      ctx.font = 'bold 36px "JetBrains Mono", "Noto Sans Thai", monospace';
      ctx.fillText(options.subtitle, canvasW / 2, y);
      y += 52;
    }
    if (options.footer) {
      ctx.fillStyle = '#45464F';
      ctx.font = '26px "Noto Sans Thai", system-ui, sans-serif';
      ctx.fillText(options.footer, canvasW / 2, y);
    }
  }

  const dataUrl = out.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = options.filename.endsWith('.png') ? options.filename : `${options.filename}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
