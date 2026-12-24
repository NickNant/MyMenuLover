import { useEffect, useRef } from 'react';
import { ArrowLeft, MessageSquareText, Minus, Plus } from 'lucide-react';
import { CartEntry, MenuItem } from '../types';
import { FoodImage } from './FoodImage';

interface DishPreviewViewProps {
  item: MenuItem | null;
  entry?: CartEntry;
  showOrderControls?: boolean;
  onChangeQty?: (menuId: number, delta: number) => void;
  onChangeNote?: (menuId: number, note: string) => void;
  onClose: () => void;
}

export function DishPreviewView({
  item,
  entry = { qty: 0, note: '' },
  showOrderControls = true,
  onChangeQty,
  onChangeNote,
  onClose,
}: DishPreviewViewProps) {
  const pushedHistoryRef = useRef(false);
  const closingViaBackRef = useRef(false);
  const fallbackTimerRef = useRef<number | null>(null);

  const clearFallbackTimer = () => {
    if (fallbackTimerRef.current !== null) {
      window.clearTimeout(fallbackTimerRef.current);
      fallbackTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!item) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // Push a browser history entry so mobile hardware/gesture Back closes this view
    try {
      window.history.pushState({ dishPreviewId: item.id }, '');
      pushedHistoryRef.current = true;
    } catch {
      pushedHistoryRef.current = false;
    }
    closingViaBackRef.current = false;

    const handlePopState = () => {
      clearFallbackTimer();
      pushedHistoryRef.current = false;
      closingViaBackRef.current = true;
      onClose();
    };

    const requestClose = () => {
      if (pushedHistoryRef.current) {
        pushedHistoryRef.current = false;
        closingViaBackRef.current = true;
        window.history.back();
        clearFallbackTimer();
        // Safety fallback in case the host environment ignores history.back()
        fallbackTimerRef.current = window.setTimeout(() => {
          fallbackTimerRef.current = null;
          onClose();
        }, 120);
      } else {
        onClose();
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        requestClose();
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      clearFallbackTimer();
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);

      // Clean up dangling history entry if parent unmounted/closed programmatically
      if (pushedHistoryRef.current && !closingViaBackRef.current) {
        pushedHistoryRef.current = false;
        try {
          if (window.history.state && typeof window.history.state.dishPreviewId !== 'undefined') {
            window.history.back();
          }
        } catch {
          // Ignore history cleanup errors
        }
      }
    };
  }, [item?.id]);

  if (!item) return null;

  const isUnavailable = !item.available;

  const handleBackClick = () => {
    if (pushedHistoryRef.current) {
      pushedHistoryRef.current = false;
      closingViaBackRef.current = true;
      window.history.back();
      clearFallbackTimer();
      fallbackTimerRef.current = window.setTimeout(() => {
        fallbackTimerRef.current = null;
        onClose();
      }, 120);
    } else {
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`รูปภาพและรายละเอียด ${item.name}`}
      onClick={handleBackClick}
      className="fixed inset-0 z-50 bg-surface-lowest md:bg-on-surface/65 md:backdrop-blur-sm flex flex-col md:items-center md:justify-center md:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full h-full md:h-auto md:max-w-lg md:max-h-[90vh] bg-surface-lowest md:rounded-2xl md:border md:border-outline-variant/70 md:shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Top Navigation Bar with Back Button */}
        <header className="shrink-0 h-14 px-3 md:px-4 flex items-center justify-between gap-3 border-b border-outline-variant/70 bg-surface-lowest/95 backdrop-blur-sm">
          <button
            type="button"
            onClick={handleBackClick}
            className="min-h-[42px] inline-flex items-center gap-1.5 px-2.5 -ml-1 rounded-lg text-primary hover:bg-surface-low text-sm font-semibold transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5 shrink-0" aria-hidden="true" />
            <span>ย้อนกลับ</span>
          </button>
          <span className="text-xs font-semibold text-on-surface-variant truncate pr-1">
            {item.category}
          </span>
        </header>

        {/* Scrollable Large Photo & Details */}
        <div className="flex-1 overflow-y-auto">
          <div className="w-full bg-surface-container">
            <FoodImage
              src={item.img}
              alt={item.name}
              className={`w-full aspect-square sm:aspect-[4/3] max-h-[55vh] rounded-none ${
                isUnavailable ? 'grayscale opacity-75' : ''
              }`}
            />
          </div>

          <div className="p-5 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                  <span>{item.category}</span>
                  {isUnavailable && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-error font-semibold">ของหมดชั่วคราว</span>
                    </>
                  )}
                </div>
                <h2 className="font-display text-2xl font-bold text-on-surface mt-1 leading-tight">
                  {item.name}
                </h2>
              </div>
              <span className="font-mono text-2xl font-bold text-secondary tabular-nums shrink-0">
                ฿{item.price.toLocaleString('en-US')}
              </span>
            </div>

            <p className="text-sm sm:text-base text-on-surface-variant leading-relaxed">
              {item.desc}
            </p>

            {showOrderControls && entry.qty > 0 && onChangeNote && (
              <div className="pt-3 mt-1 border-t border-outline-variant/60 flex flex-col gap-1.5">
                <label
                  htmlFor={`detail-note-${item.id}`}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-on-surface"
                >
                  <MessageSquareText className="w-4 h-4 text-primary" aria-hidden="true" />
                  <span>หมายเหตุถึงครัว</span>
                </label>
                <input
                  id={`detail-note-${item.id}`}
                  type="text"
                  value={entry.note}
                  onChange={(e) => onChangeNote(item.id, e.target.value)}
                  placeholder="เช่น ไม่ใส่ถั่วงอก, เผ็ดน้อย, หวานน้อย"
                  className="w-full rounded-lg border border-outline-variant bg-surface-low px-3.5 py-2.5 text-sm text-on-surface placeholder:text-outline focus:border-primary"
                />
              </div>
            )}
          </div>
        </div>

        {/* Sticky Order Action Footer */}
        {showOrderControls && onChangeQty && (
          <footer className="shrink-0 p-4 border-t border-outline-variant/75 bg-surface-lowest flex items-center gap-3">
            {entry.qty === 0 ? (
              <button
                type="button"
                disabled={isUnavailable}
                onClick={() => onChangeQty(item.id, 1)}
                className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-xl bg-primary text-on-primary hover:bg-primary-container disabled:opacity-45 disabled:cursor-not-allowed text-sm font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {isUnavailable
                    ? 'ขออภัย ของหมดชั่วคราว'
                    : `เพิ่มลงตะกร้า · ฿${item.price.toLocaleString('en-US')}`}
                </span>
              </button>
            ) : (
              <>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onChangeQty(item.id, -1)}
                    aria-label={`ลดจำนวน ${item.name}`}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-outline-variant bg-surface-low text-on-surface flex items-center justify-center hover:bg-surface-container transition-colors cursor-pointer"
                  >
                    <Minus className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <span className="font-mono text-base font-bold text-on-surface w-8 text-center tabular-nums">
                    {entry.qty}
                  </span>
                  <button
                    type="button"
                    disabled={isUnavailable}
                    onClick={() => onChangeQty(item.id, 1)}
                    aria-label={`เพิ่ม ${item.name}`}
                    className="min-h-[44px] min-w-[44px] rounded-xl border border-outline-variant bg-surface-container text-on-surface flex items-center justify-center hover:bg-primary hover:text-on-primary hover:border-primary disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleBackClick}
                  className="flex-1 min-h-[44px] inline-flex items-center justify-center rounded-xl bg-primary text-on-primary hover:bg-primary-container text-sm font-semibold transition-colors cursor-pointer"
                >
                  ตกลง · ฿{(entry.qty * item.price).toLocaleString('en-US')}
                </button>
              </>
            )}
          </footer>
        )}
      </div>
    </div>
  );
}
