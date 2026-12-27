import { useEffect, useState, useMemo } from 'react';
import {
  BellOff,
  BellRing,
  Check,
  CheckCircle2,
  Database,
  Hourglass,
  Loader2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { KitchenOrder } from '../types';

interface KitchenViewProps {
  orders: KitchenOrder[];
  billRequestedTableIds?: number[];
  baseServedTotal: number;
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

type KitchenFilter = 'all' | 'cooking' | 'served';
const KITCHEN_FILTER_KEY = 'porjai_kitchen_filter';

function loadKitchenFilter(): KitchenFilter {
  try {
    const saved = window.sessionStorage.getItem(KITCHEN_FILTER_KEY);
    if (saved === 'all' || saved === 'cooking' || saved === 'served') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'all';
}

export function KitchenView({
  orders,
  billRequestedTableIds = [],
  baseServedTotal,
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
  const [filter, setFilter] = useState<KitchenFilter>(() => loadKitchenFilter());

  useEffect(() => {
    try {
      window.sessionStorage.setItem(KITCHEN_FILTER_KEY, filter);
    } catch {
      // Ignore storage errors
    }
  }, [filter]);

  const counts = useMemo(() => {
    const cooking = orders.filter((o) => o.status === 'cooking').length;
    const served = baseServedTotal + orders.filter((o) => o.status === 'served').length;
    return { cooking, served };
  }, [orders, baseServedTotal]);

  const filteredOrders = useMemo(
    () => (filter === 'all' ? orders : orders.filter((o) => o.status === filter)),
    [orders, filter]
  );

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
            ติ๊กเช็คลิสต์รายการที่ปรุงเสร็จแล้วกดยืนยันส่งอาหาร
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
            <span className="font-mono tabular-nums">กำลังปรุง {counts.cooking} โต๊ะ</span>
          </div>
          <div className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-success-container text-on-success-container text-sm font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums">เสิร์ฟแล้ว {counts.served} โต๊ะ</span>
          </div>
        </div>
      </section>

      {/* Filter Bar */}
      <nav aria-label="ตัวกรองออเดอร์" className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'all', label: 'ทั้งหมด' },
            { id: 'cooking', label: 'กำลังปรุง' },
            { id: 'served', label: 'ส่งอาหารแล้ว' },
          ] as const
        ).map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(tab.id)}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-lowest text-on-surface border border-outline-variant/80 hover:bg-surface-low'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>

      {/* Tickets Grid */}
      {filteredOrders.length === 0 ? (
        <div className="rounded-xl bg-surface-lowest border border-outline-variant/75 p-10 text-center">
          <p className="text-base font-semibold text-on-surface">ไม่มีออเดอร์ในหมวดนี้</p>
          <p className="text-sm text-on-surface-variant mt-1">
            ออเดอร์ใหม่ที่ลูกค้าส่งจากหน้าเมนู QR จะแสดงขึ้นที่นี่อัตโนมัติ
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {filteredOrders.map((order) => {
            const doneItems = order.items.filter((i) => i.done).length;
            const totalItems = order.items.length;
            const allDone = doneItems === totalItems;
            const isServed = order.status === 'served';

            const statusClasses = isServed
              ? 'bg-success-container text-on-success-container'
              : allDone
                ? 'bg-primary text-on-primary'
                : 'bg-warning-container text-on-warning-container';

            const statusLabel = isServed ? 'ส่งอาหารแล้ว' : allDone ? 'พร้อมเสิร์ฟ' : 'กำลังปรุง';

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
                          isServed || readOnly ? 'cursor-default' : 'cursor-pointer'
                        } ${
                          item.done
                            ? 'bg-success-container/85 border-success/25 text-on-success-container'
                            : 'bg-surface-low border-outline-variant/65 text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={item.done}
                          disabled={isServed || readOnly}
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
                  {isServed ? (
                    <div className="w-full py-2.5 px-4 rounded-lg bg-surface-container text-on-surface-variant text-center text-sm font-semibold">
                      ดำเนินการส่งอาหารเรียบร้อย
                    </div>
                  ) : readOnly ? (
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
    </div>
  );
}
