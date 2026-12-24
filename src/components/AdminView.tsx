import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Download,
  Flame,
  FolderOpen,
  ImagePlus,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  QrCode,
  ReceiptText,
  RefreshCw,
  Table2,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  CategorySale,
  DiningTable,
  MenuCategory,
  MenuItem,
  PaymentRecord,
  PromptPayConfig,
  SlipRecord,
} from '../types';
import { DEFAULT_CATEGORY_IMAGES, MENU_CATEGORIES } from '../data/initialData';
import {
  formatPromptPayId,
  generatePromptPayPayload,
  normalizeBaseUrl,
  parsePromptPayId,
} from '../utils/promptpay';
import { compressImageFile, formatBytes, uploadMenuImage } from '../utils/slipUpload';
import { FoodImage } from './FoodImage';
import { Modal } from './Modal';
import { QrCodeSvg } from './QrCodeSvg';
import { DishPreviewView } from './DishPreviewView';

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
  promptPayConfig: PromptPayConfig;
  onUpdatePromptPayConfig: (next: Partial<PromptPayConfig>) => void;
  slips: SlipRecord[];
  onDeleteSlip: (fileName: string) => void;
  userEmail: string | null;
  isAdmin: boolean;
  isDbSeeded: boolean;
  seeding: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onSeedDatabase: () => void;
  mobileAdminMode?: boolean;
  mobileAdminSyncedAt?: string | null;
  mobileAdminSyncing?: boolean;
  onRefreshMobileAdmin?: () => void;
  onExitMobileAdmin?: () => void;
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
  promptPayConfig,
  onUpdatePromptPayConfig,
  slips,
  onDeleteSlip,
  userEmail,
  isAdmin,
  isDbSeeded,
  seeding,
  onSignIn,
  onSignOut,
  onSeedDatabase,
  mobileAdminMode = false,
  mobileAdminSyncedAt = null,
  mobileAdminSyncing = false,
  onRefreshMobileAdmin,
  onExitMobileAdmin,
}: AdminViewProps) {
  const [activeCategory, setActiveCategory] = useState<'ทั้งหมด' | MenuCategory>(() => {
    try {
      const saved = window.sessionStorage.getItem('porjai_admin_cat');
      if (saved === 'ทั้งหมด' || MENU_CATEGORIES.includes(saved as MenuCategory)) {
        return saved as 'ทั้งหมด' | MenuCategory;
      }
    } catch {
      // Ignore storage errors
    }
    return 'ทั้งหมด';
  });
  useEffect(() => {
    try {
      window.sessionStorage.setItem('porjai_admin_cat', activeCategory);
    } catch {
      // Ignore storage errors
    }
  }, [activeCategory]);
  const [settingsExpanded, setSettingsExpanded] = useState(false);
  const [previewSlip, setPreviewSlip] = useState<{
    url: string;
    fileName: string;
    title: string;
    subtitle?: string;
  } | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [previewDishId, setPreviewDishId] = useState<number | null>(null);
  const previewDish = useMemo(
    () => (previewDishId !== null ? menuItems.find((m) => m.id === previewDishId) ?? null : null),
    [menuItems, previewDishId]
  );

  const handleCopyUrl = async (url: string) => {
    const full = url.startsWith('http') ? url : `${window.location.origin}${url}`;
    try {
      await navigator.clipboard.writeText(full);
    } catch {
      // Fallback confirmation for restricted clipboard sandboxes
    }
    setCopiedUrl(url);
    window.setTimeout(() => setCopiedUrl((cur) => (cur === url ? null : cur)), 2000);
  };

  const [ppIdInput, setPpIdInput] = useState(promptPayConfig.promptPayId);
  const [ppNameInput, setPpNameInput] = useState(promptPayConfig.accountName);
  const [baseUrlInput, setBaseUrlInput] = useState(promptPayConfig.baseUrl);
  const [ppError, setPpError] = useState<string | null>(null);
  const [ppSavedMsg, setPpSavedMsg] = useState(false);

  useEffect(() => {
    setPpIdInput(promptPayConfig.promptPayId);
    setPpNameInput(promptPayConfig.accountName);
    setBaseUrlInput(promptPayConfig.baseUrl);
  }, [promptPayConfig]);

  const previewParsed = useMemo(() => parsePromptPayId(ppIdInput), [ppIdInput]);
  const previewPayload = useMemo(
    () => (previewParsed ? generatePromptPayPayload(previewParsed.digits) : null),
    [previewParsed]
  );

  const handleSaveSettings = (e: FormEvent) => {
    e.preventDefault();
    const cleanedId = ppIdInput.trim();
    if (cleanedId && !parsePromptPayId(cleanedId)) {
      setPpError('หมายเลขพร้อมเพย์ต้องเป็นเบอร์มือถือ 10 หลัก, เลขบัตร/นิติบุคคล 13 หลัก หรือ e-Wallet 15 หลัก');
      return;
    }
    setPpError(null);
    onUpdatePromptPayConfig({
      promptPayId: cleanedId ? parsePromptPayId(cleanedId)!.digits : '',
      accountName: ppNameInput.trim() || 'พอใจ คาเฟ่',
      baseUrl: normalizeBaseUrl(baseUrlInput),
    });
    setPpSavedMsg(true);
    window.setTimeout(() => setPpSavedMsg(false), 2500);
  };

  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCategory, setNewCategory] = useState<MenuCategory>('ผัด');
  const [newPrice, setNewPrice] = useState('');
  const [uploadedImg, setUploadedImg] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('รองรับ JPG, PNG ขนาดไม่เกิน 5MB');
  const [menuImgUploading, setMenuImgUploading] = useState(false);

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

  const handleImageChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedFileName(file.name);
    try {
      const compressed = await compressImageFile(file, 1200);
      setUploadedImg(compressed);
    } catch {
      const reader = new FileReader();
      reader.onload = (ev) => {
        if (typeof ev.target?.result === 'string') {
          setUploadedImg(ev.target.result);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const resetModalForm = () => {
    setNewName('');
    setNewDesc('');
    setNewCategory('ผัด');
    setNewPrice('');
    setUploadedImg('');
    setUploadedFileName('รองรับ JPG, PNG ขนาดไม่เกิน 5MB');
  };

  const handleSubmitMenu = async (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    const desc = newDesc.trim();
    const price = Math.max(1, parseInt(newPrice, 10) || 100);
    if (!name || !desc) return;

    let finalImgUrl = DEFAULT_CATEGORY_IMAGES[newCategory];
    if (uploadedImg.startsWith('data:image/')) {
      setMenuImgUploading(true);
      try {
        finalImgUrl = await uploadMenuImage(uploadedImg);
      } catch {
        finalImgUrl = DEFAULT_CATEGORY_IMAGES[newCategory];
      } finally {
        setMenuImgUploading(false);
      }
    } else if (uploadedImg) {
      finalImgUrl = uploadedImg;
    }

    onAddMenuItem({
      name,
      desc,
      category: newCategory,
      price,
      img: finalImgUrl,
    });
    resetModalForm();
    onCloseAddMenuModal();
  };

  return (
    <div className="max-w-6xl mx-auto w-full px-4 md:px-6 py-5 flex flex-col gap-6">
      {/* Mobile Admin Status Banner (password-unlocked read-only view) */}
      {mobileAdminMode && (
        <section className="rounded-xl bg-primary/5 border border-primary/25 p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <Lock className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-on-surface leading-snug">
                โหมดแอดมินมือถือ (ดูสถานะร้าน)
              </h2>
              <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5">
                {mobileAdminSyncedAt
                  ? `ซิงก์ข้อมูลล่าสุดเมื่อ ${new Date(mobileAdminSyncedAt).toLocaleTimeString('th-TH', {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })} น. · อัปเดตอัตโนมัติทุก 5 วินาที`
                  : 'ยังไม่มีข้อมูลซิงก์ล่าสุดจากเครื่องหลัก — เปิดหน้าแอดมินบนเครื่องหลักหรือเข้าสู่ระบบ Google เพื่อดึงข้อมูลตรงจาก Firebase'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onRefreshMobileAdmin && (
              <button
                type="button"
                disabled={mobileAdminSyncing}
                onClick={onRefreshMobileAdmin}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-primary hover:bg-surface-low disabled:opacity-50 text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-4 h-4 shrink-0 ${mobileAdminSyncing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>รีเฟรช</span>
              </button>
            )}
            {onExitMobileAdmin && (
              <button
                type="button"
                onClick={onExitMobileAdmin}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-secondary text-on-secondary hover:opacity-90 text-sm font-semibold whitespace-nowrap transition-opacity cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ออกจากโหมดแอดมิน</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Firebase Admin Account & Initial Data Setup */}
      <section className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-4 md:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <Database className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-on-surface leading-snug">
              ฐานข้อมูล Firebase Firestore
            </h2>
            <p className="text-xs sm:text-sm text-on-surface-variant mt-0.5 truncate">
              {userEmail
                ? isAdmin
                  ? `เข้าสู่ระบบผู้ดูแล: ${userEmail}`
                  : `เข้าสู่ระบบแล้ว: ${userEmail} (สิทธิ์ลูกค้า)`
                : 'เข้าสู่ระบบด้วย Google เพื่อแก้ไขข้อมูลและซิงก์ตรงกับ Firebase'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAdmin && !isDbSeeded && (
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedDatabase}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-secondary text-on-secondary text-sm font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap transition-opacity cursor-pointer"
            >
              {seeding && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{seeding ? 'กำลังนำเข้า...' : 'นำเข้าข้อมูลเริ่มต้นลง Firebase'}</span>
            </button>
          )}
          {userEmail ? (
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-on-surface hover:bg-surface-low text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>ออกจากระบบ</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-primary text-on-primary hover:bg-primary-container text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>เข้าสู่ระบบแอดมิน (Google)</span>
            </button>
          )}
        </div>
      </section>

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
                  <div className="flex items-center gap-2">
                    {payment.slipUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewSlip({
                            url: payment.slipUrl!,
                            fileName: payment.slipFileName || payment.orderId,
                            title: `สลิปชำระเงิน #${payment.orderId}`,
                            subtitle: `${payment.table} · ฿${payment.amount.toLocaleString('en-US')}`,
                          })
                        }
                        className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        ดูรูปสลิป
                      </button>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-success-container text-on-success-container text-xs font-semibold">
                      {payment.status}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* PromptPay & Table QR Settings (Collapsible, hidden in password-only mobile view) */}
      {!mobileAdminMode && (
      <section className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <QrCode className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-lg font-semibold text-on-surface leading-snug">
                ตั้งค่าพร้อมเพย์ (PromptPay) &amp; ลิงก์ QR โต๊ะ
              </h2>
              <p className="text-sm text-on-surface-variant mt-0.5">
                {parsePromptPayId(promptPayConfig.promptPayId)
                  ? 'ตั้งค่าพร้อมเพย์เรียบร้อยแล้ว · กดเปิดเพื่อแก้ไขหรือดูตัวอย่าง QR'
                  : 'ยังไม่ได้ตั้งค่าพร้อมเพย์ · กดเปิดเพื่อกรอกข้อมูลบัญชีร้าน'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-expanded={settingsExpanded}
            onClick={() => setSettingsExpanded((prev) => !prev)}
            className="self-start sm:self-center min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-outline-variant bg-surface-lowest text-primary hover:bg-surface-low text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            {settingsExpanded ? (
              <>
                <ChevronUp className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ซ่อนการตั้งค่า</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>เปิดตั้งค่า</span>
              </>
            )}
          </button>
        </div>

        {settingsExpanded && (
          <form
            onSubmit={handleSaveSettings}
            className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start pt-4 border-t border-outline-variant/60"
          >
            <div className="lg:col-span-8 flex flex-col gap-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="admin-pp-id" className="text-sm font-semibold text-on-surface">
                    หมายเลขพร้อมเพย์
                  </label>
                  <input
                    id="admin-pp-id"
                    type="text"
                    inputMode="numeric"
                    value={ppIdInput}
                    onChange={(e) => {
                      setPpIdInput(e.target.value);
                      setPpError(null);
                    }}
                    placeholder="เช่น 0812345678 หรือ 01055XXXXXXXX"
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 font-mono text-sm text-on-surface tabular-nums focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="admin-pp-name" className="text-sm font-semibold text-on-surface">
                    ชื่อบัญชี / ชื่อร้าน
                  </label>
                  <input
                    id="admin-pp-name"
                    type="text"
                    value={ppNameInput}
                    onChange={(e) => setPpNameInput(e.target.value)}
                    placeholder="พอใจ คาเฟ่"
                    className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 text-sm text-on-surface focus:border-primary"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="admin-base-url" className="text-sm font-semibold text-on-surface">
                  ลิงก์หลักสำหรับ QR Code ประจำโต๊ะ
                </label>
                <input
                  id="admin-base-url"
                  type="url"
                  value={baseUrlInput}
                  onChange={(e) => setBaseUrlInput(e.target.value)}
                  placeholder="https://example.com"
                  className="rounded-lg border border-outline-variant bg-surface-lowest px-3.5 py-2.5 font-mono text-sm text-on-surface focus:border-primary"
                />
                <p className="text-xs text-on-surface-variant">
                  QR ของแต่ละโต๊ะจะเปิดไปยังลิงก์นี้พร้อม <span className="font-mono">?table=TBL-XX</span>
                </p>
              </div>

              {ppError && <p className="text-xs font-medium text-error">{ppError}</p>}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="submit"
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors cursor-pointer"
                >
                  บันทึกการตั้งค่า QR
                </button>
                {ppSavedMsg && (
                  <span className="text-sm font-semibold text-success">บันทึกเรียบร้อยแล้ว</span>
                )}
              </div>
            </div>

            <div className="lg:col-span-4 rounded-lg bg-surface-low border border-outline-variant/65 p-4 flex flex-col items-center gap-2 text-center">
              {previewPayload && previewParsed ? (
                <>
                  <QrCodeSvg
                    value={previewPayload}
                    size={136}
                    fgColor="#000000"
                    margin={3}
                    label="ตัวอย่าง QR พร้อมเพย์"
                  />
                  <p className="text-xs font-semibold text-on-surface mt-1">
                    {previewParsed.label}:{' '}
                    <span className="font-mono tabular-nums">{formatPromptPayId(previewParsed.digits)}</span>
                  </p>
                  <p className="text-[11px] text-success font-medium">
                    มาตรฐาน EMVCo PromptPay พร้อมใช้งาน
                  </p>
                </>
              ) : (
                <div className="py-8 px-2 flex flex-col items-center gap-1.5 text-on-surface-variant">
                  <QrCode className="w-8 h-8 opacity-40" aria-hidden="true" />
                  <p className="text-xs font-medium">
                    ตัวอย่าง QR พร้อมเพย์จะแสดงเมื่อกรอกหมายเลขที่ถูกต้อง
                  </p>
                </div>
              )}
            </div>
          </form>
        )}
      </section>
      )}

      {/* Saved Payment Slips Folder */}
      <section className="rounded-xl bg-surface-lowest border border-outline-variant/80 p-5 flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-3 min-w-0">
            <FolderOpen className="w-5 h-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-semibold text-on-surface">
                โฟลเดอร์เก็บรูปหลักฐานการชำระเงิน
              </h2>
              <p className="text-sm text-on-surface-variant mt-0.5">
                บันทึกไฟล์ไว้ที่ <span className="font-mono text-xs text-primary">uploads/slips/</span> พร้อมลิงก์รูปภาพ
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-semibold text-on-surface-variant tabular-nums shrink-0">
            {slips.length} ไฟล์
          </span>
        </div>

        {slips.length === 0 ? (
          <div className="rounded-lg bg-surface-low border border-outline-variant/60 p-6 text-center text-sm text-on-surface-variant">
            ยังไม่มีรูปสลิปในโฟลเดอร์ เมื่อลูกค้ากด &quot;ถ่ายรูปสลิป&quot; และยืนยันการโอนในหน้าชำระเงิน ไฟล์และลิงก์จะแสดงที่นี่
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 items-stretch">
            {slips.map((slip) => {
              const fullUrl = `${window.location.origin}${slip.url}`;
              const isCopied = copiedUrl === slip.url;
              return (
                <article
                  key={slip.fileName}
                  className="rounded-lg bg-surface-low border border-outline-variant/70 p-3 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewSlip({
                          url: slip.url,
                          fileName: slip.fileName,
                          title: `สลิป #${slip.orderId}`,
                          subtitle: `${slip.table} · ฿${slip.amount.toLocaleString('en-US')}`,
                        })
                      }
                      className="shrink-0 rounded-md overflow-hidden border border-outline-variant/70 cursor-pointer hover:opacity-90 transition-opacity"
                    >
                      <img
                        src={slip.url}
                        alt={`สลิป ${slip.orderId} ${slip.table}`}
                        className="w-18 h-18 object-cover bg-surface-container block"
                      />
                    </button>
                    <div className="flex-1 min-w-0">
                      <p className="font-mono text-xs font-semibold text-on-surface truncate">
                        #{slip.orderId} · {slip.table}
                      </p>
                      <p className="font-mono text-sm font-bold text-secondary tabular-nums mt-0.5">
                        ฿{slip.amount.toLocaleString('en-US')}
                      </p>
                      <p className="text-[11px] text-on-surface-variant mt-0.5 tabular-nums">
                        {formatBytes(slip.sizeBytes)} ·{' '}
                        {new Date(slip.uploadedAt).toLocaleTimeString('th-TH', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  </div>

                  <p className="font-mono text-[11px] text-primary bg-surface-lowest border border-outline-variant/60 rounded px-2 py-1 break-all">
                    {fullUrl}
                  </p>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(slip.url)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isCopied ? 'คัดลอกแล้ว' : 'คัดลอกลิงก์'}</span>
                      </button>
                      <a
                        href={slip.url}
                        download={slip.fileName}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-on-surface-variant hover:text-on-surface"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>โหลด</span>
                      </a>
                    </div>
                    {!mobileAdminMode && (
                      <button
                        type="button"
                        aria-label={`ลบไฟล์ ${slip.fileName}`}
                        onClick={() => onDeleteSlip(slip.fileName)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-error hover:underline cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ลบ</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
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
              <button
                type="button"
                onClick={() => setPreviewDishId(item.id)}
                aria-label={`ดูรูปใหญ่ ${item.name}`}
                className="shrink-0 rounded-lg overflow-hidden cursor-pointer hover:opacity-90 transition-opacity"
              >
                <FoodImage
                  src={item.img}
                  alt={item.name}
                  className={`w-20 h-20 rounded-lg shrink-0 ${item.available ? '' : 'grayscale opacity-65'}`}
                />
              </button>
              <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[80px]">
                <button
                  type="button"
                  onClick={() => setPreviewDishId(item.id)}
                  className="text-left w-full cursor-pointer group"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-on-surface-variant">{item.category}</span>
                    <span className="font-mono font-semibold text-secondary tabular-nums">
                      ฿{item.price.toLocaleString('en-US')}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-on-surface mt-1 leading-snug group-hover:text-primary transition-colors">
                    {item.name}
                  </h3>
                  <p className="text-xs text-on-surface-variant mt-0.5 line-clamp-2 leading-relaxed">
                    {item.desc}
                  </p>
                </button>

                <div className="mt-2 pt-1.5 flex items-center justify-between">
                  {mobileAdminMode ? (
                    <span
                      className={`text-xs font-semibold ${
                        item.available ? 'text-success' : 'text-error'
                      }`}
                    >
                      {item.available ? 'พร้อมขาย' : 'ของหมดชั่วคราว'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggleAvailability(item.id)}
                      className={`text-xs font-semibold hover:underline underline-offset-2 cursor-pointer ${
                        item.available ? 'text-success' : 'text-error'
                      }`}
                    >
                      {item.available ? 'พร้อมขาย (กดเพื่อปิด)' : 'ของหมดชั่วคราว (กดเพื่อเปิด)'}
                    </button>
                  )}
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
              disabled={menuImgUploading}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container disabled:opacity-50 transition-colors cursor-pointer"
            >
              {menuImgUploading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{menuImgUploading ? 'กำลังอัปโหลด...' : 'บันทึกเมนู'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Slip Image Preview Modal */}
      <Modal
        open={previewSlip !== null}
        onClose={() => setPreviewSlip(null)}
        title={previewSlip?.title ?? 'หลักฐานการชำระเงิน'}
        subtitle={previewSlip?.subtitle}
        maxWidthClass="max-w-md"
        footer={
          previewSlip && (
            <>
              <button
                type="button"
                onClick={() => handleCopyUrl(previewSlip.url)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-outline-variant text-primary text-sm font-semibold hover:bg-surface-low transition-colors cursor-pointer"
              >
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{copiedUrl === previewSlip.url ? 'คัดลอกลิงก์แล้ว' : 'คัดลอกลิงก์'}</span>
              </button>
              <a
                href={previewSlip.url}
                download={previewSlip.fileName}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-on-primary text-sm font-semibold hover:bg-primary-container transition-colors"
              >
                <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>ดาวน์โหลดรูป</span>
              </a>
            </>
          )
        }
      >
        {previewSlip && (
          <div className="flex flex-col gap-3">
            <div className="rounded-xl overflow-hidden border border-outline-variant/80 bg-surface-low">
              <img
                src={previewSlip.url}
                alt={previewSlip.title}
                className="w-full max-h-[55vh] object-contain mx-auto block"
              />
            </div>
            <div className="rounded-lg bg-surface-low px-3 py-2">
              <p className="text-[11px] text-on-surface-variant font-semibold">
                ตำแหน่งไฟล์: <span className="font-mono">uploads/slips/{previewSlip.fileName}</span>
              </p>
              <p className="font-mono text-[11px] text-primary break-all mt-1">
                {`${window.location.origin}${previewSlip.url}`}
              </p>
            </div>
          </div>
        )}
      </Modal>

      <DishPreviewView
        item={previewDish}
        showOrderControls={false}
        onClose={() => setPreviewDishId(null)}
      />
    </div>
  );
}
