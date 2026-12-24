import { SlipRecord } from '../types';

export interface UploadSlipResponse {
  ok: boolean;
  folder: string;
  slip: SlipRecord & { fullUrl: string };
}

/**
 * Compresses large smartphone camera photos to max 1600px JPEG data URL for fast, reliable upload.
 */
export function compressImageFile(file: File, maxDimension = 1600): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) {
        reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
        return;
      }

      const img = new Image();
      img.onerror = () => {
        // Fallback to raw data URL if canvas decode fails
        resolve(result);
      };
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(result);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadPaymentSlip(params: {
  dataUrl: string;
  orderId: string;
  table: string;
  tableCode: string;
  amount: number;
}): Promise<UploadSlipResponse> {
  const res = await fetch('/api/slips', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error || 'อัปโหลดรูปภาพไม่สำเร็จ');
  }
  return data as UploadSlipResponse;
}

export async function fetchSavedSlips(): Promise<SlipRecord[]> {
  try {
    const res = await fetch('/api/slips');
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.slips) ? (data.slips as SlipRecord[]) : [];
  } catch {
    return [];
  }
}

export async function deleteSavedSlip(fileName: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/slips/${encodeURIComponent(fileName)}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function uploadMenuImage(dataUrl: string): Promise<string> {
  const res = await fetch('/api/menu-images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dataUrl }),
  });
  const data = await res.json();
  if (!res.ok || typeof data?.url !== 'string') {
    throw new Error(data?.error || 'อัปโหลดรูปเมนูไม่สำเร็จ');
  }
  return data.url;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
