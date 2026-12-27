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
  BillRequest,
  CategorySale,
  DailyReport,
  DiningTable,
  ExpenseCategory,
  ExpenseItem,
  KitchenOrder,
  MenuItem,
  PaymentRecord,
  PromptPayConfig,
  SlipRecord,
  SupplyOrder,
  SupplyOrderStatus,
} from '../types';
import { getTodayDateKey, getMonthKeyFromDate } from '../utils/dateUtils';
import { generatePromptPayPayload } from '../utils/promptpay';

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

export function generateUniqueBillRequestId(): string {
  const rand = Math.random().toString(36).slice(2, 5);
  return `bill-${Date.now().toString(36)}-${rand}`;
}

export function mergeKitchenTicketsIntoTables(
  tables: DiningTable[],
  tickets: KitchenOrder[]
): { nextTables: DiningTable[]; changedTables: DiningTable[] } {
  const cookingTickets = tickets.filter((t) => t.status === 'cooking');
  if (cookingTickets.length === 0) {
    return { nextTables: tables, changedTables: [] };
  }
  const changedTables: DiningTable[] = [];
  const nextTables = tables.map((table) => {
    const tableTickets = cookingTickets.filter((t) => t.tableId === table.id);
    if (tableTickets.length === 0) return table;
    const existingOrderIds = new Set(
      table.orders.map((o) => o.orderId).filter((id): id is string => Boolean(id))
    );
    const addedOrders: DiningTable['orders'] = [];
    for (const ticket of tableTickets) {
      if (existingOrderIds.has(ticket.id)) continue;
      for (const item of ticket.items) {
        addedOrders.push({
          orderId: ticket.id,
          name: item.name,
          qty: Math.max(1, Number(item.qty) || 1),
          price: Math.max(0, Number(item.price) || 0),
          status: item.done ? 'เสิร์ฟแล้ว' : 'กำลังปรุง',
          ...(item.note ? { note: item.note } : {}),
        });
      }
      existingOrderIds.add(ticket.id);
    }
    if (addedOrders.length === 0 && table.status === 'active') {
      return table;
    }
    const updated: DiningTable = {
      ...table,
      status: 'active',
      orders: addedOrders.length > 0 ? [...table.orders, ...addedOrders].slice(-50) : table.orders,
    };
    changedTables.push(updated);
    return updated;
  });
  return { nextTables, changedTables };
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
    ...(o.orderId ? { orderId: sanitizeId(o.orderId, 'ORD') } : {}),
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
    billRequested: Boolean(table.billRequested),
    billRequestedAt: clampStr(table.billRequestedAt ?? '', 60),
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
    billRequested: raw.billRequested === true,
    billRequestedAt: typeof raw.billRequestedAt === 'string' ? raw.billRequestedAt : '',
  };
}

export function normalizeDocToBillRequest(raw: Record<string, unknown>): BillRequest {
  const createdRaw = raw.createdAt as { toDate?: () => Date } | string | undefined;
  let createdIso = new Date().toISOString();
  if (createdRaw && typeof createdRaw === 'object' && typeof createdRaw.toDate === 'function') {
    createdIso = createdRaw.toDate().toISOString();
  } else if (typeof createdRaw === 'string') {
    createdIso = createdRaw;
  }
  return {
    id: String(raw.id ?? ''),
    tableId: Number(raw.tableId) || 0,
    tableName: String(raw.tableName ?? ''),
    totalAmount: Number(raw.totalAmount) || 0,
    itemCount: Number(raw.itemCount) || 0,
    status: raw.status === 'settled' ? 'settled' : 'requested',
    note: String(raw.note ?? ''),
    createdAt: createdIso,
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

export function normalizeDocToDailyReport(raw: Record<string, unknown>): DailyReport {
  const createdRaw = raw.createdAt as { toDate?: () => Date } | string | undefined;
  let createdIso = new Date().toISOString();
  if (createdRaw && typeof createdRaw === 'object' && typeof createdRaw.toDate === 'function') {
    createdIso = createdRaw.toDate().toISOString();
  } else if (typeof createdRaw === 'string') {
    createdIso = createdRaw;
  }
  const dateKey = String(raw.dateKey ?? getTodayDateKey());
  return {
    dateKey,
    monthKey: String(raw.monthKey ?? getMonthKeyFromDate(dateKey)),
    revenue: Number(raw.revenue) || 0,
    orderCount: Number(raw.orderCount) || 0,
    topDishCount: Number(raw.topDishCount) || 0,
    totalExpenses: Number(raw.totalExpenses) || 0,
    totalSupplies: Number(raw.totalSupplies) || 0,
    netProfit: Number(raw.netProfit) || 0,
    categorySales: Array.isArray(raw.categorySales) ? (raw.categorySales as CategorySale[]) : [],
    paymentCount: Number(raw.paymentCount) || 0,
    note: String(raw.note ?? ''),
    closedAtLabel: String(raw.closedAtLabel ?? ''),
    createdAt: createdIso,
  };
}

export function normalizeDocToExpense(raw: Record<string, unknown>): ExpenseItem {
  const createdRaw = raw.createdAt as { toDate?: () => Date } | string | undefined;
  let createdIso = new Date().toISOString();
  if (createdRaw && typeof createdRaw === 'object' && typeof createdRaw.toDate === 'function') {
    createdIso = createdRaw.toDate().toISOString();
  } else if (typeof createdRaw === 'string') {
    createdIso = createdRaw;
  }
  const dateKey = String(raw.dateKey ?? getTodayDateKey());
  return {
    id: String(raw.id ?? ''),
    dateKey,
    monthKey: String(raw.monthKey ?? getMonthKeyFromDate(dateKey)),
    category: (raw.category as ExpenseCategory) ?? 'อื่นๆ',
    title: String(raw.title ?? ''),
    amount: Number(raw.amount) || 0,
    note: String(raw.note ?? ''),
    createdAt: createdIso,
  };
}

export function normalizeDocToSupplyOrder(raw: Record<string, unknown>): SupplyOrder {
  const createdRaw = raw.createdAt as { toDate?: () => Date } | string | undefined;
  let createdIso = new Date().toISOString();
  if (createdRaw && typeof createdRaw === 'object' && typeof createdRaw.toDate === 'function') {
    createdIso = createdRaw.toDate().toISOString();
  } else if (typeof createdRaw === 'string') {
    createdIso = createdRaw;
  }
  const dateKey = String(raw.dateKey ?? getTodayDateKey());
  return {
    id: String(raw.id ?? ''),
    dateKey,
    monthKey: String(raw.monthKey ?? getMonthKeyFromDate(dateKey)),
    itemName: String(raw.itemName ?? ''),
    supplier: String(raw.supplier ?? ''),
    qty: Number(raw.qty) || 1,
    unit: String(raw.unit ?? 'ชิ้น'),
    totalCost: Number(raw.totalCost) || 0,
    status: raw.status === 'received' ? 'received' : 'ordered',
    note: String(raw.note ?? ''),
    createdAt: createdIso,
  };
}

export async function fetchPublicCatalog(): Promise<{
  menuItems: MenuItem[];
  tables: DiningTable[];
  publicSettings: Partial<PromptPayConfig> | null;
}> {
  const [menuSnap, tableSnap, pubSnap] = await Promise.all([
    getDocs(query(collection(db, 'menuItems'), where('isPublic', '==', true), limit(120))),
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
        promptPayQrTemplate:
          typeof pubSnap.data().promptPayQrTemplate === 'string'
            ? String(pubSnap.data().promptPayQrTemplate)
            : '',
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

export async function updateMenuItemInDb(item: MenuItem): Promise<void> {
  const docId = getMenuDocId(item.id);
  const path = `menuItems/${docId}`;
  try {
    await updateDoc(doc(db, 'menuItems', docId), {
      name: clampStr(item.name, 100) || 'เมนู',
      category: item.category,
      desc: clampStr(item.desc, 240) || 'เมนูปรุงสดใหม่',
      price: Math.max(1, Math.min(100000, Number(item.price) || 1)),
      img: normalizeSafeImgUrl(item.img, '/src/assets/images/dish_pad_thai.jpg'),
      available: Boolean(item.available),
      isPublic: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function syncMissingMenuItemsInDb(items: MenuItem[]): Promise<number> {
  if (items.length === 0) return 0;
  try {
    const existingSnap = await getDocs(query(collection(db, 'menuItems'), limit(120)));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const missing = items.filter((item) => !existingIds.has(getMenuDocId(item.id)));
    if (missing.length === 0) return 0;

    const batch = writeBatch(db);
    for (const item of missing) {
      batch.set(doc(db, 'menuItems', getMenuDocId(item.id)), serializeMenuPayload(item, true));
    }
    await batch.commit();
    return missing.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch_sync_menu');
    return 0;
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
    ...(o.orderId ? { orderId: sanitizeId(o.orderId, 'ORD') } : {}),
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
      billRequested: Boolean(table.billRequested),
      billRequestedAt: clampStr(table.billRequestedAt ?? '', 60),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function createBillRequestInDb(
  req: BillRequest,
  uid: string
): Promise<void> {
  const docId = sanitizeId(req.id, `bill-${Date.now()}`);
  const path = `billRequests/${docId}`;
  try {
    await setDoc(doc(db, 'billRequests', docId), {
      id: docId,
      tableId: Math.max(1, Math.min(9999999999999, Math.round(req.tableId))),
      tableDocId: getTableDocId(req.tableId),
      tableName: clampStr(req.tableName, 60) || 'โต๊ะ',
      totalAmount: Math.max(0, Math.min(10000000, Number(req.totalAmount) || 0)),
      itemCount: Math.max(0, Math.min(10000, Math.round(req.itemCount) || 0)),
      status: 'requested',
      note: clampStr(req.note, 200),
      createdByUid: sanitizeId(uid, GUEST_UID),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
    throw err;
  }
}

export async function settleBillRequestInDb(requestId: string): Promise<void> {
  const docId = sanitizeId(requestId, '');
  if (!docId) return;
  const path = `billRequests/${docId}`;
  try {
    await updateDoc(doc(db, 'billRequests', docId), {
      status: 'settled',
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
  const qrTemplate = safePp ? generatePromptPayPayload(safePp) || '' : '';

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
        promptPayQrTemplate: qrTemplate,
        ...(config.dayResetToken ? { dayResetToken: sanitizeId(config.dayResetToken, '') } : {}),
        ...(config.businessDate && /^\d{4}-\d{2}-\d{2}$/.test(config.businessDate)
          ? { businessDate: config.businessDate }
          : {}),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/store');
  }
}

export async function syncPublicPromptPayQrTemplateInDb(
  promptPayId: string
): Promise<void> {
  const cleanedPp = promptPayId.replace(/\D/g, '');
  const safePp = VALID_PROMPTPAY_REGEX.test(cleanedPp) ? cleanedPp : '';
  const qrTemplate = safePp ? generatePromptPayPayload(safePp) || '' : '';
  try {
    await updateDoc(doc(db, 'settings', 'public'), {
      promptPayConfigured: safePp.length > 0,
      promptPayQrTemplate: qrTemplate,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'settings/public');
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

export async function createExpenseInDb(
  expense: ExpenseItem,
  adminUid: string
): Promise<void> {
  const docId = sanitizeId(expense.id, `exp-${Date.now()}`);
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(expense.dateKey) ? expense.dateKey : getTodayDateKey();
  const path = `expenses/${docId}`;
  try {
    await setDoc(doc(db, 'expenses', docId), {
      id: docId,
      dateKey,
      monthKey: getMonthKeyFromDate(dateKey),
      category: expense.category,
      title: clampStr(expense.title, 120) || 'ค่าใช้จ่าย',
      amount: Math.max(0.01, Math.min(10000000, Number(expense.amount) || 0.01)),
      note: clampStr(expense.note, 240),
      createdByUid: sanitizeId(adminUid, 'admin'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteExpenseInDb(expenseId: string): Promise<void> {
  const docId = sanitizeId(expenseId, '');
  if (!docId) return;
  try {
    await deleteDoc(doc(db, 'expenses', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${docId}`);
  }
}

export async function createSupplyOrderInDb(
  order: SupplyOrder,
  adminUid: string
): Promise<void> {
  const docId = sanitizeId(order.id, `sup-${Date.now()}`);
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(order.dateKey) ? order.dateKey : getTodayDateKey();
  const path = `supplyOrders/${docId}`;
  try {
    await setDoc(doc(db, 'supplyOrders', docId), {
      id: docId,
      dateKey,
      monthKey: getMonthKeyFromDate(dateKey),
      itemName: clampStr(order.itemName, 120) || 'รายการสั่งของ',
      supplier: clampStr(order.supplier, 100),
      qty: Math.max(0.01, Math.min(100000, Number(order.qty) || 1)),
      unit: clampStr(order.unit, 30) || 'ชิ้น',
      totalCost: Math.max(0, Math.min(10000000, Number(order.totalCost) || 0)),
      status: order.status === 'received' ? 'received' : 'ordered',
      note: clampStr(order.note, 240),
      createdByUid: sanitizeId(adminUid, 'admin'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSupplyOrderStatusInDb(
  supplyId: string,
  status: SupplyOrderStatus
): Promise<void> {
  const docId = sanitizeId(supplyId, '');
  if (!docId) return;
  try {
    await updateDoc(doc(db, 'supplyOrders', docId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `supplyOrders/${docId}`);
  }
}

export async function deleteSupplyOrderInDb(supplyId: string): Promise<void> {
  const docId = sanitizeId(supplyId, '');
  if (!docId) return;
  try {
    await deleteDoc(doc(db, 'supplyOrders', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `supplyOrders/${docId}`);
  }
}

export async function closeDayInDb(params: {
  report: DailyReport;
  adminUid: string;
  tables: DiningTable[];
  kitchenOrderIds: string[];
  zeroCategorySales: CategorySale[];
  nextOrderNum: number;
  publicConfig: {
    accountName: string;
    baseUrl: string;
    promptPayConfigured: boolean;
    promptPayQrTemplate?: string;
  };
  dayResetToken: string;
  nextBusinessDate: string;
}): Promise<void> {
  const { report, adminUid, tables, kitchenOrderIds, zeroCategorySales, nextOrderNum, publicConfig, dayResetToken, nextBusinessDate } = params;
  const dateKey = /^\d{4}-\d{2}-\d{2}$/.test(report.dateKey) ? report.dateKey : getTodayDateKey();
  const reportRef = doc(db, 'dailyReports', dateKey);

  try {
    const existing = await getDoc(reportRef);
    const batch = writeBatch(db);
    const payload = {
      dateKey,
      monthKey: getMonthKeyFromDate(dateKey),
      revenue: Math.max(0, Math.min(100000000, Number(report.revenue) || 0)),
      orderCount: Math.max(0, Math.min(10000000, Math.round(Number(report.orderCount) || 0))),
      topDishCount: Math.max(0, Math.min(10000000, Math.round(Number(report.topDishCount) || 0))),
      totalExpenses: Math.max(0, Math.min(100000000, Number(report.totalExpenses) || 0)),
      totalSupplies: Math.max(0, Math.min(100000000, Number(report.totalSupplies) || 0)),
      netProfit: Math.max(-100000000, Math.min(100000000, Number(report.netProfit) || 0)),
      categorySales: report.categorySales.slice(0, 10),
      paymentCount: Math.max(0, Math.min(100000, Math.round(Number(report.paymentCount) || 0))),
      note: clampStr(report.note, 240),
      closedAtLabel: clampStr(report.closedAtLabel, 60) || 'ปิดยอดแล้ว',
      closedByUid: sanitizeId(adminUid, 'admin'),
      updatedAt: serverTimestamp(),
      ...(existing.exists() ? {} : { createdAt: serverTimestamp() }),
    };

    if (existing.exists()) {
      batch.update(reportRef, payload);
    } else {
      batch.set(reportRef, payload);
    }

    batch.update(doc(db, 'stats', 'daily'), {
      dailyRevenue: 0,
      orderCount: 0,
      topDishCount: 0,
      nextOrderNum: Math.max(1, nextOrderNum),
      categorySales: zeroCategorySales.slice(0, 10),
      seeded: true,
      updatedAt: serverTimestamp(),
    });

    for (const table of tables.slice(0, 50)) {
      batch.update(doc(db, 'tables', getTableDocId(table.id)), {
        status: 'free',
        orders: [],
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(
      doc(db, 'settings', 'public'),
      {
        accountName: clampStr(publicConfig.accountName, 80) || 'พอใจ คาเฟ่',
        baseUrl: clampStr(publicConfig.baseUrl, 300),
        promptPayConfigured: Boolean(publicConfig.promptPayConfigured),
        promptPayQrTemplate:
          typeof publicConfig.promptPayQrTemplate === 'string'
            ? clampStr(publicConfig.promptPayQrTemplate, 120)
            : '',
        dayResetToken: sanitizeId(dayResetToken, `rst-${Date.now()}`).slice(0, 64),
        businessDate: /^\d{4}-\d{2}-\d{2}$/.test(nextBusinessDate) ? nextBusinessDate : getTodayDateKey(),
        updatedAt: serverTimestamp(),
      },
      { merge: false }
    );

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'close_day_batch');
  }

  // Delete cleared kitchen tickets in bounded chunks so the kitchen display starts empty for the new day
  const uniqueIds = Array.from(new Set(kitchenOrderIds.map((id) => sanitizeId(id, '')).filter(Boolean)));
  for (let i = 0; i < uniqueIds.length; i += 25) {
    const chunk = uniqueIds.slice(i, i + 25);
    const delBatch = writeBatch(db);
    for (const orderId of chunk) {
      delBatch.delete(doc(db, 'kitchenOrders', orderId));
    }
    try {
      await delBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'kitchenOrders');
    }
  }
}

