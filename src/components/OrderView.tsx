import { useState, useMemo } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Minus,
  Plus,
  QrCode,
  UtensilsCrossed,
  BadgeCheck,
  MessageSquareText,
} from 'lucide-react';
import { CartEntry, DiningTable, MenuCategory, MenuItem } from '../types';
import { MENU_CATEGORIES } from '../data/initialData';
import { FoodImage } from './FoodImage';
import { QrCodeSvg } from './QrCodeSvg';
import { Modal } from './Modal';

interface OrderViewProps {
  menuItems: MenuItem[];
  tables: DiningTable[];
  activeTableId: number;
  onSelectTable: (tableId: number) => void;
  cart: Record<number, CartEntry>;
  onChangeQty: (menuId: number, delta: number) => void;
  onChangeNote: (menuId: number, note: string) => void;
  onSendToKitchen: () => string | null;
  onConfirmPayment: (amount: number, orderId?: string) => void;
  onGoToKitchen: () => void;
  paymentModalOpen: boolean;
  onOpenPaymentModal: () => void;
  onClosePaymentModal: () => void;
}

export function OrderView({
  menuItems,
  tables,
  activeTableId,
  onSelectTable,
  cart,
  onChangeQty,
  onChangeNote,
  onSendToKitchen,
  onConfirmPayment,
  onGoToKitchen,
  paymentModalOpen,
  onOpenPaymentModal,
  onClosePaymentModal,
}: OrderViewProps) {
  const [activeCategory, setActiveCategory] = useState<'ทั้งหมด' | MenuCategory>('ทั้งหมด');
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [expandedNoteId, setExpandedNoteId] = useState<number | null>(null);
  const [paidSuccess, setPaidSuccess] = useState(false);

  const activeTable = useMemo(
    () => tables.find((t) => t.id === activeTableId) ?? tables[0],
    [tables, activeTableId]
  );

  const filteredItems = useMemo(
    () =>
      activeCategory === 'ทั้งหมด'
        ? menuItems
        : menuItems.filter((item) => item.category === activeCategory),
    [menuItems, activeCategory]
  );

  const cartSummary = useMemo(() => {
    let qty = 0;
    let total = 0;
    for (const item of menuItems) {
      const entry = cart[item.id];
      if (entry && entry.qty > 0) {
        qty += entry.qty;
        total += entry.qty * item.price;
      }
    }
    return { qty, total };
  }, [menuItems, cart]);

  const tableExistingTotal = useMemo(() => {
    if (!activeTable) return 0;
    return activeTable.orders.reduce((sum, o) => sum + o.qty * o.price, 0);
  }, [activeTable]);

  const payableAmount = cartSummary.total > 0 ? cartSummary.total : tableExistingTotal;

  const handleSendOrder = () => {
    const orderId = onSendToKitchen();
    if (orderId) {
      setLastOrderId(orderId);
      setExpandedNoteId(null);
    }
  };

  const handleOpenPay = () => {
    setPaidSuccess(false);
    onOpenPaymentModal();
  };

  const handleConfirmPaid = () => {
    onConfirmPayment(payableAmount, lastOrderId ?? undefined);
    setPaidSuccess(true);
  };

  return (
    <div className="max-w-5xl mx-auto w-full px-4 md:px-6 pt-5 pb-28 flex flex-col gap-5">
      {/* Table Welcome Banner */}
      <section className="rounded-xl bg-primary text-on-primary p-5 md:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-on-primary-container">
            <span>ยินดีต้อนรับสู่</span>
            <label className="sr-only" htmlFor="active-table-select">
              เลือกโต๊ะ
            </label>
            <select
              id="active-table-select"
              value={activeTable?.id ?? activeTableId}
              onChange={(e) => {
                onSelectTable(Number(e.target.value));
                setLastOrderId(null);
              }}
              className="bg-primary-container text-on-primary border border-on-primary-container/30 rounded-md px-2 py-0.5 text-xs font-mono font-semibold cursor-pointer"
            >
              {tables.map((t) => (
                <option key={t.id} value={t.id} className="bg-primary text-on-primary">
                  {t.name} ({t.zone})
                </option>
              ))}
            </select>
          </div>
          <h1 className="font-display text-2xl md:text-3xl font-bold mt-1.5 text-balance leading-tight">
            เลือกเมนูจานโปรด
          </h1>
          <p className="text-sm text-on-primary-container mt-1">
            ปรุงสดใหม่ทุกจาน · ส่งตรงเข้าครัวทันที
          </p>
        </div>

        <div className="hidden sm:flex w-14 h-14 rounded-xl bg-primary-container/80 items-center justify-center shrink-0">
          <UtensilsCrossed className="w-7 h-7 text-on-primary-container" aria-hidden="true" />
        </div>
      </section>

      {/* Order Sent Confirmation Banner */}
      {lastOrderId && (
        <section
          role="status"
          className="rounded-xl bg-success-container text-on-success-container p-4 border border-success/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-success" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">ส่งออเดอร์เข้าครัวเรียบร้อยแล้ว</p>
              <p className="text-sm mt-0.5 opacity-90">
                เลขออเดอร์ <span className="font-mono font-semibold">#{lastOrderId}</span> · ห้องครัวกำลังจัดเตรียมอาหารให้{activeTable?.name}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToKitchen}
            className="self-start sm:self-center px-3.5 py-2 rounded-lg bg-success text-on-success text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
          >
            ดูสถานะในครัว
          </button>
        </section>
      )}

      {/* Category Filter Tabs */}
      <nav aria-label="หมวดหมู่อาหาร" className="overflow-x-auto no-scrollbar -mx-4 px-4 md:mx-0 md:px-0">
        <div className="flex items-center gap-2 w-max py-0.5">
          {(['ทั้งหมด', ...MENU_CATEGORIES] as const).map((cat) => {
            const isSelected = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setActiveCategory(cat)}
                className={`min-h-[38px] px-4 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-lowest text-on-surface border border-outline-variant/80 hover:bg-surface-low'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Menu Section Header */}
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold text-on-surface">
          {activeCategory === 'ทั้งหมด' ? 'เมนูแนะนำทั้งหมด' : `หมวด${activeCategory}`}
        </h2>
        <span className="font-mono text-xs text-on-surface-variant tabular-nums whitespace-nowrap">
          {filteredItems.length} รายการ
        </span>
      </div>

      {/* Menu Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 md:gap-4 items-stretch">
        {filteredItems.map((item) => {
          const entry = cart[item.id] ?? { qty: 0, note: '' };
          const isUnavailable = !item.available;
          const isNoteOpen = expandedNoteId === item.id;

          return (
            <article
              key={item.id}
              className={`rounded-xl bg-surface-lowest border border-outline-variant/75 p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                isUnavailable ? 'opacity-65' : ''
              }`}
            >
              <div className="flex items-start gap-3.5">
                <FoodImage
                  src={item.img}
                  alt={item.name}
                  className="w-22 h-22 sm:w-24 sm:h-24 rounded-lg shrink-0"
                />
                <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[88px] sm:min-h-[96px]">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs text-on-surface-variant">
                      <span>{item.category}</span>
                      {isUnavailable && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-error font-semibold">ของหมดชั่วคราว</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-on-surface mt-0.5 leading-snug">
                      {item.name}
                    </h3>
                    <p className="text-sm text-on-surface-variant mt-0.5 line-clamp-2 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 mt-2.5">
                    <span className="font-mono text-base font-semibold text-secondary tabular-nums">
                      ฿{item.price.toLocaleString('en-US')}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {entry.qty > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedNoteId(isNoteOpen ? null : item.id)
                            }
                            aria-label={`เพิ่มหมายเหตุ ${item.name}`}
                            title="เพิ่มหมายเหตุถึงครัว"
                            className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
                              entry.note || isNoteOpen
                                ? 'border-primary/40 bg-primary/5 text-primary'
                                : 'border-outline-variant/80 text-on-surface-variant hover:bg-surface-low'
                            }`}
                          >
                            <MessageSquareText className="w-4 h-4" aria-hidden="true" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onChangeQty(item.id, -1)}
                            aria-label={`ลดจำนวน ${item.name}`}
                            className="min-h-[34px] min-w-[34px] rounded-lg border border-outline-variant/80 bg-surface-low text-on-surface flex items-center justify-center hover:bg-surface-container transition-colors cursor-pointer"
                          >
                            <Minus className="w-4 h-4" aria-hidden="true" />
                          </button>

                          <span className="font-mono text-sm font-semibold text-on-surface w-6 text-center tabular-nums">
                            {entry.qty}
                          </span>
                        </>
                      )}

                      <button
                        type="button"
                        disabled={isUnavailable}
                        onClick={() => onChangeQty(item.id, 1)}
                        aria-label={`เพิ่ม ${item.name}`}
                        className="min-h-[34px] min-w-[34px] rounded-lg border border-outline-variant/80 bg-surface-container text-on-surface flex items-center justify-center hover:bg-primary hover:text-on-primary hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Plus className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {entry.qty > 0 && isNoteOpen && (
                <div className="pt-2.5 border-t border-outline-variant/50">
                  <label className="sr-only" htmlFor={`note-${item.id}`}>
                    หมายเหตุถึงครัวสำหรับ {item.name}
                  </label>
                  <input
                    id={`note-${item.id}`}
                    type="text"
                    value={entry.note}
                    onChange={(e) => onChangeNote(item.id, e.target.value)}
                    placeholder="หมายเหตุถึงครัว เช่น ไม่ใส่ถั่วงอก, เผ็ดน้อย, หวานน้อย"
                    className="w-full rounded-lg border border-outline-variant bg-surface-low px-3 py-2 text-sm text-on-surface placeholder:text-outline focus:border-primary"
                  />
                </div>
              )}
              {entry.qty > 0 && !isNoteOpen && entry.note && (
                <p className="text-xs text-on-surface-variant pt-2 border-t border-outline-variant/40">
                  หมายเหตุ: {entry.note}
                </p>
              )}
            </article>
          );
        })}
      </div>

      {/* Sticky Bottom Cart & Payment Bar */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-surface-lowest/95 backdrop-blur-md border-t border-outline-variant/80 shadow-[0_-4px_20px_rgba(20,36,80,0.06)]">
        <div className="max-w-5xl mx-auto px-4 md:px-6 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-on-surface-variant">
              รวม{' '}
              <span className="font-mono font-semibold text-on-surface tabular-nums">
                {cartSummary.qty}
              </span>{' '}
              รายการ
              {activeTable && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono">{activeTable.name}</span>
                </>
              )}
            </p>
            <p className="font-mono text-lg font-bold text-on-surface tabular-nums leading-tight">
              ฿{cartSummary.total.toLocaleString('en-US')}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={cartSummary.qty === 0}
              onClick={handleSendOrder}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ChefHat className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>ส่งเข้าครัว</span>
            </button>
            <button
              type="button"
              disabled={payableAmount <= 0}
              onClick={handleOpenPay}
              className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-secondary text-on-secondary text-sm font-semibold hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>จ่าย QR</span>
            </button>
          </div>
        </div>
      </div>

      {/* PromptPay QR Payment Modal */}
      <Modal
        open={paymentModalOpen}
        onClose={onClosePaymentModal}
        title="สแกน QR ชำระเงิน"
        subtitle={`พร้อมเพย์ (PromptPay) · ${activeTable?.name ?? 'โต๊ะ 04'}`}
        maxWidthClass="max-w-sm"
        footer={
          <>
            <button
              type="button"
              onClick={onClosePaymentModal}
              className="px-4 py-2 rounded-lg border border-outline-variant text-on-surface text-sm font-semibold hover:bg-surface-container transition-colors cursor-pointer"
            >
              ปิด
            </button>
            {!paidSuccess && (
              <button
                type="button"
                disabled={payableAmount <= 0}
                onClick={handleConfirmPaid}
                className="px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container disabled:opacity-50 transition-colors cursor-pointer"
              >
                แจ้งโอนเงินแล้ว
              </button>
            )}
          </>
        }
      >
        <div className="flex flex-col items-center gap-4">
          <div className="w-full rounded-lg bg-primary text-on-primary py-2 px-4 text-center text-sm font-semibold">
            Thai QR Payment · พอใจ คาเฟ่
          </div>

          <div className="p-4 rounded-xl bg-surface-lowest border border-outline-variant/80">
            <QrCodeSvg
              value={`PROMPTPAY-PORJAI-${activeTable?.code ?? 'TBL-04'}-${payableAmount}`}
              size={176}
              label="QR Code ชำระเงินพร้อมเพย์"
            />
          </div>

          <div className="w-full rounded-lg bg-surface-low px-4 py-3 flex items-center justify-between">
            <span className="text-sm text-on-surface-variant">ยอดที่ต้องชำระ</span>
            <span className="font-mono text-2xl font-bold text-secondary tabular-nums">
              ฿{payableAmount.toLocaleString('en-US')}
            </span>
          </div>

          {cartSummary.total === 0 && tableExistingTotal > 0 && (
            <p className="text-xs text-on-surface-variant text-center">
              คำนวณจากยอดอาหารปัจจุบันของ{activeTable?.name}
            </p>
          )}

          {paidSuccess && (
            <div className="w-full rounded-lg bg-success-container text-on-success-container p-3 flex items-center justify-center gap-2 text-sm font-semibold">
              <BadgeCheck className="w-5 h-5 shrink-0 text-success" aria-hidden="true" />
              <span>ชำระเงินสำเร็จ ขอบคุณที่ใช้บริการครับ</span>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
