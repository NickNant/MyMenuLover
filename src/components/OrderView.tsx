import { useEffect, useState, useMemo, useRef, ChangeEvent } from 'react';
import {
  Camera,
  CheckCircle2,
  ChefHat,
  Copy,
  ImagePlus,
  Loader2,
  Minus,
  Plus,
  QrCode,
  Trash2,
  BadgeCheck,
  MessageSquareText,
  Download,
  AlertCircle,
  ReceiptText,
  BellRing,
} from 'lucide-react';
import { CartEntry, DiningTable, MenuCategory, MenuItem, PromptPayConfig, SlipRecord } from '../types';
import { MENU_CATEGORIES, sortMenuItemsForDisplay } from '../data/initialData';
import {
  downloadBillReceiptQrPng,
  downloadQrPng,
  fetchPaymentQrPayload,
  generatePromptPayPayload,
  parsePromptPayId,
  withAmountPromptPayPayload,
} from '../utils/promptpay';
import { compressImageFile, uploadPaymentSlip } from '../utils/slipUpload';
import { speakThaiPrompt, warmUpThaiVoice } from '../utils/voicePrompt';
import { FoodImage } from './FoodImage';
import { QrCodeSvg } from './QrCodeSvg';
import { Modal } from './Modal';
import { DishPreviewView } from './DishPreviewView';

interface OrderViewProps {
  menuItems: MenuItem[];
  tables: DiningTable[];
  activeTableId: number;
  onSelectTable: (tableId: number) => void;
  cart: Record<number, CartEntry>;
  onChangeQty: (menuId: number, delta: number) => void;
  onChangeNote: (menuId: number, note: string) => void;
  onSendToKitchen: () => string | null;
  onConfirmPayment: (
    amount: number,
    orderId?: string,
    slip?: { url: string; fileName: string; record?: SlipRecord }
  ) => void;
  onRequestBill?: (note?: string) => Promise<void> | void;
  onGoToKitchen: () => void;
  paymentModalOpen: boolean;
  onOpenPaymentModal: () => void;
  onClosePaymentModal: () => void;
  promptPayConfig: PromptPayConfig;
  isCustomerMode?: boolean;
  cartResetKey?: number;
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
  onRequestBill,
  onGoToKitchen,
  paymentModalOpen,
  onOpenPaymentModal,
  onClosePaymentModal,
  promptPayConfig,
  isCustomerMode = false,
  cartResetKey = 0,
}: OrderViewProps) {
  const [billSummaryOpen, setBillSummaryOpen] = useState(false);
  const [billSubmitting, setBillSubmitting] = useState(false);
  const [billNote, setBillNote] = useState('');
  const [activeCategory, setActiveCategory] = useState<'ทั้งหมด' | MenuCategory>(() => {
    try {
      const saved = window.sessionStorage.getItem('porjai_order_cat');
      if (saved === 'ทั้งหมด' || MENU_CATEGORIES.includes(saved as MenuCategory)) {
        return saved as 'ทั้งหมด' | MenuCategory;
      }
    } catch {
      // Ignore storage errors
    }
    return 'เครื่องดื่ม';
  });

  useEffect(() => {
    try {
      window.sessionStorage.setItem('porjai_order_cat', activeCategory);
    } catch {
      // Ignore storage errors
    }
  }, [activeCategory]);
  const [lastOrderId, setLastOrderId] = useState<string | null>(null);
  const [expandedNoteId, setExpandedNoteId] = useState<number | null>(null);
  const [paidSuccess, setPaidSuccess] = useState(false);
  const [selectedDishId, setSelectedDishId] = useState<number | null>(null);

  useEffect(() => {
    warmUpThaiVoice();
  }, []);

  useEffect(() => {
    if (cartResetKey === 0) return;
    setLastOrderId(null);
    setPaidSuccess(false);
    setExpandedNoteId(null);
    setSlipDataUrl(null);
    setSlipError(null);
    setSavedSlipLink(null);
    setBillSummaryOpen(false);
    setBillNote('');
    setBillPayMethod('PromptPay QR');
    setBillCashReceived('');
    setServerQrPayload(null);
    setBillServerQrPayload(null);
  }, [cartResetKey]);

  const [billPayMethod, setBillPayMethod] = useState<'PromptPay QR' | 'เงินสด'>('PromptPay QR');
  const [billCashReceived, setBillCashReceived] = useState('');

  const selectedDish = useMemo(
    () => (selectedDishId !== null ? menuItems.find((m) => m.id === selectedDishId) ?? null : null),
    [menuItems, selectedDishId]
  );

  const [slipDataUrl, setSlipDataUrl] = useState<string | null>(null);
  const [slipUploading, setSlipUploading] = useState(false);
  const [slipError, setSlipError] = useState<string | null>(null);
  const [savedSlipLink, setSavedSlipLink] = useState<string | null>(null);
  const [copiedSlipLink, setCopiedSlipLink] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  const activeTable = useMemo(
    () => tables.find((t) => t.id === activeTableId) ?? tables[0],
    [tables, activeTableId]
  );

  const filteredItems = useMemo(() => {
    const base =
      activeCategory === 'ทั้งหมด'
        ? menuItems
        : menuItems.filter((item) => item.category === activeCategory);
    return sortMenuItemsForDisplay(base);
  }, [menuItems, activeCategory]);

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

  const tableExistingCount = useMemo(() => {
    if (!activeTable) return 0;
    return activeTable.orders.reduce((sum, o) => sum + o.qty, 0);
  }, [activeTable]);

  const payableAmount = tableExistingTotal > 0 ? tableExistingTotal + cartSummary.total : cartSummary.total;

  const handleTriggerRequestBill = async () => {
    if (!onRequestBill) return;
    setBillSubmitting(true);
    try {
      const trimmedNote = billNote.trim();
      const methodNote =
        billPayMethod === 'เงินสด'
          ? billCashReceived && Number(billCashReceived) > 0
            ? `ชำระเงินสด (รับเงิน ${Number(billCashReceived).toLocaleString('en-US')} บาท)`
            : 'ชำระเงินสด'
          : 'ชำระ PromptPay QR';
      const combinedNote = trimmedNote ? `${methodNote} · ${trimmedNote}` : methodNote;
      await onRequestBill(combinedNote.slice(0, 200));
      setBillNote('');
    } finally {
      setBillSubmitting(false);
    }
  };

  const parsedPromptPay = useMemo(
    () => parsePromptPayId(promptPayConfig.promptPayId),
    [promptPayConfig.promptPayId]
  );

  const localPromptPayPayload = useMemo(() => {
    if (parsedPromptPay) {
      return generatePromptPayPayload(parsedPromptPay.digits, payableAmount);
    }
    return withAmountPromptPayPayload(promptPayConfig.promptPayQrTemplate, payableAmount);
  }, [parsedPromptPay, promptPayConfig.promptPayQrTemplate, payableAmount]);

  const billLocalQrPayload = useMemo(() => {
    if (tableExistingTotal <= 0) return null;
    if (parsedPromptPay) {
      return generatePromptPayPayload(parsedPromptPay.digits, tableExistingTotal);
    }
    return withAmountPromptPayPayload(promptPayConfig.promptPayQrTemplate, tableExistingTotal);
  }, [parsedPromptPay, promptPayConfig.promptPayQrTemplate, tableExistingTotal]);

  const [serverQrPayload, setServerQrPayload] = useState<string | null>(null);
  const [billServerQrPayload, setBillServerQrPayload] = useState<string | null>(null);
  const [serverQrAccountName, setServerQrAccountName] = useState<string | null>(null);
  const [serverQrLoading, setServerQrLoading] = useState(false);
  const [billServerQrLoading, setBillServerQrLoading] = useState(false);
  const [qrRetryTick, setQrRetryTick] = useState(0);
  const [savingBillImage, setSavingBillImage] = useState(false);

  const promptPayPayload = localPromptPayPayload ?? serverQrPayload;
  const billQrPayload = billLocalQrPayload ?? billServerQrPayload;
  const displayAccountName =
    serverQrAccountName || promptPayConfig.accountName || 'พอใจ คาเฟ่';

  useEffect(() => {
    if (!paymentModalOpen || localPromptPayPayload || payableAmount <= 0) {
      if (!paymentModalOpen) {
        setServerQrLoading(false);
      }
      return;
    }
    let cancelled = false;
    setServerQrLoading(true);
    fetchPaymentQrPayload(payableAmount)
      .then((res) => {
        if (cancelled) return;
        setServerQrPayload(res.configured && res.payload ? res.payload : null);
        if (res.accountName) setServerQrAccountName(res.accountName);
      })
      .catch(() => {
        if (!cancelled) setServerQrPayload(null);
      })
      .finally(() => {
        if (!cancelled) setServerQrLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [paymentModalOpen, localPromptPayPayload, payableAmount, qrRetryTick]);

  useEffect(() => {
    if (!billSummaryOpen || billLocalQrPayload || tableExistingTotal <= 0) {
      if (!billSummaryOpen) {
        setBillServerQrLoading(false);
      }
      return;
    }
    let cancelled = false;
    setBillServerQrLoading(true);
    fetchPaymentQrPayload(tableExistingTotal)
      .then((res) => {
        if (cancelled) return;
        setBillServerQrPayload(res.configured && res.payload ? res.payload : null);
        if (res.accountName) setServerQrAccountName(res.accountName);
      })
      .catch(() => {
        if (!cancelled) setBillServerQrPayload(null);
      })
      .finally(() => {
        if (!cancelled) setBillServerQrLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [billSummaryOpen, billLocalQrPayload, tableExistingTotal, qrRetryTick]);

  const handleSaveBillReceiptImage = async () => {
    if (!activeTable || activeTable.orders.length === 0 || savingBillImage) return;
    setSavingBillImage(true);
    try {
      await downloadBillReceiptQrPng({
        filename: `bill-${activeTable.code.toLowerCase()}-${tableExistingTotal}.png`,
        tableName: activeTable.name,
        accountName: displayAccountName,
        items: activeTable.orders.map((o) => ({
          name: o.name,
          qty: o.qty,
          price: o.price,
          note: o.note,
        })),
        totalAmount: tableExistingTotal,
        qrPayload: billQrPayload,
      });
    } finally {
      setSavingBillImage(false);
    }
  };

  const handleSendOrder = () => {
    const orderId = onSendToKitchen();
    if (orderId) {
      setLastOrderId(orderId);
      setExpandedNoteId(null);
      speakThaiPrompt('รับออร์เดอร์แล้วค่ะ');
    }
  };

  const handleOpenBillSummary = () => {
    setBillSummaryOpen(true);
    speakThaiPrompt('สแกนคิวอาร์เพียงชำระเงินได้เลยค่ะ หรือกดเรียกพนักงาน');
  };

  const handleOpenPay = () => {
    setPaidSuccess(false);
    setSlipDataUrl(null);
    setSlipError(null);
    setSavedSlipLink(null);
    setCopiedSlipLink(false);
    onOpenPaymentModal();
  };

  const handleSelectSlipPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSlipError(null);
    try {
      const compressed = await compressImageFile(file);
      setSlipDataUrl(compressed);
    } catch (err) {
      setSlipError(err instanceof Error ? err.message : 'ไม่สามารถอ่านรูปภาพได้');
    }
  };

  const handleConfirmPaid = async () => {
    setSlipError(null);
    let slipPayload: { url: string; fileName: string; record?: SlipRecord } | undefined;

    if (slipDataUrl) {
      setSlipUploading(true);
      try {
        const uploaded = await uploadPaymentSlip({
          dataUrl: slipDataUrl,
          orderId: lastOrderId || `PAY-${Date.now().toString().slice(-4)}`,
          table: activeTable?.name ?? 'โต๊ะ 04',
          tableCode: activeTable?.code ?? 'TBL-04',
          amount: payableAmount,
        });
        slipPayload = {
          url: uploaded.slip.url,
          fileName: uploaded.slip.fileName,
          record: {
            fileName: uploaded.slip.fileName,
            orderId: uploaded.slip.orderId,
            table: uploaded.slip.table,
            amount: uploaded.slip.amount,
            url: uploaded.slip.url,
            uploadedAt: uploaded.slip.uploadedAt,
            sizeBytes: uploaded.slip.sizeBytes,
          },
        };
        setSavedSlipLink(uploaded.slip.fullUrl || `${window.location.origin}${uploaded.slip.url}`);
      } catch (err) {
        setSlipUploading(false);
        setSlipError(err instanceof Error ? err.message : 'อัปโหลดรูปไม่สำเร็จ');
        return;
      }
      setSlipUploading(false);
    }

    onConfirmPayment(payableAmount, lastOrderId ?? undefined, slipPayload);
    setPaidSuccess(true);
  };

  const handleCopySlipLink = async () => {
    if (!savedSlipLink) return;
    try {
      await navigator.clipboard.writeText(savedSlipLink);
    } catch {
      // Fallback confirmation for restricted clipboard sandboxes
    }
    setCopiedSlipLink(true);
    window.setTimeout(() => setCopiedSlipLink(false), 2000);
  };

  const handleDownloadPaymentQr = async () => {
    if (!promptPayPayload) return;
    await downloadQrPng(promptPayPayload, {
      filename: `promptpay-${activeTable?.code ?? 'order'}-${payableAmount}.png`,
      title: 'Thai QR Payment · พร้อมเพย์',
      subtitle: `฿${payableAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      footer: `${displayAccountName} · ${activeTable?.name ?? ''}`,
      headerBg: '#142450',
      darkColor: '#000000',
    });
  };

  return (
    <div className="max-w-5xl mx-auto w-full px-4 md:px-6 pt-5 pb-28 flex flex-col gap-5">
      {/* Table Welcome Banner */}
      <section className="rounded-xl bg-primary text-on-primary p-5 md:p-6 flex items-center justify-between gap-4">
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

        <img
          src="/src/assets/images/logo.png"
          alt="โลโก้พอใจ คาเฟ่"
          className="w-16 h-16 sm:w-18 sm:h-18 md:w-20 md:h-20 rounded-2xl object-cover shrink-0 shadow-md ring-2 ring-white/25"
        />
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
          {!isCustomerMode && (
            <button
              type="button"
              onClick={onGoToKitchen}
              className="self-start sm:self-center px-3.5 py-2 rounded-lg bg-success text-on-success text-xs font-semibold whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
            >
              ดูสถานะในครัว
            </button>
          )}
        </section>
      )}

      {/* Ordered Items & Request Bill Banner (synced across mobile & POS) */}
      {activeTable && (tableExistingCount > 0 || activeTable.billRequested) && (
        <section
          className={`rounded-xl border px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            activeTable.billRequested
              ? 'bg-secondary/10 border-secondary/35'
              : 'bg-surface-lowest border-outline-variant/80'
          }`}
        >
          <button
            type="button"
            onClick={() => setBillSummaryOpen(true)}
            className="flex items-start gap-2.5 text-left min-w-0 cursor-pointer group"
          >
            {activeTable.billRequested ? (
              <BellRing className="w-5 h-5 text-secondary shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <ReceiptText className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-on-surface group-hover:text-primary transition-colors">
                {activeTable.billRequested
                  ? `${activeTable.name} · แจ้งจบรายการและเรียกคิดเงินแล้ว`
                  : `${activeTable.name} · สั่งแล้ว ${tableExistingCount} รายการ`}
              </p>
              <p className="text-xs text-on-surface-variant mt-0.5">
                {activeTable.billRequested
                  ? `ยอดรวมทั้งหมด ฿${tableExistingTotal.toLocaleString('en-US')} · กรุณารอพนักงานที่โต๊ะสักครู่ครับ`
                  : `ยอดรวมปัจจุบัน ฿${tableExistingTotal.toLocaleString('en-US')} · กดดูรายการทั้งหมดหรือจบรายการเพื่อคิดเงิน`}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {!activeTable.billRequested && tableExistingCount > 0 && (
              <button
                type="button"
                onClick={handleOpenBillSummary}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-secondary text-on-secondary text-xs font-semibold hover:opacity-90 whitespace-nowrap transition-opacity cursor-pointer"
              >
                <ReceiptText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>คิดเงิน</span>
              </button>
            )}
            {activeTable.billRequested && (
              <button
                type="button"
                onClick={() => setBillSummaryOpen(true)}
                className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-on-primary text-xs font-semibold hover:bg-primary-container whitespace-nowrap transition-colors cursor-pointer"
              >
                <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ดูบิล &amp; QR</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Sticky Category Filter Tabs */}
      <nav
        aria-label="หมวดหมู่อาหาร"
        className="sticky top-14 md:top-16 z-20 -mx-4 px-4 md:-mx-6 md:px-6 py-2.5 bg-surface/95 backdrop-blur-md border-b border-outline-variant/65 overflow-x-auto no-scrollbar"
      >
        <div className="flex items-center gap-2 w-max">
          {([...MENU_CATEGORIES, 'ทั้งหมด'] as const).map((cat) => {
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
                <button
                  type="button"
                  onClick={() => setSelectedDishId(item.id)}
                  aria-label={`ดูรูปใหญ่ ${item.name}`}
                  className="shrink-0 rounded-lg overflow-hidden cursor-pointer focus-visible:outline-2 focus-visible:outline-primary hover:opacity-90 transition-opacity"
                >
                  <FoodImage
                    src={item.img}
                    alt={item.name}
                    className="w-22 h-22 sm:w-24 sm:h-24 rounded-lg shrink-0"
                  />
                </button>
                <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[88px] sm:min-h-[96px]">
                  <button
                    type="button"
                    onClick={() => setSelectedDishId(item.id)}
                    className="text-left w-full cursor-pointer group"
                  >
                    <div className="flex items-center gap-1.5 text-xs text-on-surface-variant">
                      <span>{item.category}</span>
                      {isUnavailable && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-error font-semibold">ของหมดชั่วคราว</span>
                        </>
                      )}
                    </div>
                    <h3 className="text-base font-semibold text-on-surface mt-0.5 leading-snug group-hover:text-primary transition-colors">
                      {item.name}
                    </h3>
                    <p className="text-sm text-on-surface-variant mt-0.5 line-clamp-2 leading-relaxed">
                      {item.desc}
                    </p>
                  </button>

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
              {cartSummary.qty > 0 ? (
                <>
                  ในตะกร้า{' '}
                  <span className="font-mono font-semibold text-on-surface tabular-nums">
                    {cartSummary.qty}
                  </span>{' '}
                  รายการ
                </>
              ) : tableExistingCount > 0 ? (
                <>
                  สั่งแล้ว{' '}
                  <span className="font-mono font-semibold text-on-surface tabular-nums">
                    {tableExistingCount}
                  </span>{' '}
                  รายการ
                </>
              ) : (
                <>
                  รวม{' '}
                  <span className="font-mono font-semibold text-on-surface tabular-nums">0</span>{' '}
                  รายการ
                </>
              )}
              {activeTable && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span className="font-mono">{activeTable.name}</span>
                </>
              )}
            </p>
            <p className="font-mono text-lg font-bold text-on-surface tabular-nums leading-tight">
              ฿{(cartSummary.qty > 0 ? cartSummary.total : tableExistingTotal).toLocaleString('en-US')}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cartSummary.qty > 0 ? (
              <button
                type="button"
                onClick={handleSendOrder}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ChefHat className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ส่งออร์เดอร์</span>
              </button>
            ) : tableExistingCount > 0 && !activeTable?.billRequested ? (
              <button
                type="button"
                onClick={handleOpenBillSummary}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ReceiptText className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>คิดเงิน</span>
              </button>
            ) : (
              <button
                type="button"
                disabled
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <ChefHat className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ส่งออร์เดอร์</span>
              </button>
            )}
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

      {/* End Ordering / Request Total Bill Summary Modal */}
      <Modal
        open={billSummaryOpen}
        onClose={() => setBillSummaryOpen(false)}
        title={`สรุปรายการ ${activeTable?.name ?? ''}`}
        subtitle="รายการอาหารที่รับประทานและ QR ชำระเงินทั้งหมด"
        maxWidthClass="max-w-md"
        footer={
          <div className="w-full flex flex-col gap-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={savingBillImage || tableExistingCount === 0}
                onClick={() => void handleSaveBillReceiptImage()}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container disabled:opacity-45 text-sm font-semibold transition-colors cursor-pointer"
              >
                {savingBillImage ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                ) : (
                  <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{savingBillImage ? 'กำลังบันทึกรูป...' : 'บันทึกลงเครื่อง'}</span>
              </button>
              {!activeTable?.billRequested ? (
                <button
                  type="button"
                  disabled={billSubmitting || tableExistingCount === 0}
                  onClick={() => void handleTriggerRequestBill()}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-secondary text-on-secondary hover:opacity-90 disabled:opacity-50 text-sm font-semibold transition-opacity cursor-pointer"
                >
                  {billSubmitting ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  ) : (
                    <BellRing className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{billSubmitting ? 'กำลังส่ง...' : 'เรียกพนักงาน'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setBillSummaryOpen(false);
                    handleOpenPay();
                  }}
                  disabled={tableExistingTotal <= 0}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-primary hover:bg-surface-low disabled:opacity-45 text-sm font-semibold transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>แนบสลิปโอนเงิน</span>
                </button>
              )}
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setBillSummaryOpen(false)}
                className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-outline-variant bg-surface-lowest text-primary hover:bg-surface-low text-xs font-semibold transition-colors cursor-pointer"
              >
                สั่งอาหารเพิ่ม
              </button>
              {!activeTable?.billRequested && tableExistingTotal > 0 && billPayMethod === 'PromptPay QR' && (
                <button
                  type="button"
                  onClick={() => {
                    setBillSummaryOpen(false);
                    handleOpenPay();
                  }}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-primary hover:bg-surface-low text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>ชำระแล้ว? แตะเพื่อแนบสลิปโอนเงิน</span>
                </button>
              )}
            </div>
          </div>
        }
      >
        <div className="flex flex-col gap-3.5">
          {cartSummary.qty > 0 && (
            <div className="rounded-lg bg-warning-container text-on-warning-container px-3.5 py-2.5 text-xs leading-relaxed">
              คุณยังมีรายการค้างในตะกร้าอีก {cartSummary.qty} รายการ (฿{cartSummary.total.toLocaleString('en-US')})
              ที่ยังไม่ได้กดส่งออร์เดอร์ กรุณากด “ส่งออร์เดอร์” ก่อนหากต้องการสั่งเพิ่ม
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-on-surface-variant">
              <span>รายการอาหารที่รับประทาน</span>
              <span className="font-mono tabular-nums">{tableExistingCount} รายการ</span>
            </div>
            <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-0.5">
              {activeTable && activeTable.orders.length > 0 ? (
                activeTable.orders.map((order, idx) => (
                  <div
                    key={`${order.orderId ?? order.name}-${idx}`}
                    className="flex items-center justify-between gap-3 p-3 rounded-lg bg-surface-low border border-outline-variant/60"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-on-surface">
                        <span className="font-mono font-semibold tabular-nums mr-1.5">
                          x{order.qty}
                        </span>
                        {order.name}
                      </p>
                      <p
                        className={`text-xs font-semibold mt-0.5 ${
                          order.status === 'เสิร์ฟแล้ว' ? 'text-success' : 'text-warning'
                        }`}
                      >
                        {order.status}
                        {order.note ? ` · ${order.note}` : ''}
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold text-on-surface tabular-nums shrink-0">
                      ฿{(order.qty * order.price).toLocaleString('en-US')}
                    </span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-on-surface-variant py-6 text-center">
                  ยังไม่มีรายการที่ส่งออร์เดอร์
                </p>
              )}
            </div>
          </div>

          <div className="rounded-lg bg-surface-low px-4 py-3 flex items-center justify-between border border-outline-variant/70">
            <span className="text-sm font-medium text-on-surface-variant">
              ยอดรวมทั้งหมด ({tableExistingCount} รายการ)
            </span>
            <span className="font-mono text-xl font-bold text-secondary tabular-nums">
              ฿{tableExistingTotal.toLocaleString('en-US')}
            </span>
          </div>

          {/* Payment Method Switch (matches Admin Close Table modal) */}
          {tableExistingTotal > 0 && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-2">
                {(['PromptPay QR', 'เงินสด'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setBillPayMethod(method)}
                    className={`min-h-[40px] rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${
                      billPayMethod === method
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-lowest text-on-surface border-outline-variant hover:bg-surface-low'
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>

              {billPayMethod === 'PromptPay QR' ? (
                <div className="rounded-xl border border-outline-variant/80 bg-surface-lowest overflow-hidden flex flex-col items-center">
                  <div className="w-full bg-primary text-on-primary py-2 px-3 text-center text-xs font-semibold">
                    Thai QR Payment · {displayAccountName}
                  </div>
                  <div className="p-4 flex flex-col items-center gap-2 text-center w-full">
                    {billServerQrLoading && !billQrPayload ? (
                      <div className="py-8 flex flex-col items-center gap-2 text-on-surface-variant">
                        <Loader2 className="w-6 h-6 animate-spin text-primary" aria-hidden="true" />
                        <p className="text-xs font-medium">กำลังสร้าง QR ชำระเงิน...</p>
                      </div>
                    ) : billQrPayload ? (
                      <>
                        <div className="p-2 rounded-lg bg-surface-lowest border border-outline-variant/70">
                          <QrCodeSvg
                            value={billQrPayload}
                            size={184}
                            fgColor="#000000"
                            margin={3}
                            errorCorrectionLevel="M"
                            label={`QR ชำระเงิน ${activeTable?.name ?? ''}`}
                          />
                        </div>
                        <p className="text-xs text-on-surface-variant">
                          ยอดชำระ{' '}
                          <strong className="font-mono text-secondary tabular-nums">
                            ฿{tableExistingTotal.toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </strong>
                          {' · '}สแกนจ่ายได้ทุกธนาคาร
                        </p>
                      </>
                    ) : (
                      <div className="w-full rounded-lg bg-warning-container text-on-warning-container p-3 flex flex-col items-start gap-2 text-xs text-left">
                        <div className="flex items-start gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            QR ชำระเงินยังไม่พร้อมใช้งาน กรุณาติดต่อพนักงานเพื่อชำระเงินครับ
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setQrRetryTick((t) => t + 1)}
                          className="ml-6 px-2.5 py-1 rounded-md border border-on-warning-container/30 bg-surface-lowest/80 text-on-surface text-xs font-semibold hover:bg-surface-lowest cursor-pointer"
                        >
                          ลองโหลด QR ใหม่
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-lg bg-surface-low border border-outline-variant/65 p-3 flex flex-col gap-2">
                  <label
                    htmlFor="bill-cash-received-input"
                    className="text-xs font-semibold text-on-surface"
                  >
                    รับเงินสดมา (บาท)
                  </label>
                  <input
                    id="bill-cash-received-input"
                    type="number"
                    min={0}
                    value={billCashReceived}
                    onChange={(e) => setBillCashReceived(e.target.value)}
                    placeholder={String(tableExistingTotal)}
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 font-mono text-sm text-on-surface tabular-nums focus:border-primary"
                  />
                  {billCashReceived !== '' && (
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-on-surface-variant">เงินทอน</span>
                      <span
                        className={`font-mono font-bold tabular-nums ${
                          Number(billCashReceived) >= tableExistingTotal ? 'text-success' : 'text-error'
                        }`}
                      >
                        {Number(billCashReceived) >= tableExistingTotal
                          ? `฿${(Number(billCashReceived) - tableExistingTotal).toLocaleString('en-US')}`
                          : `ขาดอีก ฿${(tableExistingTotal - Number(billCashReceived)).toLocaleString('en-US')}`}
                      </span>
                    </div>
                  )}
                  <p className="text-[11px] text-on-surface-variant pt-0.5">
                    กดปุ่ม “เรียกพนักงาน” เพื่อให้พนักงานมาเก็บเงินสดที่โต๊ะครับ
                  </p>
                </div>
              )}
            </div>
          )}

          {!activeTable?.billRequested && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="bill-request-note" className="text-xs font-semibold text-on-surface">
                หมายเหตุถึงพนักงาน (ไม่บังคับ)
              </label>
              <input
                id="bill-request-note"
                type="text"
                maxLength={200}
                value={billNote}
                onChange={(e) => setBillNote(e.target.value)}
                placeholder="เช่น ขอแยกบิล / จ่ายเงินสด"
                className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 text-sm text-on-surface focus:border-primary"
              />
            </div>
          )}

          {activeTable?.billRequested && (
            <p className="text-xs font-semibold text-success text-center bg-success-container text-on-success-container rounded-lg py-2 px-3">
              แจ้งพนักงานมาคิดเงินแล้ว กรุณารอสักครู่ครับ
            </p>
          )}
        </div>
      </Modal>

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
            {!paidSuccess && (promptPayPayload || slipDataUrl) && (
              <button
                type="button"
                disabled={payableAmount <= 0 || slipUploading}
                onClick={handleConfirmPaid}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container disabled:opacity-50 transition-colors cursor-pointer"
              >
                {slipUploading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{slipUploading ? 'กำลังบันทึกรูป...' : 'แจ้งโอนเงินแล้ว'}</span>
              </button>
            )}
          </>
        }
      >
        <div className="flex flex-col items-center gap-4">
          <div className="w-full rounded-lg bg-primary text-on-primary py-2 px-4 text-center text-sm font-semibold">
            Thai QR Payment · {displayAccountName}
          </div>

          {serverQrLoading && !promptPayPayload ? (
            <div className="w-full rounded-lg bg-surface-low border border-outline-variant/60 py-10 flex flex-col items-center justify-center gap-2 text-on-surface-variant">
              <Loader2 className="w-6 h-6 animate-spin text-primary" aria-hidden="true" />
              <p className="text-xs font-medium">กำลังสร้าง QR ชำระเงิน...</p>
            </div>
          ) : promptPayPayload ? (
            <>
              <div className="p-2 rounded-xl bg-surface-lowest border border-outline-variant/80">
                <QrCodeSvg
                  value={promptPayPayload}
                  size={200}
                  fgColor="#000000"
                  margin={4}
                  errorCorrectionLevel="M"
                  label="QR Code ชำระเงินพร้อมเพย์"
                />
              </div>

              <div className="w-full rounded-lg bg-surface-low px-4 py-3 flex items-center justify-between">
                <span className="text-sm text-on-surface-variant">ยอดที่ต้องชำระ</span>
                <span className="font-mono text-2xl font-bold text-secondary tabular-nums">
                  ฿{payableAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              <button
                type="button"
                onClick={handleDownloadPaymentQr}
                className="w-full min-h-[40px] inline-flex items-center justify-center gap-2 rounded-lg border border-outline-variant bg-surface-lowest text-primary hover:bg-surface-low text-sm font-semibold transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>บันทึกรูป QR เพื่อเปิดในแอปธนาคาร</span>
              </button>

              {cartSummary.total === 0 && tableExistingTotal > 0 && (
                <p className="text-xs text-on-surface-variant text-center">
                  คำนวณจากยอดอาหารปัจจุบันของ{activeTable?.name}
                </p>
              )}
            </>
          ) : (
            <div className="w-full rounded-lg bg-warning-container text-on-warning-container p-4 flex flex-col items-start gap-2.5 text-sm">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold">QR ชำระเงินยังไม่พร้อมใช้งาน</p>
                  <p className="text-xs mt-1 opacity-90 leading-relaxed">
                    {isCustomerMode
                      ? 'กรุณาติดต่อพนักงานเพื่อชำระเงินครับ'
                      : 'กรุณาติดต่อพนักงานเพื่อชำระเงิน หรือแจ้งทางร้านเปิดตั้งค่าพร้อมเพย์ในหน้าแอดมิน'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setQrRetryTick((t) => t + 1)}
                className="ml-7 px-3 py-1.5 rounded-md border border-on-warning-container/30 bg-surface-lowest/80 text-on-surface text-xs font-semibold hover:bg-surface-lowest cursor-pointer"
              >
                ลองโหลด QR ใหม่
              </button>
            </div>
          )}

          {/* Slip Photo Capture Section */}
          <div className="w-full pt-3 border-t border-outline-variant/60 flex flex-col gap-2.5">
            <p className="text-xs font-semibold text-on-surface">
              ถ่ายรูปหรือแนบหลักฐานการชำระเงิน (เก็บเป็นลิงก์ในโฟลเดอร์)
            </p>

            {/* Hidden camera & gallery inputs */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleSelectSlipPhoto}
              className="sr-only"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleSelectSlipPhoto}
              className="sr-only"
            />

            {!paidSuccess && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-high text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>ถ่ายรูปสลิป</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-low text-xs font-semibold transition-colors cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>เลือกรูป</span>
                </button>
              </div>
            )}

            {slipDataUrl && (
              <div className="rounded-lg border border-outline-variant/80 bg-surface-low p-2.5 flex items-center gap-3">
                <img
                  src={slipDataUrl}
                  alt="ตัวอย่างรูปหลักฐานการชำระเงิน"
                  className="w-16 h-16 rounded-md object-cover shrink-0 bg-surface-container"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-on-surface">
                    {paidSuccess ? 'บันทึกหลักฐานเรียบร้อยแล้ว' : 'พร้อมบันทึกลงโฟลเดอร์'}
                  </p>
                  <p className="text-[11px] text-on-surface-variant mt-0.5 truncate">
                    {paidSuccess ? 'uploads/slips/' : 'กด "แจ้งโอนเงินแล้ว" เพื่อบันทึกเป็นลิงก์'}
                  </p>
                </div>
                {!paidSuccess && (
                  <button
                    type="button"
                    aria-label="ลบรูปหลักฐาน"
                    onClick={() => setSlipDataUrl(null)}
                    className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-error hover:bg-error-container/50 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}

            {slipError && <p className="text-xs text-error font-medium">{slipError}</p>}
          </div>

          {paidSuccess && (
            <div className="w-full rounded-lg bg-success-container text-on-success-container p-3 flex flex-col gap-2">
              <div className="flex items-center justify-center gap-2 text-sm font-semibold">
                <BadgeCheck className="w-5 h-5 shrink-0 text-success" aria-hidden="true" />
                <span>ชำระเงินสำเร็จ ขอบคุณที่ใช้บริการครับ</span>
              </div>
              {savedSlipLink && (
                <div className="rounded-md bg-surface-lowest/90 border border-success/20 p-2 flex flex-col gap-1.5">
                  <p className="text-[11px] font-semibold text-on-surface-variant">
                    ลิงก์รูปสลิป (โฟลเดอร์ uploads/slips):
                  </p>
                  <p className="font-mono text-[11px] text-primary break-all">{savedSlipLink}</p>
                  <button
                    type="button"
                    onClick={handleCopySlipLink}
                    className="self-start inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{copiedSlipLink ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์รูปภาพ'}</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Full-Screen Large Food Photo Viewer with Back Button & Mobile System Back */}
      <DishPreviewView
        item={selectedDish}
        entry={selectedDish ? cart[selectedDish.id] : undefined}
        showOrderControls
        onChangeQty={onChangeQty}
        onChangeNote={onChangeNote}
        onClose={() => setSelectedDishId(null)}
      />
    </div>
  );
}
