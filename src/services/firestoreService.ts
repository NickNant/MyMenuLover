import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  BASE_DAILY_REVENUE,
  BASE_ORDER_COUNT,
  BASE_TOP_DISH_COUNT,
  INITIAL_CATEGORY_SALES,
  INITIAL_KITCHEN_ORDERS,
  INITIAL_MENU,
  INITIAL_PAYMENTS,
  INITIAL_TABLES,
} from '../data/initialData';
import {
  CategorySale,
  DiningTable,
  KitchenOrder,
  MenuItem,
  PaymentRecord,
  PromptPayConfig,
  SlipRecord,
} from '../types';

export interface StoreStatsDoc {
  dailyRevenue: number;
  orderCount: number;
  topDishCount: number;
  nextOrderNum: number;
  categorySales: CategorySale[];
  seeded: boolean;
}

export const GUEST_UID = 'guest-qr';

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const VALID_IMG_REGEX = /^(\/src\/assets\/images\/|\/uploads\/|https:\/\/).+/;
const VALID_SLIP_URL_REGEX = /^\/uploads\/slips\/[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/;
const VALID_SLIP_FILE_REGEX = /^[a-zA-Z0-9._-]+\.(jpg|jpeg|png|webp)$/;
const VALID_PROMPTPAY_REGEX = /^(|[0-9]{10}|[0-9]{13}|[0-9]{15})$/;

export function sanitizeId(raw: string, fallback = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return VALID_ID_REGEX.test(cleaned) && cleaned.length > 0 ? cleaned : fallback;
}

export function generateUniqueOrderId(isAdmin: boolean, nextOrderNum: number): string {
  if (isAdmin) {
    return `ORD-${nextOrderNum}`;
  }
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `ORD-${hh}${mm}-${rand}`;
}

export function generateUniquePaymentId(): string {
  const rand = Math.random().toString(36).slice(2, 5);
  return `pay-${Date.now().toString(36)}-${rand}`;
}

function sanitizeTicketItems(items: KitchenOrder['items']) {
  return items.slice(0, 30).map((item, idx) => ({
    id: sanitizeId(String(item.id || `item-${idx}`), `item-${idx}`),
    name: clampStr(String(item.name || 'เมนู'), 100),
    note: clampStr(String(item.note ?? ''), 200),
    qty: Math.max(1, Math.min(999, Math.round(Number(item.qty) || 1))),
    done: Boolean(item.done),
    ...(typeof item.price === 'number' && Number.isFinite(item.price)
      ? { price: Math.max(0, Math.min(100000, item.price)) }
      : {}),
    ...(item.category ? { category: item.category } : {}),
  }));
}

export function getTableDocId(tableId: number): string {
  return `tbl-${sanitizeId(String(tableId), '0')}`;
}

export function getMenuDocId(menuId: number): string {
  return `menu-${sanitizeId(String(menuId), '0')}`;
}

export function getSlipDocId(fileName: string): string {
  return `slip-${sanitizeId(fileName.replace(/\./g, '-'), 'file')}`;
}

export async function checkIsUserAdmin(user: User | null): Promise<boolean> {
  if (!user || !user.emailVerified) return false;
  if (user.email === ADMIN_EMAIL) return true;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export function clampStr(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function normalizeSafeImgUrl(url: string, fallback: string): string {
  const trimmed = url.trim();
  if (trimmed.length > 0 && trimmed.length <= 500 && VALID_IMG_REGEX.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

function serializeMenuPayload(item: MenuItem, isCreate: boolean) {
  const base = {
    id: Math.max(1, Math.min(9999999999999, Math.round(item.id))),
    name: clampStr(item.name, 100) || 'เมนูใหม่',
    category: item.category,
    desc: clampStr(item.desc, 240) || 'เมนูปรุงสดใหม่',
    price: Math.max(1, Math.min(100000, Number(item.price) || 1)),
    img: normalizeSafeImgUrl(item.img, '/src/assets/images/dish_pad_thai.jpg'),
    available: Boolean(item.available),
    isPublic: true,
    updatedAt: serverTimestamp(),
  };
  return isCreate ? { ...base, createdAt: serverTimestamp() } : base;
}

function serializeTablePayload(table: DiningTable, isCreate: boolean) {
  const safeOrders = table.orders.slice(0, 50).map((o) => ({
    ...(typeof o.menuId === 'number' ? { menuId: o.menuId } : {}),
    name: clampStr(o.name, 100),
    qty: Math.max(1, Math.min(999, Math.round(o.qty))),
    price: Math.max(0, Math.min(100000, Number(o.price) || 0)),
    status: o.status,
    ...(o.note ? { note: clampStr(o.note, 200) } : {}),
  }));

  const base = {
    id: Math.max(1, Math.min(9999999999999, Math.round(table.id))),
    name: clampStr(table.name, 60) || 'โต๊ะ',
    zone: table.zone,
    seats: Math.max(1, Math.min(40, Math.round(table.seats) || 2)),
    status: table.status,
    code: sanitizeId(table.code, 'TBL-01').slice(0, 32),
    isPublic: true,
    orders: safeOrders,
    updatedAt: serverTimestamp(),
  };
  return isCreate ? { ...base, createdAt: serverTimestamp() } : base;
}

export function normalizeDocToTable(raw: Record<string, unknown>): DiningTable {
  return {
    id: Number(raw.id) || 0,
    name: String(raw.name ?? ''),
    zone: (raw.zone as DiningTable['zone']) ?? 'โซนในร้าน',
    seats: Number(raw.seats) || 4,
    status: raw.status === 'active' ? 'active' : 'free',
    code: String(raw.code ?? 'TBL-01'),
    orders: Array.isArray(raw.orders) ? (raw.orders as DiningTable['orders']) : [],
  };
}

export function normalizeDocToMenu(raw: Record<string, unknown>): MenuItem {
  return {
    id: Number(raw.id) || 0,
    name: String(raw.name ?? ''),
    category: (raw.category as MenuItem['category']) ?? 'ผัด',
    desc: String(raw.desc ?? ''),
    price: Number(raw.price) || 0,
    img: String(raw.img ?? '/src/assets/images/dish_pad_thai.jpg'),
    available: raw.available !== false,
  };
}

export function normalizeDocToOrder(raw: Record<string, unknown>): KitchenOrder {
  const createdRaw = raw.createdAt as { toDate?: () => Date } | string | undefined;
  let createdIso = new Date().toISOString();
  if (createdRaw && typeof createdRaw === 'object' && typeof createdRaw.toDate === 'function') {
    createdIso = createdRaw.toDate().toISOString();
  } else if (typeof createdRaw === 'string') {
    createdIso = createdRaw;
  }
  return {
    id: String(raw.id ?? ''),
    table: String(raw.table ?? ''),
    tableId: Number(raw.tableId) || 0,
    createdAt: createdIso,
    timeLabel: String(raw.timeLabel ?? 'เมื่อสักครู่'),
    status: raw.status === 'served' ? 'served' : 'cooking',
    items: Array.isArray(raw.items) ? (raw.items as KitchenOrder['items']) : [],
  };
}

export function normalizeDocToPayment(raw: Record<string, unknown>): PaymentRecord {
  const record: PaymentRecord = {
    id: String(raw.id ?? ''),
    orderId: String(raw.orderId ?? ''),
    table: String(raw.table ?? ''),
    method: String(raw.method ?? 'PromptPay QR'),
    amount: Number(raw.amount) || 0,
    status: 'ชำระแล้ว',
    timestamp: String(raw.timestamp ?? 'วันนี้'),
  };
  if (typeof raw.slipUrl === 'string' && raw.slipUrl.length > 0) {
    record.slipUrl = raw.slipUrl;
  }
  if (typeof raw.slipFileName === 'string' && raw.slipFileName.length > 0) {
    record.slipFileName = raw.slipFileName;
  }
  return record;
}

export function normalizeDocToSlip(raw: Record<string, unknown>): SlipRecord {
  return {
    fileName: String(raw.fileName ?? ''),
    orderId: String(raw.orderId ?? ''),
    table: String(raw.table ?? ''),
    amount: Number(raw.amount) || 0,
    url: String(raw.url ?? ''),
    uploadedAt: String(raw.uploadedAt ?? new Date().toISOString()),
    sizeBytes: Number(raw.sizeBytes) || 0,
  };
}

export async function fetchPublicCatalog(): Promise<{
  menuItems: MenuItem[];
  tables: DiningTable[];
  publicSettings: Partial<PromptPayConfig> | null;
}> {
  const [menuSnap, tableSnap, pubSnap] = await Promise.all([
    getDocs(query(collection(db, 'menuItems'), where('isPublic', '==', true), limit(60))),
    getDocs(query(collection(db, 'tables'), where('isPublic', '==', true), limit(50))),
    getDoc(doc(db, 'settings', 'public')),
  ]);

  const menuItems = menuSnap.docs
    .map((d) => normalizeDocToMenu(d.data()))
    .sort((a, b) => a.id - b.id);
  const tables = tableSnap.docs
    .map((d) => normalizeDocToTable(d.data()))
    .sort((a, b) => a.id - b.id);
  const publicSettings = pubSnap.exists()
    ? {
        accountName: String(pubSnap.data().accountName ?? 'พอใจ คาเฟ่'),
        baseUrl: String(pubSnap.data().baseUrl ?? ''),
      }
    : null;

  return { menuItems, tables, publicSettings };
}

export async function seedInitialDataToFirestore(
  adminUid: string,
  baseUrl: string
): Promise<'seeded' | 'already_seeded'> {
  const statsRef = doc(db, 'stats', 'daily');
  try {
    const existingStats = await getDoc(statsRef);
    if (existingStats.exists() && existingStats.data().seeded === true) {
      return 'already_seeded';
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'stats/daily');
  }

  // Batch 1: Tables must exist before kitchenOrders reference them in security rules
  try {
    const batch1 = writeBatch(db);
    for (const table of INITIAL_TABLES) {
      batch1.set(doc(db, 'tables', getTableDocId(table.id)), serializeTablePayload(table, true));
    }
    for (const item of INITIAL_MENU) {
      batch1.set(doc(db, 'menuItems', getMenuDocId(item.id)), serializeMenuPayload(item, true));
    }
    batch1.set(doc(db, 'settings', 'store'), {
      promptPayId: '',
      accountName: 'พอใจ คาเฟ่',
      baseUrl: clampStr(baseUrl, 300),
      updatedByUid: adminUid,
      updatedAt: serverTimestamp(),
    });
    batch1.set(doc(db, 'settings', 'public'), {
      accountName: 'พอใจ คาเฟ่',
      baseUrl: clampStr(baseUrl, 300),
      promptPayConfigured: false,
      updatedAt: serverTimestamp(),
    });
    batch1.set(statsRef, {
      dailyRevenue: BASE_DAILY_REVENUE,
      orderCount: BASE_ORDER_COUNT,
      topDishCount: BASE_TOP_DISH_COUNT,
      nextOrderNum: 1046,
      categorySales: INITIAL_CATEGORY_SALES,
      seeded: true,
      updatedAt: serverTimestamp(),
    });
    await batch1.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch_seed_catalog');
  }

  // Batch 2: Kitchen orders (referencing tables that now exist) and initial payments
  try {
    const batch2 = writeBatch(db);
    for (const order of INITIAL_KITCHEN_ORDERS) {
      // Ensure referenced tableDocId exists; skip ORD-1041's table 11 if not in INITIAL_TABLES
      const matchedTable = INITIAL_TABLES.find((t) => t.id === order.tableId);
      if (!matchedTable) continue;
      batch2.set(doc(db, 'kitchenOrders', sanitizeId(order.id, 'ORD')), {
        id: sanitizeId(order.id, 'ORD'),
        table: clampStr(order.table, 60),
        tableId: matchedTable.id,
        tableDocId: getTableDocId(matchedTable.id),
        timeLabel: clampStr(order.timeLabel, 40),
        status: order.status,
        items: order.items.slice(0, 30),
        createdByUid: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    for (const payment of INITIAL_PAYMENTS) {
      batch2.set(doc(db, 'payments', sanitizeId(payment.id, 'pay')), {
        id: sanitizeId(payment.id, 'pay'),
        orderId: sanitizeId(payment.orderId, 'ORD'),
        table: clampStr(payment.table, 60),
        method: clampStr(payment.method, 60),
        amount: Math.max(1, Math.min(1000000, Number(payment.amount) || 1)),
        status: 'ชำระแล้ว',
        timestamp: clampStr(payment.timestamp, 40),
        createdByUid: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch2.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch_seed_orders');
  }

  return 'seeded';
}

export async function createMenuItemInDb(item: MenuItem): Promise<void> {
  const path = `menuItems/${getMenuDocId(item.id)}`;
  try {
    await setDoc(doc(db, 'menuItems', getMenuDocId(item.id)), serializeMenuPayload(item, true));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateMenuAvailabilityInDb(
  menuId: number,
  available: boolean
): Promise<void> {
  const path = `menuItems/${getMenuDocId(menuId)}`;
  try {
    await updateDoc(doc(db, 'menuItems', getMenuDocId(menuId)), {
      available: Boolean(available),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createTableInDb(table: DiningTable): Promise<void> {
  const path = `tables/${getTableDocId(table.id)}`;
  try {
    await setDoc(doc(db, 'tables', getTableDocId(table.id)), serializeTablePayload(table, true));
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTableInDb(table: DiningTable): Promise<void> {
  const path = `tables/${getTableDocId(table.id)}`;
  const safeOrders = table.orders.slice(0, 50).map((o) => ({
    ...(typeof o.menuId === 'number' ? { menuId: o.menuId } : {}),
    name: clampStr(o.name, 100),
    qty: Math.max(1, Math.min(999, Math.round(o.qty))),
    price: Math.max(0, Math.min(100000, Number(o.price) || 0)),
    status: o.status,
    ...(o.note ? { note: clampStr(o.note, 200) } : {}),
  }));
  try {
    await updateDoc(doc(db, 'tables', getTableDocId(table.id)), {
      status: table.status,
      orders: safeOrders,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createKitchenOrderInDb(
  order: KitchenOrder,
  uid: string
): Promise<void> {
  const docId = sanitizeId(order.id, `ORD-${Date.now()}`);
  const path = `kitchenOrders/${docId}`;
  try {
    await setDoc(doc(db, 'kitchenOrders', docId), {
      id: docId,
      table: clampStr(order.table, 60),
      tableId: order.tableId,
      tableDocId: getTableDocId(order.tableId),
      timeLabel: clampStr(order.timeLabel, 40) || 'เมื่อสักครู่',
      status: 'cooking',
      items: sanitizeTicketItems(order.items),
      createdByUid: sanitizeId(uid, GUEST_UID),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateKitchenOrderInDb(
  order: KitchenOrder
): Promise<void> {
  const docId = sanitizeId(order.id, 'ORD');
  const path = `kitchenOrders/${docId}`;
  try {
    await updateDoc(doc(db, 'kitchenOrders', docId), {
      items: sanitizeTicketItems(order.items),
      status: order.status,
      timeLabel: clampStr(order.timeLabel, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createPaymentInDb(
  payment: PaymentRecord,
  uid: string
): Promise<void> {
  const docId = sanitizeId(payment.id, `pay-${Date.now()}`);
  const path = `payments/${docId}`;
  const payload: Record<string, unknown> = {
    id: docId,
    orderId: sanitizeId(payment.orderId, 'ORD'),
    table: clampStr(payment.table, 60),
    method: clampStr(payment.method, 60),
    amount: Math.max(1, Math.min(1000000, Number(payment.amount) || 1)),
    status: 'ชำระแล้ว',
    timestamp: clampStr(payment.timestamp, 40),
    createdByUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (payment.slipUrl && VALID_SLIP_URL_REGEX.test(payment.slipUrl)) {
    payload.slipUrl = payment.slipUrl;
  }
  if (payment.slipFileName && VALID_SLIP_FILE_REGEX.test(payment.slipFileName)) {
    payload.slipFileName = payment.slipFileName;
  }
  try {
    await setDoc(doc(db, 'payments', docId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function saveSlipMetadataInDb(
  slip: SlipRecord,
  uid: string
): Promise<void> {
  if (!VALID_SLIP_URL_REGEX.test(slip.url) || !VALID_SLIP_FILE_REGEX.test(slip.fileName)) {
    return;
  }
  const docId = getSlipDocId(slip.fileName);
  const path = `slips/${docId}`;
  try {
    await setDoc(doc(db, 'slips', docId), {
      fileName: slip.fileName,
      orderId: sanitizeId(slip.orderId, 'ORD'),
      table: clampStr(slip.table, 60),
      amount: Math.max(0, Math.min(1000000, Number(slip.amount) || 0)),
      url: slip.url,
      uploadedAt: clampStr(slip.uploadedAt, 60),
      sizeBytes: Math.max(1, Math.min(8388608, Math.round(slip.sizeBytes))),
      uploadedByUid: uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteSlipMetadataInDb(fileName: string): Promise<void> {
  const docId = getSlipDocId(fileName);
  const path = `slips/${docId}`;
  try {
    await deleteDoc(doc(db, 'slips', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function saveStoreSettingsInDb(
  config: PromptPayConfig,
  adminUid: string
): Promise<void> {
  const cleanedPp = config.promptPayId.replace(/\D/g, '');
  const safePp = VALID_PROMPTPAY_REGEX.test(cleanedPp) ? cleanedPp : '';
  const safeName = clampStr(config.accountName, 80) || 'พอใจ คาเฟ่';
  const safeBaseUrl = clampStr(config.baseUrl, 300);

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'settings', 'store'),
      {
        promptPayId: safePp,
        accountName: safeName,
        baseUrl: safeBaseUrl,
        updatedByUid: adminUid,
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
    batch.set(
      doc(db, 'settings', 'public'),
      {
        accountName: safeName,
        baseUrl: safeBaseUrl,
        promptPayConfigured: safePp.length > 0,
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/store');
  }
}

export async function updateStoreStatsInDb(
  stats: Partial<Omit<StoreStatsDoc, 'seeded'>>
): Promise<void> {
  const path = 'stats/daily';
  try {
    await updateDoc(doc(db, 'stats', 'daily'), {
      ...stats,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
