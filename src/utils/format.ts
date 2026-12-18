import { OrderStatus, ProductPrice } from '../types/ecommerce';

export function formatTRY(amount: number): string {
  return new Intl.NumberFormat('tr-TR', {
    style: 'currency',
    currency: 'TRY',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('tr-TR').format(value);
}

export function formatTimestamp(value: unknown): string {
  if (!value) return 'Az önce';
  try {
    if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
      return (value as { toDate: () => Date }).toDate().toLocaleString('tr-TR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    if (value instanceof Date) {
      return value.toLocaleString('tr-TR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
    if (typeof value === 'string' || typeof value === 'number') {
      return new Date(value).toLocaleString('tr-TR', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    }
  } catch {
    return '—';
  }
  return '—';
}

export function getEffectiveUnitPrice(price: ProductPrice, quantity: number): {
  unitPrice: number;
  tier: 'retail' | 'wholesale';
} {
  if (quantity >= price.wholesaleMinQty) {
    return { unitPrice: price.wholesalePrice, tier: 'wholesale' };
  }
  return { unitPrice: price.retailPrice, tier: 'retail' };
}

export function generateOrderCodes(): { orderId: string; orderCode: string; barcode: string } {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100000 + Math.random() * 899999);
  const orderCode = `NVG-${yy}${mm}${dd}-${String(rand).slice(0, 4)}`;
  const barcode = `NVGB${yy}${mm}${dd}${rand}`;
  const orderId = `ord-${yy}${mm}${dd}-${rand}`;
  return { orderId, orderCode, barcode };
}

export const ORDER_STATUS_META: Record<
  OrderStatus,
  { label: string; description: string; stepIndex: number; textClass: string }
> = {
  pending: {
    label: 'Sipariş Alındı',
    description: 'Siparişiniz kayda alındı, stok ve ödeme kontrolü yapılıyor.',
    stepIndex: 0,
    textClass: 'text-amber-700',
  },
  preparing: {
    label: 'Depoda Hazırlanıyor',
    description: 'Ürünler konteyner raflarından toplanıp paketleniyor.',
    stepIndex: 1,
    textClass: 'text-blue-700',
  },
  barcoded: {
    label: 'Barkodlandı',
    description: 'Kargo barkodu basıldı, sevkiyat çıkışına hazır.',
    stepIndex: 2,
    textClass: 'text-indigo-700',
  },
  shipped: {
    label: 'Kargoya Verildi',
    description: 'Gönderiniz seçilen kargo firmasına teslim edildi.',
    stepIndex: 3,
    textClass: 'text-cyan-700',
  },
  out_for_delivery: {
    label: 'Dağıtımda',
    description: 'Kargonuz teslimat şubesinden dağıtıma çıktı.',
    stepIndex: 4,
    textClass: 'text-orange-700',
  },
  delivered: {
    label: 'Teslim Edildi',
    description: 'Siparişiniz alıcıya teslim edildi.',
    stepIndex: 5,
    textClass: 'text-emerald-700',
  },
  cancelled: {
    label: 'İptal Edildi',
    description: 'Sipariş iptal edildi.',
    stepIndex: -1,
    textClass: 'text-rose-700',
  },
};

export const ORDER_PIPELINE: OrderStatus[] = [
  'pending',
  'preparing',
  'barcoded',
  'shipped',
  'out_for_delivery',
  'delivered',
];
