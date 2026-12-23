export type MenuCategory = 'ผัด' | 'ทอด' | 'ต้ม' | 'ยำ' | 'เครื่องดื่ม';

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
}

export interface CategorySale {
  category: MenuCategory;
  amount: number;
}

export interface CartEntry {
  qty: number;
  note: string;
}
