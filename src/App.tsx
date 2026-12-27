import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BellOff, BellRing, Lock, Plus, QrCode, UtensilsCrossed } from 'lucide-react';
import {
  AppScreen,
  BillRequest,
  CartEntry,
  CategorySale,
  DailyReport,
  DiningTable,
  ExpenseItem,
  KitchenOrder,
  MenuItem,
  PaymentRecord,
  PromptPayConfig,
  SlipRecord,
  SupplyOrder,
  SupplyOrderStatus,
  ZoneName,
} from './types';
import {
  BASE_DAILY_REVENUE,
  BASE_ORDER_COUNT,
  BASE_SERVED_TOTAL,
  BASE_TOP_DISH_COUNT,
  INITIAL_CATEGORY_SALES,
  INITIAL_KITCHEN_ORDERS,
  INITIAL_MENU,
  INITIAL_PAYMENTS,
  INITIAL_TABLES,
  MENU_CATEGORIES,
} from './data/initialData';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, signInWithGoogle, signOutUser } from './firebase';
import {
  checkIsUserAdmin,
  closeDayInDb,
  createBillRequestInDb,
  createExpenseInDb,
  createKitchenOrderInDb,
  createMenuItemInDb,
  createPaymentInDb,
  createSupplyOrderInDb,
  createTableInDb,
  deleteExpenseInDb,
  deleteSlipMetadataInDb,
  deleteSupplyOrderInDb,
  generateUniqueBillRequestId,
  generateUniqueOrderId,
  generateUniquePaymentId,
  GUEST_UID,
  mergeKitchenTicketsIntoTables,
  normalizeDocToBillRequest,
  normalizeDocToDailyReport,
  normalizeDocToExpense,
  normalizeDocToMenu,
  normalizeDocToOrder,
  normalizeDocToPayment,
  normalizeDocToSlip,
  normalizeDocToSupplyOrder,
  normalizeDocToTable,
  saveSlipMetadataInDb,
  saveStoreSettingsInDb,
  seedInitialDataToFirestore,
  settleBillRequestInDb,
  syncMissingMenuItemsInDb,
  syncPublicPromptPayQrTemplateInDb,
  updateKitchenOrderInDb,
  updateMenuAvailabilityInDb,
  updateMenuItemInDb,
  updateStoreStatsInDb,
  updateSupplyOrderStatusInDb,
  updateTableInDb,
} from './services/firestoreService';
import { getMonthKeyFromDate, getTodayDateKey } from './utils/dateUtils';
import { generatePromptPayPayload } from './utils/promptpay';
import { deleteSavedSlip, fetchSavedSlips } from './utils/slipUpload';
import {
  fetchMobileAdminSnapshot,
  logoutMobileAdmin,
  pushAdminSnapshot,
  pushPaymentQrConfig,
} from './utils/mobileAdmin';
import {
  startKitchenAlarmLoop,
  stopKitchenAlarmLoop,
  unlockKitchenAudio,
} from './utils/kitchenAlarm';
import { OrderView } from './components/OrderView';
import { KitchenView } from './components/KitchenView';
import { TablesView } from './components/TablesView';
import { AdminView } from './components/AdminView';
import { MobileAdminModal } from './components/MobileAdminModal';

const STORAGE_KEY = 'porjai_cafe_state_v1';
const SCREEN_STORAGE_KEY = 'porjai_cafe_screen';
const ACTIVE_TABLE_STORAGE_KEY = 'porjai_cafe_active_table';
const QR_MODE_STORAGE_KEY = 'porjai_qr_mode';
const VALID_SCREENS: AppScreen[] = ['order', 'kitchen', 'tables', 'admin'];

function isValidScreen(value: string | null | undefined): value is AppScreen {
  return Boolean(value && VALID_SCREENS.includes(value as AppScreen));
}

function resolveInitialQrCustomerMode(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  const pageParam = params.get('page');
  if (pageParam === 'kitchen' || pageParam === 'tables' || pageParam === 'admin') {
    try {
      window.sessionStorage.removeItem(QR_MODE_STORAGE_KEY);
    } catch {
      // Ignore storage access errors
    }
    return false;
  }
  if (params.get('table')) {
    try {
      window.sessionStorage.setItem(QR_MODE_STORAGE_KEY, '1');
    } catch {
      // Ignore storage access errors
    }
    return true;
  }
  try {
    return window.sessionStorage.getItem(QR_MODE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function resolveInitialScreen(): AppScreen {
  if (typeof window === 'undefined') return 'order';
  const params = new URLSearchParams(window.location.search);
  const pageParam = params.get('page');
  if (isValidScreen(pageParam)) return pageParam;
  // Opening a table QR link without an explicit page always goes to ordering
  if (params.get('table')) return 'order';
  try {
    const savedSession = window.sessionStorage.getItem(SCREEN_STORAGE_KEY);
    if (isValidScreen(savedSession)) return savedSession;
    const savedLocal = window.localStorage.getItem(SCREEN_STORAGE_KEY);
    if (isValidScreen(savedLocal)) return savedLocal;
  } catch {
    // Ignore storage access errors
  }
  return 'order';
}

function updateUrlParams(updates: Record<string, string | null>) {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    for (const [key, val] of Object.entries(updates)) {
      if (val === null || val === '') {
        url.searchParams.delete(key);
      } else {
        url.searchParams.set(key, val);
      }
    }
    window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore URL update errors
  }
}

const DAY_RESET_TOKEN_KEY = 'porjai_day_reset_token';

interface PersistedState {
  menuItems: MenuItem[];
  tables: DiningTable[];
  kitchenOrders: KitchenOrder[];
  payments: PaymentRecord[];
  categorySales: CategorySale[];
  dailyRevenue: number;
  orderCount: number;
  topDishCount: number;
  nextOrderNum: number;
  promptPayConfig: PromptPayConfig;
  dailyReports: DailyReport[];
  expenses: ExpenseItem[];
  supplyOrders: SupplyOrder[];
  businessDate: string;
}

function getDefaultBaseUrl(): string {
  return typeof window !== 'undefined' ? window.location.origin : '';
}

function loadInitialState(): PersistedState {
  const defaults: PersistedState = {
    menuItems: INITIAL_MENU,
    tables: INITIAL_TABLES,
    kitchenOrders: INITIAL_KITCHEN_ORDERS,
    payments: INITIAL_PAYMENTS,
    categorySales: INITIAL_CATEGORY_SALES,
    dailyRevenue: BASE_DAILY_REVENUE,
    orderCount: BASE_ORDER_COUNT,
    topDishCount: BASE_TOP_DISH_COUNT,
    nextOrderNum: 1046,
    promptPayConfig: {
      promptPayId: '',
      accountName: 'พอใจ คาเฟ่',
      baseUrl: getDefaultBaseUrl(),
    },
    dailyReports: [],
    expenses: [],
    supplyOrders: [],
    businessDate: getTodayDateKey(),
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const rawMenu =
      Array.isArray(parsed.menuItems) && parsed.menuItems.length > 0
        ? parsed.menuItems
        : defaults.menuItems;
    const migratedMenuBase = rawMenu.map((item) => {
      if (item.img && item.img.includes('lh3.googleusercontent.com/aida/')) {
        const match = defaults.menuItems.find((d) => d.id === item.id || d.name === item.name);
        if (match) return { ...item, img: match.img };
      }
      return item;
    });
    let migratedMenu = migratedMenuBase;
    try {
      const hasAddedV4 = window.localStorage.getItem('porjai_menu_v4_added') === '1';
      if (!hasAddedV4) {
        const existingIds = new Set(migratedMenuBase.map((m) => m.id));
        const newDefaults = defaults.menuItems.filter((d) => d.id >= 18 && !existingIds.has(d.id));
        if (newDefaults.length > 0) {
          migratedMenu = [...migratedMenuBase, ...newDefaults].sort((a, b) => a.id - b.id);
        }
        window.localStorage.setItem('porjai_menu_v4_added', '1');
      }
    } catch {
      // Ignore storage errors
    }
    const rawCatSales =
      Array.isArray(parsed.categorySales) && parsed.categorySales.length > 0
        ? parsed.categorySales
        : defaults.categorySales;
    const catSalesMap = new Map(rawCatSales.map((cs) => [cs.category, cs.amount]));
    const mergedCatSales: CategorySale[] = MENU_CATEGORIES.map((cat) => ({
      category: cat,
      amount: catSalesMap.get(cat) ?? 0,
    }));
    const isGuestQr = resolveInitialQrCustomerMode();
    const rawTables =
      Array.isArray(parsed.tables) && parsed.tables.length > 0 ? parsed.tables : defaults.tables;
    const sanitizedTables = isGuestQr
      ? rawTables.map((t) =>
          t.status === 'free'
            ? { ...t, orders: [], billRequested: false, billRequestedAt: '' }
            : t
        )
      : rawTables;
    return {
      menuItems: migratedMenu,
      tables: sanitizedTables,
      kitchenOrders: isGuestQr
        ? []
        : Array.isArray(parsed.kitchenOrders)
          ? parsed.kitchenOrders
          : defaults.kitchenOrders,
      payments: Array.isArray(parsed.payments) ? parsed.payments : defaults.payments,
      categorySales: mergedCatSales,
      dailyRevenue: typeof parsed.dailyRevenue === 'number' ? parsed.dailyRevenue : defaults.dailyRevenue,
      orderCount: typeof parsed.orderCount === 'number' ? parsed.orderCount : defaults.orderCount,
      topDishCount: typeof parsed.topDishCount === 'number' ? parsed.topDishCount : defaults.topDishCount,
      nextOrderNum: typeof parsed.nextOrderNum === 'number' ? parsed.nextOrderNum : defaults.nextOrderNum,
      promptPayConfig: {
        promptPayId:
          typeof parsed.promptPayConfig?.promptPayId === 'string'
            ? parsed.promptPayConfig.promptPayId
            : defaults.promptPayConfig.promptPayId,
        accountName:
          typeof parsed.promptPayConfig?.accountName === 'string' &&
          parsed.promptPayConfig.accountName.trim()
            ? parsed.promptPayConfig.accountName
            : defaults.promptPayConfig.accountName,
        baseUrl:
          typeof parsed.promptPayConfig?.baseUrl === 'string' &&
          parsed.promptPayConfig.baseUrl.trim()
            ? parsed.promptPayConfig.baseUrl
            : defaults.promptPayConfig.baseUrl,
        dayResetToken:
          typeof parsed.promptPayConfig?.dayResetToken === 'string'
            ? parsed.promptPayConfig.dayResetToken
            : undefined,
        businessDate:
          typeof parsed.promptPayConfig?.businessDate === 'string'
            ? parsed.promptPayConfig.businessDate
            : undefined,
      },
      dailyReports: Array.isArray(parsed.dailyReports) ? parsed.dailyReports : [],
      expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
      supplyOrders: Array.isArray(parsed.supplyOrders) ? parsed.supplyOrders : [],
      businessDate:
        typeof parsed.businessDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.businessDate)
          ? parsed.businessDate
          : defaults.businessDate,
    };
  } catch {
    return defaults;
  }
}

const NAV_ITEMS: Array<{ id: AppScreen; label: string }> = [
  { id: 'order', label: 'สั่งอาหาร' },
  { id: 'kitchen', label: 'ห้องครัว' },
  { id: 'tables', label: 'QR โต๊ะ' },
  { id: 'admin', label: 'แอดมิน' },
];

export default function App() {
  const [initial] = useState<PersistedState>(() => loadInitialState());

  const [qrCustomerMode] = useState<boolean>(() => resolveInitialQrCustomerMode());
  const [screen, setScreen] = useState<AppScreen>(() => resolveInitialScreen());
  const [menuItems, setMenuItems] = useState<MenuItem[]>(initial.menuItems);
  const [tables, setTables] = useState<DiningTable[]>(initial.tables);
  const [kitchenOrders, setKitchenOrders] = useState<KitchenOrder[]>(initial.kitchenOrders);
  const [payments, setPayments] = useState<PaymentRecord[]>(initial.payments);
  const [categorySales, setCategorySales] = useState<CategorySale[]>(initial.categorySales);
  const [dailyReports, setDailyReports] = useState<DailyReport[]>(initial.dailyReports);
  const [expenses, setExpenses] = useState<ExpenseItem[]>(initial.expenses);
  const [supplyOrders, setSupplyOrders] = useState<SupplyOrder[]>(initial.supplyOrders);
  const [businessDate, setBusinessDate] = useState<string>(initial.businessDate);
  const [closingDay, setClosingDay] = useState(false);
  const [cartResetKey, setCartResetKey] = useState(0);
  const [dailyRevenue, setDailyRevenue] = useState<number>(initial.dailyRevenue);
  const [orderCount, setOrderCount] = useState<number>(initial.orderCount);
  const [topDishCount, setTopDishCount] = useState<number>(initial.topDishCount);
  const [nextOrderNum, setNextOrderNum] = useState<number>(initial.nextOrderNum);
  const [promptPayConfig, setPromptPayConfig] = useState<PromptPayConfig>(initial.promptPayConfig);
  const [slips, setSlips] = useState<SlipRecord[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [mobileAdminToken, setMobileAdminToken] = useState<string | null>(null);
  const [mobileAdminModalOpen, setMobileAdminModalOpen] = useState(false);
  const [mobileAdminSyncedAt, setMobileAdminSyncedAt] = useState<string | null>(null);
  const [mobileAdminSyncing, setMobileAdminSyncing] = useState(false);
  const logoTapRef = useRef<{ count: number; lastAt: number }>({ count: 0, lastAt: 0 });
  const isMobilePasswordAdmin = Boolean(mobileAdminToken) && !isAdmin;
  const isCustomerQrView = qrCustomerMode && !isAdmin && !mobileAdminToken;
  const effectiveScreen: AppScreen = isCustomerQrView ? 'order' : screen;
  const [isDbSeeded, setIsDbSeeded] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [syncingMenu, setSyncingMenu] = useState(false);
  const [alarmActive, setAlarmActive] = useState(false);
  const [alarmOrderIds, setAlarmOrderIds] = useState<string[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('porjai_kitchen_sound');
      if (saved === 'off') return false;
    } catch {
      // Ignore storage errors
    }
    return true;
  });

  useEffect(() => {
    fetchSavedSlips().then(setSlips);
  }, []);

  // Unlock Web Audio on first user gesture so incoming kitchen orders can ring immediately
  useEffect(() => {
    const handleUnlock = () => {
      void unlockKitchenAudio();
    };
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock);
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  // Ring continuously on any Admin/Staff screen (including Kitchen, QR Tables, Admin) until someone clicks Stop
  useEffect(() => {
    let cancelled = false;
    const isStaffActive = !isCustomerQrView && (isAdmin || isMobilePasswordAdmin);
    if ((effectiveScreen === 'kitchen' || isStaffActive) && alarmActive && soundEnabled) {
      void unlockKitchenAudio().then(() => {
        if (!cancelled) {
          startKitchenAlarmLoop();
        }
      });
    } else {
      stopKitchenAlarmLoop();
    }
    return () => {
      cancelled = true;
      stopKitchenAlarmLoop();
    };
  }, [effectiveScreen, alarmActive, soundEnabled, isCustomerQrView, isAdmin, isMobilePasswordAdmin]);

  const handleStopAlarm = () => {
    stopKitchenAlarmLoop();
    setAlarmActive(false);
    setAlarmOrderIds([]);
  };

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('porjai_kitchen_sound', next ? 'on' : 'off');
      } catch {
        // Ignore storage errors
      }
      if (next) {
        void unlockKitchenAudio();
        setToast('เปิดเสียงแจ้งเตือนห้องครัวแล้ว');
      } else {
        stopKitchenAlarmLoop();
        setToast('ปิดเสียงแจ้งเตือนห้องครัวแล้ว');
      }
      return next;
    });
  };

  const handleTestAlarm = () => {
    setSoundEnabled(true);
    try {
      window.localStorage.setItem('porjai_kitchen_sound', 'on');
    } catch {
      // Ignore storage errors
    }
    void unlockKitchenAudio().then(() => {
      setAlarmOrderIds([]);
      setAlarmActive(true);
    });
  };

  const seenOrderIdsRef = useRef<Set<string> | null>(null);
  const seenPaymentIdsRef = useRef<Set<string> | null>(null);
  const seenBillRequestIdsRef = useRef<Set<string> | null>(null);
  const syncedTableTicketKeysRef = useRef<Set<string>>(new Set());
  const prevActiveTableStatusRef = useRef<'active' | 'free' | null>(null);
  const isAdminRef = useRef(isAdmin);
  useEffect(() => {
    isAdminRef.current = isAdmin;
  }, [isAdmin]);
  const isMobileAdminRef = useRef(isMobilePasswordAdmin);
  useEffect(() => {
    isMobileAdminRef.current = isMobilePasswordAdmin;
  }, [isMobilePasswordAdmin]);
  const soundEnabledRef = useRef(soundEnabled);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);
  const [billRequests, setBillRequests] = useState<BillRequest[]>([]);

  const navigateToScreen = (nextScreen: AppScreen) => {
    if (isCustomerQrView && nextScreen !== 'order') return;
    setScreen(nextScreen);
    if (!isMobilePasswordAdmin) {
      try {
        window.sessionStorage.setItem(SCREEN_STORAGE_KEY, nextScreen);
        window.localStorage.setItem(SCREEN_STORAGE_KEY, nextScreen);
      } catch {
        // Ignore storage errors
      }
      updateUrlParams({ page: nextScreen });
    }
  };

  const handleLogoClick = () => {
    const now = Date.now();
    const prev = logoTapRef.current;
    const nextCount = now - prev.lastAt > 2500 ? 1 : prev.count + 1;
    logoTapRef.current = { count: nextCount, lastAt: now };

    if (nextCount >= 5) {
      logoTapRef.current = { count: 0, lastAt: 0 };
      if (isAdmin) {
        navigateToScreen('admin');
        setToast('เข้าสู่ระบบแอดมินอยู่แล้ว');
      } else {
        setMobileAdminModalOpen(true);
      }
      return;
    }

    if (!isCustomerQrView && nextCount === 1) {
      navigateToScreen('order');
    }
  };

  const handleMobileAdminAuthenticated = (token: string, mode: 'setup' | 'login') => {
    setMobileAdminToken(token);
    setMobileAdminModalOpen(false);
    setScreen('admin');
    setToast(
      mode === 'setup'
        ? 'ตั้งรหัสผ่านและเปิดโหมดแอดมินมือถือแล้ว'
        : 'เข้าสู่โหมดแอดมินมือถือเรียบร้อย'
    );
  };

  const handleExitMobileAdmin = () => {
    void logoutMobileAdmin();
    setMobileAdminToken(null);
    setMobileAdminSyncedAt(null);
    if (qrCustomerMode) {
      setScreen('order');
    }
    setToast('ออกจากโหมดแอดมินมือถือแล้ว');
  };

  // Sync URL with the resolved initial screen so refreshes always stay on the exact same page
  useEffect(() => {
    if (qrCustomerMode) return;
    try {
      window.sessionStorage.setItem(SCREEN_STORAGE_KEY, screen);
      window.localStorage.setItem(SCREEN_STORAGE_KEY, screen);
    } catch {
      // Ignore storage errors
    }
    updateUrlParams({ page: screen });
  }, []);

  // Track Google authentication state & admin role
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      const adminFlag = await checkIsUserAdmin(nextUser);
      setIsAdmin(adminFlag);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  // Real-time public catalog sync (menu availability, tables, public settings) for all devices including mobile guests
  useEffect(() => {
    const unsubs: Array<() => void> = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'menuItems'), where('isPublic', '==', true), limit(120)),
        (snap) => {
          if (snap.empty) return;
          setMenuItems(
            snap.docs.map((d) => normalizeDocToMenu(d.data())).sort((a, b) => a.id - b.id)
          );
        },
        () => {
          // Storefront gracefully stays on local catalog if not seeded yet
        }
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'tables'), where('isPublic', '==', true), limit(50)),
        (snap) => {
          if (snap.empty) return;
          const dbTables = snap.docs
            .map((d) => normalizeDocToTable(d.data()))
            .sort((a, b) => a.id - b.id);
          setTables(dbTables);

          // On guest/customer devices (never on Admin or Mobile Password Admin), clear stale cached tickets for closed (free) tables
          // Preserve freshly submitted local tickets (< 20s old) while waiting for Admin to flip the table to active
          if (!isAdminRef.current && !isMobileAdminRef.current) {
            const freeTableIds = new Set(
              dbTables.filter((t) => t.status === 'free').map((t) => t.id)
            );
            if (freeTableIds.size > 0) {
              const nowMs = Date.now();
              setKitchenOrders((prev) => {
                const kept = prev.filter((o) => {
                  if (!freeTableIds.has(o.tableId)) return true;
                  const ageMs = o.createdAt ? nowMs - Date.parse(o.createdAt) : Infinity;
                  return Number.isFinite(ageMs) && ageMs >= 0 && ageMs < 20000;
                });
                return kept.length === prev.length ? prev : kept;
              });
              setBillRequests((prev) =>
                prev.some((r) => freeTableIds.has(r.tableId))
                  ? prev.filter((r) => !freeTableIds.has(r.tableId))
                  : prev
              );
              try {
                freeTableIds.forEach((id) => {
                  window.localStorage.removeItem(`porjai_cart_table_${id}`);
                });
              } catch {
                // Ignore storage errors
              }
            }
          }
        },
        () => {
          // Storefront gracefully stays on local tables if not seeded yet
        }
      )
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'public'),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          const nextResetToken =
            typeof data.dayResetToken === 'string' ? data.dayResetToken.trim() : '';
          const nextBizDate =
            typeof data.businessDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.businessDate)
              ? data.businessDate
              : '';
          if (nextBizDate) {
            setBusinessDate(nextBizDate);
          }
          if (nextResetToken) {
            let prevToken = '';
            try {
              prevToken = window.localStorage.getItem(DAY_RESET_TOKEN_KEY) || '';
            } catch {
              // Ignore storage errors
            }
            if (prevToken !== nextResetToken) {
              try {
                window.localStorage.setItem(DAY_RESET_TOKEN_KEY, nextResetToken);
              } catch {
                // Ignore storage errors
              }
              setCart({});
              setCartResetKey((k) => k + 1);
            }
          }
          setPromptPayConfig((prev) => ({
            ...prev,
            accountName:
              typeof data.accountName === 'string' && data.accountName.trim()
                ? data.accountName
                : prev.accountName,
            baseUrl:
              typeof data.baseUrl === 'string' && data.baseUrl.trim()
                ? data.baseUrl
                : prev.baseUrl,
            promptPayQrTemplate:
              typeof data.promptPayQrTemplate === 'string'
                ? data.promptPayQrTemplate
                : prev.promptPayQrTemplate,
            ...(nextResetToken ? { dayResetToken: nextResetToken } : {}),
            ...(nextBizDate ? { businessDate: nextBizDate } : {}),
          }));
        },
        () => {
          // Ignore before initial seed
        }
      )
    );

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, []);

  // Live Firestore sync for authenticated users (admin gets full store; verified customer gets own orders/payments)
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsubs: Array<() => void> = [];

    if (isAdmin) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'menuItems'), limit(120)),
          (snap) => {
            if (snap.empty) return;
            setMenuItems(snap.docs.map((d) => normalizeDocToMenu(d.data())).sort((a, b) => a.id - b.id));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'menuItems')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'tables'), limit(50)),
          (snap) => {
            if (snap.empty) return;
            setTables(snap.docs.map((d) => normalizeDocToTable(d.data())).sort((a, b) => a.id - b.id));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'tables')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'kitchenOrders'), orderBy('createdAt', 'desc'), limit(50)),
          (snap) => {
            if (snap.empty) {
              seenOrderIdsRef.current = new Set();
              setKitchenOrders([]);
              return;
            }
            const incomingOrders = snap.docs.map((d) => normalizeDocToOrder(d.data()));
            if (seenOrderIdsRef.current !== null) {
              const newCookingOrders = incomingOrders.filter(
                (o) => o.status === 'cooking' && !seenOrderIdsRef.current!.has(o.id)
              );
              if (newCookingOrders.length > 0) {
                const newestCooking = newCookingOrders[0];
                setToast(`ออเดอร์ใหม่ #${newestCooking.id} · ${newestCooking.table}`);
                setAlarmOrderIds((prev) => {
                  const merged = new Set([...newCookingOrders.map((o) => o.id), ...prev]);
                  return Array.from(merged);
                });
                setAlarmActive(true);
                if (soundEnabledRef.current) {
                  void unlockKitchenAudio().then(() => {
                    startKitchenAlarmLoop();
                  });
                }
              }
            }
            seenOrderIdsRef.current = new Set(incomingOrders.map((o) => o.id));
            setKitchenOrders(incomingOrders);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'kitchenOrders')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(50)),
          (snap) => {
            if (snap.empty) {
              seenPaymentIdsRef.current = new Set();
              return;
            }
            const incomingPayments = snap.docs.map((d) => normalizeDocToPayment(d.data()));
            if (seenPaymentIdsRef.current !== null) {
              const newestPayment = incomingPayments.find(
                (p) => !seenPaymentIdsRef.current!.has(p.id)
              );
              if (newestPayment) {
                setToast(
                  `รับชำระเงินใหม่ #${newestPayment.orderId} · ฿${newestPayment.amount.toLocaleString('en-US')}`
                );
              }
            }
            seenPaymentIdsRef.current = new Set(incomingPayments.map((p) => p.id));
            setPayments(incomingPayments);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'payments')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'slips'), orderBy('createdAt', 'desc'), limit(50)),
          (snap) => {
            if (snap.empty) return;
            const dbSlips = snap.docs.map((d) => normalizeDocToSlip(d.data()));
            setSlips(dbSlips);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'slips')
        )
      );
      unsubs.push(
        onSnapshot(
          doc(db, 'settings', 'store'),
          (snap) => {
            if (!snap.exists()) return;
            const data = snap.data();
            setPromptPayConfig((prev) => ({
              promptPayId: typeof data.promptPayId === 'string' ? data.promptPayId : prev.promptPayId,
              accountName: typeof data.accountName === 'string' && data.accountName.trim() ? data.accountName : prev.accountName,
              baseUrl: typeof data.baseUrl === 'string' && data.baseUrl.trim() ? data.baseUrl : prev.baseUrl,
            }));
          },
          (err) => handleFirestoreError(err, OperationType.GET, 'settings/store')
        )
      );
      unsubs.push(
        onSnapshot(
          doc(db, 'stats', 'daily'),
          (snap) => {
            if (!snap.exists()) {
              setIsDbSeeded(false);
              return;
            }
            const data = snap.data();
            setIsDbSeeded(data.seeded === true);
            if (typeof data.dailyRevenue === 'number') setDailyRevenue(data.dailyRevenue);
            if (typeof data.orderCount === 'number') setOrderCount(data.orderCount);
            if (typeof data.topDishCount === 'number') setTopDishCount(data.topDishCount);
            if (typeof data.nextOrderNum === 'number') setNextOrderNum(data.nextOrderNum);
            if (Array.isArray(data.categorySales) && data.categorySales.length > 0) {
              const incoming = data.categorySales as CategorySale[];
              const catMap = new Map(incoming.map((cs) => [cs.category, cs.amount]));
              setCategorySales(
                MENU_CATEGORIES.map((cat) => ({
                  category: cat,
                  amount: catMap.get(cat) ?? 0,
                }))
              );
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, 'stats/daily')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'dailyReports'), orderBy('dateKey', 'desc'), limit(90)),
          (snap) => {
            setDailyReports(snap.docs.map((d) => normalizeDocToDailyReport(d.data())));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'dailyReports')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'expenses'), orderBy('dateKey', 'desc'), limit(150)),
          (snap) => {
            setExpenses(snap.docs.map((d) => normalizeDocToExpense(d.data())));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'expenses')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'supplyOrders'), orderBy('dateKey', 'desc'), limit(150)),
          (snap) => {
            setSupplyOrders(snap.docs.map((d) => normalizeDocToSupplyOrder(d.data())));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'supplyOrders')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'billRequests'), where('status', '==', 'requested'), limit(30)),
          (snap) => {
            const incoming = snap.docs.map((d) => normalizeDocToBillRequest(d.data()));
            if (seenBillRequestIdsRef.current !== null) {
              const newReqs = incoming.filter((r) => !seenBillRequestIdsRef.current!.has(r.id));
              if (newReqs.length > 0) {
                const newest = newReqs[0];
                setToast(
                  `${newest.tableName} จบรายการ / ขอเช็คบิล · ฿${newest.totalAmount.toLocaleString('en-US')}`
                );
                setAlarmActive(true);
              }
            }
            seenBillRequestIdsRef.current = new Set(incoming.map((r) => r.id));
            setBillRequests(incoming);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'billRequests')
        )
      );
    } else if (user?.emailVerified) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'kitchenOrders'), where('createdByUid', '==', uid), limit(30)),
          (snap) => {
            if (snap.empty) return;
            setKitchenOrders(snap.docs.map((d) => normalizeDocToOrder(d.data())));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'kitchenOrders')
        )
      );
    }

    return () => {
      for (const unsub of unsubs) unsub();
    };
  }, [authReady, uid, isAdmin, user?.emailVerified]);

  // Live merged tables: reflects incoming mobile QR cooking orders and bill requests immediately
  const displayTables = useMemo(() => {
    const merged = mergeKitchenTicketsIntoTables(tables, kitchenOrders).nextTables;
    const requestedTableIds = new Set(
      billRequests.filter((r) => r.status === 'requested').map((r) => r.tableId)
    );
    return merged.map((t) =>
      requestedTableIds.has(t.id) && !t.billRequested
        ? { ...t, status: 'active' as const, billRequested: true }
        : t
    );
  }, [tables, kitchenOrders, billRequests]);

  // Admin automatically reconciles incoming guest QR orders & bill requests back to Firestore tables
  useEffect(() => {
    if (!authReady || !isAdmin || !isDbSeeded) return;
    const { changedTables } = mergeKitchenTicketsIntoTables(tables, kitchenOrders);
    const requestedTableIds = new Set(
      billRequests.filter((r) => r.status === 'requested').map((r) => r.tableId)
    );

    for (const updated of changedTables) {
      const orderKey = `${updated.id}:${updated.orders.map((o) => o.orderId ?? o.name).join(',')}`;
      if (syncedTableTicketKeysRef.current.has(orderKey)) continue;
      syncedTableTicketKeysRef.current.add(orderKey);
      const shouldBill = requestedTableIds.has(updated.id) || Boolean(updated.billRequested);
      void updateTableInDb({
        ...updated,
        billRequested: shouldBill,
        billRequestedAt: shouldBill
          ? updated.billRequestedAt ||
            new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })
          : '',
      });
    }

    for (const table of tables) {
      if (requestedTableIds.has(table.id) && (!table.billRequested || table.status !== 'active')) {
        const billKey = `bill:${table.id}`;
        if (syncedTableTicketKeysRef.current.has(billKey)) continue;
        syncedTableTicketKeysRef.current.add(billKey);
        const latest = changedTables.find((c) => c.id === table.id) ?? table;
        void updateTableInDb({
          ...latest,
          status: 'active',
          billRequested: true,
          billRequestedAt: new Date().toLocaleTimeString('th-TH', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        });
      } else if (!requestedTableIds.has(table.id)) {
        syncedTableTicketKeysRef.current.delete(`bill:${table.id}`);
      }
    }
  }, [authReady, isAdmin, isDbSeeded, tables, kitchenOrders, billRequests]);

  // Verified Google Admin pushes a sanitized live snapshot (without promptPayId) so password-unlocked mobile admin stays in sync
  useEffect(() => {
    if (!authReady || !isAdmin || !user) return;
    const timer = window.setTimeout(() => {
      user
        .getIdToken()
        .then((idToken) =>
          pushAdminSnapshot(idToken, {
            menuItems,
            tables: displayTables,
            kitchenOrders,
            payments,
            categorySales,
            dailyRevenue,
            orderCount,
            topDishCount,
            slips,
            dailyReports,
            expenses,
            supplyOrders,
            businessDate,
          })
        )
        .catch(() => {
          // Non-blocking sync
        });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [
    authReady,
    isAdmin,
    user,
    menuItems,
    displayTables,
    kitchenOrders,
    payments,
    categorySales,
    dailyRevenue,
    orderCount,
    topDishCount,
    slips,
    dailyReports,
    expenses,
    supplyOrders,
    businessDate,
  ]);

  // Verified Google Admin syncs PromptPay ID to server and public QR template to Firestore so guest mobile QR always renders
  const lastSyncedQrTemplateRef = useRef<string | null>(null);
  useEffect(() => {
    if (!authReady || !isAdmin || !user) return;
    let cancelled = false;
    user
      .getIdToken()
      .then((idToken) => {
        if (cancelled) return;
        return pushPaymentQrConfig(idToken, {
          promptPayId: promptPayConfig.promptPayId,
          accountName: promptPayConfig.accountName,
        });
      })
      .catch(() => {
        // Non-blocking fallback
      });

    const cleanedId = promptPayConfig.promptPayId.replace(/\D/g, '');
    const expectedTemplate = cleanedId ? generatePromptPayPayload(cleanedId) || '' : '';
    const currentTemplate = promptPayConfig.promptPayQrTemplate ?? '';
    if (
      isDbSeeded &&
      expectedTemplate &&
      currentTemplate !== expectedTemplate &&
      lastSyncedQrTemplateRef.current !== expectedTemplate
    ) {
      lastSyncedQrTemplateRef.current = expectedTemplate;
      void syncPublicPromptPayQrTemplateInDb(cleanedId).catch(() => {
        lastSyncedQrTemplateRef.current = null;
      });
    }
    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    isAdmin,
    user,
    isDbSeeded,
    promptPayConfig.promptPayId,
    promptPayConfig.accountName,
    promptPayConfig.promptPayQrTemplate,
  ]);

  // Refresh live synced snapshot while viewing in password-unlocked mobile admin mode
  const refreshMobileAdminSnapshot = useCallback(async () => {
    if (!mobileAdminToken || isAdmin) return;
    setMobileAdminSyncing(true);
    try {
      const snap = await fetchMobileAdminSnapshot(mobileAdminToken);
      setMobileAdminSyncedAt(snap.syncedAt);
      if (snap.syncedAt) {
        if (snap.menuItems.length > 0) setMenuItems(snap.menuItems);
        if (snap.tables.length > 0) setTables(snap.tables);

        // Detect brand-new incoming cooking orders on Mobile Password Admin and trigger alarm
        const incomingOrders = snap.kitchenOrders ?? [];
        if (seenOrderIdsRef.current !== null) {
          const newCooking = incomingOrders.filter(
            (o) => o.status === 'cooking' && !seenOrderIdsRef.current!.has(o.id)
          );
          if (newCooking.length > 0) {
            const newest = newCooking[0];
            setToast(`ออเดอร์ใหม่ #${newest.id} · ${newest.table}`);
            setAlarmOrderIds((prev) => {
              const merged = new Set([...newCooking.map((o) => o.id), ...prev]);
              return Array.from(merged);
            });
            setAlarmActive(true);
            if (soundEnabledRef.current) {
              void unlockKitchenAudio().then(() => {
                startKitchenAlarmLoop();
              });
            }
          }
        }
        seenOrderIdsRef.current = new Set(incomingOrders.map((o) => o.id));
        setKitchenOrders(incomingOrders);

        setPayments(snap.payments);
        if (snap.categorySales.length > 0) setCategorySales(snap.categorySales);
        setDailyRevenue(snap.dailyRevenue);
        setOrderCount(snap.orderCount);
        setTopDishCount(snap.topDishCount);
        setDailyReports(snap.dailyReports ?? []);
        setExpenses(snap.expenses ?? []);
        setSupplyOrders(snap.supplyOrders ?? []);
        if (snap.businessDate) setBusinessDate(snap.businessDate);
      }
      if (snap.slips.length > 0) {
        setSlips(snap.slips);
      }
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        setMobileAdminToken(null);
        setMobileAdminSyncedAt(null);
        if (qrCustomerMode) setScreen('order');
        setToast('เซสชันแอดมินมือถือหมดอายุ กรุณาเข้าสู่ระบบใหม่');
      }
    } finally {
      setMobileAdminSyncing(false);
    }
  }, [mobileAdminToken, isAdmin, qrCustomerMode]);

  useEffect(() => {
    if (!isMobilePasswordAdmin) return;
    void refreshMobileAdminSnapshot();
    const interval = window.setInterval(() => {
      void refreshMobileAdminSnapshot();
    }, 2000);
    return () => window.clearInterval(interval);
  }, [isMobilePasswordAdmin, refreshMobileAdminSnapshot]);

  const [activeTableId, setActiveTableId] = useState<number>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('table');
    if (code) {
      const matched = initial.tables.find((t) => t.code.toLowerCase() === code.toLowerCase());
      if (matched) return matched.id;
    }
    try {
      const saved = Number(window.localStorage.getItem(ACTIVE_TABLE_STORAGE_KEY));
      if (Number.isFinite(saved) && initial.tables.some((t) => t.id === saved)) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 4;
  });

  const handleSelectTable = (tableId: number) => {
    setActiveTableId(tableId);
    try {
      window.localStorage.setItem(ACTIVE_TABLE_STORAGE_KEY, String(tableId));
    } catch {
      // Ignore storage errors
    }
    const matched = tables.find((t) => t.id === tableId);
    if (matched) {
      updateUrlParams({ table: matched.code });
    }
  };

  // Load saved cart only if the current table is already open (active); start empty when table is free
  const [cart, setCart] = useState<Record<number, CartEntry>>(() => {
    try {
      const targetTable = initial.tables.find((t) => t.id === activeTableId);
      if (targetTable?.status === 'active') {
        const rawCart = window.localStorage.getItem(`porjai_cart_table_${activeTableId}`);
        if (rawCart) {
          const parsed = JSON.parse(rawCart) as Record<number, CartEntry>;
          if (parsed && typeof parsed === 'object') return parsed;
        }
      } else {
        window.localStorage.removeItem(`porjai_cart_table_${activeTableId}`);
      }
    } catch {
      // Ignore storage errors
    }
    return {};
  });

  // Restore or clear cart when switching tables: remember cart while open (active), clear while closed (free)
  const lastCartTableIdRef = useRef<number>(activeTableId);
  useEffect(() => {
    if (lastCartTableIdRef.current === activeTableId) return;
    lastCartTableIdRef.current = activeTableId;
    const targetTable = tables.find((t) => t.id === activeTableId);
    if (targetTable?.status === 'active') {
      try {
        const rawCart = window.localStorage.getItem(`porjai_cart_table_${activeTableId}`);
        if (rawCart) {
          const parsed = JSON.parse(rawCart) as Record<number, CartEntry>;
          if (parsed && typeof parsed === 'object') {
            setCart(parsed);
            return;
          }
        }
      } catch {
        // Ignore storage errors
      }
      setCart({});
    } else {
      setCart({});
      setCartResetKey((k) => k + 1);
      try {
        window.localStorage.removeItem(`porjai_cart_table_${activeTableId}`);
      } catch {
        // Ignore storage errors
      }
    }
  }, [activeTableId, tables]);

  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [addTableModalOpen, setAddTableModalOpen] = useState(false);
  const [addMenuModalOpen, setAddMenuModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    const payload: PersistedState = {
      menuItems,
      tables,
      kitchenOrders,
      payments,
      categorySales,
      dailyRevenue,
      orderCount,
      topDishCount,
      nextOrderNum,
      promptPayConfig,
      dailyReports,
      expenses,
      supplyOrders,
      businessDate,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    menuItems,
    tables,
    kitchenOrders,
    payments,
    categorySales,
    dailyRevenue,
    orderCount,
    topDishCount,
    nextOrderNum,
    promptPayConfig,
    dailyReports,
    expenses,
    supplyOrders,
    businessDate,
  ]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeTable = useMemo(
    () => displayTables.find((t) => t.id === activeTableId) ?? displayTables[0],
    [displayTables, activeTableId]
  );

  // Remember in-progress cart while the table is open (active); remove saved cart once cleared/closed
  useEffect(() => {
    if (!activeTable) return;
    try {
      const key = `porjai_cart_table_${activeTable.id}`;
      if (activeTable.status === 'active' && Object.keys(cart).length > 0) {
        window.localStorage.setItem(key, JSON.stringify(cart));
      } else {
        window.localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
  }, [cart, activeTable]);

  // Detect when staff closes/settles the guest's table remotely (or table loads as free) and cleanly reset stale state
  useEffect(() => {
    if (!activeTable) return;
    const prevStatus = prevActiveTableStatusRef.current;
    prevActiveTableStatusRef.current = activeTable.status;
    if (prevStatus === 'active' && activeTable.status === 'free' && effectiveScreen === 'order') {
      setCart({});
      setCartResetKey((k) => k + 1);
      setKitchenOrders((prev) =>
        isAdmin ? prev : prev.filter((o) => o.tableId !== activeTable.id)
      );
      setBillRequests((prev) => prev.filter((r) => r.tableId !== activeTable.id));
      setToast(`ปิดบิล${activeTable.name}เรียบร้อยแล้ว ขอบคุณที่ใช้บริการครับ`);
    }
  }, [activeTable, effectiveScreen, isAdmin]);

  const handleChangeQty = (menuId: number, delta: number) => {
    setCart((prev) => {
      const current = prev[menuId] ?? { qty: 0, note: '' };
      const nextQty = Math.max(0, current.qty + delta);
      if (nextQty === 0) {
        const rest = { ...prev };
        delete rest[menuId];
        return rest;
      }
      return { ...prev, [menuId]: { ...current, qty: nextQty } };
    });
  };

  const handleChangeNote = (menuId: number, note: string) => {
    setCart((prev) => {
      const current = prev[menuId];
      if (!current) return prev;
      return { ...prev, [menuId]: { ...current, note } };
    });
  };

  const handleSendToKitchen = (): string | null => {
    const orderedEntries = menuItems
      .map((item) => ({ item, entry: cart[item.id] }))
      .filter(({ entry }) => entry && entry.qty > 0);

    if (orderedEntries.length === 0 || !activeTable) return null;

    const orderId = generateUniqueOrderId(isAdmin && isDbSeeded, nextOrderNum);
    if (isAdmin && isDbSeeded) {
      setNextOrderNum((n) => n + 1);
    }

    const ticketItems = orderedEntries.map(({ item, entry }, idx) => ({
      id: `${orderId}-${idx}-${Date.now()}`,
      name: item.name,
      note: entry.note.trim(),
      qty: entry.qty,
      done: false,
      price: item.price,
      category: item.category,
    }));

    const newTicket: KitchenOrder = {
      id: orderId,
      table: activeTable.name,
      tableId: activeTable.id,
      createdAt: new Date().toISOString(),
      timeLabel: 'เมื่อสักครู่',
      status: 'cooking',
      items: ticketItems,
    };

    const isTableAlreadyOpen = activeTable.status === 'active';
    const addedOrders = orderedEntries.map(({ item, entry }) => ({
      orderId,
      menuId: item.id,
      name: item.name,
      qty: entry.qty,
      price: item.price,
      status: 'กำลังปรุง' as const,
      note: entry.note.trim() || undefined,
    }));

    setKitchenOrders((prev) =>
      isTableAlreadyOpen
        ? [newTicket, ...prev]
        : [newTicket, ...prev.filter((o) => o.tableId !== activeTable.id)]
    );

    setTables((prev) =>
      prev.map((t) => {
        if (t.id !== activeTable.id) return t;
        return {
          ...t,
          status: 'active',
          billRequested: false,
          billRequestedAt: '',
          orders: isTableAlreadyOpen ? [...t.orders, ...addedOrders] : addedOrders,
        };
      })
    );

    const padThaiOrdered = orderedEntries.find(({ item }) => item.id === 1);
    if (padThaiOrdered) {
      setTopDishCount((c) => c + padThaiOrdered.entry.qty);
    }

    setCart({});
    try {
      window.localStorage.removeItem(`porjai_cart_table_${activeTable.id}`);
    } catch {
      // Ignore storage errors
    }
    setToast(`ส่งออร์เดอร์ #${orderId} เรียบร้อยแล้ว`);

    const actorUid = user?.emailVerified ? user.uid : GUEST_UID;
    createKitchenOrderInDb(newTicket, actorUid)
      .then(() => {
        if (isAdmin && isDbSeeded) {
          const updatedTable = displayTables.find((t) => t.id === activeTable.id);
          if (updatedTable) {
            const addedOrders = orderedEntries.map(({ item, entry }) => ({
              orderId,
              menuId: item.id,
              name: item.name,
              qty: entry.qty,
              price: item.price,
              status: 'กำลังปรุง' as const,
              note: entry.note.trim() || undefined,
            }));
            syncedTableTicketKeysRef.current.add(
              `${updatedTable.id}:${[...updatedTable.orders, ...addedOrders].map((o) => o.orderId ?? o.name).join(',')}`
            );
            void updateTableInDb({
              ...updatedTable,
              status: 'active',
              billRequested: false,
              billRequestedAt: '',
              orders: [...updatedTable.orders, ...addedOrders],
            });
          }
          void updateStoreStatsInDb({
            nextOrderNum: nextOrderNum + 1,
            ...(padThaiOrdered ? { topDishCount: topDishCount + padThaiOrdered.entry.qty } : {}),
          });
        }
      })
      .catch(() => {
        setToast('ส่งออเดอร์ในเครื่องแล้ว (กรุณาให้แอดมินกดนำเข้าข้อมูลเริ่มต้นลง Firebase เพื่อซิงก์ข้ามเครื่อง)');
      });

    return orderId;
  };

  const handleConfirmPayment = (
    amount: number,
    existingOrderId?: string,
    slip?: { url: string; fileName: string; record?: SlipRecord }
  ) => {
    if (amount <= 0 || !activeTable) return;

    const orderId = existingOrderId || generateUniqueOrderId(isAdmin && isDbSeeded, nextOrderNum);
    if (!existingOrderId && isAdmin && isDbSeeded) {
      setNextOrderNum((n) => n + 1);
    }

    const timeNow = new Date().toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const newPayment: PaymentRecord = {
      id: generateUniquePaymentId(),
      orderId,
      table: activeTable.name,
      method: slip?.url ? 'PromptPay QR (แนบสลิป)' : 'PromptPay QR',
      amount,
      status: 'ชำระแล้ว',
      timestamp: `เวลา ${timeNow}`,
      slipUrl: slip?.url,
      slipFileName: slip?.fileName,
    };

    if (slip?.record) {
      setSlips((prev) => [slip.record!, ...prev.filter((s) => s.fileName !== slip.record!.fileName)]);
    }

    setPayments((prev) => [newPayment, ...prev]);
    setDailyRevenue((r) => r + amount);
    setOrderCount((c) => c + 1);

    // Attribute revenue to category sales from cart if present
    const cartEntries = menuItems
      .map((item) => ({ item, entry: cart[item.id] }))
      .filter(({ entry }) => entry && entry.qty > 0);

    if (cartEntries.length > 0) {
      setCategorySales((prev) =>
        prev.map((cs) => {
          const delta = cartEntries
            .filter(({ item }) => item.category === cs.category)
            .reduce((sum, { item, entry }) => sum + item.price * entry.qty, 0);
          return delta > 0 ? { ...cs, amount: cs.amount + delta } : cs;
        })
      );
      setCart({});
    } else if (activeTable.orders.length > 0) {
      setCategorySales((prev) =>
        prev.map((cs) => {
          const delta = activeTable.orders.reduce((sum, order) => {
            const matched = menuItems.find((m) => m.name === order.name);
            return matched?.category === cs.category ? sum + order.qty * order.price : sum;
          }, 0);
          return delta > 0 ? { ...cs, amount: cs.amount + delta } : cs;
        })
      );
    }

    const nextCategorySales =
      cartEntries.length > 0
        ? categorySales.map((cs) => {
            const delta = cartEntries
              .filter(({ item }) => item.category === cs.category)
              .reduce((sum, { item, entry }) => sum + item.price * entry.qty, 0);
            return delta > 0 ? { ...cs, amount: cs.amount + delta } : cs;
          })
        : activeTable.orders.length > 0
          ? categorySales.map((cs) => {
              const delta = activeTable.orders.reduce((sum, order) => {
                const matched = menuItems.find((m) => m.name === order.name);
                return matched?.category === cs.category ? sum + order.qty * order.price : sum;
              }, 0);
              return delta > 0 ? { ...cs, amount: cs.amount + delta } : cs;
            })
          : categorySales;

    const actorUid = user?.emailVerified ? user.uid : GUEST_UID;
    createPaymentInDb(newPayment, actorUid)
      .then(() => {
        if (slip?.record) {
          void saveSlipMetadataInDb(slip.record, actorUid);
        }
        if (isAdmin && isDbSeeded) {
          void updateStoreStatsInDb({
            dailyRevenue: dailyRevenue + amount,
            orderCount: orderCount + 1,
            nextOrderNum: existingOrderId ? nextOrderNum : nextOrderNum + 1,
            categorySales: nextCategorySales,
          });
        }
      })
      .catch(() => {
        setToast('บันทึกการชำระเงินในเครื่องแล้ว (ไม่สามารถซิงก์ Firebase ได้ชั่วคราว)');
      });

    setToast(`บันทึกการชำระเงิน ฿${amount.toLocaleString('en-US')} เรียบร้อยแล้ว`);
  };

  const handleToggleKitchenItem = (orderId: string, itemId: string) => {
    setKitchenOrders((prev) =>
      prev.map((order) => {
        if (order.id !== orderId || order.status === 'served') return order;
        const updatedItems = order.items.map((item) =>
          item.id === itemId ? { ...item, done: !item.done } : item
        );
        const toggled = updatedItems.find((i) => i.id === itemId);
        if (toggled) {
          setTables((tblPrev) =>
            tblPrev.map((t) => {
              if (t.id !== order.tableId) return t;
              let matchedOnce = false;
              return {
                ...t,
                orders: t.orders.map((o) => {
                  if (!matchedOnce && o.name === toggled.name) {
                    matchedOnce = true;
                    return { ...o, status: toggled.done ? 'เสิร์ฟแล้ว' : 'กำลังปรุง' };
                  }
                  return o;
                }),
              };
            })
          );
        }
        return { ...order, items: updatedItems };
      })
    );
    const existingOrder = kitchenOrders.find((o) => o.id === orderId);
    if (isAdmin && isDbSeeded && existingOrder && existingOrder.status !== 'served') {
      const nextItems = existingOrder.items.map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item
      );
      void updateKitchenOrderInDb({ ...existingOrder, items: nextItems });
    }
  };

  const handleMarkOrderServed = (orderId: string) => {
    const target = kitchenOrders.find((o) => o.id === orderId);
    if (!target) return;

    setKitchenOrders((prev) =>
      prev.map((order) =>
        order.id === orderId
          ? {
              ...order,
              status: 'served',
              items: order.items.map((i) => ({ ...i, done: true })),
            }
          : order
      )
    );

    setTables((prev) =>
      prev.map((t) =>
        t.id === target.tableId
          ? {
              ...t,
              orders: t.orders.map((o) => ({ ...o, status: 'เสิร์ฟแล้ว' })),
            }
          : t
      )
    );

    if (isAdmin && isDbSeeded) {
      void updateKitchenOrderInDb({
        ...target,
        status: 'served',
        items: target.items.map((i) => ({ ...i, done: true })),
      });
      const targetTable = tables.find((t) => t.id === target.tableId);
      if (targetTable) {
        void updateTableInDb({
          ...targetTable,
          orders: targetTable.orders.map((o) => ({ ...o, status: 'เสิร์ฟแล้ว' })),
        });
      }
    }

    setToast(`ยืนยันส่งอาหาร ${target.table} เรียบร้อย`);
  };

  const handleOpenTable = (tableId: number) => {
    const currentTable = displayTables.find((t) => t.id === tableId);
    if (!currentTable) return;
    setTables((prev) =>
      prev.map((t) =>
        t.id === tableId ? { ...t, status: 'active', billRequested: false, billRequestedAt: '' } : t
      )
    );
    if (isAdmin && isDbSeeded) {
      void updateTableInDb({
        ...currentTable,
        status: 'active',
        billRequested: false,
        billRequestedAt: '',
      });
    }
    setToast(`เปิด${currentTable.name}เรียบร้อยแล้ว`);
  };

  const handleCloseTableAndSettle = (
    tableId: number,
    options: {
      method: string;
      amount: number;
      alreadyPaid: boolean;
      slip?: { url: string; fileName: string; record?: SlipRecord };
    }
  ) => {
    const targetTable = displayTables.find((t) => t.id === tableId);
    if (!targetTable) return;

    const nowTime = new Date().toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });

    // 1. Mark all active kitchen tickets for this table as served
    const pendingTickets = kitchenOrders.filter(
      (o) => o.tableId === tableId && o.status === 'cooking'
    );
    if (pendingTickets.length > 0) {
      setKitchenOrders((prev) =>
        prev.map((order) =>
          order.tableId === tableId && order.status === 'cooking'
            ? { ...order, status: 'served', items: order.items.map((i) => ({ ...i, done: true })) }
            : order
        )
      );
      if (isAdmin && isDbSeeded) {
        for (const ticket of pendingTickets) {
          void updateKitchenOrderInDb({
            ...ticket,
            status: 'served',
            items: ticket.items.map((i) => ({ ...i, done: true })),
          });
        }
      }
    }

    // 2. Settle any open bill requests for this table
    const openReqs = billRequests.filter((r) => r.tableId === tableId && r.status === 'requested');
    if (openReqs.length > 0) {
      setBillRequests((prev) => prev.filter((r) => r.tableId !== tableId));
      if (isAdmin && isDbSeeded) {
        for (const req of openReqs) {
          void settleBillRequestInDb(req.id);
        }
      }
    }

    const actorUid = user?.emailVerified ? user.uid : GUEST_UID;
    const slip = options.slip;

    if (slip?.record) {
      setSlips((prev) => [slip.record!, ...prev.filter((s) => s.fileName !== slip.record!.fileName)]);
    }

    // 3. Record payment & sales totals if unpaid and amount > 0
    if (!options.alreadyPaid && options.amount > 0) {
      const orderId = generateUniqueOrderId(isAdmin && isDbSeeded, nextOrderNum);
      if (isAdmin && isDbSeeded) {
        setNextOrderNum((n) => n + 1);
      }
      const methodLabel =
        slip?.url && !options.method.includes('แนบสลิป')
          ? `${options.method} (แนบสลิป)`
          : options.method;
      const payment: PaymentRecord = {
        id: generateUniquePaymentId(),
        orderId,
        table: targetTable.name,
        method: methodLabel,
        amount: options.amount,
        status: 'ชำระแล้ว',
        timestamp: `เวลา ${nowTime}`,
        slipUrl: slip?.url,
        slipFileName: slip?.fileName,
      };
      setPayments((prev) => [payment, ...prev]);
      setDailyRevenue((r) => r + options.amount);
      setOrderCount((c) => c + 1);

      const nextCategorySales = categorySales.map((cs) => {
        const delta = targetTable.orders.reduce((sum, order) => {
          const matched = menuItems.find(
            (m) => (order.menuId && m.id === order.menuId) || m.name === order.name
          );
          return matched?.category === cs.category ? sum + order.qty * order.price : sum;
        }, 0);
        return delta > 0 ? { ...cs, amount: cs.amount + delta } : cs;
      });
      setCategorySales(nextCategorySales);

      void createPaymentInDb(payment, actorUid)
        .then(() => {
          if (slip?.record) {
            void saveSlipMetadataInDb(slip.record, actorUid);
          }
        })
        .catch(() => {
          // Non-blocking fallback
        });
      if (isAdmin && isDbSeeded) {
        void updateStoreStatsInDb({
          dailyRevenue: dailyRevenue + options.amount,
          orderCount: orderCount + 1,
          nextOrderNum: nextOrderNum + 1,
          categorySales: nextCategorySales,
        });
      }
    } else if (slip?.record) {
      void saveSlipMetadataInDb(slip.record, actorUid);
    }

    // 4. Reset table to free & empty orders
    const clearedTable: DiningTable = {
      ...targetTable,
      status: 'free',
      orders: [],
      billRequested: false,
      billRequestedAt: '',
    };
    setTables((prev) => prev.map((t) => (t.id === tableId ? clearedTable : t)));
    if (isAdmin && isDbSeeded) {
      void updateTableInDb(clearedTable);
    }

    setToast(
      !options.alreadyPaid && options.amount > 0
        ? slip?.url
          ? `รับชำระ ฿${options.amount.toLocaleString('en-US')} พร้อมบันทึกสลิป และปิด${targetTable.name}เรียบร้อยแล้ว`
          : `รับชำระ ฿${options.amount.toLocaleString('en-US')} และปิด${targetTable.name}เรียบร้อยแล้ว`
        : slip?.url
          ? `บันทึกสลิปและปิด${targetTable.name}เรียบร้อยแล้ว`
          : `ปิด${targetTable.name}เรียบร้อยแล้ว`
    );
  };

  const handleRequestBill = async (note = '') => {
    if (!activeTable) return;
    const totalAmount = activeTable.orders.reduce((s, o) => s + o.qty * o.price, 0);
    const itemCount = activeTable.orders.reduce((s, o) => s + o.qty, 0);
    const timeLabel = new Date().toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const billReq: BillRequest = {
      id: generateUniqueBillRequestId(),
      tableId: activeTable.id,
      tableName: activeTable.name,
      totalAmount,
      itemCount,
      status: 'requested',
      note,
      createdAt: new Date().toISOString(),
    };

    setBillRequests((prev) => [billReq, ...prev.filter((r) => r.tableId !== activeTable.id)]);
    setTables((prev) =>
      prev.map((t) =>
        t.id === activeTable.id
          ? { ...t, status: 'active', billRequested: true, billRequestedAt: timeLabel }
          : t
      )
    );
    setToast(`แจ้งจบรายการและเรียกคิดเงิน${activeTable.name}แล้ว กรุณารอพนักงานสักครู่ครับ`);

    const actorUid = user?.emailVerified ? user.uid : GUEST_UID;
    try {
      await createBillRequestInDb(billReq, actorUid);
      if (isAdmin && isDbSeeded) {
        await updateTableInDb({
          ...activeTable,
          status: 'active',
          billRequested: true,
          billRequestedAt: timeLabel,
        });
      }
    } catch {
      // Keeps local requested banner visible
    }
  };

  const handleToggleTableStatus = (tableId: number) => {
    const currentTable = displayTables.find((t) => t.id === tableId);
    if (!currentTable) return;
    if (currentTable.status === 'free') {
      handleOpenTable(tableId);
    } else {
      handleCloseTableAndSettle(tableId, {
        method: 'เงินสด',
        amount: 0,
        alreadyPaid: true,
      });
    }
  };

  const handleAddTable = (name: string, zone: ZoneName, seats: number) => {
    const num = tables.length + 1;
    const newTable: DiningTable = {
      id: Date.now(),
      name,
      zone,
      seats,
      status: 'free',
      code: `TBL-${String(num).padStart(2, '0')}`,
      orders: [],
    };
    setTables((prev) => [...prev, newTable]);
    if (isAdmin && isDbSeeded) {
      void createTableInDb(newTable);
    }
    setToast(`สร้าง QR ${name} (${newTable.code}) เรียบร้อยแล้ว`);
  };

  const handleOpenTableForOrdering = (tableId: number) => {
    handleSelectTable(tableId);
    navigateToScreen('order');
  };

  const handleToggleMenuAvailability = (menuId: number) => {
    const current = menuItems.find((m) => m.id === menuId);
    setMenuItems((prev) =>
      prev.map((item) => {
        if (item.id !== menuId) return item;
        const nextAvail = !item.available;
        setToast(nextAvail ? `เปิดขาย ${item.name} แล้ว` : `ปิดขาย ${item.name} ชั่วคราว`);
        return { ...item, available: nextAvail };
      })
    );
    if (current && isAdmin && isDbSeeded) {
      void updateMenuAvailabilityInDb(menuId, !current.available);
    }
  };

  const handleUpdateMenuItem = (updated: MenuItem) => {
    setMenuItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    if (isAdmin && isDbSeeded) {
      void updateMenuItemInDb(updated);
    }
    setToast(`บันทึกการแก้ไข "${updated.name}" เรียบร้อยแล้ว`);
  };

  const handleUpdatePromptPayConfig = (next: Partial<PromptPayConfig>) => {
    const merged = { ...promptPayConfig, ...next };
    setPromptPayConfig(merged);
    if (isAdmin && user) {
      void saveStoreSettingsInDb(merged, user.uid);
      void user
        .getIdToken()
        .then((idToken) =>
          pushPaymentQrConfig(idToken, {
            promptPayId: merged.promptPayId,
            accountName: merged.accountName,
          })
        )
        .catch(() => {});
      setToast('บันทึกการตั้งค่าลง Firebase แล้ว');
    } else {
      setToast('อัปเดตการตั้งค่าในเครื่องแล้ว (เข้าสู่ระบบแอดมินเพื่อซิงก์ Firebase)');
    }
  };

  const handleDeleteSlip = async (fileName: string) => {
    const ok = await deleteSavedSlip(fileName);
    if (ok) {
      setSlips((prev) => prev.filter((s) => s.fileName !== fileName));
      setPayments((prev) =>
        prev.map((p) =>
          p.slipFileName === fileName ? { ...p, slipUrl: undefined, slipFileName: undefined } : p
        )
      );
      if (isAdmin && isDbSeeded) {
        void deleteSlipMetadataInDb(fileName);
      }
      setToast('ลบรูปสลิปออกจากโฟลเดอร์แล้ว');
    }
  };

  const handleAddMenuItem = (newItem: Omit<MenuItem, 'id' | 'available'>) => {
    const created: MenuItem = {
      ...newItem,
      id: Date.now(),
      available: true,
    };
    setMenuItems((prev) => [created, ...prev]);
    if (isAdmin && isDbSeeded) {
      void createMenuItemInDb(created);
    }
    setToast(`เพิ่มเมนู "${created.name}" เรียบร้อยแล้ว`);
  };

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      setToast('เข้าสู่ระบบด้วย Google เรียบร้อยแล้ว');
    } catch {
      setToast('ไม่สามารถเข้าสู่ระบบ Google ได้ กรุณาลองใหม่');
    }
  };

  const handleSignOut = async () => {
    try {
      await signOutUser();
      setToast('ออกจากระบบเรียบร้อยแล้ว');
    } catch {
      setToast('ออกจากระบบไม่สำเร็จ');
    }
  };

  const handleSeedDatabase = async () => {
    if (!user || !isAdmin) return;
    setSeeding(true);
    try {
      const result = await seedInitialDataToFirestore(
        user.uid,
        promptPayConfig.baseUrl || getDefaultBaseUrl()
      );
      setIsDbSeeded(true);
      setToast(
        result === 'seeded'
          ? 'นำเข้าข้อมูลเริ่มต้นลง Firebase Firestore เรียบร้อยแล้ว'
          : 'ฐานข้อมูลมีข้อมูลเริ่มต้นอยู่แล้ว'
      );
    } finally {
      setSeeding(false);
    }
  };

  const missingDefaultMenuItems = useMemo(() => {
    const existingIds = new Set(menuItems.map((m) => m.id));
    return INITIAL_MENU.filter((m) => m.id >= 18 && !existingIds.has(m.id));
  }, [menuItems]);

  const handleSyncMissingMenuItems = async () => {
    if (!user || !isAdmin || !isDbSeeded || missingDefaultMenuItems.length === 0) return;
    setSyncingMenu(true);
    try {
      const addedCount = await syncMissingMenuItemsInDb(missingDefaultMenuItems);
      setToast(
        addedCount > 0
          ? `เพิ่มเมนูใหม่ ${addedCount} รายการลง Firebase Firestore เรียบร้อยแล้ว`
          : 'เมนูใน Firebase ครบทุกรายการแล้ว'
      );
    } finally {
      setSyncingMenu(false);
    }
  };

  const handleCloseDay = async (dateKey: string, note: string) => {
    const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? dateKey : getTodayDateKey();
    const totalExpenses = expenses
      .filter((e) => e.dateKey === safeDate)
      .reduce((sum, e) => sum + e.amount, 0);
    const totalSupplies = supplyOrders
      .filter((s) => s.dateKey === safeDate)
      .reduce((sum, s) => sum + s.totalCost, 0);

    const existingReport = dailyReports.find((r) => r.dateKey === safeDate);
    const mergedCategoryMap = new Map<CategorySale['category'], number>();
    for (const cat of MENU_CATEGORIES) mergedCategoryMap.set(cat, 0);
    if (existingReport) {
      for (const cs of existingReport.categorySales) {
        mergedCategoryMap.set(cs.category, (mergedCategoryMap.get(cs.category) ?? 0) + cs.amount);
      }
    }
    for (const cs of categorySales) {
      mergedCategoryMap.set(cs.category, (mergedCategoryMap.get(cs.category) ?? 0) + cs.amount);
    }

    const totalRevenue = (existingReport?.revenue ?? 0) + dailyRevenue;
    const totalOrders = (existingReport?.orderCount ?? 0) + orderCount;
    const totalTopDish = (existingReport?.topDishCount ?? 0) + topDishCount;
    const timeNow = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
    const report: DailyReport = {
      dateKey: safeDate,
      monthKey: getMonthKeyFromDate(safeDate),
      revenue: totalRevenue,
      orderCount: totalOrders,
      topDishCount: totalTopDish,
      totalExpenses,
      totalSupplies,
      netProfit: totalRevenue - totalExpenses - totalSupplies,
      categorySales: MENU_CATEGORIES.map((cat) => ({
        category: cat,
        amount: mergedCategoryMap.get(cat) ?? 0,
      })),
      paymentCount: (existingReport?.paymentCount ?? 0) + payments.length,
      note: note || existingReport?.note || '',
      closedAtLabel: `ปิดยอดเวลา ${timeNow} น.`,
      createdAt: new Date().toISOString(),
    };

    const zeroCategorySales: CategorySale[] = MENU_CATEGORIES.map((cat) => ({
      category: cat,
      amount: 0,
    }));
    const newResetToken = `rst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const nextDate = getTodayDateKey();
    const currentOrderIds = kitchenOrders.map((o) => o.id);

    setClosingDay(true);
    try {
      setDailyReports((prev) => [report, ...prev.filter((r) => r.dateKey !== safeDate)]);
      setDailyRevenue(0);
      setOrderCount(0);
      setTopDishCount(0);
      setCategorySales(zeroCategorySales);
      setKitchenOrders([]);
      setBillRequests([]);
      setTables((prev) =>
        prev.map((t) => ({
          ...t,
          status: 'free',
          orders: [],
          billRequested: false,
          billRequestedAt: '',
        }))
      );
      setCart({});
      setCartResetKey((k) => k + 1);
      setBusinessDate(nextDate);
      setPromptPayConfig((prev) => ({
        ...prev,
        dayResetToken: newResetToken,
        businessDate: nextDate,
      }));
      try {
        window.localStorage.setItem(DAY_RESET_TOKEN_KEY, newResetToken);
      } catch {
        // Ignore storage errors
      }
      stopKitchenAlarmLoop();
      setAlarmActive(false);
      setAlarmOrderIds([]);
      seenOrderIdsRef.current = new Set();

      if (isAdmin && user && isDbSeeded) {
        await closeDayInDb({
          report,
          adminUid: user.uid,
          tables,
          kitchenOrderIds: currentOrderIds,
          zeroCategorySales,
          nextOrderNum,
          publicConfig: {
            accountName: promptPayConfig.accountName,
            baseUrl: promptPayConfig.baseUrl,
            promptPayConfigured: promptPayConfig.promptPayId.trim().length > 0,
            promptPayQrTemplate:
              promptPayConfig.promptPayId.trim().length > 0
                ? generatePromptPayPayload(promptPayConfig.promptPayId) ||
                  promptPayConfig.promptPayQrTemplate ||
                  ''
                : promptPayConfig.promptPayQrTemplate || '',
          },
          dayResetToken: newResetToken,
          nextBusinessDate: nextDate,
        });
        setToast(`ปิดยอดวันที่ ${safeDate} และเคลียร์ออเดอร์ทุกเครื่องเรียบร้อยแล้ว`);
      } else {
        setToast(`ปิดยอดวันที่ ${safeDate} ในเครื่องแล้ว (เข้าสู่ระบบ Google แอดมินเพื่อซิงก์ทุกเครื่อง)`);
      }
    } finally {
      setClosingDay(false);
    }
  };

  const handleAddExpense = (item: Omit<ExpenseItem, 'id' | 'createdAt' | 'monthKey'>) => {
    const id = `exp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const created: ExpenseItem = {
      ...item,
      id,
      monthKey: getMonthKeyFromDate(item.dateKey),
      createdAt: new Date().toISOString(),
    };
    setExpenses((prev) => [created, ...prev]);
    if (isAdmin && user) {
      void createExpenseInDb(created, user.uid);
    }
    setToast(`บันทึกค่าใช้จ่าย "${created.title}" เรียบร้อยแล้ว`);
  };

  const handleDeleteExpense = (expenseId: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
    if (isAdmin && user) {
      void deleteExpenseInDb(expenseId);
    }
    setToast('ลบรายการค่าใช้จ่ายแล้ว');
  };

  const handleAddSupplyOrder = (item: Omit<SupplyOrder, 'id' | 'createdAt' | 'monthKey'>) => {
    const id = `sup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const created: SupplyOrder = {
      ...item,
      id,
      monthKey: getMonthKeyFromDate(item.dateKey),
      createdAt: new Date().toISOString(),
    };
    setSupplyOrders((prev) => [created, ...prev]);
    if (isAdmin && user) {
      void createSupplyOrderInDb(created, user.uid);
    }
    setToast(`บันทึกรายการสั่งของ "${created.itemName}" เรียบร้อยแล้ว`);
  };

  const handleToggleSupplyStatus = (supplyId: string, nextStatus: SupplyOrderStatus) => {
    setSupplyOrders((prev) =>
      prev.map((s) => (s.id === supplyId ? { ...s, status: nextStatus } : s))
    );
    if (isAdmin && user) {
      void updateSupplyOrderStatusInDb(supplyId, nextStatus);
    }
    setToast(nextStatus === 'received' ? 'อัปเดตสถานะเป็น "รับของแล้ว"' : 'อัปเดตสถานะเป็น "รอรับของ"');
  };

  const handleDeleteSupplyOrder = (supplyId: string) => {
    setSupplyOrders((prev) => prev.filter((s) => s.id !== supplyId));
    if (isAdmin && user) {
      void deleteSupplyOrderInDb(supplyId);
    }
    setToast('ลบรายการสั่งของเข้าร้านแล้ว');
  };

  const renderPrimaryAction = () => {
    if (effectiveScreen === 'order') {
      return (
        <button
          type="button"
          onClick={() => setPaymentModalOpen(true)}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-primary hover:bg-surface-low text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>ชำระเงิน</span>
        </button>
      );
    }
    if (effectiveScreen === 'tables') {
      if (isMobilePasswordAdmin) {
        return (
          <button
            type="button"
            onClick={handleExitMobileAdmin}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-low text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>ล็อก</span>
          </button>
        );
      }
      return (
        <button
          type="button"
          onClick={() => setAddTableModalOpen(true)}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>เพิ่มโต๊ะ</span>
        </button>
      );
    }
    if (effectiveScreen === 'admin') {
      if (isMobilePasswordAdmin) {
        return (
          <button
            type="button"
            onClick={handleExitMobileAdmin}
            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-low text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>ล็อก</span>
          </button>
        );
      }
      return (
        <button
          type="button"
          onClick={() => setAddMenuModalOpen(true)}
          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>เพิ่มเมนู</span>
        </button>
      );
    }
    return (
      <button
        type="button"
        onClick={() => navigateToScreen('order')}
        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-primary hover:bg-surface-low text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
      >
        <UtensilsCrossed className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>หน้าสั่งอาหาร</span>
      </button>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface">
      {/* Unified 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-surface-lowest/95 backdrop-blur-md border-b border-outline-variant/80">
        <div className="max-w-6xl mx-auto px-4 md:px-6 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Brand logo & wordmark (single line; tap 5 times to open mobile admin prompt) */}
          <button
            type="button"
            onClick={handleLogoClick}
            className="inline-flex items-center gap-2.5 font-display text-lg md:text-xl font-bold tracking-tight text-primary whitespace-nowrap shrink-0 cursor-pointer select-none"
          >
            <img
              src="/src/assets/images/logo.png"
              alt="โลโก้พอใจ คาเฟ่"
              className="w-8 h-8 md:w-9 md:h-9 rounded-lg object-cover shrink-0 shadow-sm"
            />
            <span>พอใจ คาเฟ่</span>
          </button>

          {/* Zone 2: 4 clean single-line navigation links (hidden for QR ordering guests) */}
          {!isCustomerQrView && (
            <nav aria-label="เมนูหลัก" className="hidden md:flex items-center gap-7">
              {NAV_ITEMS.map((item) => {
                const active = effectiveScreen === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateToScreen(item.id)}
                    className={`relative py-1.5 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active ? 'text-primary' : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {item.label}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-primary"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          )}

          {/* Zone 3: 1 contextual primary action */}
          <div className="shrink-0">{renderPrimaryAction()}</div>
        </div>
      </header>

      {/* Compact mobile navigation row (hidden for QR ordering guests) */}
      {!isCustomerQrView && (
        <nav
          aria-label="เมนูหลักบนมือถือ"
          className="md:hidden bg-surface-lowest border-b border-outline-variant/70 px-3 flex items-center justify-between overflow-x-auto no-scrollbar"
        >
          {NAV_ITEMS.map((item) => {
            const active = effectiveScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToScreen(item.id)}
                className={`relative flex-1 py-2.5 px-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active ? 'text-primary' : 'text-on-surface-variant'
                }`}
              >
                {item.label}
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute left-3 right-3 bottom-0 h-0.5 bg-primary"
                  />
                )}
              </button>
            );
          })}
        </nav>
      )}

      {/* Global incoming order alert bar for staff when viewing non-kitchen tabs */}
      {alarmActive && !isCustomerQrView && (isAdmin || isMobilePasswordAdmin) && effectiveScreen !== 'kitchen' && (
        <div
          role="alert"
          aria-live="assertive"
          className="sticky top-14 md:top-16 z-20 bg-secondary text-on-secondary px-4 py-2.5 shadow-md"
        >
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <BellRing className="w-4 h-4 animate-bounce shrink-0" aria-hidden="true" />
              <p className="text-xs sm:text-sm font-bold truncate">
                มีออร์เดอร์ใหม่เข้าครัว!
                {alarmOrderIds.length > 0 ? ` (${alarmOrderIds.map((id) => `#${id}`).join(', ')})` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => navigateToScreen('kitchen')}
                className="min-h-[34px] px-3 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                ไปห้องครัว
              </button>
              <button
                type="button"
                onClick={handleStopAlarm}
                className="min-h-[34px] inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-surface-lowest text-secondary hover:bg-surface-low text-xs font-bold whitespace-nowrap cursor-pointer"
              >
                <BellOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>หยุดเสียง</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 w-full">
        {effectiveScreen === 'order' && (
          <OrderView
            menuItems={menuItems}
            tables={displayTables}
            activeTableId={activeTableId}
            onSelectTable={handleSelectTable}
            cart={cart}
            onChangeQty={handleChangeQty}
            onChangeNote={handleChangeNote}
            onSendToKitchen={handleSendToKitchen}
            onConfirmPayment={handleConfirmPayment}
            onRequestBill={handleRequestBill}
            onGoToKitchen={() => navigateToScreen('kitchen')}
            paymentModalOpen={paymentModalOpen}
            onOpenPaymentModal={() => setPaymentModalOpen(true)}
            onClosePaymentModal={() => setPaymentModalOpen(false)}
            promptPayConfig={promptPayConfig}
            isCustomerMode={isCustomerQrView}
            cartResetKey={cartResetKey}
          />
        )}

        {!isCustomerQrView && effectiveScreen === 'kitchen' && (
          <KitchenView
            orders={kitchenOrders}
            billRequestedTableIds={displayTables
              .filter((t) => t.billRequested)
              .map((t) => t.id)}
            baseServedTotal={BASE_SERVED_TOTAL}
            onToggleItem={handleToggleKitchenItem}
            onMarkServed={handleMarkOrderServed}
            needsSeed={isAdmin && !isDbSeeded}
            seeding={seeding}
            onSeedDatabase={handleSeedDatabase}
            alarmActive={alarmActive}
            alarmOrderIds={alarmOrderIds}
            soundEnabled={soundEnabled}
            onToggleSound={handleToggleSound}
            onStopAlarm={handleStopAlarm}
            onTestAlarm={handleTestAlarm}
            readOnly={isMobilePasswordAdmin}
          />
        )}

        {!isCustomerQrView && effectiveScreen === 'tables' && (
          <TablesView
            tables={displayTables}
            payments={payments}
            promptPayConfig={promptPayConfig}
            baseUrl={promptPayConfig.baseUrl}
            onToggleTableStatus={handleToggleTableStatus}
            onOpenTable={handleOpenTable}
            onCloseTableAndSettle={handleCloseTableAndSettle}
            onAddTable={handleAddTable}
            onOpenTableForOrdering={handleOpenTableForOrdering}
            addTableModalOpen={addTableModalOpen}
            onCloseAddTableModal={() => setAddTableModalOpen(false)}
            readOnly={isMobilePasswordAdmin}
          />
        )}

        {!isCustomerQrView && effectiveScreen === 'admin' && (
          <AdminView
            menuItems={menuItems}
            tables={displayTables}
            payments={payments}
            categorySales={categorySales}
            dailyRevenue={dailyRevenue}
            orderCount={orderCount}
            topDishCount={topDishCount}
            onToggleAvailability={handleToggleMenuAvailability}
            onAddMenuItem={handleAddMenuItem}
            onUpdateMenuItem={handleUpdateMenuItem}
            addMenuModalOpen={addMenuModalOpen}
            onCloseAddMenuModal={() => setAddMenuModalOpen(false)}
            promptPayConfig={promptPayConfig}
            onUpdatePromptPayConfig={handleUpdatePromptPayConfig}
            slips={slips}
            onDeleteSlip={handleDeleteSlip}
            userEmail={user?.email ?? null}
            isAdmin={isAdmin}
            isDbSeeded={isDbSeeded}
            seeding={seeding}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onSeedDatabase={handleSeedDatabase}
            missingMenuCount={isAdmin && isDbSeeded ? missingDefaultMenuItems.length : 0}
            syncingMenu={syncingMenu}
            onSyncMissingMenu={() => void handleSyncMissingMenuItems()}
            mobileAdminMode={isMobilePasswordAdmin}
            mobileAdminSyncedAt={mobileAdminSyncedAt}
            mobileAdminSyncing={mobileAdminSyncing}
            onRefreshMobileAdmin={() => void refreshMobileAdminSnapshot()}
            onExitMobileAdmin={handleExitMobileAdmin}
            activeBusinessDate={businessDate}
            dailyReports={dailyReports}
            expenses={expenses}
            supplyOrders={supplyOrders}
            closingDay={closingDay}
            onCloseDay={handleCloseDay}
            onAddExpense={handleAddExpense}
            onDeleteExpense={handleDeleteExpense}
            onAddSupplyOrder={handleAddSupplyOrder}
            onToggleSupplyStatus={handleToggleSupplyStatus}
            onDeleteSupplyOrder={handleDeleteSupplyOrder}
          />
        )}
      </main>

      <MobileAdminModal
        open={mobileAdminModalOpen}
        onClose={() => setMobileAdminModalOpen(false)}
        onAuthenticated={handleMobileAdminAuthenticated}
      />

      {/* Action Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-lg bg-inverse-surface text-inverse-on-surface text-sm font-medium shadow-lg whitespace-nowrap pointer-events-none ${
            effectiveScreen === 'order' ? 'bottom-20' : 'bottom-6'
          }`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
