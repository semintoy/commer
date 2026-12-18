export type SaleType = 'wholesale' | 'retail' | 'both';

export type OrderStatus =
  | 'pending'
  | 'preparing'
  | 'barcoded'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type PaymentMethod = 'credit_card' | 'bank_transfer';
export type PaymentStatus = 'awaiting_transfer' | 'paid' | 'refunded';

export interface UserProfile {
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  companyName?: string;
  taxNumber?: string;
  address?: string;
  city?: string;
  role: 'customer' | 'admin';
  membershipActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductPublic {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  technicalName: string;
  brandCompatibility: string;
  category: string;
  subCategory: string;
  description: string;
  imageUrl: string;
  stock: number;
  minOrderQty: number;
  stepQty: number;
  saleType: SaleType;
  unit: string;
  specs?: string;
  synonyms?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductPrice {
  productId: string;
  retailPrice: number;
  wholesalePrice: number;
  wholesaleMinQty: number;
  currency: 'TRY';
  taxRate: number;
  updatedAt?: unknown;
}

export interface ProductWithOptionalPrice extends ProductPublic {
  price?: ProductPrice;
}

export interface Carrier {
  id: string;
  name: string;
  code: string;
  baseFee: number;
  freeThreshold: number;
  estimatedDays: string;
  trackingUrlTemplate?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface OrderItem {
  id?: string;
  orderId: string;
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  pricingTier: 'retail' | 'wholesale';
}

export interface OrderNotification {
  id?: string;
  orderId: string;
  recipientEmail: string;
  subject: string;
  message: string;
  statusStage: OrderStatus;
  carrierName?: string;
  trackingNumber?: string;
  sentAt?: unknown;
}

export interface OrderRecord {
  id: string;
  orderCode: string;
  barcode: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  companyName?: string;
  shippingAddress: string;
  city: string;
  carrierId: string;
  carrierName: string;
  trackingNumber?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  cardLast4?: string;
  status: OrderStatus;
  subtotal: number;
  shippingFee: number;
  taxAmount: number;
  totalAmount: number;
  itemsCount: number;
  itemsSummary: string;
  emailNotificationsCount: number;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ShipmentTracking {
  trackingCode: string;
  orderCode: string;
  barcode: string;
  userId: string;
  carrierName: string;
  trackingNumber?: string;
  status: OrderStatus;
  city: string;
  itemsCount: number;
  updatedAt?: unknown;
}

export interface AuthorizedAdmin {
  email: string;
  displayName: string;
  title?: string;
  addedBy: string;
  createdAt?: unknown;
}

export interface ExtractedProductDraft {
  tempId: string;
  selected: boolean;
  sku: string;
  barcode: string;
  name: string;
  technicalName: string;
  brandCompatibility: string;
  category: string;
  subCategory: string;
  description: string;
  imageUrl: string;
  stock: number;
  minOrderQty: number;
  stepQty: number;
  saleType: SaleType;
  unit: string;
  retailPrice: number;
  wholesalePrice: number;
  wholesaleMinQty: number;
  sourceNote?: string;
  mergeMode: 'add_stock' | 'overwrite' | 'new';
  matchedProductId?: string;
}

export type AppView = 'catalog' | 'tracking' | 'orders';

