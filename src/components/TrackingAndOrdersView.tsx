import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Lock,
  Mail,
  Package,
  Printer,
  ScanBarcode,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import {
  Carrier,
  OrderItem,
  OrderNotification,
  OrderRecord,
  ShipmentTracking,
} from '../types/ecommerce';
import {
  ORDER_PIPELINE,
  ORDER_STATUS_META,
  formatNumber,
  formatTRY,
  formatTimestamp,
} from '../utils/format';
import { BarcodeSvg } from './BarcodeSvg';

interface TrackingAndOrdersViewProps {
  mode: 'tracking' | 'orders';
  isSignedIn: boolean;
  orders: OrderRecord[];
  carriers: Carrier[];
  loadingOrders: boolean;
  onOpenAuth: () => void;
  onLookupTracking: (code: string) => Promise<ShipmentTracking | null>;
  onFetchOrderDetails: (
    orderId: string
  ) => Promise<{ items: OrderItem[]; notifications: OrderNotification[] }>;
  onCancelOrder: (order: OrderRecord) => Promise<void>;
  onGuardedAction: (label: string, fn: () => void) => void;
}

export const TrackingAndOrdersView: React.FC<TrackingAndOrdersViewProps> = ({
  mode,
  isSignedIn,
  orders,
  carriers,
  loadingOrders,
  onOpenAuth,
  onLookupTracking,
  onFetchOrderDetails,
  onCancelOrder,
  onGuardedAction,
}) => {
  const [queryCode, setQueryCode] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<ShipmentTracking | null>(null);
  const [notFoundMsg, setNotFoundMsg] = useState('');

  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [orderDetailsMap, setOrderDetailsMap] = useState<
    Record<string, { items: OrderItem[]; notifications: OrderNotification[]; loading: boolean }>
  >({});
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const handleTrackingSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = queryCode.trim().toUpperCase();
    if (!clean) return;

    onGuardedAction('Barkod & Kargo Sorgulama', async () => {
      setSearching(true);
      setNotFoundMsg('');
      setSearchResult(null);
      try {
        const res = await onLookupTracking(clean);
        if (!res) {
          setNotFoundMsg(
            `"${clean}" koduna ait bir sevkiyat kaydı bulunamadı. Sipariş kodunuzu (NVG-...) veya kargo barkodunuzu (NVGB...) kontrol edin.`
          );
        } else {
          setSearchResult(res);
        }
      } catch {
        setNotFoundMsg('Sorgulama sırasında hata oluştu. Lütfen kodu kontrol edin.');
      } finally {
        setSearching(false);
      }
    });
  };

  const toggleOrderExpand = async (orderId: string) => {
    if (expandedOrderId === orderId) {
      setExpandedOrderId(null);
      return;
    }
    setExpandedOrderId(orderId);
    if (!orderDetailsMap[orderId]) {
      setOrderDetailsMap((prev) => ({
        ...prev,
        [orderId]: { items: [], notifications: [], loading: true },
      }));
      try {
        const details = await onFetchOrderDetails(orderId);
        setOrderDetailsMap((prev) => ({
          ...prev,
          [orderId]: { ...details, loading: false },
        }));
      } catch {
        setOrderDetailsMap((prev) => ({
          ...prev,
          [orderId]: { items: [], notifications: [], loading: false },
        }));
      }
    }
  };

  const handleCancel = async (order: OrderRecord) => {
    setCancellingId(order.id);
    try {
      await onCancelOrder(order);
    } finally {
      setCancellingId(null);
    }
  };

  const getCarrierTrackingUrl = (carrierName: string, trackingNumber?: string): string | null => {
    if (!trackingNumber) return null;
    const match = carriers.find((c) => c.name === carrierName);
    if (!match?.trackingUrlTemplate) return null;
    return match.trackingUrlTemplate.replace('{code}', encodeURIComponent(trackingNumber));
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      {/* Barcode & Cargo Tracking Lookup Box */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-[#D95D1E]">
            <ScanBarcode className="w-5 h-5" />
            <span className="text-xs font-semibold">Barkod &amp; Kargo Takip Sistemi</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#11161F] font-display">
            {mode === 'tracking' ? 'Barkod ve Sipariş Kargo Takibi' : 'Siparişlerim ve Kargo Bildirimleri'}
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Sipariş kodunuzu (<span className="font-mono text-xs">NVG-...</span>) veya sevkiyat barkodunuzu (<span className="font-mono text-xs">NVGB...</span>) girerek güncel kargo aşamasını anında sorgulayabilirsiniz.
          </p>
        </div>

        <form onSubmit={handleTrackingSearch} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
            <input
              type="text"
              value={queryCode}
              onChange={(e) => setQueryCode(e.target.value.toUpperCase())}
              placeholder="Sipariş kodu veya barkod girin (Örn: NVGB261218...)"
              className="w-full pl-10 pr-4 py-3 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
            />
          </div>
          <button
            type="submit"
            disabled={searching || !queryCode.trim()}
            className="px-6 py-3 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {searching ? 'Sorgulanıyor...' : 'Kargoyu Sorgula'}
          </button>
        </form>

        {/* Quick pick from customer's own recent orders */}
        {isSignedIn && orders.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Son barkodlarınız:</span>
            {orders.slice(0, 3).map((ord) => (
              <button
                key={ord.id}
                type="button"
                onClick={() => setQueryCode(ord.barcode)}
                className="font-mono text-[#11161F] hover:text-[#D95D1E] underline underline-offset-2"
              >
                {ord.barcode}
              </button>
            ))}
          </div>
        )}

        {notFoundMsg && (
          <div className="p-4 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
            {notFoundMsg}
          </div>
        )}

        {searchResult && (
          <div className="p-6 bg-[#F6F7F9] border border-slate-200 rounded-xl space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
              <div className="space-y-1">
                <p className="text-xs text-slate-500">
                  Sipariş Kodu: <span className="font-mono font-semibold text-[#11161F]">{searchResult.orderCode}</span> ·
                  Hedef Şehir: <span className="font-medium text-[#11161F]">{searchResult.city}</span>
                </p>
                <p className={`text-lg font-bold font-display ${ORDER_STATUS_META[searchResult.status].textClass}`}>
                  {ORDER_STATUS_META[searchResult.status].label}
                </p>
                <p className="text-xs text-slate-600">{ORDER_STATUS_META[searchResult.status].description}</p>
              </div>
              <BarcodeSvg value={searchResult.barcode} height={48} />
            </div>

            {/* 6-Stage Shipment Pipeline */}
            {searchResult.status !== 'cancelled' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {ORDER_PIPELINE.map((stage, idx) => {
                  const currentIdx = ORDER_STATUS_META[searchResult.status].stepIndex;
                  const reached = idx <= currentIdx;
                  const isCurrent = idx === currentIdx;
                  return (
                    <div
                      key={stage}
                      className={`p-3 rounded-lg border text-xs ${
                        isCurrent
                          ? 'bg-white border-[#D95D1E] text-[#11161F] font-semibold'
                          : reached
                          ? 'bg-white border-emerald-300 text-emerald-800'
                          : 'bg-slate-100/70 border-slate-200 text-slate-400'
                      }`}
                    >
                      <span className="font-mono text-[10px] block mb-0.5">0{idx + 1}</span>
                      <span>{ORDER_STATUS_META[stage].label}</span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-2">
              <div>
                <span className="text-slate-500 block">Kargo Firması</span>
                <span className="font-semibold text-[#11161F]">{searchResult.carrierName}</span>
              </div>
              <div>
                <span className="text-slate-500 block">Kargo Takip Numarası</span>
                <span className="font-mono font-semibold text-[#11161F]">
                  {searchResult.trackingNumber || 'Kargo çıkışı bekleniyor'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Son Güncelleme</span>
                <span className="font-mono text-[#11161F]">{formatTimestamp(searchResult.updatedAt)}</span>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Customer Orders History & Email Notifications */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-[#11161F] font-display">Kayıtlı Siparişlerim</h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Her siparişin barkodu, ödeme durumu ve e-posta ile iletilen kargo bildirim kayıtları aşağıda saklanır.
            </p>
          </div>
        </div>

        {!isSignedIn ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-4">
            <Lock className="w-8 h-8 text-[#D95D1E] mx-auto" />
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-[#11161F]">Sipariş geçmişinizi görmek için giriş yapın</h3>
              <p className="text-xs text-slate-600 max-w-md mx-auto">
                Üye girişi yaptığınızda verdiğiniz tüm toptan ve perakende siparişleri, barkod etiketlerini ve kargo e-posta bildirimlerini takip edebilirsiniz.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] rounded-lg transition-colors"
            >
              Üye Girişi Yap
            </button>
          </div>
        ) : loadingOrders ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
            Siparişler yükleniyor...
          </div>
        ) : orders.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <Package className="w-9 h-9 text-slate-300 mx-auto" />
            <p className="text-sm font-semibold text-[#11161F]">Henüz oluşturulmuş bir siparişiniz bulunmuyor</p>
            <p className="text-xs text-slate-500">Katalogdan ürün ekleyip sipariş verdiğinizde burada anlık olarak görünür.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const expanded = expandedOrderId === order.id;
              const details = orderDetailsMap[order.id];
              const statusMeta = ORDER_STATUS_META[order.status];
              const externalUrl = getCarrierTrackingUrl(order.carrierName, order.trackingNumber);

              return (
                <article key={order.id} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                        <span className="font-mono font-bold text-[#11161F]">{order.orderCode}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-slate-600">Barkod: {order.barcode}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500">{formatTimestamp(order.createdAt)}</span>
                      </div>
                      <p className="text-sm font-medium text-slate-800 truncate">{order.itemsSummary}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className={`font-semibold ${statusMeta.textClass}`}>{statusMeta.label}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <Truck className="w-3.5 h-3.5 text-slate-400" />
                          {order.carrierName}
                          {order.trackingNumber ? ` (${order.trackingNumber})` : ''}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Mail className="w-3.5 h-3.5 text-slate-400" />
                          {order.emailNotificationsCount || 1} E-posta Bildirimi
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between lg:justify-end gap-4 shrink-0">
                      <div className="text-left lg:text-right">
                        <p className="font-mono text-base font-bold text-[#11161F] tabular-nums">
                          {formatTRY(order.totalAmount)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {order.paymentMethod === 'credit_card' ? 'Kredi Kartı' : 'Havale / EFT'} ·{' '}
                          {order.paymentStatus === 'paid'
                            ? 'Ödendi'
                            : order.paymentStatus === 'refunded'
                            ? 'İade'
                            : 'Ödeme Bekliyor'}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => void toggleOrderExpand(order.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#11161F] bg-[#F6F7F9] hover:bg-slate-200 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {expanded ? 'Gizle' : 'Detay & Barkod'}
                        {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="px-5 pb-6 pt-4 border-t border-slate-200 bg-[#F6F7F9] space-y-6">
                      {/* Barcode & Carrier Actions */}
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-4 rounded-lg border border-slate-200">
                        <div className="space-y-1 text-xs">
                          <p className="font-semibold text-[#11161F]">Teslimat Adresi</p>
                          <p className="text-slate-600">
                            {order.customerName} {order.companyName ? `(${order.companyName})` : ''} · {order.customerPhone}
                          </p>
                          <p className="text-slate-600">
                            {order.shippingAddress}, {order.city}
                          </p>
                          <div className="flex flex-wrap items-center gap-3 pt-2 no-print">
                            <button
                              type="button"
                              onClick={() => window.print()}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              Barkod Etiketi Yazdır
                            </button>
                            {externalUrl && (
                              <a
                                href={externalUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#D95D1E] hover:underline"
                              >
                                Kargo Firmasında Sorgula
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            {order.status === 'pending' && (
                              <button
                                type="button"
                                disabled={cancellingId === order.id}
                                onClick={() => void handleCancel(order)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:underline disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                {cancellingId === order.id ? 'İptal ediliyor...' : 'Siparişi İptal Et'}
                              </button>
                            )}
                          </div>
                        </div>
                        <BarcodeSvg value={order.barcode} height={50} />
                      </div>

                      {details?.loading ? (
                        <p className="text-xs text-slate-500">Kalemler ve e-posta bildirimleri yükleniyor...</p>
                      ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                          {/* Line Items */}
                          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                            <h4 className="text-xs font-semibold text-[#11161F]">Sipariş Kalemleri</h4>
                            <div className="divide-y divide-slate-100 text-xs">
                              {(details?.items || []).map((item) => (
                                <div key={item.id || item.sku} className="py-2 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-medium text-[#11161F] truncate">{item.productName}</p>
                                    <p className="text-[11px] text-slate-500 font-mono">
                                      {item.sku} · {formatNumber(item.quantity)} adet × {formatTRY(item.unitPrice)} (
                                      {item.pricingTier === 'wholesale' ? 'Toptan' : 'Perakende'})
                                    </p>
                                  </div>
                                  <span className="font-mono font-semibold text-[#11161F] tabular-nums shrink-0">
                                    {formatTRY(item.lineTotal)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* Email Notification Log */}
                          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
                            <div className="flex items-center justify-between">
                              <h4 className="text-xs font-semibold text-[#11161F]">
                                E-posta Kargo Bildirim Geçmişi
                              </h4>
                              <span className="font-mono text-[11px] text-slate-500">{order.customerEmail}</span>
                            </div>
                            <div className="divide-y divide-slate-100 text-xs">
                              {(details?.notifications || []).map((notif) => (
                                <div key={notif.id} className="py-2.5 space-y-1">
                                  <div className="flex items-center justify-between gap-2">
                                    <p className="font-semibold text-[#11161F]">{notif.subject}</p>
                                    <span className="text-[11px] text-slate-400 font-mono shrink-0">
                                      {formatTimestamp(notif.sentAt)}
                                    </span>
                                  </div>
                                  <p className="text-slate-600 leading-relaxed">{notif.message}</p>
                                </div>
                              ))}
                              {(details?.notifications || []).length === 0 && (
                                <p className="text-slate-500 py-2">Henüz e-posta bildirimi kaydı yok.</p>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
