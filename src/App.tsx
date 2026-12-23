import { useEffect, useMemo, useState } from 'react';
import { Plus, QrCode, UtensilsCrossed } from 'lucide-react';
import {
  AppScreen,
  CartEntry,
  CategorySale,
  DiningTable,
  KitchenOrder,
  MenuItem,
  PaymentRecord,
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
} from './data/initialData';
import { OrderView } from './components/OrderView';
import { KitchenView } from './components/KitchenView';
import { TablesView } from './components/TablesView';
import { AdminView } from './components/AdminView';

const STORAGE_KEY = 'porjai_cafe_state_v1';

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
  };

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistedState>;
    const rawMenu =
      Array.isArray(parsed.menuItems) && parsed.menuItems.length > 0
        ? parsed.menuItems
        : defaults.menuItems;
    const migratedMenu = rawMenu.map((item) => {
      if (item.img && item.img.includes('lh3.googleusercontent.com/aida/')) {
        const match = defaults.menuItems.find((d) => d.id === item.id || d.name === item.name);
        if (match) return { ...item, img: match.img };
      }
      return item;
    });
    return {
      menuItems: migratedMenu,
      tables: Array.isArray(parsed.tables) && parsed.tables.length > 0 ? parsed.tables : defaults.tables,
      kitchenOrders: Array.isArray(parsed.kitchenOrders) ? parsed.kitchenOrders : defaults.kitchenOrders,
      payments: Array.isArray(parsed.payments) ? parsed.payments : defaults.payments,
      categorySales:
        Array.isArray(parsed.categorySales) && parsed.categorySales.length > 0
          ? parsed.categorySales
          : defaults.categorySales,
      dailyRevenue: typeof parsed.dailyRevenue === 'number' ? parsed.dailyRevenue : defaults.dailyRevenue,
      orderCount: typeof parsed.orderCount === 'number' ? parsed.orderCount : defaults.orderCount,
      topDishCount: typeof parsed.topDishCount === 'number' ? parsed.topDishCount : defaults.topDishCount,
      nextOrderNum: typeof parsed.nextOrderNum === 'number' ? parsed.nextOrderNum : defaults.nextOrderNum,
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

  const [screen, setScreen] = useState<AppScreen>('order');
  const [menuItems, setMenuItems] = useState<MenuItem[]>(initial.menuItems);
  const [tables, setTables] = useState<DiningTable[]>(initial.tables);
  const [kitchenOrders, setKitchenOrders] = useState<KitchenOrder[]>(initial.kitchenOrders);
  const [payments, setPayments] = useState<PaymentRecord[]>(initial.payments);
  const [categorySales, setCategorySales] = useState<CategorySale[]>(initial.categorySales);
  const [dailyRevenue, setDailyRevenue] = useState<number>(initial.dailyRevenue);
  const [orderCount, setOrderCount] = useState<number>(initial.orderCount);
  const [topDishCount, setTopDishCount] = useState<number>(initial.topDishCount);
  const [nextOrderNum, setNextOrderNum] = useState<number>(initial.nextOrderNum);

  const [activeTableId, setActiveTableId] = useState<number>(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('table');
    if (code) {
      const matched = initial.tables.find((t) => t.code.toLowerCase() === code.toLowerCase());
      if (matched) return matched.id;
    }
    return 4;
  });

  // Pre-seed initial cart matching the Stitch Customer Ordering screen
  const [cart, setCart] = useState<Record<number, CartEntry>>({
    1: { qty: 1, note: '' },
    6: { qty: 1, note: '' },
  });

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
  ]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const activeTable = useMemo(
    () => tables.find((t) => t.id === activeTableId) ?? tables[0],
    [tables, activeTableId]
  );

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

    const orderId = `ORD-${nextOrderNum}`;
    setNextOrderNum((n) => n + 1);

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

    setKitchenOrders((prev) => [newTicket, ...prev]);

    setTables((prev) =>
      prev.map((t) => {
        if (t.id !== activeTable.id) return t;
        const addedOrders = orderedEntries.map(({ item, entry }) => ({
          menuId: item.id,
          name: item.name,
          qty: entry.qty,
          price: item.price,
          status: 'กำลังปรุง' as const,
          note: entry.note.trim() || undefined,
        }));
        return {
          ...t,
          status: 'active',
          orders: [...t.orders, ...addedOrders],
        };
      })
    );

    const padThaiOrdered = orderedEntries.find(({ item }) => item.id === 1);
    if (padThaiOrdered) {
      setTopDishCount((c) => c + padThaiOrdered.entry.qty);
    }

    setCart({});
    setToast(`ส่งออเดอร์ #${orderId} เข้าครัวแล้ว`);
    return orderId;
  };

  const handleConfirmPayment = (amount: number, existingOrderId?: string) => {
    if (amount <= 0 || !activeTable) return;

    const orderId = existingOrderId || `ORD-${nextOrderNum}`;
    if (!existingOrderId) {
      setNextOrderNum((n) => n + 1);
    }

    const timeNow = new Date().toLocaleTimeString('th-TH', {
      hour: '2-digit',
      minute: '2-digit',
    });

    const newPayment: PaymentRecord = {
      id: `pay-${Date.now()}`,
      orderId,
      table: activeTable.name,
      method: 'PromptPay QR',
      amount,
      status: 'ชำระแล้ว',
      timestamp: `เวลา ${timeNow}`,
    };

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

    setToast(`ยืนยันส่งอาหาร ${target.table} เรียบร้อย`);
  };

  const handleToggleTableStatus = (tableId: number) => {
    setTables((prev) =>
      prev.map((t) => {
        if (t.id !== tableId) return t;
        const nextStatus = t.status === 'active' ? 'free' : 'active';
        setToast(nextStatus === 'free' ? `เคลียร์${t.name}เรียบร้อย` : `เปิด${t.name}เรียบร้อย`);
        return {
          ...t,
          status: nextStatus,
          orders: nextStatus === 'free' ? [] : t.orders,
        };
      })
    );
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
    setToast(`สร้าง QR ${name} (${newTable.code}) เรียบร้อยแล้ว`);
  };

  const handleOpenTableForOrdering = (tableId: number) => {
    setActiveTableId(tableId);
    setScreen('order');
  };

  const handleToggleMenuAvailability = (menuId: number) => {
    setMenuItems((prev) =>
      prev.map((item) => {
        if (item.id !== menuId) return item;
        const nextAvail = !item.available;
        setToast(nextAvail ? `เปิดขาย ${item.name} แล้ว` : `ปิดขาย ${item.name} ชั่วคราว`);
        return { ...item, available: nextAvail };
      })
    );
  };

  const handleAddMenuItem = (newItem: Omit<MenuItem, 'id' | 'available'>) => {
    const created: MenuItem = {
      ...newItem,
      id: Date.now(),
      available: true,
    };
    setMenuItems((prev) => [created, ...prev]);
    setToast(`เพิ่มเมนู "${created.name}" เรียบร้อยแล้ว`);
  };

  const renderPrimaryAction = () => {
    if (screen === 'order') {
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
    if (screen === 'tables') {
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
    if (screen === 'admin') {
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
        onClick={() => setScreen('order')}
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
          {/* Zone 1: Brand wordmark (single line) */}
          <button
            type="button"
            onClick={() => setScreen('order')}
            className="font-display text-lg md:text-xl font-bold tracking-tight text-primary whitespace-nowrap shrink-0 cursor-pointer"
          >
            พอใจ คาเฟ่
          </button>

          {/* Zone 2: 4 clean single-line navigation links */}
          <nav aria-label="เมนูหลัก" className="hidden md:flex items-center gap-7">
            {NAV_ITEMS.map((item) => {
              const active = screen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setScreen(item.id)}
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

          {/* Zone 3: 1 contextual primary action */}
          <div className="shrink-0">{renderPrimaryAction()}</div>
        </div>
      </header>

      {/* Compact mobile navigation row */}
      <nav
        aria-label="เมนูหลักบนมือถือ"
        className="md:hidden bg-surface-lowest border-b border-outline-variant/70 px-3 flex items-center justify-between overflow-x-auto no-scrollbar"
      >
        {NAV_ITEMS.map((item) => {
          const active = screen === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setScreen(item.id)}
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

      {/* Main Content */}
      <main className="flex-1 w-full">
        {screen === 'order' && (
          <OrderView
            menuItems={menuItems}
            tables={tables}
            activeTableId={activeTableId}
            onSelectTable={setActiveTableId}
            cart={cart}
            onChangeQty={handleChangeQty}
            onChangeNote={handleChangeNote}
            onSendToKitchen={handleSendToKitchen}
            onConfirmPayment={handleConfirmPayment}
            onGoToKitchen={() => setScreen('kitchen')}
            paymentModalOpen={paymentModalOpen}
            onOpenPaymentModal={() => setPaymentModalOpen(true)}
            onClosePaymentModal={() => setPaymentModalOpen(false)}
          />
        )}

        {screen === 'kitchen' && (
          <KitchenView
            orders={kitchenOrders}
            baseServedTotal={BASE_SERVED_TOTAL}
            onToggleItem={handleToggleKitchenItem}
            onMarkServed={handleMarkOrderServed}
          />
        )}

        {screen === 'tables' && (
          <TablesView
            tables={tables}
            onToggleTableStatus={handleToggleTableStatus}
            onAddTable={handleAddTable}
            onOpenTableForOrdering={handleOpenTableForOrdering}
            addTableModalOpen={addTableModalOpen}
            onCloseAddTableModal={() => setAddTableModalOpen(false)}
          />
        )}

        {screen === 'admin' && (
          <AdminView
            menuItems={menuItems}
            tables={tables}
            payments={payments}
            categorySales={categorySales}
            dailyRevenue={dailyRevenue}
            orderCount={orderCount}
            topDishCount={topDishCount}
            onToggleAvailability={handleToggleMenuAvailability}
            onAddMenuItem={handleAddMenuItem}
            addMenuModalOpen={addMenuModalOpen}
            onCloseAddMenuModal={() => setAddMenuModalOpen(false)}
          />
        )}
      </main>

      {/* Action Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-lg bg-inverse-surface text-inverse-on-surface text-sm font-medium shadow-lg whitespace-nowrap pointer-events-none ${
            screen === 'order' ? 'bottom-20' : 'bottom-6'
          }`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
