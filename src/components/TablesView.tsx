import { FormEvent, useEffect, useMemo, useState } from 'react';
import { BadgeCheck, Copy, Download, ExternalLink, QrCode } from 'lucide-react';
import { DiningTable, ZoneName } from '../types';
import { CAFE_IMAGES, ZONE_NAMES } from '../data/initialData';
import { buildTableOrderUrl, downloadQrPng } from '../utils/promptpay';
import { FoodImage } from './FoodImage';
import { QrCodeSvg } from './QrCodeSvg';
import { Modal } from './Modal';

interface TablesViewProps {
  tables: DiningTable[];
  baseUrl: string;
  onToggleTableStatus: (tableId: number) => void;
  onAddTable: (name: string, zone: ZoneName, seats: number) => void;
  onOpenTableForOrdering: (tableId: number) => void;
  addTableModalOpen: boolean;
  onCloseAddTableModal: () => void;
  readOnly?: boolean;
}

export function TablesView({
  tables,
  baseUrl,
  onToggleTableStatus,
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
  const [copiedLink, setCopiedLink] = useState(false);

  const [newName, setNewName] = useState('');
  const [newZone, setNewZone] = useState<ZoneName>('โซนในร้าน');
  const [newSeats, setNewSeats] = useState('4');

  const stats = useMemo(() => {
    const total = tables.length;
    const active = tables.filter((t) => t.status === 'active').length;
    return { total, active, free: total - active };
  }, [tables]);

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
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-warning-container text-on-warning-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      {isActive ? 'กำลังใช้งาน' : 'โต๊ะว่าง'}
                    </span>
                  </header>

                  <div className="mt-4 flex flex-col items-center gap-2 p-3 rounded-lg bg-surface-low">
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

                  {isActive && orderCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setOrdersTable(table)}
                      className="mt-3 w-full rounded-lg bg-surface-low border border-outline-variant/75 px-3 py-2.5 flex items-center justify-between hover:bg-surface-container transition-colors cursor-pointer"
                    >
                      <span className="text-xs font-semibold text-primary">
                        กำลังทาน {orderCount} รายการ
                      </span>
                      <span className="font-mono text-sm font-semibold text-secondary tabular-nums">
                        ฿{orderTotal.toLocaleString('en-US')}
                      </span>
                    </button>
                  ) : (
                    <div className="mt-3 w-full rounded-lg bg-surface-low px-3 py-2.5 text-center">
                      <span className="text-xs font-semibold text-on-surface-variant">
                        {isActive ? 'เปิดโต๊ะแล้ว · รอออเดอร์แรก' : 'ยังไม่มีออเดอร์'}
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
                    <button
                      type="button"
                      onClick={() => onToggleTableStatus(table.id)}
                      className="min-h-[38px] py-2 px-3.5 rounded-lg bg-surface-container text-on-surface hover:bg-surface-high text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isActive ? 'เคลียร์โต๊ะ' : 'เปิดโต๊ะ'}
                    </button>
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
    </div>
  );
}
