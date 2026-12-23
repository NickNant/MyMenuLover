import {
  CategorySale,
  DiningTable,
  KitchenOrder,
  MenuCategory,
  MenuItem,
  PaymentRecord,
  ZoneName,
} from '../types';

export const MENU_CATEGORIES: MenuCategory[] = ['ผัด', 'ทอด', 'ต้ม', 'ยำ', 'เครื่องดื่ม'];

export const ZONE_NAMES: ZoneName[] = ['โซนในร้าน', 'โซนสวน', 'บาร์'];

export const CAFE_IMAGES = {
  standee: '/src/assets/images/table_qr_standee.jpg',
  diningZone: '/src/assets/images/cafe_dining_zone.jpg',
};

export const INITIAL_MENU: MenuItem[] = [
  {
    id: 1,
    name: 'ผัดไทยกุ้งสด',
    category: 'ผัด',
    desc: 'เส้นจันท์เหนียวนุ่ม กุ้งแม่น้ำสด ซอสมะขามสูตรร้าน',
    price: 120,
    img: '/src/assets/images/dish_pad_thai.jpg',
    available: true,
  },
  {
    id: 2,
    name: 'ผัดกะเพราหมูสับไข่ดาว',
    category: 'ผัด',
    desc: 'กะเพราแท้คั่วพริกแห้งหอมกรุ่น เสิร์ฟพร้อมข้าวหอมมะลิ',
    price: 85,
    img: '/src/assets/images/dish_kaprao.jpg',
    available: true,
  },
  {
    id: 3,
    name: 'ข้าวผัดปู',
    category: 'ผัด',
    desc: 'เนื้อปูก้อนสดผัดข้าวหอมมะลิเรียงเม็ด หอมกลิ่นกระทะ',
    price: 145,
    img: '/src/assets/images/dish_khao_pad_pu.jpg',
    available: true,
  },
  {
    id: 4,
    name: 'ปีกไก่ทอดน้ำปลา',
    category: 'ทอด',
    desc: 'หมักน้ำปลาแท้ทอดกรอบนอกนุ่มใน เสิร์ฟพร้อมน้ำจิ้มแจ่ว',
    price: 110,
    img: '/src/assets/images/dish_fried_chicken.jpg',
    available: true,
  },
  {
    id: 5,
    name: 'หมูสามชั้นทอดน้ำปลา',
    category: 'ทอด',
    desc: 'สามชั้นคัดพิเศษทอดกรอบกำลังดี จิ้มแจ่วรสเด็ด',
    price: 130,
    img: '/src/assets/images/dish_moo_tod.jpg',
    available: true,
  },
  {
    id: 6,
    name: 'ต้มยำกุ้งน้ำข้น',
    category: 'ต้ม',
    desc: 'เครื่องต้มยำสดจัดจ้าน กุ้งแม่น้ำตัวโต รสกลมกล่อม',
    price: 165,
    img: '/src/assets/images/dish_tom_yum.jpg',
    available: true,
  },
  {
    id: 7,
    name: 'ต้มข่าไก่',
    category: 'ต้ม',
    desc: 'กะทิสดหอมข่าอ่อนและตะไคร้ อกไก่นุ่มละมุนลิ้น',
    price: 135,
    img: '/src/assets/images/dish_tom_kha_gai.jpg',
    available: true,
  },
  {
    id: 8,
    name: 'ยำวุ้นเส้นทะเล',
    category: 'ยำ',
    desc: 'วุ้นเส้นเหนียวนุ่ม กุ้ง ปลาหมึก น้ำยำมะนาวสดรสแซ่บ',
    price: 135,
    img: '/src/assets/images/dish_yum_woon_sen.jpg',
    available: true,
  },
  {
    id: 9,
    name: 'ลาบหมูคั่ว',
    category: 'ยำ',
    desc: 'ข้าวคั่วหอมใหม่ พริกป่นคั่วเอง คลุกเคล้าใบสะระแหน่',
    price: 115,
    img: '/src/assets/images/dish_larb_moo.jpg',
    available: true,
  },
  {
    id: 10,
    name: 'ส้มตำไทยไข่เค็ม',
    category: 'ยำ',
    desc: 'มะละกอสดกรอบ ไข่เค็มมันกำลังดี ถั่วลิสงคั่วใหม่',
    price: 95,
    img: '/src/assets/images/dish_som_tum.jpg',
    available: true,
  },
  {
    id: 11,
    name: 'ชาไทยเย็น',
    category: 'เครื่องดื่ม',
    desc: 'ชาไทยชงสดเข้มข้น หอมมัน หวานกำลังดี',
    price: 55,
    img: '/src/assets/images/drink_thai_tea.jpg',
    available: true,
  },
  {
    id: 12,
    name: 'มัทฉะลาเต้เย็น',
    category: 'เครื่องดื่ม',
    desc: 'ผงมัทฉะแท้นำเข้า ตีสดผสมนมสดเนื้อเนียนนุ่ม',
    price: 75,
    img: '/src/assets/images/drink_matcha_latte.jpg',
    available: true,
  },
  {
    id: 13,
    name: 'น้ำแข็งเปล่า',
    category: 'เครื่องดื่ม',
    desc: 'น้ำแข็งหลอดสะอาด เสิร์ฟเต็มแก้วเย็นชื่นใจ',
    price: 3,
    img: '/src/assets/images/drink_ice.jpg',
    available: true,
  },
  {
    id: 14,
    name: 'เป๊ปซี่',
    category: 'เครื่องดื่ม',
    desc: 'น้ำอัดลมเป๊ปซี่เย็นซ่าสดชื่น',
    price: 25,
    img: '/src/assets/images/drink_pepsi.jpg',
    available: true,
  },
  {
    id: 15,
    name: 'แฟนต้าน้ำแดง',
    category: 'เครื่องดื่ม',
    desc: 'แฟนต้าน้ำแดงกลิ่นสตรอว์เบอร์รี หวานหอมซ่า',
    price: 25,
    img: '/src/assets/images/drink_fanta_red.jpg',
    available: true,
  },
  {
    id: 16,
    name: 'น้ำเขียว',
    category: 'เครื่องดื่ม',
    desc: 'แฟนต้าน้ำเขียวกลิ่นครีมโซดา หวานเย็นชื่นใจ',
    price: 25,
    img: '/src/assets/images/drink_fanta_green.jpg',
    available: true,
  },
  {
    id: 17,
    name: 'สไปรท์',
    category: 'เครื่องดื่ม',
    desc: 'น้ำอัดลมสไปรท์กลิ่นเลมอนไลม์ ใสซ่าสดชื่น',
    price: 25,
    img: '/src/assets/images/drink_sprite.jpg',
    available: true,
  },
];

export const DEFAULT_CATEGORY_IMAGES: Record<MenuCategory, string> = {
  ผัด: INITIAL_MENU[2].img,
  ทอด: INITIAL_MENU[4].img,
  ต้ม: INITIAL_MENU[6].img,
  ยำ: INITIAL_MENU[8].img,
  เครื่องดื่ม: INITIAL_MENU[11].img,
};

export const INITIAL_TABLES: DiningTable[] = [
  {
    id: 1,
    name: 'โต๊ะ 01',
    zone: 'โซนในร้าน',
    seats: 4,
    status: 'active',
    code: 'TBL-01',
    orders: [
      { menuId: 3, name: 'ข้าวผัดปู', qty: 2, price: 145, status: 'เสิร์ฟแล้ว' },
      { menuId: 7, name: 'ต้มข่าไก่', qty: 1, price: 135, status: 'เสิร์ฟแล้ว' },
      { menuId: 14, name: 'เป๊ปซี่', qty: 2, price: 25, status: 'เสิร์ฟแล้ว' },
      { menuId: 13, name: 'น้ำแข็งเปล่า', qty: 2, price: 3, status: 'เสิร์ฟแล้ว' },
    ],
  },
  {
    id: 2,
    name: 'โต๊ะ 02',
    zone: 'โซนในร้าน',
    seats: 4,
    status: 'active',
    code: 'TBL-02',
    orders: [
      { menuId: 8, name: 'ยำวุ้นเส้นทะเล', qty: 1, price: 135, status: 'กำลังปรุง' },
      { menuId: 4, name: 'ปีกไก่ทอดน้ำปลา', qty: 1, price: 110, status: 'กำลังปรุง' },
      { menuId: 17, name: 'สไปรท์', qty: 1, price: 25, status: 'เสิร์ฟแล้ว' },
    ],
  },
  { id: 3, name: 'โต๊ะ 03', zone: 'โซนในร้าน', seats: 2, status: 'free', code: 'TBL-03', orders: [] },
  {
    id: 4,
    name: 'โต๊ะ 04',
    zone: 'โซนในร้าน',
    seats: 4,
    status: 'active',
    code: 'TBL-04',
    orders: [
      { menuId: 1, name: 'ผัดไทยกุ้งสด', qty: 1, price: 120, status: 'เสิร์ฟแล้ว' },
      { menuId: 6, name: 'ต้มยำกุ้งน้ำข้น', qty: 1, price: 165, status: 'กำลังปรุง' },
      { menuId: 15, name: 'แฟนต้าน้ำแดง', qty: 1, price: 25, status: 'เสิร์ฟแล้ว' },
      { menuId: 13, name: 'น้ำแข็งเปล่า', qty: 2, price: 3, status: 'เสิร์ฟแล้ว' },
    ],
  },
  { id: 5, name: 'โต๊ะ 05', zone: 'โซนสวน', seats: 6, status: 'free', code: 'TBL-05', orders: [] },
  {
    id: 6,
    name: 'โต๊ะ 06',
    zone: 'โซนสวน',
    seats: 4,
    status: 'active',
    code: 'TBL-06',
    orders: [
      { menuId: 10, name: 'ส้มตำไทยไข่เค็ม', qty: 1, price: 95, status: 'เสิร์ฟแล้ว' },
      { menuId: 5, name: 'หมูสามชั้นทอดน้ำปลา', qty: 1, price: 130, status: 'เสิร์ฟแล้ว' },
      { menuId: 16, name: 'น้ำเขียว', qty: 2, price: 25, status: 'เสิร์ฟแล้ว' },
    ],
  },
  {
    id: 7,
    name: 'โต๊ะ 07',
    zone: 'บาร์',
    seats: 2,
    status: 'active',
    code: 'TBL-07',
    orders: [
      { menuId: 2, name: 'ผัดกะเพราหมูสับไข่ดาว', qty: 2, price: 85, status: 'เสิร์ฟแล้ว' },
      { menuId: 11, name: 'ชาไทยเย็น', qty: 2, price: 55, status: 'เสิร์ฟแล้ว' },
    ],
  },
  { id: 8, name: 'โต๊ะ 08', zone: 'บาร์', seats: 2, status: 'free', code: 'TBL-08', orders: [] },
];

export const INITIAL_KITCHEN_ORDERS: KitchenOrder[] = [
  {
    id: 'ORD-1045',
    table: 'โต๊ะ 04',
    tableId: 4,
    createdAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
    timeLabel: '2 นาทีที่แล้ว',
    status: 'cooking',
    items: [
      { id: 'i1', name: 'ผัดไทยกุ้งสด', note: 'ไม่ใส่ถั่วงอก', qty: 1, done: true, price: 120, category: 'ผัด' },
      { id: 'i2', name: 'ต้มยำกุ้งน้ำข้น', note: 'เผ็ดกลาง', qty: 1, done: false, price: 165, category: 'ต้ม' },
    ],
  },
  {
    id: 'ORD-1044',
    table: 'โต๊ะ 07',
    tableId: 7,
    createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    timeLabel: '5 นาทีที่แล้ว',
    status: 'cooking',
    items: [
      { id: 'i3', name: 'ผัดกะเพราหมูสับไข่ดาว', note: 'ไข่ดาวไม่สุก', qty: 2, done: true, price: 85, category: 'ผัด' },
      { id: 'i4', name: 'ปีกไก่ทอดน้ำปลา', note: '', qty: 1, done: true, price: 110, category: 'ทอด' },
      { id: 'i5', name: 'ชาไทยเย็น', note: 'หวานน้อย', qty: 2, done: false, price: 55, category: 'เครื่องดื่ม' },
    ],
  },
  {
    id: 'ORD-1043',
    table: 'โต๊ะ 02',
    tableId: 2,
    createdAt: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    timeLabel: '8 นาทีที่แล้ว',
    status: 'cooking',
    items: [
      { id: 'i6', name: 'ยำวุ้นเส้นทะเล', note: 'เปรี้ยวแซ่บ', qty: 1, done: false, price: 135, category: 'ยำ' },
      { id: 'i7', name: 'ปีกไก่ทอดน้ำปลา', note: '', qty: 1, done: false, price: 110, category: 'ทอด' },
    ],
  },
  {
    id: 'ORD-1041',
    table: 'โต๊ะ 11',
    tableId: 11,
    createdAt: new Date(Date.now() - 14 * 60 * 1000).toISOString(),
    timeLabel: '14 นาทีที่แล้ว',
    status: 'served',
    items: [
      { id: 'i8', name: 'ผัดไทยกุ้งสด', note: '', qty: 2, done: true, price: 120, category: 'ผัด' },
      { id: 'i9', name: 'ชาไทยเย็น', note: '', qty: 2, done: true, price: 55, category: 'เครื่องดื่ม' },
    ],
  },
];

export const INITIAL_PAYMENTS: PaymentRecord[] = [
  {
    id: 'pay-1',
    orderId: 'ORD-1044',
    table: 'โต๊ะ 07',
    method: 'PromptPay QR',
    amount: 390,
    status: 'ชำระแล้ว',
    timestamp: 'วันนี้',
  },
  {
    id: 'pay-2',
    orderId: 'ORD-1042',
    table: 'โต๊ะ 01',
    method: 'PromptPay QR',
    amount: 645,
    status: 'ชำระแล้ว',
    timestamp: 'วันนี้',
  },
  {
    id: 'pay-3',
    orderId: 'ORD-1041',
    table: 'โต๊ะ 11',
    method: 'PromptPay QR',
    amount: 350,
    status: 'ชำระแล้ว',
    timestamp: 'วันนี้',
  },
];

export const INITIAL_CATEGORY_SALES: CategorySale[] = [
  { category: 'ผัด', amount: 6420 },
  { category: 'ต้ม', amount: 4290 },
  { category: 'ทอด', amount: 3300 },
  { category: 'ยำ', amount: 2700 },
  { category: 'เครื่องดื่ม', amount: 1740 },
];

export const BASE_SERVED_TOTAL = 13;
export const BASE_DAILY_REVENUE = 18450;
export const BASE_ORDER_COUNT = 48;
export const BASE_TOP_DISH_COUNT = 34;
