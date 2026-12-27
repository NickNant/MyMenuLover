export type MenuCategory = 'ผัด' | 'ทอด' | 'ต้ม' | 'ยำ' | 'เครื่องดื่ม' | 'เบเกอรี่';

export type ZoneName = 'โซนในร้าน' | 'โซนสวน' | 'บาร์';

export type AppScreen = 'order' | 'kitchen' | 'tables' | 'admin';

export interface MenuItem {
  id: number;
  name: string;
  category: MenuCategory;
  desc: string;
  price: number;
  img: string;
  available: boolean;
}

export interface TableOrderItem {
  orderId?: string;
  menuId?: number;
  name: string;
  qty: number;
  price: number;
  status: 'กำลังปรุง' | 'เสิร์ฟแล้ว';
  note?: string;
}

export interface DiningTable {
  id: number;
  name: string;
  zone: ZoneName;
  seats: number;
  status: 'active' | 'free';
  code: string;
  orders: TableOrderItem[];
  billRequested?: boolean;
  billRequestedAt?: string;
}

export interface BillRequest {
  id: string;
  tableId: number;
  tableName: string;
  totalAmount: number;
  itemCount: number;
  status: 'requested' | 'settled';
  note: string;
  createdAt: string;
}

export interface KitchenTicketItem {
  id: string;
  name: string;
  note: string;
  qty: number;
  done: boolean;
  price?: number;
  category?: MenuCategory;
}

export interface KitchenOrder {
  id: string;
  table: string;
  tableId: number;
  createdAt: string;
  timeLabel: string;
  status: 'cooking' | 'served';
  items: KitchenTicketItem[];
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  table: string;
  method: string;
  amount: number;
  status: 'ชำระแล้ว';
  timestamp: string;
  slipUrl?: string;
  slipFileName?: string;
}

export interface SlipRecord {
  fileName: string;
  orderId: string;
  table: string;
  amount: number;
  url: string;
  uploadedAt: string;
  sizeBytes: number;
}

export interface CategorySale {
  category: MenuCategory;
  amount: number;
}

export interface CartEntry {
  qty: number;
  note: string;
}

export interface PromptPayConfig {
  promptPayId: string;
  accountName: string;
  baseUrl: string;
  promptPayQrTemplate?: string;
  dayResetToken?: string;
  businessDate?: string;
}

export type ExpenseCategory =
  | 'วัตถุดิบ'
  | 'ค่าแรง'
  | 'ค่าน้ำ/ค่าไฟ'
  | 'ค่าแก๊ส'
  | 'ค่าส่ง/บรรจุภัณฑ์'
  | 'อื่นๆ';

export interface ExpenseItem {
  id: string;
  dateKey: string;
  monthKey: string;
  category: ExpenseCategory;
  title: string;
  amount: number;
  note: string;
  createdAt: string;
}

export type SupplyOrderStatus = 'ordered' | 'received';

export interface SupplyOrder {
  id: string;
  dateKey: string;
  monthKey: string;
  itemName: string;
  supplier: string;
  qty: number;
  unit: string;
  totalCost: number;
  status: SupplyOrderStatus;
  note: string;
  createdAt: string;
}

export interface DailyReport {
  dateKey: string;
  monthKey: string;
  revenue: number;
  orderCount: number;
  topDishCount: number;
  totalExpenses: number;
  totalSupplies: number;
  netProfit: number;
  categorySales: CategorySale[];
  paymentCount: number;
  note: string;
  closedAtLabel: string;
  createdAt: string;
}


