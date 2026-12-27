import { useState, useMemo } from 'react';
import {
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Database,
  History,
  Hourglass,
  Loader2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { KitchenOrder } from '../types';
import { Modal } from './Modal';

interface KitchenViewProps {
  orders: KitchenOrder[];
  billRequestedTableIds?: number[];
  baseServedTotal?: number;
  onToggleItem: (orderId: string, itemId: string) => void;
  onMarkServed: (orderId: string) => void;
  needsSeed?: boolean;
  seeding?: boolean;
  onSeedDatabase?: () => void;
  alarmActive?: boolean;
  alarmOrderIds?: string[];
  soundEnabled?: boolean;
  onToggleSound?: () => void;
  onStopAlarm?: () => void;
  onTestAlarm?: () => void;
  readOnly?: boolean;
}

export function KitchenView({
  orders,
  billRequestedTableIds = [],
  onToggleItem,
  onMarkServed,
  needsSeed = false,
  seeding = false,
  onSeedDatabase,
  alarmActive = false,
  alarmOrderIds = [],
  soundEnabled = true,
  onToggleSound,
  onStopAlarm,
  onTestAlarm,
  readOnly = false,
}: KitchenViewProps) {
  const [selectedServedOrder, setSelectedServedOrder] = useState<KitchenOrder | null>(null);
  const [mobileArchiveOpen, setMobileArchiveOpen] = useState(false);

  const cookingOrders = useMemo(
    () => orders.filter((o) => o.status === 'cooking'),
    [orders]
  );

  const servedOrders = useMemo(
    () => orders.filter((o) => o.status === 'served'),
    [orders]
  );

  const selectedOrderStats = useMemo(() => {
    if (!selectedServedOrder) return { qty: 0, total: 0, hasPrice: false };
    let qty = 0;
    let total = 0;
    let hasPrice = false;
    for (const item of selectedServedOrder.items) {
      qty += item.qty;
      if (typeof item.price === 'number' && item.price > 0) {
        hasPrice = true;
        total += item.qty * item.price;
      }
    }
    return { qty, total, hasPrice };
  }, [selectedServedOrder]);

  return (
    <div className="max-w-6xl mx-auto w-full px-4 md:px-6 py-5 flex flex-col gap-5">
      {/* Continuous New Order Alarm Banner (Sticky until someone clicks Stop) */}
      {alarmActive && (
        <section
          role="alert"
          aria-live="assertive"
          className="sticky top-14 md:top-16 z-20 rounded-xl bg-secondary text-on-secondary p-4 shadow-lg border border-white/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5 animate-bounce" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-base font-bold leading-snug">
                มีออเดอร์ใหม่เข้าครัว!
              </p>
              <p className="text-xs sm:text-sm opacity-95 mt-0.5 truncate">
                {alarmOrderIds.length > 0
                  ? `เลขออเดอร์: ${alarmOrderIds.map((id) => `#${id}`).join(', ')} · เสียงจะดังต่อเนื่องจนกว่าจะกดหยุด`
                  : 'กำลังทดสอบเสียงแจ้งเตือน · กดปุ่มหยุดเพื่อปิดเสียง'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onStopAlarm}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-surface-lowest text-secondary hover:bg-surface-low text-sm font-bold whitespace-nowrap shrink-0 shadow-sm transition-colors cursor-pointer"
          >
            <BellOff className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>หยุดเสียงแจ้งเตือน</span>
          </button>
        </section>
      )}

      {needsSeed && onSeedDatabase && (
        <section className="rounded-xl bg-warning-container text-on-warning-container border border-warning/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <Database className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold">ยังไม่ได้นำเข้าข้อมูลโต๊ะและเมนูลง Firebase</p>
              <p className="text-xs opacity-90 mt-0.5">
                กดปุ่มนี้ครั้งเดียวเพื่อรับออเดอร์จากมือถือลูกค้าแบบเรียลไทม์
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={onSeedDatabase}
            className="self-start sm:self-center min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {seeding && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{seeding ? 'กำลังนำเข้า...' : 'นำเข้าข้อมูลเริ่มต้น'}</span>
          </button>
        </section>
      )}

      {/* Screen Intro & Live Summary */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-on-surface">
            ห้องครัว (KDS)
          </h1>
          <p className="text-sm text-on-surface-variant mt-0.5">
            ติ๊กเช็คลิสต์รายการที่ปรุงเสร็จแล้วกดยืนยันส่งอาหาร · โต๊ะที่ปิดแล้วจะย้ายไปแถบด้านข้างและล้างออกเมื่อจบวัน
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              aria-pressed={soundEnabled}
              className={`min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                soundEnabled
                  ? 'border-primary/40 bg-primary/5 text-primary hover:bg-primary/10'
                  : 'border-outline-variant bg-surface-lowest text-on-surface-variant hover:bg-surface-low'
              }`}
            >
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              ) : (
                <VolumeX className="w-4 h-4 shrink-0" aria-hidden="true" />
              )}
              <span>{soundEnabled ? 'เสียงแจ้งเตือนเปิดอยู่' : 'ปิดเสียงแจ้งเตือน'}</span>
            </button>
          )}
          {onTestAlarm && !alarmActive && (
            <button
              type="button"
              onClick={onTestAlarm}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-low text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <BellRing className="w-4 h-4 shrink-0 text-secondary" aria-hidden="true" />
              <span>ทดสอบเสียง</span>
            </button>
          )}
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-warning-container text-on-warning-container text-sm font-semibold">
            <Hourglass className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums">กำลังปรุง {cookingOrders.length}</span>
          </div>
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-success-container text-on-success-container text-sm font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums">ปิด/ส่งแล้ว {servedOrders.length}</span>
          </div>
        </div>
      </section>

      {/* Main Layout: Active Tickets Grid + Compact Side Rail for Closed/Served Orders */}
      <div className="flex flex-col lg:flex-row gap-5 items-start">
        {/* Active Cooking Orders */}
        <section className="flex-1 min-w-0 w-full">
          {cookingOrders.length === 0 ? (
            <div className="rounded-xl bg-surface-lowest border border-outline-variant/75 p-10 text-center">
              <p className="text-base font-semibold text-on-surface">
                ยังไม่มีออร์เดอร์ที่กำลังปรุง
              </p>
              <p className="text-sm text-on-surface-variant mt-1">
                ออร์เดอร์ใหม่ที่ลูกค้าส่งจากหน้าเมนู QR จะแสดงขึ้นที่นี่อัตโนมัติ
              </p>
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 md:grid-cols-2 ${
                servedOrders.length > 0 ? 'xl:grid-cols-2' : 'lg:grid-cols-3'
              } gap-4 items-stretch`}
            >
              {cookingOrders.map((order) => {
                const doneItems = order.items.filter((i) => i.done).length;
                const totalItems = order.items.length;
                const allDone = doneItems === totalItems;

                const statusClasses = allDone
                  ? 'bg-primary text-on-primary'
                  : 'bg-warning-container text-on-warning-container';

                const statusLabel = allDone ? 'พร้อมเสิร์ฟ' : 'กำลังปรุง';
                const isNewAlert = alarmActive && alarmOrderIds.includes(order.id);

                return (
                  <article
                    key={order.id}
                    className={`h-full rounded-xl bg-surface-lowest p-4 flex flex-col justify-between gap-4 border transition-colors ${
                      isNewAlert
                        ? 'border-secondary ring-2 ring-secondary/25'
                        : 'border-outline-variant/80'
                    }`}
                  >
                    <div>
                      <header className="flex items-start justify-between gap-2 pb-3 border-b border-outline-variant/60">
                        <div>
                          <h2 className="text-lg font-semibold text-on-surface flex items-center gap-2 flex-wrap">
                            <span>{order.table}</span>
                            {billRequestedTableIds.includes(order.tableId) && (
                              <span className="text-xs font-semibold px-2 py-0.5 rounded bg-secondary/15 text-secondary">
                                รอเช็คบิล
                              </span>
                            )}
                          </h2>
                          <p className="font-mono text-xs text-on-surface-variant tabular-nums mt-0.5">
                            #{order.id} · {order.timeLabel}
                          </p>
                        </div>
                        <span
                          className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${statusClasses}`}
                        >
                          {statusLabel}
                        </span>
                      </header>

                      <div className="mt-3.5 flex flex-col gap-2">
                        <div className="flex items-center justify-between text-xs text-on-surface-variant mb-0.5">
                          <span>เช็คลิสต์รายการอาหาร</span>
                          <span className="font-mono font-semibold tabular-nums">
                            {doneItems}/{totalItems} เสร็จสิ้น
                          </span>
                        </div>

                        {order.items.map((item) => (
                          <label
                            key={item.id}
                            className={`min-h-[56px] flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                              readOnly ? 'cursor-default' : 'cursor-pointer'
                            } ${
                              item.done
                                ? 'bg-success-container/85 border-success/25 text-on-success-container'
                                : 'bg-surface-low border-outline-variant/65 text-on-surface hover:bg-surface-container'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={item.done}
                              disabled={readOnly}
                              onChange={() => {
                                if (!readOnly) onToggleItem(order.id, item.id);
                              }}
                              className="sr-only"
                            />
                            <span
                              aria-hidden="true"
                              className={`w-5 h-5 rounded-sm border flex items-center justify-center shrink-0 transition-colors ${
                                item.done
                                  ? 'bg-success border-success text-on-success'
                                  : 'bg-surface-lowest border-outline'
                              }`}
                            >
                              {item.done && <Check className="w-3.5 h-3.5" strokeWidth={3} />}
                            </span>
                            <div className="flex-1 min-w-0">
                              <p
                                className={`text-sm font-medium leading-snug ${
                                  item.done ? 'line-through opacity-85' : ''
                                }`}
                              >
                                <span className="font-mono font-semibold tabular-nums mr-1.5">
                                  x{item.qty}
                                </span>
                                {item.name}
                              </p>
                              {item.note && (
                                <p className="text-xs opacity-80 mt-0.5">
                                  หมายเหตุ: {item.note}
                                </p>
                              )}
                            </div>
                          </label>
                        ))}
                      </div>
                    </div>

                    <footer className="pt-3 border-t border-outline-variant/60">
                      {readOnly ? (
                        <div className="w-full py-2.5 px-4 rounded-lg bg-surface-low text-on-surface-variant text-center text-sm font-semibold">
                          กำลังเตรียมอาหาร ({doneItems}/{totalItems})
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onMarkServed(order.id)}
                          className={`w-full min-h-[42px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-sm font-semibold transition-opacity hover:opacity-90 cursor-pointer ${
                            allDone
                              ? 'bg-success text-on-success'
                              : 'bg-primary text-on-primary'
                          }`}
                        >
                          <BellRing className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>
                            ยืนยันส่งอาหาร ({doneItems}/{totalItems})
                          </span>
                        </button>
                      )}
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Compact Side Rail for Closed / Served Orders (Hidden completely after Close Day clears them) */}
        {servedOrders.length > 0 && (
          <aside
            aria-label="รายการที่ปิดโต๊ะและส่งอาหารแล้ว"
            className="w-full lg:w-64 xl:w-72 shrink-0 rounded-xl bg-surface-lowest border border-outline-variant/80 overflow-hidden lg:sticky lg:top-20"
          >
            {/* Header / Mobile Toggle */}
            <button
              type="button"
              onClick={() => setMobileArchiveOpen((open) => !open)}
              className="w-full px-3.5 py-3 flex items-center justify-between gap-2 bg-surface-low border-b border-outline-variant/60 text-left lg:pointer-events-none cursor-pointer lg:cursor-default"
            >
              <div className="flex items-center gap-2 min-w-0">
                <History className="w-4 h-4 text-success shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-on-surface truncate">
                  ปิดโต๊ะ / ส่งแล้ว ({servedOrders.length})
                </span>
              </div>
              <span className="lg:hidden text-on-surface-variant shrink-0">
                {mobileArchiveOpen ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
              </span>
            </button>

            {/* Compact Clickable Rows */}
            <div
              className={`${
                mobileArchiveOpen ? 'flex' : 'hidden'
              } lg:flex flex-col divide-y divide-outline-variant/50 max-h-[60vh] overflow-y-auto`}
            >
              {servedOrders.map((order) => {
                const qtySum = order.items.reduce((s, i) => s + i.qty, 0);
                return (
                  <button
                    key={order.id}
                    type="button"
                    onClick={() => setSelectedServedOrder(order)}
                    className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-surface-low transition-colors text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-on-surface truncate">
                        {order.table}
                        <span className="ml-1.5 font-mono font-normal text-[11px] text-on-surface-variant tabular-nums">
                          #{order.id}
                        </span>
                      </p>
                      <p className="text-[11px] text-on-surface-variant mt-0.5 tabular-nums truncate">
                        {order.timeLabel} · {qtySum} รายการ
                      </p>
                    </div>
                    <ChevronRight
                      className="w-3.5 h-3.5 text-on-surface-variant shrink-0"
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>
          </aside>
        )}
      </div>

      {/* Detail Modal for inspecting a closed / served order */}
      <Modal
        open={selectedServedOrder !== null}
        onClose={() => setSelectedServedOrder(null)}
        title={
          selectedServedOrder
            ? `รายการที่ปิดแล้ว · ${selectedServedOrder.table}`
            : ''
        }
        subtitle={
          selectedServedOrder
            ? `ออร์เดอร์ #${selectedServedOrder.id} · ${selectedServedOrder.timeLabel}`
            : undefined
        }
        maxWidthClass="max-w-md"
        footer={
          <button
            type="button"
            onClick={() => setSelectedServedOrder(null)}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        }
      >
        {selectedServedOrder && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="px-2.5 py-1 rounded-md bg-success-container text-on-success-container font-semibold">
                ปิดโต๊ะ / ส่งอาหารแล้ว
              </span>
              <span className="font-mono text-on-surface-variant tabular-nums">
                รวม {selectedOrderStats.qty} รายการ
              </span>
            </div>

            <div className="flex flex-col gap-2 max-h-72 overflow-y-auto pr-0.5">
              {selectedServedOrder.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-start justify-between gap-3 p-3 rounded-lg bg-surface-low border border-outline-variant/60"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-on-surface">
                      <span className="font-mono font-semibold text-primary tabular-nums mr-1.5">
                        x{item.qty}
                      </span>
                      {item.name}
                    </p>
                    {item.note && (
                      <p className="text-xs text-on-surface-variant mt-0.5">
                        หมายเหตุ: {item.note}
                      </p>
                    )}
                  </div>
                  {typeof item.price === 'number' && item.price > 0 && (
                    <span className="font-mono text-sm font-semibold text-on-surface tabular-nums shrink-0">
                      ฿{(item.qty * item.price).toLocaleString('en-US')}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {selectedOrderStats.hasPrice && (
              <div className="rounded-lg bg-surface-low px-4 py-3 flex items-center justify-between border border-outline-variant/70">
                <span className="text-sm font-medium text-on-surface-variant">
                  ยอดรวมออร์เดอร์นี้
                </span>
                <span className="font-mono text-lg font-bold text-secondary tabular-nums">
                  ฿{selectedOrderStats.total.toLocaleString('en-US')}
                </span>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
