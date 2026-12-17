// Mock data for the Admin dashboard (ported 1:1 from the original app.js).
// Replace with Supabase queries when the sales/products tables exist.

export const initialProducts = [
  { name: 'Basmati Rice 5kg', sku: 'GR-1001', category: 'Grocery', active: true, price: 640, stock: 86, reorder: 20 },
  { name: 'Toor Dal 1kg', sku: 'GR-1002', category: 'Grocery', active: true, price: 165, stock: 14, reorder: 25 },
  { name: 'Sunflower Oil 1L', sku: 'GR-1003', category: 'Grocery', active: true, price: 148, stock: 52, reorder: 30 },
  { name: 'Masala Chai 500g', sku: 'BV-2001', category: 'Beverages', active: true, price: 260, stock: 0, reorder: 15 },
  { name: 'Cold Coffee 200ml', sku: 'BV-2002', category: 'Beverages', active: true, price: 60, stock: 140, reorder: 60 },
  { name: 'Dish Wash Gel 750ml', sku: 'HH-3001', category: 'Household', active: true, price: 135, stock: 8, reorder: 20 },
  { name: 'Detergent Powder 2kg', sku: 'HH-3002', category: 'Household', active: true, price: 310, stock: 64, reorder: 25 },
  { name: 'Herbal Shampoo 340ml', sku: 'PC-4001', category: 'Personal Care', active: true, price: 285, stock: 33, reorder: 15 },
  { name: 'Notebook A4 (6 pack)', sku: 'ST-5001', category: 'Stationery', active: true, price: 240, stock: 47, reorder: 20 },
  { name: 'Gel Pens (10 pack)', sku: 'ST-5002', category: 'Stationery', active: true, price: 72, stock: 9, reorder: 15 },
];

export const stockStatus = (p) =>
  p.stock === 0 ? 'Out of Stock' : p.stock <= p.reorder ? 'Low Stock' : 'In Stock';

export const initialUsers = [
  { name: 'Rohan Mehta', email: 'owner@aurastore.in', role: 'Admin', status: 'Active', lastLogin: 'Today 09:12' },
  { name: 'Priya Nair', email: 'priya@aurastore.in', role: 'Manager', status: 'Active', lastLogin: 'Today 08:40' },
  { name: 'Arjun Shah', email: 'arjun@aurastore.in', role: 'Manager', status: 'Active', lastLogin: 'Yesterday' },
  { name: 'Sneha Kulkarni', email: 'sneha@aurastore.in', role: 'Staff', status: 'Active', lastLogin: 'Today 10:05' },
  { name: 'Imran Qureshi', email: 'imran@aurastore.in', role: 'Staff', status: 'Inactive', lastLogin: '14 days ago' },
];

export const initialPOs = [
  { id: 'PO-2041', supplier: 'FreshFarm Distributors', date: '24 Sep 2026', amount: 86400, status: 'Pending' },
  { id: 'PO-2040', supplier: 'Sunrise FMCG', date: '22 Sep 2026', amount: 132500, status: 'Approved' },
  { id: 'PO-2039', supplier: 'Kohinoor Beverages', date: '19 Sep 2026', amount: 41200, status: 'Ordered' },
  { id: 'PO-2038', supplier: 'CleanCo Supplies', date: '15 Sep 2026', amount: 58900, status: 'Received' },
  { id: 'PO-2037', supplier: 'Urban Stationers', date: '11 Sep 2026', amount: 22400, status: 'Received' },
  { id: 'PO-2036', supplier: 'FreshFarm Distributors', date: '05 Sep 2026', amount: 97300, status: 'Received' },
  { id: 'PO-2035', supplier: 'Sunrise FMCG', date: '01 Sep 2026', amount: 18800, status: 'Cancelled' },
];

export const initialExpenses = [
  { name: 'Rent – Bandra West', date: '01 Sep 2026', category: 'Fixed', amount: 85000 },
  { name: 'Staff salaries', date: '30 Sep 2026', category: 'Payroll', amount: 148000 },
  { name: 'Electricity', date: '28 Sep 2026', category: 'Utilities', amount: 18400 },
  { name: 'Packaging & bags', date: '20 Sep 2026', category: 'Operations', amount: 9600 },
  { name: 'Marketing', date: '15 Sep 2026', category: 'Marketing', amount: 12000 },
];

export const initialInvoices = [
  { id: 'INV-3312', customer: 'Sunrise Caterers', date: '25 Sep 2026', amount: 24500, status: 'Due' },
  { id: 'INV-3308', customer: 'Bandra Café', date: '18 Sep 2026', amount: 18200, status: 'Overdue' },
  { id: 'INV-3301', customer: 'Kiran Events', date: '10 Sep 2026', amount: 31000, status: 'Paid' },
  { id: 'INV-3295', customer: 'Hotel Sea Breeze', date: '02 Sep 2026', amount: 42800, status: 'Paid' },
];

export const days7 = [62, 62, 68, 55, 80, 48, 88];
export const days14 = [92, 45, 95, 60, 90, 70, 85, 80, 78, 88, 63, 92, 55, 96];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const SALES_TOTAL = 337400;
export const REVENUE = 317156;

export const topSelling = [
  ['Basmati Rice 5kg', 320, '₹2,04,800'],
  ['Detergent Powder 2kg', 275, '₹85,250'],
  ['Herbal Shampoo 340ml', 230, '₹65,550'],
  ['Masala Chai 500g', 185, '₹48,100'],
  ['Notebook A4 (6 pack)', 140, '₹33,600'],
];

export const recentActivity = [
  ['Stock updated: Toor Dal 1kg', 'Sneha Kulkarni', '10:05 today'],
  ['Purchase order created: PO-2041', 'Priya Nair', '09:48 today'],
  ['User account updated: Imran Qureshi', 'Rohan Mehta', 'Yesterday'],
  ['Product updated: Masala Chai 500g', 'Arjun Shah', 'Yesterday'],
];

export const reportProductSales = [
  ['Basmati Rice 5kg', 1286, '₹8,22,857'],
  ['Toor Dal 1kg', 1157, '₹1,90,929'],
  ['Sunflower Oil 1L', 1029, '₹1,52,229'],
  ['Masala Chai 500g', 900, '₹2,34,000'],
];

export const reportCategorySales = [
  ['Grocery', '₹4,62,720'],
  ['Beverages', '₹3,18,120'],
  ['Household', '₹2,60,280'],
  ['Personal Care', '₹2,31,360'],
];

export const NAV_ITEMS = [
  ['dashboard', 'Dashboard'],
  ['users', 'Manage Users'],
  ['products', 'Products & Inventory'],
  ['procurement', 'Procurement'],
  ['finance', 'Finance'],
  ['reports', 'Reports'],
  ['settings', 'Shop Settings'],
];
