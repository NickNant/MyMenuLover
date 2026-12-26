import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  PackageCheck,
  PackagePlus,
  Plus,
  ReceiptText,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import {
  CategorySale,
  DailyReport,
  ExpenseCategory,
  ExpenseItem,
  MenuCategory,
  SupplyOrder,
  SupplyOrderStatus,
} from '../types';
import { MENU_CATEGORIES } from '../data/initialData';
import {
  formatThaiDate,
  formatThaiMonth,
  getCurrentMonthKey,
  getMonthKeyFromDate,
  getTodayDateKey,
  shiftMonthKey,
} from '../utils/dateUtils';
import { Modal } from './Modal';

type ReportSubTab = 'daily' | 'monthly' | 'expenses' | 'supplies';

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'วัตถุดิบ',
  'ค่าแรง',
  'ค่าน้ำ/ค่าไฟ',
  'ค่าแก๊ส',
  'ค่าส่ง/บรรจุภัณฑ์',
  'อื่นๆ',
];

const REPORTS_SUBTAB_KEY = 'porjai_admin_report_tab';

interface ReportsSectionProps {
  dailyRevenue: number;
  orderCount: number;
  topDishCount: number;
  categorySales: CategorySale[];
  paymentCount: number;
  activeBusinessDate: string;
  dailyReports: DailyReport[];
  expenses: ExpenseItem[];
  supplyOrders: SupplyOrder[];
  onCloseDay: (dateKey: string, note: string) => void;
  onAddExpense: (item: Omit<ExpenseItem, 'id' | 'createdAt' | 'monthKey'>) => void;
  onDeleteExpense: (expenseId: string) => void;
  onAddSupplyOrder: (item: Omit<SupplyOrder, 'id' | 'createdAt' | 'monthKey'>) => void;
  onToggleSupplyStatus: (supplyId: string, nextStatus: SupplyOrderStatus) => void;
  onDeleteSupplyOrder: (supplyId: string) => void;
  readOnly?: boolean;
  closingDay?: boolean;
}

export function ReportsSection({
  dailyRevenue,
  orderCount,
  topDishCount,
  categorySales,
  paymentCount,
  activeBusinessDate,
  dailyReports,
  expenses,
  supplyOrders,
  onCloseDay,
  onAddExpense,
  onDeleteExpense,
  onAddSupplyOrder,
  onToggleSupplyStatus,
  onDeleteSupplyOrder,
  readOnly = false,
  closingDay = false,
}: ReportsSectionProps) {
  const [subTab, setSubTab] = useState<ReportSubTab>(() => {
    try {
      const saved = window.sessionStorage.getItem(REPORTS_SUBTAB_KEY);
      if (saved === 'daily' || saved === 'monthly' || saved === 'expenses' || saved === 'supplies') {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'daily';
  });

  useEffect(() => {
    try {
      window.sessionStorage.setItem(REPORTS_SUBTAB_KEY, subTab);
    } catch {
      // Ignore storage errors
    }
  }, [subTab]);

  const todayKey = activeBusinessDate || getTodayDateKey();
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeDateKey, setCloseDateKey] = useState<string>(todayKey);
  const [closeNote, setCloseNote] = useState('');
  const [detailReport, setDetailReport] = useState<DailyReport | null>(null);

  useEffect(() => {
    setCloseDateKey(todayKey);
  }, [todayKey]);

  // Expense form state
  const [expDate, setExpDate] = useState<string>(todayKey);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('วัตถุดิบ');
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expNote, setExpNote] = useState('');

  // Supply order form state
  const [supDate, setSupDate] = useState<string>(todayKey);
  const [supName, setSupName] = useState('');
  const [supSupplier, setSupSupplier] = useState('');
  const [supQty, setSupQty] = useState('1');
  const [supUnit, setSupUnit] = useState('กก.');
  const [supCost, setSupCost] = useState('');
  const [supStatus, setSupStatus] = useState<SupplyOrderStatus>('ordered');
  const [supNote, setSupNote] = useState('');
  const [supFilter, setSupFilter] = useState<'all' | SupplyOrderStatus>('all');

  // Today's live expenses & supplies
  const todayExpensesTotal = useMemo(
    () =>
      expenses
        .filter((e) => e.dateKey === todayKey)
        .reduce((sum, e) => sum + e.amount, 0),
    [expenses, todayKey]
  );

  const todaySuppliesTotal = useMemo(
    () =>
      supplyOrders
        .filter((s) => s.dateKey === todayKey)
        .reduce((sum, s) => sum + s.totalCost, 0),
    [supplyOrders, todayKey]
  );

  const todayNetProfit = dailyRevenue - todayExpensesTotal - todaySuppliesTotal;

  // Sorted daily closed reports
  const sortedReports = useMemo(
    () => [...dailyReports].sort((a, b) => b.dateKey.localeCompare(a.dateKey)),
    [dailyReports]
  );

  // Monthly aggregation (closed reports + live today if same month and not already strictly replaced)
  const monthlyData = useMemo(() => {
    const reportsInMonth = dailyReports.filter((r) => r.monthKey === selectedMonth);
    const expensesInMonth = expenses.filter((e) => e.monthKey === selectedMonth);
    const suppliesInMonth = supplyOrders.filter((s) => s.monthKey === selectedMonth);

    const reportByDate = new Map<string, DailyReport>();
    for (const r of reportsInMonth) {
      reportByDate.set(r.dateKey, r);
    }

    const totalRevenueClosed = reportsInMonth.reduce((sum, r) => sum + r.revenue, 0);
    const totalOrdersClosed = reportsInMonth.reduce((sum, r) => sum + r.orderCount, 0);

    const includeLiveToday = getMonthKeyFromDate(todayKey) === selectedMonth;
    const revenue = totalRevenueClosed + (includeLiveToday ? dailyRevenue : 0);
    const orders = totalOrdersClosed + (includeLiveToday ? orderCount : 0);
    const totalExpenses = expensesInMonth.reduce((sum, e) => sum + e.amount, 0);
    const totalSupplies = suppliesInMonth.reduce((sum, s) => sum + s.totalCost, 0);
    const netProfit = revenue - totalExpenses - totalSupplies;

    const categoryMap = new Map<MenuCategory, number>();
    for (const cat of MENU_CATEGORIES) categoryMap.set(cat, 0);
    for (const r of reportsInMonth) {
      for (const cs of r.categorySales) {
        categoryMap.set(cs.category, (categoryMap.get(cs.category) ?? 0) + cs.amount);
      }
    }
    if (includeLiveToday) {
      for (const cs of categorySales) {
        categoryMap.set(cs.category, (categoryMap.get(cs.category) ?? 0) + cs.amount);
      }
    }
    const categoryTotals: CategorySale[] = MENU_CATEGORIES.map((cat) => ({
      category: cat,
      amount: categoryMap.get(cat) ?? 0,
    }));

    // Build day-by-day rows for this month
    const allDates = new Set<string>([
      ...reportsInMonth.map((r) => r.dateKey),
      ...expensesInMonth.map((e) => e.dateKey),
      ...suppliesInMonth.map((s) => s.dateKey),
    ]);
    if (includeLiveToday) allDates.add(todayKey);

    const dayRows = Array.from(allDates)
      .sort((a, b) => b.localeCompare(a))
      .map((dateKey) => {
        const closed = reportByDate.get(dateKey);
        const dayExp = expensesInMonth
          .filter((e) => e.dateKey === dateKey)
          .reduce((sum, e) => sum + e.amount, 0);
        const daySup = suppliesInMonth
          .filter((s) => s.dateKey === dateKey)
          .reduce((sum, s) => sum + s.totalCost, 0);
        const dayRev =
          (closed?.revenue ?? 0) + (dateKey === todayKey && includeLiveToday ? dailyRevenue : 0);
        const dayOrd =
          (closed?.orderCount ?? 0) + (dateKey === todayKey && includeLiveToday ? orderCount : 0);
        return {
          dateKey,
          isLiveToday: dateKey === todayKey && includeLiveToday && (dailyRevenue > 0 || orderCount > 0 || !closed),
          isClosed: Boolean(closed),
          revenue: dayRev,
          orderCount: dayOrd,
          expenses: dayExp,
          supplies: daySup,
          netProfit: dayRev - dayExp - daySup,
        };
      });

    const activeDays = Math.max(1, dayRows.length);
    return {
      revenue,
      orders,
      totalExpenses,
      totalSupplies,
      netProfit,
      avgPerDay: Math.round(revenue / activeDays),
      dayRows,
      categoryTotals,
    };
  }, [dailyReports, expenses, supplyOrders, selectedMonth, todayKey, dailyRevenue, orderCount, categorySales]);

  const maxMonthlyCategory = useMemo(
    () => Math.max(1, monthlyData.categoryTotals.reduce((sum, c) => sum + c.amount, 0)),
    [monthlyData.categoryTotals]
  );

  const filteredExpenses = useMemo(
    () =>
      [...expenses]
        .filter((e) => e.monthKey === selectedMonth)
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt.localeCompare(a.createdAt)),
    [expenses, selectedMonth]
  );

  const filteredSupplies = useMemo(
    () =>
      [...supplyOrders]
        .filter((s) => s.monthKey === selectedMonth)
        .filter((s) => (supFilter === 'all' ? true : s.status === supFilter))
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.createdAt.localeCompare(a.createdAt)),
    [supplyOrders, selectedMonth, supFilter]
  );

  const monthSupplyPending = useMemo(
    () => supplyOrders.filter((s) => s.monthKey === selectedMonth && s.status === 'ordered').length,
    [supplyOrders, selectedMonth]
  );

  const handleSubmitCloseDay = (e: FormEvent) => {
    e.preventDefault();
    onCloseDay(closeDateKey, closeNote.trim());
    setCloseNote('');
    setCloseModalOpen(false);
  };

  const handleSubmitExpense = (e: FormEvent) => {
    e.preventDefault();
    const title = expTitle.trim();
    const amount = Number(expAmount);
    if (!title || !Number.isFinite(amount) || amount <= 0) return;
    onAddExpense({
      dateKey: expDate || todayKey,
      category: expCategory,
      title,
      amount,
      note: expNote.trim(),
    });
    setExpTitle('');
    setExpAmount('');
    setExpNote('');
  };

  const handleSubmitSupply = (e: FormEvent) => {
    e.preventDefault();
    const itemName = supName.trim();
    const qty = Math.max(0.01, Number(supQty) || 1);
    const totalCost = Math.max(0, Number(supCost) || 0);
    if (!itemName) return;
    onAddSupplyOrder({
      dateKey: supDate || todayKey,
      itemName,
      supplier: supSupplier.trim(),
      qty,
      unit: supUnit.trim() || 'ชิ้น',
      totalCost,
      status: supStatus,
      note: supNote.trim(),
    });
    setSupName('');
    setSupSupplier('');
    setSupQty('1');
    setSupCost('');
    setSupNote('');
    setSupStatus('ordered');
  };

  return (
    <div className="flex flex-col gap-5">
      {/* End-of-Day Summary & Close-Day Action Banner */}
      <section className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 md:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-col gap-1 min-w-0">
          <div className="flex items-center gap-2 text-primary">
            <CalendarCheck className="w-5 h-5 shrink-0" aria-hidden="true" />
            <h2 className="text-base md:text-lg font-semibold text-on-surface">
              รอบวันทำการปัจจุบัน: {formatThaiDate(todayKey)}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-on-surface-variant">
            ยอดขาย <span className="font-mono font-semibold text-on-surface">฿{dailyRevenue.toLocaleString('en-US')}</span>
            {' · '}ค่าใช้จ่าย <span className="font-mono font-semibold text-error">฿{todayExpensesTotal.toLocaleString('en-US')}</span>
            {' · '}สั่งของ <span className="font-mono font-semibold text-secondary">฿{todaySuppliesTotal.toLocaleString('en-US')}</span>
            {' · '}กำไรสุทธิ{' '}
            <span className={`font-mono font-bold ${todayNetProfit >= 0 ? 'text-success' : 'text-error'}`}>
              ฿{todayNetProfit.toLocaleString('en-US')}
            </span>
          </p>
        </div>

        {!readOnly && (
          <button
            type="button"
            disabled={closingDay}
            onClick={() => {
              setCloseDateKey(todayKey);
              setCloseModalOpen(true);
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary text-on-primary hover:bg-primary-container disabled:opacity-50 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <CalendarCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{closingDay ? 'กำลังปิดยอด...' : 'เคลียร์จบวัน & สรุปยอด'}</span>
          </button>
        )}
      </section>

      {/* Sub-Tabs & Month Picker */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'daily', label: 'สรุปรายวัน' },
              { id: 'monthly', label: 'สรุปรายเดือน' },
              { id: 'expenses', label: 'ค่าใช้จ่าย' },
              { id: 'supplies', label: 'สั่งของเข้าร้าน' },
            ] as const
          ).map((tab) => {
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setSubTab(tab.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-lowest text-on-surface border border-outline-variant/80 hover:bg-surface-low'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="inline-flex items-center gap-1.5 self-start md:self-auto bg-surface-lowest border border-outline-variant/80 rounded-lg px-1.5 py-1">
          <button
            type="button"
            aria-label="เดือนก่อนหน้า"
            onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
            className="w-8 h-8 rounded-md flex items-center justify-center text-on-surface hover:bg-surface-low cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <input
            type="month"
            aria-label="เลือกเดือน"
            value={selectedMonth}
            onChange={(e) => {
              if (/^\d{4}-\d{2}$/.test(e.target.value)) setSelectedMonth(e.target.value);
            }}
            className="text-xs sm:text-sm font-semibold text-on-surface bg-transparent px-1 cursor-pointer focus:outline-none"
          />
          <button
            type="button"
            aria-label="เดือนถัดไป"
            onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
            className="w-8 h-8 rounded-md flex items-center justify-center text-on-surface hover:bg-surface-low cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sub-tab 1: Day-by-Day Reports */}
      {subTab === 'daily' && (
        <section className="flex flex-col gap-4">
          {/* Live Today Card */}
          <article className="rounded-xl bg-surface-lowest border border-primary/30 p-4 md:p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                <h3 className="text-base font-semibold text-on-surface">
                  วันนี้ (กำลังเปิดขาย) · {formatThaiDate(todayKey)}
                </h3>
              </div>
              <span className="px-2.5 py-0.5 rounded-md bg-warning-container text-on-warning-container text-xs font-semibold">
                ยังไม่ปิดยอด
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="rounded-lg bg-surface-low p-3">
                <p className="text-xs text-on-surface-variant">ยอดขาย</p>
                <p className="font-mono text-lg font-bold text-on-surface tabular-nums mt-0.5">
                  ฿{dailyRevenue.toLocaleString('en-US')}
                </p>
              </div>
              <div className="rounded-lg bg-surface-low p-3">
                <p className="text-xs text-on-surface-variant">จำนวนออเดอร์</p>
                <p className="font-mono text-lg font-bold text-on-surface tabular-nums mt-0.5">
                  {orderCount}
                </p>
              </div>
              <div className="rounded-lg bg-surface-low p-3">
                <p className="text-xs text-on-surface-variant">ค่าใช้จ่าย</p>
                <p className="font-mono text-lg font-bold text-error tabular-nums mt-0.5">
                  ฿{todayExpensesTotal.toLocaleString('en-US')}
                </p>
              </div>
              <div className="rounded-lg bg-surface-low p-3">
                <p className="text-xs text-on-surface-variant">สั่งของเข้าร้าน</p>
                <p className="font-mono text-lg font-bold text-secondary tabular-nums mt-0.5">
                  ฿{todaySuppliesTotal.toLocaleString('en-US')}
                </p>
              </div>
              <div className="rounded-lg bg-surface-low p-3 col-span-2 lg:col-span-1">
                <p className="text-xs text-on-surface-variant">กำไรสุทธิ</p>
                <p
                  className={`font-mono text-lg font-bold tabular-nums mt-0.5 ${
                    todayNetProfit >= 0 ? 'text-success' : 'text-error'
                  }`}
                >
                  ฿{todayNetProfit.toLocaleString('en-US')}
                </p>
              </div>
            </div>
          </article>

          {/* Closed Day-by-Day History */}
          <div className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-base md:text-lg font-semibold text-on-surface">
                ประวัติสรุปยอดวันต่อวัน (ปิดยอดแล้ว)
              </h3>
              <span className="text-xs text-on-surface-variant font-mono tabular-nums">
                {sortedReports.length} วัน
              </span>
            </div>

            {sortedReports.length === 0 ? (
              <div className="rounded-lg bg-surface-low border border-outline-variant/60 p-6 text-center text-sm text-on-surface-variant">
                ยังไม่มีประวัติปิดยอดรายวัน เมื่อกดปุ่ม &quot;เคลียร์จบวัน &amp; สรุปยอด&quot; ระบบจะบันทึกสรุปยอดแต่ละวันไว้ที่นี่
              </div>
            ) : (
              <div className="divide-y divide-outline-variant/60">
                {sortedReports.map((rep) => (
                  <button
                    key={rep.dateKey}
                    type="button"
                    onClick={() => setDetailReport(rep)}
                    className="w-full text-left py-3.5 hover:bg-surface-low/60 px-2 rounded-lg transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-on-surface">
                        {formatThaiDate(rep.dateKey)}{' '}
                        <span className="font-mono text-xs text-on-surface-variant font-normal">
                          ({rep.orderCount} ออเดอร์)
                        </span>
                      </p>
                      <p className="text-xs text-on-surface-variant mt-0.5 truncate">
                        {rep.closedAtLabel}
                        {rep.note ? ` · ${rep.note}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm font-mono tabular-nums shrink-0">
                      <span className="text-on-surface">
                        ขาย <strong>฿{rep.revenue.toLocaleString('en-US')}</strong>
                      </span>
                      <span className="text-error">
                        จ่าย ฿{(rep.totalExpenses + rep.totalSupplies).toLocaleString('en-US')}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md font-bold ${
                          rep.netProfit >= 0
                            ? 'bg-success-container text-on-success-container'
                            : 'bg-error/10 text-error'
                        }`}
                      >
                        สุทธิ ฿{rep.netProfit.toLocaleString('en-US')}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Sub-tab 2: Monthly Report */}
      {subTab === 'monthly' && (
        <section className="flex flex-col gap-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <article className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 flex flex-col justify-between gap-2">
              <header className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-on-surface-variant">ยอดขายรวม</h3>
                <Wallet className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              </header>
              <div>
                <p className="font-mono text-xl md:text-2xl font-bold text-on-surface tabular-nums">
                  ฿{monthlyData.revenue.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-on-surface-variant mt-1">
                  {monthlyData.orders} ออเดอร์ · เฉลี่ย ฿{monthlyData.avgPerDay.toLocaleString('en-US')}/วัน
                </p>
              </div>
            </article>

            <article className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 flex flex-col justify-between gap-2">
              <header className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-on-surface-variant">ค่าใช้จ่ายรวม</h3>
                <TrendingDown className="w-4 h-4 text-error shrink-0" aria-hidden="true" />
              </header>
              <div>
                <p className="font-mono text-xl md:text-2xl font-bold text-error tabular-nums">
                  ฿{monthlyData.totalExpenses.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-on-surface-variant mt-1">
                  {formatThaiMonth(selectedMonth)}
                </p>
              </div>
            </article>

            <article className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 flex flex-col justify-between gap-2">
              <header className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-on-surface-variant">สั่งของเข้าร้านรวม</h3>
                <PackageCheck className="w-4 h-4 text-secondary shrink-0" aria-hidden="true" />
              </header>
              <div>
                <p className="font-mono text-xl md:text-2xl font-bold text-secondary tabular-nums">
                  ฿{monthlyData.totalSupplies.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-on-surface-variant mt-1">
                  รอรับของ {monthSupplyPending} รายการ
                </p>
              </div>
            </article>

            <article className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 flex flex-col justify-between gap-2">
              <header className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-on-surface-variant">กำไรสุทธิ</h3>
                <TrendingUp
                  className={`w-4 h-4 shrink-0 ${monthlyData.netProfit >= 0 ? 'text-success' : 'text-error'}`}
                  aria-hidden="true"
                />
              </header>
              <div>
                <p
                  className={`font-mono text-xl md:text-2xl font-bold tabular-nums ${
                    monthlyData.netProfit >= 0 ? 'text-success' : 'text-error'
                  }`}
                >
                  ฿{monthlyData.netProfit.toLocaleString('en-US')}
                </p>
                <p className="text-xs text-on-surface-variant mt-1">
                  หักค่าใช้จ่ายและสั่งของแล้ว
                </p>
              </div>
            </article>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-5 rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-3.5">
              <h3 className="text-base md:text-lg font-semibold text-on-surface">
                ยอดขายตามหมวด ({formatThaiMonth(selectedMonth)})
              </h3>
              {monthlyData.categoryTotals.map((entry, idx) => {
                const pct = Math.round((entry.amount / maxMonthlyCategory) * 100);
                const barColor = idx % 2 === 0 ? 'bg-primary' : 'bg-secondary';
                return (
                  <div key={entry.category} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-on-surface">{entry.category}</span>
                      <span className="font-mono font-semibold text-on-surface tabular-nums">
                        ฿{entry.amount.toLocaleString('en-US')} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${entry.amount > 0 ? Math.max(4, pct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="lg:col-span-7 rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-3">
              <h3 className="text-base md:text-lg font-semibold text-on-surface">
                ตารางแยกตามวัน ({formatThaiMonth(selectedMonth)})
              </h3>
              {monthlyData.dayRows.length === 0 ? (
                <div className="rounded-lg bg-surface-low p-6 text-center text-sm text-on-surface-variant">
                  ไม่มีข้อมูลในเดือนที่เลือก
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-outline-variant/70 text-xs text-on-surface-variant text-left">
                        <th className="py-2 pr-2 font-semibold">วันที่</th>
                        <th className="py-2 px-2 font-semibold text-right">ยอดขาย</th>
                        <th className="py-2 px-2 font-semibold text-right">ค่าใช้จ่าย</th>
                        <th className="py-2 px-2 font-semibold text-right">สั่งของ</th>
                        <th className="py-2 pl-2 font-semibold text-right">สุทธิ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-outline-variant/50 font-mono tabular-nums text-xs sm:text-sm">
                      {monthlyData.dayRows.map((row) => (
                        <tr key={row.dateKey}>
                          <td className="py-2.5 pr-2 font-sans font-medium text-on-surface whitespace-nowrap">
                            {formatThaiDate(row.dateKey)}
                            {row.isLiveToday && (
                              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-warning-container text-on-warning-container font-semibold">
                                วันนี้
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right text-on-surface">
                            ฿{row.revenue.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 px-2 text-right text-error">
                            ฿{row.expenses.toLocaleString('en-US')}
                          </td>
                          <td className="py-2.5 px-2 text-right text-secondary">
                            ฿{row.supplies.toLocaleString('en-US')}
                          </td>
                          <td
                            className={`py-2.5 pl-2 text-right font-bold ${
                              row.netProfit >= 0 ? 'text-success' : 'text-error'
                            }`}
                          >
                            ฿{row.netProfit.toLocaleString('en-US')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Sub-tab 3: Expenses */}
      {subTab === 'expenses' && (
        <section className="flex flex-col gap-4">
          {!readOnly && (
            <form
              onSubmit={handleSubmitExpense}
              className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 md:p-5 flex flex-col gap-3.5"
            >
              <div className="flex items-center gap-2">
                <ReceiptText className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
                <h3 className="text-base font-semibold text-on-surface">เพิ่มรายการค่าใช้จ่าย</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="exp-date" className="text-xs font-semibold text-on-surface-variant">
                    วันที่
                  </label>
                  <input
                    id="exp-date"
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="exp-cat" className="text-xs font-semibold text-on-surface-variant">
                    หมวดค่าใช้จ่าย
                  </label>
                  <select
                    id="exp-cat"
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="exp-title" className="text-xs font-semibold text-on-surface-variant">
                    รายการ
                  </label>
                  <input
                    id="exp-title"
                    type="text"
                    required
                    maxLength={120}
                    value={expTitle}
                    onChange={(e) => setExpTitle(e.target.value)}
                    placeholder="เช่น ค่าแก๊สหุงต้ม / น้ำแข็ง"
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="exp-amount" className="text-xs font-semibold text-on-surface-variant">
                    จำนวนเงิน (บาท)
                  </label>
                  <input
                    id="exp-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder="350"
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 font-mono text-sm text-on-surface tabular-nums focus:border-primary"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                <div className="flex-1 flex flex-col gap-1">
                  <label htmlFor="exp-note" className="text-xs font-semibold text-on-surface-variant">
                    หมายเหตุ (ไม่บังคับ)
                  </label>
                  <input
                    id="exp-note"
                    type="text"
                    maxLength={240}
                    value={expNote}
                    onChange={(e) => setExpNote(e.target.value)}
                    placeholder="รายละเอียดเพิ่มเติม หรือเลขบิล"
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>บันทึกค่าใช้จ่าย</span>
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base md:text-lg font-semibold text-on-surface">
                รายการค่าใช้จ่าย ({formatThaiMonth(selectedMonth)})
              </h3>
              <span className="font-mono text-sm font-bold text-error tabular-nums">
                รวม ฿{monthlyData.totalExpenses.toLocaleString('en-US')}
              </span>
            </div>

            {filteredExpenses.length === 0 ? (
              <div className="rounded-lg bg-surface-low p-6 text-center text-sm text-on-surface-variant">
                ยังไม่มีรายการค่าใช้จ่ายในเดือนนี้
              </div>
            ) : (
              <div className="divide-y divide-outline-variant/60">
                {filteredExpenses.map((item) => (
                  <div key={item.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-on-surface">
                        {item.title}{' '}
                        <span className="ml-1 px-2 py-0.5 rounded bg-surface-low text-[11px] font-medium text-on-surface-variant">
                          {item.category}
                        </span>
                      </p>
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        {formatThaiDate(item.dateKey)}
                        {item.note ? ` · ${item.note}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-sm font-bold text-error tabular-nums">
                        -฿{item.amount.toLocaleString('en-US')}
                      </span>
                      {!readOnly && (
                        <button
                          type="button"
                          aria-label={`ลบค่าใช้จ่าย ${item.title}`}
                          onClick={() => onDeleteExpense(item.id)}
                          className="p-1.5 rounded-md text-on-surface-variant hover:text-error hover:bg-surface-low cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Sub-tab 4: Store Supply Purchase Orders */}
      {subTab === 'supplies' && (
        <section className="flex flex-col gap-4">
          {!readOnly && (
            <form
              onSubmit={handleSubmitSupply}
              className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 md:p-5 flex flex-col gap-3.5"
            >
              <div className="flex items-center gap-2">
                <PackagePlus className="w-5 h-5 text-secondary shrink-0" aria-hidden="true" />
                <h3 className="text-base font-semibold text-on-surface">บันทึกรายการสั่งของเข้าร้าน</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="sup-date" className="text-xs font-semibold text-on-surface-variant">
                    วันที่สั่ง
                  </label>
                  <input
                    id="sup-date"
                    type="date"
                    required
                    value={supDate}
                    onChange={(e) => setSupDate(e.target.value)}
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="sup-name" className="text-xs font-semibold text-on-surface-variant">
                    ชื่อวัตถุดิบ / สินค้า
                  </label>
                  <input
                    id="sup-name"
                    type="text"
                    required
                    maxLength={120}
                    value={supName}
                    onChange={(e) => setSupName(e.target.value)}
                    placeholder="เช่น กุ้งแม่น้ำ, น้ำปลา, แก้วพลาสติก"
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="sup-supplier" className="text-xs font-semibold text-on-surface-variant">
                    ร้านค้า / ซัพพลายเออร์
                  </label>
                  <input
                    id="sup-supplier"
                    type="text"
                    maxLength={100}
                    value={supSupplier}
                    onChange={(e) => setSupSupplier(e.target.value)}
                    placeholder="เช่น ตลาดสด, แม็คโคร"
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="sup-qty" className="text-xs font-semibold text-on-surface-variant">
                      จำนวน
                    </label>
                    <input
                      id="sup-qty"
                      type="number"
                      min="0.01"
                      step="0.01"
                      required
                      value={supQty}
                      onChange={(e) => setSupQty(e.target.value)}
                      className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 font-mono text-sm text-on-surface tabular-nums focus:border-primary"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="sup-unit" className="text-xs font-semibold text-on-surface-variant">
                      หน่วย
                    </label>
                    <input
                      id="sup-unit"
                      type="text"
                      required
                      maxLength={30}
                      value={supUnit}
                      onChange={(e) => setSupUnit(e.target.value)}
                      placeholder="กก. / ลัง / แพ็ค"
                      className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="sup-cost" className="text-xs font-semibold text-on-surface-variant">
                    ยอดรวม (บาท)
                  </label>
                  <input
                    id="sup-cost"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={supCost}
                    onChange={(e) => setSupCost(e.target.value)}
                    placeholder="850"
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 font-mono text-sm text-on-surface tabular-nums focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="sup-status" className="text-xs font-semibold text-on-surface-variant">
                    สถานะ
                  </label>
                  <select
                    id="sup-status"
                    value={supStatus}
                    onChange={(e) => setSupStatus(e.target.value as SupplyOrderStatus)}
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                  >
                    <option value="ordered">สั่งแล้ว (รอรับของ)</option>
                    <option value="received">รับของแล้ว</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-end">
                <div className="flex-1 flex flex-col gap-1">
                  <label htmlFor="sup-note" className="text-xs font-semibold text-on-surface-variant">
                    หมายเหตุ (ไม่บังคับ)
                  </label>
                  <input
                    id="sup-note"
                    type="text"
                    maxLength={240}
                    value={supNote}
                    onChange={(e) => setSupNote(e.target.value)}
                    placeholder="เช่น ส่งช่วงเช้า 08:00 น."
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-secondary text-on-secondary hover:opacity-90 text-sm font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>บันทึกรายการสั่งของ</span>
                </button>
              </div>
            </form>
          )}

          <div className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-base md:text-lg font-semibold text-on-surface">
                  รายการสั่งของเข้าร้าน ({formatThaiMonth(selectedMonth)})
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5 font-mono tabular-nums">
                  ยอดรวม ฿{monthlyData.totalSupplies.toLocaleString('en-US')} · รอรับของ {monthSupplyPending} รายการ
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                {(
                  [
                    { id: 'all', label: 'ทั้งหมด' },
                    { id: 'ordered', label: 'รอรับของ' },
                    { id: 'received', label: 'รับของแล้ว' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setSupFilter(f.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      supFilter === f.id
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-low text-on-surface border border-outline-variant/70'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredSupplies.length === 0 ? (
              <div className="rounded-lg bg-surface-low p-6 text-center text-sm text-on-surface-variant">
                ยังไม่มีรายการสั่งของเข้าร้านในหมวดนี้
              </div>
            ) : (
              <div className="divide-y divide-outline-variant/60">
                {filteredSupplies.map((order) => {
                  const received = order.status === 'received';
                  return (
                    <div
                      key={order.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-on-surface">
                          {order.itemName}{' '}
                          <span className="font-mono text-xs text-primary font-semibold">
                            ({order.qty} {order.unit})
                          </span>
                        </p>
                        <p className="text-xs text-on-surface-variant mt-0.5">
                          {formatThaiDate(order.dateKey)}
                          {order.supplier ? ` · ร้าน ${order.supplier}` : ''}
                          {order.note ? ` · ${order.note}` : ''}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span className="font-mono text-sm font-bold text-secondary tabular-nums mr-1">
                          ฿{order.totalCost.toLocaleString('en-US')}
                        </span>
                        {readOnly ? (
                          <span
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold ${
                              received
                                ? 'bg-success-container text-on-success-container'
                                : 'bg-warning-container text-on-warning-container'
                            }`}
                          >
                            {received ? 'รับของแล้ว' : 'รอรับของ'}
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onToggleSupplyStatus(order.id, received ? 'ordered' : 'received')
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                                received
                                  ? 'bg-success-container text-on-success-container hover:opacity-85'
                                  : 'bg-warning-container text-on-warning-container hover:opacity-85'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>{received ? 'รับของแล้ว' : 'กดรับของ'}</span>
                            </button>
                            <button
                              type="button"
                              aria-label={`ลบรายการ ${order.itemName}`}
                              onClick={() => onDeleteSupplyOrder(order.id)}
                              className="p-1.5 rounded-md text-on-surface-variant hover:text-error hover:bg-surface-low cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Close Day Confirmation Modal */}
      <Modal
        open={closeModalOpen}
        onClose={() => setCloseModalOpen(false)}
        title="ยืนยันการเคลียร์จบวัน & สรุปยอด"
        subtitle="ระบบจะบันทึกยอดวันนี้เข้าประวัติรายวัน และเคลียร์ออเดอร์/ตะกร้าบนทุกเครื่องเพื่อเริ่มวันใหม่"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmitCloseDay} className="flex flex-col gap-4">
          <div className="rounded-lg bg-surface-low border border-outline-variant/65 p-3.5 flex flex-col gap-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-on-surface-variant">ยอดขายที่จะสรุป</span>
              <span className="font-mono font-bold text-on-surface">
                ฿{dailyRevenue.toLocaleString('en-US')} ({orderCount} ออเดอร์)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">ค่าใช้จ่ายวันนี้</span>
              <span className="font-mono font-semibold text-error">
                -฿{todayExpensesTotal.toLocaleString('en-US')}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">สั่งของเข้าร้านวันนี้</span>
              <span className="font-mono font-semibold text-secondary">
                -฿{todaySuppliesTotal.toLocaleString('en-US')}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-outline-variant/60">
              <span className="font-semibold text-on-surface">กำไรสุทธิ</span>
              <span
                className={`font-mono font-bold ${
                  todayNetProfit >= 0 ? 'text-success' : 'text-error'
                }`}
              >
                ฿{todayNetProfit.toLocaleString('en-US')}
              </span>
            </div>
            <p className="text-[11px] text-on-surface-variant pt-1">
              * สลิปและรายการชำระเงิน {paymentCount} รายการจะยังถูกเก็บไว้ในระบบเพื่อตรวจสอบย้อนหลัง (ขายดีอันดับ 1: {topDishCount} จาน)
            </p>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="close-date" className="text-xs font-semibold text-on-surface-variant">
              วันที่ต้องการบันทึกสรุปยอด
            </label>
            <input
              id="close-date"
              type="date"
              required
              value={closeDateKey}
              onChange={(e) => setCloseDateKey(e.target.value)}
              className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="close-note" className="text-xs font-semibold text-on-surface-variant">
              หมายเหตุปิดวัน (ไม่บังคับ)
            </label>
            <input
              id="close-note"
              type="text"
              maxLength={240}
              value={closeNote}
              onChange={(e) => setCloseNote(e.target.value)}
              placeholder="เช่น เงินสดหน้าเคาน์เตอร์ครบตรง"
              className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setCloseModalOpen(false)}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-outline-variant text-on-surface text-sm font-semibold hover:bg-surface-container cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={closingDay}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container disabled:opacity-50 text-sm font-semibold cursor-pointer"
            >
              ยืนยันเคลียร์จบวัน
            </button>
          </div>
        </form>
      </Modal>

      {/* Daily Report Detail Modal */}
      <Modal
        open={detailReport !== null}
        onClose={() => setDetailReport(null)}
        title={detailReport ? `สรุปยอดวันที่ ${formatThaiDate(detailReport.dateKey)}` : ''}
        subtitle={detailReport?.closedAtLabel}
        maxWidthClass="max-w-md"
      >
        {detailReport && (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-2.5 text-sm">
              <div className="rounded-lg bg-surface-low p-3">
                <p className="text-xs text-on-surface-variant">ยอดขายรวม</p>
                <p className="font-mono font-bold text-on-surface mt-0.5">
                  ฿{detailReport.revenue.toLocaleString('en-US')}
                </p>
              </div>
              <div className="rounded-lg bg-surface-low p-3">
                <p className="text-xs text-on-surface-variant">จำนวนออเดอร์</p>
                <p className="font-mono font-bold text-on-surface mt-0.5">
                  {detailReport.orderCount} ออเดอร์
                </p>
              </div>
              <div className="rounded-lg bg-surface-low p-3">
                <p className="text-xs text-on-surface-variant">ค่าใช้จ่าย + สั่งของ</p>
                <p className="font-mono font-bold text-error mt-0.5">
                  ฿{(detailReport.totalExpenses + detailReport.totalSupplies).toLocaleString('en-US')}
                </p>
              </div>
              <div className="rounded-lg bg-surface-low p-3">
                <p className="text-xs text-on-surface-variant">กำไรสุทธิ</p>
                <p
                  className={`font-mono font-bold mt-0.5 ${
                    detailReport.netProfit >= 0 ? 'text-success' : 'text-error'
                  }`}
                >
                  ฿{detailReport.netProfit.toLocaleString('en-US')}
                </p>
              </div>
            </div>

            {detailReport.categorySales.length > 0 && (
              <div className="flex flex-col gap-2">
                <h4 className="text-sm font-semibold text-on-surface">ยอดขายแยกตามหมวด</h4>
                <div className="divide-y divide-outline-variant/50 rounded-lg border border-outline-variant/60 px-3">
                  {detailReport.categorySales.map((cs) => (
                    <div key={cs.category} className="py-2 flex justify-between text-sm">
                      <span className="text-on-surface">{cs.category}</span>
                      <span className="font-mono font-semibold text-on-surface tabular-nums">
                        ฿{cs.amount.toLocaleString('en-US')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {detailReport.note && (
              <div className="rounded-lg bg-surface-low p-3 text-xs text-on-surface-variant">
                <strong className="text-on-surface">หมายเหตุ:</strong> {detailReport.note}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
