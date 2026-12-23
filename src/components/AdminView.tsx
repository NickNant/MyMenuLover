import { ChangeEvent, FormEvent, useMemo, useState } from 'react';
import {
  Flame,
  ImagePlus,
  ReceiptText,
  Table2,
  Wallet,
} from 'lucide-react';
import {
  CategorySale,
  DiningTable,
  MenuCategory,
  MenuItem,
  PaymentRecord,
} from '../types';
import { DEFAULT_CATEGORY_IMAGES, MENU_CATEGORIES } from '../data/initialData';
import { FoodImage } from './FoodImage';
import { Modal } from './Modal';

interface AdminViewProps {
  menuItems: MenuItem[];
  tables: DiningTable[];
  payments: PaymentRecord[];
  categorySales: CategorySale[];
  dailyRevenue: number;
  orderCount: number;
  topDishCount: number;
  onToggleAvailability: (menuId: number) => void;
  onAddMenuItem: (item: Omit<MenuItem, 'id' | 'available'>) => void;
  addMenuModalOpen: boolean;
  onCloseAddMenuModal: () => void;
}

export function AdminView({
  menuItems,
  tables,
  payments,
  categorySales,
  dailyRevenue,
  orderCount,
  topDishCount,
  onToggleAvailability,
  onAddMenuItem,
  addMenuModalOpen,
  onCloseAddMenuModal,
}: AdminViewProps) {
  const [activeCategory, setActiveCategory] = useState<'ทั้งหมด' | MenuCategory>('ทั้งหมด');

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState<MenuCategory>('ผัด');
  const [newPrice, setNewPrice] = useState('');
  const [uploadedImg, setUploadedImg] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('รองรับ JPG, PNG ขนาดไม่เกิน 5MB');

  const activeTablesCount = useMemo(
    () => tables.filter((t) => t.status === 'active').length,
    [tables]
  );

  const totalCategoryRevenue = useMemo(
    () => Math.max(1, categorySales.reduce((sum, s) => sum + s.amount, 0)),
    [categorySales]
  );

  const filteredMenu = useMemo(
    () =>
      activeCategory === 'ทั้งหมด'
        ? menuItems
        : menuItems.filter((item) => item.category === activeCategory),
    [menuItems, activeCategory]
  );

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    const reader = new FileReader();
    reader.onload = (ev) => {
      if (typeof ev.target?.result === 'string') {
        setUploadedImg(ev.target.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const resetModalForm = () => {
    setNewName('');
    setNewDesc('');
    setNewCategory('ผัด');
    setNewPrice('');
    setUploadedImg('');
    setUploadedFileName('รองรับ JPG, PNG ขนาดไม่เกิน 5MB');
  };

  const handleSubmitMenu = (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    const desc = newDesc.trim();
    const price = Math.max(1, parseInt(newPrice, 10) || 100);
    if (!name || !desc) return;
    onAddMenuItem({
      name,
      desc,
      category: newCategory,
      price,
      img: uploadedImg || DEFAULT_CATEGORY_IMAGES[newCategory],
    });
    resetModalForm();
    onCloseAddMenuModal();
  };

  return (
    <div className="max-w-6xl mx-auto w-full px-4 md:px-6 py-5 flex flex-col gap-6">
      {/* KPI Summary Row */}
      <section aria-label="สรุปยอดขายร้านค้า">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 md:gap-4 items-stretch">
          <article className="h-full rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 md:p-5 flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">ยอดขายวันนี้</h2>
              <Wallet className="w-4.5 h-4.5 text-primary shrink-0" aria-hidden="true" />
            </header>
            <div>
              <p className="font-mono text-2xl font-bold text-on-surface tabular-nums">
                ฿{dailyRevenue.toLocaleString('en-US')}
              </p>
              <p className="text-xs font-semibold text-success mt-1">+14.2% จากเมื่อวาน</p>
            </div>
          </article>

          <article className="h-full rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 md:p-5 flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">จำนวนออเดอร์</h2>
              <ReceiptText className="w-4.5 h-4.5 text-secondary shrink-0" aria-hidden="true" />
            </header>
            <div>
              <p className="font-mono text-2xl font-bold text-on-surface tabular-nums">
                {orderCount}
              </p>
              <p className="text-xs text-on-surface-variant mt-1">PromptPay QR 92%</p>
            </div>
          </article>

          <article className="h-full rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 md:p-5 flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">โต๊ะใช้งาน</h2>
              <Table2 className="w-4.5 h-4.5 text-primary shrink-0" aria-hidden="true" />
            </header>
            <div>
              <p className="font-mono text-2xl font-bold text-on-surface tabular-nums">
                {activeTablesCount} / {tables.length}
              </p>
              <p className="text-xs text-on-surface-variant mt-1">
                ว่าง {tables.length - activeTablesCount} โต๊ะพร้อมรับ
              </p>
            </div>
          </article>

          <article className="h-full rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 md:p-5 flex flex-col justify-between gap-2">
            <header className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-on-surface-variant">ขายดีอันดับ 1</h2>
              <Flame className="w-4.5 h-4.5 text-secondary shrink-0" aria-hidden="true" />
            </header>
            <div>
              <p className="text-base font-semibold text-on-surface leading-snug">ผัดไทยกุ้งสด</p>
              <p className="font-mono text-xs text-on-surface-variant tabular-nums mt-1">
                {topDishCount} จาน (฿{(topDishCount * 120).toLocaleString('en-US')})
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* Sales by Category & Recent Payments */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-5 rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-4">
          <h2 className="text-lg font-semibold text-on-surface">ยอดขายแยกตามหมวดหมู่</h2>
          <div className="flex flex-col gap-3.5">
            {categorySales.map((entry, idx) => {
              const pct = Math.round((entry.amount / totalCategoryRevenue) * 100);
              const barColor = idx % 2 === 0 ? 'bg-primary' : 'bg-secondary';
              return (
                <div key={entry.category} className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-on-surface font-medium">{entry.category}</span>
                    <span className="font-mono text-sm font-semibold text-on-surface tabular-nums">
                      ฿{entry.amount.toLocaleString('en-US')} ({pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-surface-container overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-7 rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-semibold text-on-surface">รายการชำระเงินล่าสุด</h2>
            <span className="text-xs text-on-surface-variant">วันนี้</span>
          </div>

          <div className="divide-y divide-outline-variant/60">
            {payments.map((payment) => (
              <div
                key={payment.id}
                className="py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="font-mono text-sm font-semibold text-on-surface tabular-nums">
                    #{payment.orderId} · {payment.table}
                  </p>
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {payment.method} · {payment.timestamp}
                  </p>
                </div>
                <div className="text-right flex flex-col items-end gap-1 shrink-0">
                  <span className="font-mono text-sm font-bold text-on-surface tabular-nums">
                    ฿{payment.amount.toLocaleString('en-US')}
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-success-container text-on-success-container text-xs font-semibold">
                    {payment.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Menu Management Section */}
      <section className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-on-surface">จัดการเมนูอาหารในร้าน</h2>
            <p className="text-sm text-on-surface-variant mt-0.5">
              เปิด-ปิดการขาย หรือเพิ่มเมนูใหม่เข้าสู่หน้าร้าน QR ได้ทันที
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(['ทั้งหมด', ...MENU_CATEGORIES] as const).map((cat) => {
              const selected = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setActiveCategory(cat)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    selected
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-low text-on-surface border border-outline-variant/75 hover:bg-surface-container'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 items-stretch">
          {filteredMenu.map((item) => (
            <article
              key={item.id}
              className="h-full rounded-lg bg-surface-low border border-outline-variant/65 p-3.5 flex items-start gap-3.5"
            >
              <FoodImage
                src={item.img}
                alt={item.name}
                className={`w-20 h-20 rounded-lg shrink-0 ${item.available ? '' : 'grayscale opacity-65'}`}
              />
              <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[80px]">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-on-surface-variant">{item.category}</span>
                    <span className="font-mono font-semibold text-secondary tabular-nums">
                      ฿{item.price.toLocaleString('en-US')}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-on-surface mt-1 leading-snug">
                    {item.name}
                  </h3>
                  <p className="text-xs text-on-surface-variant mt-0.5 line-clamp-2 leading-relaxed">
                    {item.desc}
                  </p>
                </div>

                <div className="mt-2 pt-1.5 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => onToggleAvailability(item.id)}
                    className={`text-xs font-semibold hover:underline underline-offset-2 cursor-pointer ${
                      item.available ? 'text-success' : 'text-error'
                    }`}
                  >
                    {item.available ? 'พร้อมขาย (กดเพื่อปิด)' : 'ของหมดชั่วคราว (กดเพื่อเปิด)'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* Add Menu Modal */}
      <Modal
        open={addMenuModalOpen}
        onClose={() => {
          resetModalForm();
          onCloseAddMenuModal();
        }}
        title="เพิ่มเมนูอาหารใหม่"
        subtitle="เมนูจะแสดงบนหน้าสั่งอาหาร QR ทันที"
      >
        <form onSubmit={handleSubmitMenu} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-dish-name" className="text-sm font-semibold text-on-surface">
              ชื่อเมนู
            </label>
            <input
              id="new-dish-name"
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="เช่น ข้าวผัดปู"
              className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 text-sm text-on-surface focus:border-primary"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="new-dish-desc" className="text-sm font-semibold text-on-surface">
              คำอธิบายเมนู
            </label>
            <textarea
              id="new-dish-desc"
              rows={2}
              required
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="เช่น เนื้อปูก้อนสดผัดข้าวหอมมะลิเรียงเม็ด หอมกลิ่นกระทะ"
              className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 text-sm text-on-surface focus:border-primary resize-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-on-surface">รูปภาพเมนู</span>
            <label
              htmlFor="new-dish-image-input"
              className="flex items-center gap-3.5 p-3 rounded-lg border border-dashed border-outline-variant bg-surface-low cursor-pointer hover:bg-surface-container transition-colors"
            >
              <FoodImage
                src={uploadedImg || DEFAULT_CATEGORY_IMAGES[newCategory]}
                alt="ตัวอย่างรูปเมนู"
                className="w-16 h-16 rounded-lg shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-primary">อัปโหลดรูปภาพอาหาร</p>
                <p className="text-xs text-on-surface-variant truncate mt-0.5">
                  {uploadedFileName}
                </p>
              </div>
              <ImagePlus className="w-5 h-5 text-primary shrink-0" aria-hidden="true" />
              <input
                id="new-dish-image-input"
                type="file"
                accept="image/*"
                onChange={handleImageChange}
                className="sr-only"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-dish-cat" className="text-sm font-semibold text-on-surface">
                หมวดหมู่
              </label>
              <select
                id="new-dish-cat"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as MenuCategory)}
                className="rounded-lg border border-outline-variant bg-surface-lowest px-3 py-2.5 text-sm text-on-surface focus:border-primary"
              >
                {MENU_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="new-dish-price" className="text-sm font-semibold text-on-surface">
                ราคา (บาท)
              </label>
              <input
                id="new-dish-price"
                type="number"
                min={1}
                required
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
                placeholder="120"
                className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 font-mono text-sm text-on-surface tabular-nums focus:border-primary"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => {
                resetModalForm();
                onCloseAddMenuModal();
              }}
              className="px-4 py-2 rounded-lg border border-outline-variant text-on-surface text-sm font-semibold hover:bg-surface-container transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
            >
              บันทึกเมนู
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
