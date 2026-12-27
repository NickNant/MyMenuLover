import {
  CategorySale,
  DailyReport,
  DiningTable,
  ExpenseItem,
  KitchenOrder,
  MenuItem,
  PaymentRecord,
  SlipRecord,
  SupplyOrder,
} from '../types';

export interface MobileAdminStatusResponse {
  configured: boolean;
  hasSnapshot: boolean;
  syncedAt: string | null;
}

export interface MobileAdminAuthResponse {
  ok: boolean;
  token: string;
  expiresAt: number;
}

export interface AdminSyncedSnapshot {
  menuItems: MenuItem[];
  tables: DiningTable[];
  kitchenOrders: KitchenOrder[];
  payments: PaymentRecord[];
  categorySales: CategorySale[];
  dailyRevenue: number;
  orderCount: number;
  topDishCount: number;
  slips: SlipRecord[];
  dailyReports: DailyReport[];
  expenses: ExpenseItem[];
  supplyOrders: SupplyOrder[];
  businessDate: string | null;
  syncedAt: string | null;
}

export async function fetchMobileAdminStatus(): Promise<MobileAdminStatusResponse> {
  const res = await fetch('/api/mobile-admin/status', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('ไม่สามารถตรวจสอบสถานะแอดมินมือถือได้');
  }
  return (await res.json()) as MobileAdminStatusResponse;
}

export async function setupMobileAdminPassword(password: string): Promise<MobileAdminAuthResponse> {
  const res = await fetch('/api/mobile-admin/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.token) {
    throw new Error(data?.error || 'ตั้งรหัสผ่านไม่สำเร็จ กรุณาลองใหม่');
  }
  return data as MobileAdminAuthResponse;
}

export async function loginMobileAdmin(password: string): Promise<MobileAdminAuthResponse> {
  const res = await fetch('/api/mobile-admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.token) {
    throw new Error(data?.error || 'รหัสผ่านไม่ถูกต้อง');
  }
  return data as MobileAdminAuthResponse;
}

export async function logoutMobileAdmin(): Promise<void> {
  try {
    await fetch('/api/mobile-admin/logout', { method: 'POST' });
  } catch {
    // Stateless token is cleared from memory on client
  }
}

export async function fetchMobileAdminSnapshot(token: string): Promise<AdminSyncedSnapshot> {
  const res = await fetch('/api/mobile-admin/snapshot', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data?.error || 'ไม่สามารถดึงข้อมูลสถานะร้านได้') as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return data.snapshot as AdminSyncedSnapshot;
}

export async function pushAdminSnapshot(
  firebaseIdToken: string,
  payload: Omit<AdminSyncedSnapshot, 'syncedAt'>
): Promise<boolean> {
  try {
    const res = await fetch('/api/admin-sync/snapshot', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${firebaseIdToken}`,
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function pushPaymentQrConfig(
  firebaseIdToken: string,
  payload: { promptPayId: string; accountName: string }
): Promise<boolean> {
  try {
    const res = await fetch('/api/admin-sync/payment-config', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${firebaseIdToken}`,
      },
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}
