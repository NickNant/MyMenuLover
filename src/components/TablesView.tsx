import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  BadgeCheck,
  BellRing,
  Camera,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  Loader2,
  QrCode,
  ReceiptText,
  Trash2,
} from 'lucide-react';
import { DiningTable, PaymentRecord, PromptPayConfig, SlipRecord, ZoneName } from '../types';
import { CAFE_IMAGES, ZONE_NAMES } from '../data/initialData';
import {
  buildTableOrderUrl,
  downloadQrPng,
  generatePromptPayPayload,
  parsePromptPayId,
} from '../utils/promptpay';
import { compressImageFile, uploadPaymentSlip } from '../utils/slipUpload';
import { FoodImage } from './FoodImage';
import { QrCodeSvg } from './QrCodeSvg';
import { Modal } from './Modal';

interface TablesViewProps {
  tables: DiningTable[];
  payments?: PaymentRecord[];
  promptPayConfig?: PromptPayConfig;
  baseUrl: string;
  onToggleTableStatus: (tableId: number) => void;
  onOpenTable?: (tableId: number) => void;
  onCloseTableAndSettle?: (
    tableId: number,
    options: {
      method: string;
      amount: number;
      alreadyPaid: boolean;
      slip?: { url: string; fileName: string; record?: SlipRecord };
    }
  ) => void;
  onAddTable: (name: string, zone: ZoneName, seats: number) => void;
  onOpenTableForOrdering: (tableId: number) => void;
  addTableModalOpen: boolean;
  onCloseAddTableModal: () => void;
  readOnly?: boolean;
}

export function TablesView({
  tables,
  payments = [],
  promptPayConfig,
  baseUrl,
  onToggleTableStatus,
  onOpenTable,
  onCloseTableAndSettle,
  onAddTable,
  onOpenTableForOrdering,
  addTableModalOpen,
  onCloseAddTableModal,
  readOnly = false,
}: TablesViewProps) {
  const [activeZone, setActiveZone] = useState<'ทั้งหมด' | ZoneName>(() => {
    try {
      const saved = window.sessionStorage.getItem('porjai_tables_zone');
      if (saved === 'ทั้งหมด' || ZONE_NAMES.includes(saved as ZoneName)) {
        return saved as 'ทั้งหมด' | ZoneName;
      }
    } catch {
      // Ignore storage errors
    }
    return 'ทั้งหมด';
  });

  useEffect(() => {
    try {
      window.sessionStorage.setItem('porjai_tables_zone', activeZone);
    } catch {
      // Ignore storage errors
    }
  }, [activeZone]);
  const [previewTable, setPreviewTable] = useState<DiningTable | null>(null);
  const [ordersTable, setOrdersTable] = useState<DiningTable | null>(null);
  const [settleTableId, setSettleTableId] = useState<number | null>(null);
  const [settleMethod, setSettleMethod] = useState<'เงินสด' | 'PromptPay QR'>('PromptPay QR');
  const [cashReceived, setCashReceived] = useState('');
  const [alreadyPaid, setAlreadyPaid] = useState(false);
  const [settleSlipDataUrl, setSettleSlipDataUrl] = useState<string | null>(null);
  const [settleSlipUploading, setSettleSlipUploading] = useState(false);
  const [settleSlipError, setSettleSlipError] = useState<string | null>(null);
  const settleCameraInputRef = useRef<HTMLInputElement | null>(null);
  const settleGalleryInputRef = useRef<HTMLInputElement | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [newName, setNewName] = useState('');
  const [newZone, setNewZone] = useState<ZoneName>('โซนในร้าน');
  const [newSeats, setNewSeats] = useState('4');

  const stats = useMemo(() => {
    const total = tables.length;
    const active = tables.filter((t) => t.status === 'active').length;
    const billing = tables.filter((t) => t.billRequested).length;
    return { total, active, billing, free: total - active };
  }, [tables]);

  const settleTable = useMemo(
    () => (settleTableId !== null ? tables.find((t) => t.id === settleTableId) ?? null : null),
    [tables, settleTableId]
  );

  const settleTotal = useMemo(
    () => (settleTable ? settleTable.orders.reduce((s, o) => s + o.qty * o.price, 0) : 0),
    [settleTable]
  );

  const settleMatchedPayment = useMemo(() => {
    if (!settleTable || settleTotal <= 0) return null;
    return (
      payments.find((p) => p.table === settleTable.name && Math.round(p.amount) === Math.round(settleTotal)) ??
      payments.find((p) => p.table === settleTable.name && Boolean(p.slipUrl)) ??
      null
    );
  }, [payments, settleTable, settleTotal]);

  const parsedPromptPay = useMemo(
    () => parsePromptPayId(promptPayConfig?.promptPayId ?? ''),
    [promptPayConfig?.promptPayId]
  );

  const settleQrPayload = useMemo(() => {
    if (!parsedPromptPay || settleTotal <= 0) return null;
    return generatePromptPayPayload(parsedPromptPay.digits, settleTotal);
  }, [parsedPromptPay, settleTotal]);

  const resetSettleSlipState = () => {
    setSettleSlipDataUrl(null);
    setSettleSlipUploading(false);
    setSettleSlipError(null);
  };

  const openSettleModal = (table: DiningTable) => {
    const total = table.orders.reduce((s, o) => s + o.qty * o.price, 0);
    const hasExactPaidWithSlip =
      total > 0 &&
      payments.some(
        (p) =>
          p.table === table.name &&
          Math.round(p.amount) === Math.round(total) &&
          Boolean(p.slipUrl)
      );
    setSettleTableId(table.id);
    setSettleMethod('PromptPay QR');
    setCashReceived('');
    setAlreadyPaid(hasExactPaidWithSlip);
    resetSettleSlipState();
  };

  const handleCloseSettleModal = () => {
    if (settleSlipUploading) return;
    setSettleTableId(null);
    resetSettleSlipState();
  };

  const handleSelectSettleSlip = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setSettleSlipError(null);
    try {
      const compressed = await compressImageFile(file);
      setSettleSlipDataUrl(compressed);
    } catch (err) {
      setSettleSlipError(err instanceof Error ? err.message : 'ไม่สามารถอ่านรูปภาพได้');
    }
  };

  const handleConfirmSettle = async () => {
    if (!settleTable || settleSlipUploading) return;
    setSettleSlipError(null);

    let slipPayload: { url: string; fileName: string; record?: SlipRecord } | undefined;
    if (settleSlipDataUrl) {
      setSettleSlipUploading(true);
      try {
        const orderRef =
          settleTable.orders.find((o) => o.orderId)?.orderId ||
          `BILL-${settleTable.code}-${Date.now().toString().slice(-4)}`;
        const uploaded = await uploadPaymentSlip({
          dataUrl: settleSlipDataUrl,
          orderId: orderRef,
          table: settleTable.name,
          tableCode: settleTable.code,
          amount: settleTotal,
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
      } catch (err) {
        setSettleSlipUploading(false);
        setSettleSlipError(err instanceof Error ? err.message : 'อัปโหลดรูปสลิปไม่สำเร็จ กรุณาลองอีกครั้ง');
        return;
      }
      setSettleSlipUploading(false);
    }

    if (onCloseTableAndSettle) {
      onCloseTableAndSettle(settleTable.id, {
        method: settleMethod,
        amount: settleTotal,
        alreadyPaid: alreadyPaid || settleTotal <= 0,
        slip: slipPayload,
      });
    } else {
      onToggleTableStatus(settleTable.id);
    }
    setSettleTableId(null);
    resetSettleSlipState();
  };

  const filteredTables = useMemo(
    () => (activeZone === 'ทั้งหมด' ? tables : tables.filter((t) => t.zone === activeZone)),
    [tables, activeZone]
  );

  const handleCopyLink = async (table: DiningTable) => {
    const url = buildTableOrderUrl(baseUrl, table.code);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Fallback confirmation for restricted clipboard sandboxes
    }
    setCopiedLink(true);
  };

  const handleDownloadStandee = async (table: DiningTable) => {
    const url = buildTableOrderUrl(baseUrl, table.code);
    await downloadQrPng(url, {
      filename: `qr-${table.code.toLowerCase()}.png`,
      title: 'พอใจ คาเฟ่',
      subtitle: `${table.name} (${table.code})`,
      footer: 'สแกน QR เพื่อเปิดเมนูและสั่งอาหาร',
      headerBg: '#142450',
      darkColor: '#000000',
    });
  };

  const handleSubmitAddTable = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const seats = Math.max(1, parseInt(newSeats, 10) || 4);
    onAddTable(trimmed, newZone, seats);
    setNewName('');
    setNewZone('โซนในร้าน');
    setNewSeats('4');
    onCloseAddTableModal();
  };

  const ordersTableTotal = useMemo(() => {
    if (!ordersTable) return 0;
    return ordersTable.orders.reduce((s, o) => s + o.qty * o.price, 0);
  }, [ordersTable]);

  return (
    <div className="max-w-6xl mx-auto w-full px-4 md:px-6 py-5 flex flex-col gap-6">
      {/* Visual Showcase & Zone Overview */}
      <section className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        <article className="md:col-span-7 h-full rounded-xl bg-surface-lowest border border-outline-variant/80 overflow-hidden flex flex-col md:grid md:grid-cols-12">
          <div className="md:col-span-5">
            <FoodImage
              src={CAFE_IMAGES.standee}
              alt="ตัวอย่างป้ายตั้งโต๊ะ QR Code พอใจ คาเฟ่"
              className="w-full h-48 md:h-full"
            />
          </div>
          <div className="md:col-span-7 p-5 flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-primary">ป้าย QR มาตรฐานร้าน</p>
              <h1 className="font-display text-xl font-bold text-on-surface mt-1 leading-snug">
                ป้ายตั้งโต๊ะสแกนสั่งอาหาร &amp; ชำระเงิน
              </h1>
              <p className="text-sm text-on-surface-variant mt-1.5 leading-relaxed">
                แต่ละโต๊ะมีรหัส QR เฉพาะตัว เมื่อลูกค้าสแกนจะเชื่อมตรงเข้าสู่หน้าเมนูของโต๊ะนั้นและส่งออเดอร์เข้าครัวทันที
              </p>
            </div>
            <div className="grid grid-cols-3 gap-3 pt-3.5 border-t border-outline-variant/60">
              <div>
                <p className="text-xs text-on-surface-variant">โต๊ะทั้งหมด</p>
                <p className="font-mono text-lg font-bold text-on-surface tabular-nums mt-0.5">
                  {stats.total} โต๊ะ
                </p>
              </div>
              <div>
                <p className="text-xs text-on-surface-variant">กำลังใช้งาน</p>
                <p className="font-mono text-lg font-bold text-success tabular-nums mt-0.5">
                  {stats.active} โต๊ะ
                </p>
                {stats.billing > 0 && (
                  <p className="text-[11px] font-semibold text-secondary mt-0.5">
                    รอเช็คบิล {stats.billing} โต๊ะ
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-on-surface-variant">โต๊ะว่าง</p>
                <p className="font-mono text-lg font-bold text-primary tabular-nums mt-0.5">
                  {stats.free} โต๊ะ
                </p>
              </div>
            </div>
          </div>
        </article>

        <article className="md:col-span-5 h-full rounded-xl bg-surface-lowest border border-outline-variant/80 overflow-hidden flex flex-col">
          <FoodImage
            src={CAFE_IMAGES.diningZone}
            alt="บรรยากาศโซนที่นั่งร้านพอใจ คาเฟ่"
            className="w-full h-40 shrink-0"
          />
          <div className="p-5 flex-1 flex flex-col justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-on-surface">
                ผังโซนที่นั่งภายในร้าน
              </h2>
              <p className="text-sm text-on-surface-variant mt-1 leading-relaxed">
                แบ่งเป็นโซนในร้าน (โต๊ะ 01–04), โซนสวน (โต๊ะ 05–06) และโซนบาร์ (โต๊ะ 07–08)
              </p>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-primary">
              <span>รองรับการสแกนพร้อมกันหลายเครื่องต่อโต๊ะ</span>
              <BadgeCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            </div>
          </div>
        </article>
      </section>

      {/* Zone Filter & Table QR Grid */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-lg font-semibold text-on-surface">รายการ QR Code ประจำโต๊ะ</h2>
          <div className="flex flex-wrap items-center gap-2">
            {(['ทั้งหมด', ...ZONE_NAMES] as const).map((zone) => {
              const selected = activeZone === zone;
              return (
                <button
                  key={zone}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActiveZone(zone)}
                  className={`min-h-[38px] px-4 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-lowest text-on-surface border border-outline-variant/80 hover:bg-surface-low'
                  }`}
                >
                  {zone}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch">
          {filteredTables.map((table) => {
            const isActive = table.status === 'active';
            const orderTotal = table.orders.reduce((s, o) => s + o.qty * o.price, 0);
            const orderCount = table.orders.reduce((s, o) => s + o.qty, 0);

            return (
              <article
                key={table.id}
                className="h-full rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 flex flex-col justify-between gap-4"
              >
                <div>
                  <header className="flex items-start justify-between gap-2 pb-3 border-b border-outline-variant/60">
                    <div>
                      <h3 className="text-lg font-semibold text-on-surface">{table.name}</h3>
                      <p className="text-sm text-on-surface-variant">
                        {table.zone} · {table.seats} ที่นั่ง
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                        table.billRequested
                          ? 'bg-secondary text-on-secondary'
                          : isActive
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {table.billRequested && <BellRing className="w-3 h-3" aria-hidden="true" />}
                      {table.billRequested ? 'รอเช็คบิล' : isActive ? 'กำลังใช้งาน' : 'โต๊ะว่าง'}
                    </span>
                  </header>

                  {isActive ? (
                    <div className="mt-4 rounded-lg bg-surface-low border border-outline-variant/70 p-3 flex flex-col gap-2 min-h-[178px]">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-outline-variant/60">
                        <span className="text-xs font-semibold text-primary">
                          รายการอาหารที่สั่ง
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-on-surface-variant tabular-nums">
                          {table.code}
                        </span>
                      </div>

                      {orderCount > 0 ? (
                        <ul className="flex flex-col gap-1.5 max-h-[156px] overflow-y-auto pr-0.5">
                          {table.orders.map((order, idx) => (
                            <li
                              key={`${order.orderId ?? order.name}-${idx}`}
                              className="flex items-start justify-between gap-2 text-xs py-1 border-b border-outline-variant/40 last:border-b-0 last:pb-0"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="font-medium text-on-surface leading-snug break-words">
                                  <span className="font-mono font-semibold text-primary tabular-nums mr-1">
                                    x{order.qty}
                                  </span>
                                  {order.name}
                                </p>
                                <p
                                  className={`text-[11px] font-semibold mt-0.5 ${
                                    order.status === 'เสิร์ฟแล้ว' ? 'text-success' : 'text-warning'
                                  }`}
                                >
                                  {order.status}
                                  {order.note ? ` · ${order.note}` : ''}
                                </p>
                              </div>
                              <span className="font-mono font-semibold text-on-surface tabular-nums shrink-0">
                                ฿{(order.qty * order.price).toLocaleString('en-US')}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="flex-1 flex flex-col items-center justify-center text-center py-6 gap-1">
                          <span className="text-xs font-semibold text-on-surface-variant">
                            เปิดโต๊ะแล้ว · รอออเดอร์แรก
                          </span>
                          <span className="text-[11px] text-on-surface-variant/80">
                            เมื่อลูกค้าสั่งอาหาร รายการจะแสดงที่นี่ทันที
                          </span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-4 flex flex-col items-center gap-2 p-3 rounded-lg bg-surface-low min-h-[178px] justify-center">
                      <QrCodeSvg
                        value={buildTableOrderUrl(baseUrl, table.code)}
                        size={128}
                        fgColor="#000000"
                        margin={3}
                        label={`QR ${table.name}`}
                      />
                      <span className="font-mono text-xs font-semibold text-on-surface-variant tabular-nums">
                        {table.code}
                      </span>
                    </div>
                  )}

                  {isActive && orderCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setOrdersTable(table)}
                      className={`mt-3 w-full rounded-lg border px-3 py-2.5 flex items-center justify-between transition-colors cursor-pointer ${
                        table.billRequested
                          ? 'bg-secondary/10 border-secondary/35 hover:bg-secondary/15'
                          : 'bg-surface-low border-outline-variant/75 hover:bg-surface-container'
                      }`}
                    >
                      <span className={`text-xs font-semibold ${table.billRequested ? 'text-secondary' : 'text-primary'}`}>
                        {table.billRequested
                          ? `รอเช็คบิล · ${orderCount} รายการ`
                          : `รวม ${orderCount} รายการ`}
                      </span>
                      <span className="font-mono text-sm font-semibold text-secondary tabular-nums">
                        ฿{orderTotal.toLocaleString('en-US')}
                      </span>
                    </button>
                  ) : (
                    <div className="mt-3 w-full rounded-lg bg-surface-low px-3 py-2.5 text-center">
                      <span className="text-xs font-semibold text-on-surface-variant">
                        {isActive ? 'ยอดรวมปัจจุบัน ฿0' : 'ยังไม่มีออเดอร์'}
                      </span>
                    </div>
                  )}
                </div>

                <footer className="pt-3 border-t border-outline-variant/60 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCopiedLink(false);
                      setPreviewTable(table);
                    }}
                    className="flex-1 min-h-[38px] inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-outline-variant/80 bg-surface-lowest text-primary hover:bg-surface-low text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <QrCode className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>ดูป้าย QR</span>
                  </button>
                  {!readOnly && (
                    isActive ? (
                      <button
                        type="button"
                        onClick={() => openSettleModal(table)}
                        className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 py-2 px-3.5 rounded-lg text-sm font-semibold transition-opacity whitespace-nowrap cursor-pointer ${
                          table.billRequested
                            ? 'bg-secondary text-on-secondary hover:opacity-90'
                            : 'bg-primary text-on-primary hover:bg-primary-container'
                        }`}
                      >
                        <ReceiptText className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>ปิดโต๊ะ</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => (onOpenTable ? onOpenTable(table.id) : onToggleTableStatus(table.id))}
                        className="min-h-[38px] py-2 px-3.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-high text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        เปิดโต๊ะ
                      </button>
                    )
                  )}
                </footer>
              </article>
            );
          })}
        </div>
      </section>

      {/* Preview Table QR Standee Modal */}
      <Modal
        open={previewTable !== null}
        onClose={() => setPreviewTable(null)}
        title={previewTable ? `ป้าย QR ${previewTable.name}` : ''}
        subtitle={
          previewTable ? `${previewTable.zone} · ${previewTable.seats} ที่นั่ง` : undefined
        }
        maxWidthClass="max-w-sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPreviewTable(null)}
              className="px-4 py-2 rounded-lg border border-outline-variant text-on-surface text-sm font-semibold hover:bg-surface-container transition-colors cursor-pointer"
            >
              ปิด
            </button>
            {previewTable && (
              <button
                type="button"
                onClick={() => handleCopyLink(previewTable)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
              >
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>คัดลอกลิงก์ QR</span>
              </button>
            )}
          </>
        }
      >
        {previewTable && (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl border border-outline-variant/80 bg-surface-low p-5 flex flex-col items-center gap-3 text-center">
              <p className="font-display text-lg font-bold text-primary">พอใจ คาเฟ่</p>
              <div className="p-2 rounded-lg bg-surface-lowest border border-outline-variant/75">
                <QrCodeSvg
                  value={buildTableOrderUrl(baseUrl, previewTable.code)}
                  size={200}
                  fgColor="#000000"
                  margin={4}
                  label={`QR Code ${previewTable.name}`}
                />
              </div>
              <p className="font-mono text-base font-bold text-secondary tabular-nums">
                {previewTable.code}
              </p>
              <p className="text-sm text-on-surface-variant">
                สแกน QR เพื่อเปิดเมนูและสั่งอาหาร
              </p>
              <p className="w-full break-all font-mono text-[11px] text-on-surface-variant/90 bg-surface-lowest border border-outline-variant/60 rounded-md px-2.5 py-1.5">
                {buildTableOrderUrl(baseUrl, previewTable.code)}
              </p>
              {copiedLink && (
                <p className="text-xs font-semibold text-success">
                  คัดลอกลิงก์สั่งอาหารประจำโต๊ะแล้ว
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleDownloadStandee(previewTable)}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-low text-sm font-semibold transition-colors cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ดาวน์โหลด PNG</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = previewTable.id;
                  setPreviewTable(null);
                  onOpenTableForOrdering(id);
                }}
                className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-primary/25 bg-primary/5 text-primary hover:bg-primary/10 text-sm font-semibold transition-colors cursor-pointer"
              >
                <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>เปิดสั่งโต๊ะนี้</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Table Modal */}
      <Modal
        open={addTableModalOpen}
        onClose={onCloseAddTableModal}
        title="เพิ่มโต๊ะและสร้าง QR ใหม่"
        subtitle="ระบบจะสร้างรหัส QR เฉพาะโต๊ะให้อัตโนมัติ"
      >
        <form id="add-table-form" onSubmit={handleSubmitAddTable} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-table-name" className="text-sm font-semibold text-on-surface">
              หมายเลข / ชื่อโต๊ะ
            </label>
            <input
              id="new-table-name"
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="เช่น โต๊ะ 09"
              className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 text-sm text-on-surface focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-table-zone" className="text-sm font-semibold text-on-surface">
                โซน
              </label>
              <select
                id="new-table-zone"
                value={newZone}
                onChange={(e) => setNewZone(e.target.value as ZoneName)}
                className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2.5 text-sm text-on-surface focus:border-primary"
              >
                {ZONE_NAMES.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-table-seats" className="text-sm font-semibold text-on-surface">
                จำนวนที่นั่ง
              </label>
              <input
                id="new-table-seats"
                type="number"
                min={1}
                max={24}
                required
                value={newSeats}
                onChange={(e) => setNewSeats(e.target.value)}
                className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 font-mono text-sm text-on-surface tabular-nums focus:border-primary"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onCloseAddTableModal}
              className="px-4 py-2 rounded-lg border border-outline-variant text-on-surface text-sm font-semibold hover:bg-surface-container transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
            >
              สร้าง QR โต๊ะ
            </button>
          </div>
        </form>
      </Modal>

      {/* Table Current Order Modal */}
      <Modal
        open={ordersTable !== null}
        onClose={() => setOrdersTable(null)}
        title={ordersTable ? `รายการอาหาร ${ordersTable.name}` : ''}
        subtitle={
          ordersTable
            ? `${ordersTable.zone} · ${ordersTable.status === 'active' ? 'กำลังทานอยู่' : 'โต๊ะว่าง'}`
            : undefined
        }
        footer={
          <button
            type="button"
            onClick={() => setOrdersTable(null)}
            className="px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        }
      >
        {ordersTable && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              {ordersTable.orders.length === 0 ? (
                <p className="text-sm text-on-surface-variant py-6 text-center">
                  ยังไม่มีรายการอาหารที่สั่งในขณะนี้
                </p>
              ) : (
                ordersTable.orders.map((order, idx) => (
                  <div
                    key={`${order.name}-${idx}`}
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
              )}
            </div>

            <div className="rounded-lg bg-surface-low px-4 py-3 flex items-center justify-between">
              <span className="text-sm text-on-surface-variant">ยอดรวมปัจจุบัน</span>
              <span className="font-mono text-xl font-bold text-secondary tabular-nums">
                ฿{ordersTableTotal.toLocaleString('en-US')}
              </span>
            </div>
          </div>
        )}
      </Modal>

      {/* Close Table & Settle Bill Modal */}
      <Modal
        open={settleTable !== null}
        onClose={handleCloseSettleModal}
        title={settleTable ? `ปิดโต๊ะและคิดเงิน · ${settleTable.name}` : ''}
        subtitle={
          settleTable
            ? `${settleTable.zone}${settleTable.billRequested ? ' · ลูกค้าแจ้งขอเช็คบิลแล้ว' : ''}`
            : undefined
        }
        maxWidthClass="max-w-md"
        footer={
          settleTable && (
            <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <button
                type="button"
                disabled={settleSlipUploading}
                onClick={() => {
                  const id = settleTable.id;
                  handleCloseSettleModal();
                  onOpenTableForOrdering(id);
                }}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-primary hover:bg-surface-low disabled:opacity-50 text-sm font-semibold transition-colors cursor-pointer"
              >
                สั่งอาหารเพิ่ม
              </button>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={settleSlipUploading}
                  onClick={handleCloseSettleModal}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-outline-variant text-on-surface text-sm font-semibold hover:bg-surface-container disabled:opacity-50 transition-colors cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  disabled={settleSlipUploading}
                  onClick={() => void handleConfirmSettle()}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {settleSlipUploading && (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {settleSlipUploading
                      ? 'กำลังบันทึกสลิป...'
                      : 'ปิดโต๊ะ'}
                  </span>
                </button>
              </div>
            </div>
          )
        }
      >
        {settleTable && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs font-semibold text-on-surface-variant">
                <span>รายการอาหารทั้งหมดที่ทาน</span>
                <span className="font-mono tabular-nums">
                  {settleTable.orders.reduce((s, o) => s + o.qty, 0)} รายการ
                </span>
              </div>
              <div className="flex flex-col gap-2 max-h-52 overflow-y-auto pr-0.5">
                {settleTable.orders.length === 0 ? (
                  <p className="text-sm text-on-surface-variant py-6 text-center rounded-lg bg-surface-low border border-outline-variant/60">
                    โต๊ะนี้ยังไม่มียอดสั่งอาหาร สามารถกดปิดโต๊ะคืนสถานะว่างได้ทันที
                  </p>
                ) : (
                  settleTable.orders.map((order, idx) => (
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
                )}
              </div>
            </div>

            <div className="rounded-lg bg-surface-low px-4 py-3 flex items-center justify-between border border-outline-variant/70">
              <span className="text-sm font-medium text-on-surface-variant">ยอดเงินทั้งหมด</span>
              <span className="font-mono text-2xl font-bold text-secondary tabular-nums">
                ฿{settleTotal.toLocaleString('en-US')}
              </span>
            </div>

            {settleMatchedPayment && (
              <div className="rounded-lg bg-success-container text-on-success-container px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                <span>
                  พบรายการชำระเงินของ{settleTable.name}:{' '}
                  <strong className="font-mono">
                    ฿{settleMatchedPayment.amount.toLocaleString('en-US')}
                  </strong>{' '}
                  ({settleMatchedPayment.method})
                </span>
                {settleMatchedPayment.slipUrl && (
                  <a
                    href={settleMatchedPayment.slipUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold underline underline-offset-2 shrink-0"
                  >
                    ดูสลิป
                  </a>
                )}
              </div>
            )}

            {settleTotal > 0 && (
              <div className="flex flex-col gap-3">
                {/* Payment Method Switch */}
                <div className="grid grid-cols-2 gap-2">
                  {(['PromptPay QR', 'เงินสด'] as const).map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => setSettleMethod(method)}
                      className={`min-h-[40px] rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${
                        settleMethod === method
                          ? 'bg-primary text-on-primary border-primary'
                          : 'bg-surface-lowest text-on-surface border-outline-variant hover:bg-surface-low'
                      }`}
                    >
                      {method}
                    </button>
                  ))}
                </div>

                {settleMethod === 'PromptPay QR' ? (
                  <div className="rounded-xl bg-surface-low border border-outline-variant/70 p-4 flex flex-col items-center gap-2 text-center">
                    <p className="text-xs font-semibold text-primary">QR Code ชำระเงิน PromptPay</p>
                    {settleQrPayload ? (
                      <>
                        <div className="p-2 rounded-lg bg-surface-lowest border border-outline-variant/70">
                          <QrCodeSvg
                            value={settleQrPayload}
                            size={176}
                            fgColor="#000000"
                            margin={3}
                            errorCorrectionLevel="M"
                            label={`QR ชำระเงิน ${settleTable.name}`}
                          />
                        </div>
                        <p className="text-xs text-on-surface-variant">
                          ยอดชำระ{' '}
                          <strong className="font-mono text-secondary tabular-nums">
                            ฿{settleTotal.toLocaleString('en-US')}
                          </strong>{' '}
                          · {promptPayConfig?.accountName || 'พอใจ คาเฟ่'}
                        </p>
                      </>
                    ) : (
                      <p className="text-xs text-warning font-medium text-center py-3">
                        ยังไม่ได้ตั้งค่าเบอร์พร้อมเพย์ในหน้าแอดมิน
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="rounded-lg bg-surface-low border border-outline-variant/65 p-3 flex flex-col gap-2">
                    <label
                      htmlFor="cash-received-input"
                      className="text-xs font-semibold text-on-surface"
                    >
                      รับเงินสดมา (บาท)
                    </label>
                    <input
                      id="cash-received-input"
                      type="number"
                      min={0}
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      placeholder={String(settleTotal)}
                      className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2 font-mono text-sm text-on-surface tabular-nums focus:border-primary"
                    />
                    {cashReceived !== '' && (
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-on-surface-variant">เงินทอน</span>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            Number(cashReceived) >= settleTotal ? 'text-success' : 'text-error'
                          }`}
                        >
                          {Number(cashReceived) >= settleTotal
                            ? `฿${(Number(cashReceived) - settleTotal).toLocaleString('en-US')}`
                            : `ขาดอีก ฿${(settleTotal - Number(cashReceived)).toLocaleString('en-US')}`}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* Slip Photo Capture Section */}
                <div className="pt-3 border-t border-outline-variant/60 flex flex-col gap-2.5">
                  <p className="text-xs font-semibold text-on-surface">
                    ถ่ายรูปสลิปที่ชำระเงิน
                  </p>
                  <input
                    ref={settleCameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleSelectSettleSlip}
                    className="sr-only"
                  />
                  <input
                    ref={settleGalleryInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleSelectSettleSlip}
                    className="sr-only"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={settleSlipUploading}
                      onClick={() => settleCameraInputRef.current?.click()}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-high disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>ถ่ายรูปสลิป</span>
                    </button>
                    <button
                      type="button"
                      disabled={settleSlipUploading}
                      onClick={() => settleGalleryInputRef.current?.click()}
                      className="min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-low disabled:opacity-50 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <ImagePlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>เลือกรูป</span>
                    </button>
                  </div>

                  {settleSlipDataUrl && (
                    <div className="rounded-lg border border-outline-variant/80 bg-surface-low p-2.5 flex items-center gap-3">
                      <img
                        src={settleSlipDataUrl}
                        alt="ตัวอย่างรูปสลิปที่ชำระเงิน"
                        className="w-16 h-16 rounded-md object-cover shrink-0 bg-surface-container"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-on-surface">
                          พร้อมบันทึกสลิปเมื่อกดปิดโต๊ะ
                        </p>
                        <p className="text-[11px] text-on-surface-variant mt-0.5 truncate">
                          ระบบจะแนบสลิปคู่กับยอดชำระของ{settleTable.name}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={settleSlipUploading}
                        aria-label="ลบรูปสลิป"
                        onClick={() => setSettleSlipDataUrl(null)}
                        className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-error hover:bg-error-container/50 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  {settleSlipError && (
                    <p className="text-xs text-error font-medium">{settleSlipError}</p>
                  )}
                </div>

                {settleMatchedPayment && (
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={alreadyPaid}
                      onChange={(e) => setAlreadyPaid(e.target.checked)}
                      className="w-4 h-4 rounded accent-primary cursor-pointer"
                    />
                    <span>บันทึกยอดนี้ไว้แล้ว (ไม่บันทึกยอดขายซ้ำ)</span>
                  </label>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
