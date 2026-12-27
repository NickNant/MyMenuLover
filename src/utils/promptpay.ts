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

const VALID_PROMPTPAY_TEMPLATE_REGEX =
  /^00020101021[12]29[0-9A-Za-z]{20,80}6304[0-9A-Fa-f]{4}$/;

/**
 * Converts a static EMVCo Thai QR Payment template into an amount-locked dynamic QR payload.
 */
export function withAmountPromptPayPayload(
  templatePayload: string | undefined | null,
  amount?: number
): string | null {
  if (!templatePayload) return null;
  const clean = templatePayload.trim();
  if (!VALID_PROMPTPAY_TEMPLATE_REGEX.test(clean)) return null;

  // Strip trailing CRC tag (6304 + 4 hex digits) and any existing Tag 54 amount tag
  const withoutCrc = clean.slice(0, -8);
  const baseBody = withoutCrc.replace(/54\d{2}[0-9.]+(?=$)/, '');
  const hasAmount = typeof amount === 'number' && Number.isFinite(amount) && amount > 0;
  const modeNormalized = baseBody.replace(
    /^00020101021[12]/,
    `0002010102${hasAmount ? '12' : '11'}`
  );
  const withAmount = hasAmount
    ? `${modeNormalized}${tlv('54', amount.toFixed(2))}6304`
    : `${modeNormalized}6304`;
  return withAmount + crc16CcittFalse(withAmount);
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

export interface ServerPaymentQrResponse {
  ok: boolean;
  configured: boolean;
  accountName: string;
  payload: string | null;
}

export async function fetchPaymentQrPayload(amount: number): Promise<ServerPaymentQrResponse> {
  const safeAmount = Number.isFinite(amount) && amount > 0 ? amount : 0;
  const parseJsonResponse = async (res: Response): Promise<ServerPaymentQrResponse> => {
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      throw new Error('ไม่สามารถสร้าง QR ชำระเงินได้');
    }
    return (await res.json()) as ServerPaymentQrResponse;
  };

  try {
    const res = await fetch('/api/payment-qr', {
      method: 'POST',
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amount: safeAmount }),
    });
    return await parseJsonResponse(res);
  } catch {
    const fallbackRes = await fetch(
      `/api/payment-qr?amount=${encodeURIComponent(String(safeAmount))}`,
      {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      }
    );
    return await parseJsonResponse(fallbackRes);
  }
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

export interface BillReceiptItem {
  name: string;
  qty: number;
  price: number;
  note?: string;
}

export interface DownloadBillReceiptOptions {
  filename: string;
  tableName: string;
  accountName: string;
  items: BillReceiptItem[];
  totalAmount: number;
  qrPayload: string | null;
  timestamp?: string;
}

function wrapThaiCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text) return [];
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';
  for (const ch of chars) {
    const candidate = current + ch;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Generates a single high-resolution PNG containing the full ordered food list, total amount,
 * and scannable EMVCo Thai QR Payment (PromptPay) code, then triggers a download to the device.
 */
export async function downloadBillReceiptQrPng(
  options: DownloadBillReceiptOptions
): Promise<void> {
  const canvasW = 860;
  const padX = 56;
  const contentW = canvasW - padX * 2;
  const headerH = 168;
  const sectionTitleH = 68;
  const priceColW = 190;
  const nameColW = contentW - priceColW - 20;

  // Measure item rows using an offscreen canvas context first
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return;

  interface MeasuredRow {
    lines: string[];
    noteLines: string[];
    amountText: string;
    rowH: number;
  }

  const rows: MeasuredRow[] = options.items.map((item) => {
    mctx.font = '600 28px "Noto Sans Thai", system-ui, sans-serif';
    const label = `x${item.qty}  ${item.name}`;
    const lines = wrapThaiCanvasText(mctx, label, nameColW);
    mctx.font = '400 22px "Noto Sans Thai", system-ui, sans-serif';
    const noteLines = item.note ? wrapThaiCanvasText(mctx, item.note, nameColW) : [];
    const lineHeight = 38;
    const noteHeight = 30;
    const rowH = Math.max(54, lines.length * lineHeight + noteLines.length * noteHeight + 24);
    const amountText = `฿${(item.qty * item.price).toLocaleString('en-US')}`;
    return { lines, noteLines, amountText, rowH };
  });

  const itemsH =
    rows.length > 0 ? rows.reduce((sum, r) => sum + r.rowH, 0) + 16 : 84;
  const totalBoxH = 104;
  const hasQr = Boolean(options.qrPayload);
  const qrBannerH = hasQr ? 68 : 0;
  const qrSize = 460;
  const qrSectionH = hasQr ? qrBannerH + qrSize + 150 : 96;
  const footerH = 104;

  const canvasH =
    headerH +
    36 +
    sectionTitleH +
    itemsH +
    20 +
    totalBoxH +
    36 +
    qrSectionH +
    footerH;

  let qrCanvas: HTMLCanvasElement | null = null;
  if (options.qrPayload) {
    qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, options.qrPayload, {
      width: qrSize,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#FFFFFF',
      },
    });
  }

  const out = document.createElement('canvas');
  out.width = canvasW;
  out.height = canvasH;
  const ctx = out.getContext('2d');
  if (!ctx) return;

  // White background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Outer subtle border
  ctx.strokeStyle = '#E0E2EC';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, canvasW - 4, canvasH - 4);

  // Navy header band
  ctx.fillStyle = '#142450';
  ctx.fillRect(0, 0, canvasW, headerH);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 46px "Noto Sans Thai", system-ui, sans-serif';
  ctx.fillText('พอใจ คาเฟ่', canvasW / 2, 58);

  ctx.fillStyle = '#DBE2FF';
  ctx.font = '600 28px "Noto Sans Thai", system-ui, sans-serif';
  const dateLabel =
    options.timestamp ||
    new Date().toLocaleString('th-TH', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  ctx.fillText(`สรุปรายการอาหาร · ${options.tableName}`, canvasW / 2, 108);

  ctx.fillStyle = '#B8C4E8';
  ctx.font = '400 22px "Noto Sans Thai", system-ui, sans-serif';
  ctx.fillText(dateLabel, canvasW / 2, 142);

  let y = headerH + 36;

  // Section header
  const totalQty = options.items.reduce((s, i) => s + i.qty, 0);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#142450';
  ctx.font = 'bold 30px "Noto Sans Thai", system-ui, sans-serif';
  ctx.fillText('รายการอาหารที่รับประทาน', padX, y + 26);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#5C5F6E';
  ctx.font = '600 24px "Noto Sans Thai", system-ui, sans-serif';
  ctx.fillText(`${totalQty} รายการ`, canvasW - padX, y + 26);

  y += sectionTitleH - 8;

  ctx.strokeStyle = '#D5D8E2';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(canvasW - padX, y);
  ctx.stroke();
  y += 16;

  // Item rows
  if (rows.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#6B7280';
    ctx.font = '400 26px "Noto Sans Thai", system-ui, sans-serif';
    ctx.fillText('ยังไม่มีรายการอาหารที่สั่ง', canvasW / 2, y + 34);
    y += 84;
  } else {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      let rowY = y + 28;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#1A1C24';
      ctx.font = '600 28px "Noto Sans Thai", system-ui, sans-serif';
      for (const line of row.lines) {
        ctx.fillText(line, padX, rowY);
        rowY += 38;
      }
      if (row.noteLines.length > 0) {
        ctx.fillStyle = '#6B7280';
        ctx.font = '400 22px "Noto Sans Thai", system-ui, sans-serif';
        for (const nLine of row.noteLines) {
          ctx.fillText(`หมายเหตุ: ${nLine}`, padX + 18, rowY - 4);
          rowY += 30;
        }
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = '#1A1C24';
      ctx.font = '600 28px "JetBrains Mono", "Noto Sans Thai", monospace';
      ctx.fillText(row.amountText, canvasW - padX, y + 28);

      y += row.rowH;
      if (i < rows.length - 1) {
        ctx.strokeStyle = '#ECEEF4';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(padX, y - 6);
        ctx.lineTo(canvasW - padX, y - 6);
        ctx.stroke();
      }
    }
  }

  y += 20;

  // Total box
  ctx.fillStyle = '#F3F5FA';
  ctx.fillRect(padX, y, contentW, totalBoxH);
  ctx.strokeStyle = '#D5D8E2';
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, y, contentW, totalBoxH);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#142450';
  ctx.font = 'bold 30px "Noto Sans Thai", system-ui, sans-serif';
  ctx.fillText('ยอดรวมทั้งหมด', padX + 28, y + totalBoxH / 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#B84A24';
  ctx.font = 'bold 42px "JetBrains Mono", "Noto Sans Thai", monospace';
  ctx.fillText(
    `฿${options.totalAmount.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`,
    canvasW - padX - 28,
    y + totalBoxH / 2
  );

  y += totalBoxH + 36;

  // QR payment card
  if (hasQr && qrCanvas) {
    const qrCardX = padX;
    const qrCardW = contentW;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(qrCardX, y, qrCardW, qrSectionH);
    ctx.strokeStyle = '#D5D8E2';
    ctx.lineWidth = 2;
    ctx.strokeRect(qrCardX, y, qrCardW, qrSectionH);

    // Banner
    ctx.fillStyle = '#142450';
    ctx.fillRect(qrCardX, y, qrCardW, qrBannerH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px "Noto Sans Thai", system-ui, sans-serif';
    ctx.fillText(
      `Thai QR Payment · ${options.accountName || 'พอใจ คาเฟ่'}`,
      canvasW / 2,
      y + qrBannerH / 2
    );

    const qrX = (canvasW - qrSize) / 2;
    const qrY = y + qrBannerH + 28;
    ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

    ctx.fillStyle = '#142450';
    ctx.font = 'bold 28px "JetBrains Mono", "Noto Sans Thai", monospace';
    ctx.fillText(
      `สแกนชำระ ฿${options.totalAmount.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}`,
      canvasW / 2,
      qrY + qrSize + 40
    );

    ctx.fillStyle = '#5C5F6E';
    ctx.font = '400 22px "Noto Sans Thai", system-ui, sans-serif';
    ctx.fillText('สแกนจ่ายด้วยแอปธนาคารได้ทุกธนาคาร', canvasW / 2, qrY + qrSize + 82);
  } else {
    ctx.fillStyle = '#F3F5FA';
    ctx.fillRect(padX, y, contentW, qrSectionH);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#5C5F6E';
    ctx.font = '600 26px "Noto Sans Thai", system-ui, sans-serif';
    ctx.fillText('กรุณาแสดงภาพนี้แก่พนักงานเพื่อชำระเงิน', canvasW / 2, y + qrSectionH / 2);
  }

  y += qrSectionH;

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5C5F6E';
  ctx.font = '600 24px "Noto Sans Thai", system-ui, sans-serif';
  ctx.fillText('ขอบคุณที่ใช้บริการ พอใจ คาเฟ่', canvasW / 2, y + 52);

  const dataUrl = out.toDataURL('image/png');
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = options.filename.endsWith('.png') ? options.filename : `${options.filename}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
