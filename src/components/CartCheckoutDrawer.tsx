import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  CreditCard,
  Mail,
  Minus,
  Plus,
  Printer,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { BANK_TRANSFER_INFO } from '../data/catalogSeed';
import {
  Carrier,
  CartItem,
  OrderRecord,
  PaymentMethod,
  ProductWithOptionalPrice,
  UserProfile,
} from '../types/ecommerce';
import { formatNumber, formatTRY, getEffectiveUnitPrice } from '../utils/format';
import { CheckoutPayload } from '../hooks/useStoreData';
import { BarcodeSvg } from './BarcodeSvg';

interface CartCheckoutDrawerProps {
  open: boolean;
  cart: CartItem[];
  products: ProductWithOptionalPrice[];
  carriers: Carrier[];
  userProfile: UserProfile | null;
  userEmail: string | null;
  isMember: boolean;
  onClose: () => void;
  onUpdateQty: (productId: string, qty: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onOpenAuth: () => void;
  onPlaceOrder: (payload: CheckoutPayload) => Promise<OrderRecord>;
  onNavigateOrders: () => void;
  onBotHoneypotTriggered: () => void;
}

export const CartCheckoutDrawer: React.FC<CartCheckoutDrawerProps> = ({
  open,
  cart,
  products,
  carriers,
  userProfile,
  userEmail,
  isMember,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOpenAuth,
  onPlaceOrder,
  onNavigateOrders,
  onBotHoneypotTriggered,
}) => {
  const activeCarriers = useMemo(() => carriers.filter((c) => c.active), [carriers]);

  const [step, setStep] = useState<'cart' | 'checkout' | 'confirmed'>('cart');
  const [carrierId, setCarrierId] = useState<string>(activeCarriers[0]?.id || 'carrier-yurtici');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('credit_card');
  const [customerName, setCustomerName] = useState(userProfile?.fullName || '');
  const [customerPhone, setCustomerPhone] = useState(userProfile?.phone || '');
  const [companyName, setCompanyName] = useState(userProfile?.companyName || '');
  const [city, setCity] = useState(userProfile?.city || 'İstanbul');
  const [shippingAddress, setShippingAddress] = useState(userProfile?.address || '');
  const [notes, setNotes] = useState('');

  // Demo card inputs — never persisted or transmitted; only last 4 digits recorded as reference
  const [cardHolder, setCardHolder] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [honeypot, setHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<OrderRecord | null>(null);

  const enrichedCart = useMemo(() => {
    return cart
      .map((item) => {
        const product = products.find((p) => p.id === item.productId);
        if (!product || !product.price) return null;
        const { unitPrice, tier } = getEffectiveUnitPrice(product.price, item.quantity);
        return {
          ...item,
          product,
          unitPrice,
          tier,
          lineTotal: unitPrice * item.quantity,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cart, products]);

  const selectedCarrier =
    activeCarriers.find((c) => c.id === carrierId) || activeCarriers[0] || null;

  const subtotal = enrichedCart.reduce((acc, item) => acc + item.lineTotal, 0);
  const shippingFee = selectedCarrier
    ? subtotal >= selectedCarrier.freeThreshold
      ? 0
      : selectedCarrier.baseFee
    : 0;
  const taxAmount = subtotal * 0.2;
  const grandTotal = subtotal + shippingFee + taxAmount;

  if (!open) return null;

  const handleProceedToCheckout = () => {
    if (!isMember) {
      onOpenAuth();
      return;
    }
    if (!customerName && userProfile?.fullName) setCustomerName(userProfile.fullName);
    if (!customerPhone && userProfile?.phone) setCustomerPhone(userProfile.phone);
    if (!companyName && userProfile?.companyName) setCompanyName(userProfile.companyName);
    if (!shippingAddress && userProfile?.address) setShippingAddress(userProfile.address);
    if (userProfile?.city) setCity(userProfile.city);
    if (activeCarriers.length > 0 && !activeCarriers.some((c) => c.id === carrierId)) {
      setCarrierId(activeCarriers[0].id);
    }
    setError('');
    setStep('checkout');
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (honeypot.trim().length > 0) {
      onBotHoneypotTriggered();
      return;
    }
    setError('');

    if (customerName.trim().length < 2) {
      setError('Alıcı adı en az 2 karakter olmalıdır.');
      return;
    }
    if (!/^[0-9+\-\s()]{10,24}$/.test(customerPhone.trim())) {
      setError('Geçerli bir telefon numarası girin.');
      return;
    }
    if (shippingAddress.trim().length < 8) {
      setError('Teslimat adresini açık şekilde yazın.');
      return;
    }
    if (!selectedCarrier) {
      setError('Lütfen bir kargo firması seçin.');
      return;
    }

    let cardLast4: string | undefined;
    if (paymentMethod === 'credit_card') {
      const digits = cardNumber.replace(/\D/g, '');
      if (cardHolder.trim().length < 3 || digits.length < 16 || cardExpiry.length < 4 || cardCvv.length < 3) {
        setError('Kredi kartı demo alanlarını eksiksiz doldurun (16 hane kart no, SKT ve CVV).');
        return;
      }
      cardLast4 = digits.slice(-4);
    }

    setSubmitting(true);
    try {
      const created = await onPlaceOrder({
        customerName,
        customerPhone,
        companyName,
        shippingAddress,
        city,
        carrierId: selectedCarrier.id,
        paymentMethod,
        cardLast4,
        notes,
        items: enrichedCart.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      });
      setConfirmedOrder(created);
      onClearCart();
      // Clear sensitive card inputs immediately
      setCardNumber('');
      setCardCvv('');
      setCardExpiry('');
      setStep('confirmed');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sipariş oluşturulamadı.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#11161F]/60 backdrop-blur-[2px]">
      <div className="w-full max-w-xl bg-white h-full flex flex-col shadow-2xl border-l border-slate-200">
        {/* Drawer Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-[#11161F] text-white shrink-0">
          <div className="flex items-center gap-2.5">
            {step === 'checkout' && (
              <button
                type="button"
                onClick={() => setStep('cart')}
                className="p-1 text-slate-300 hover:text-white rounded"
                aria-label="Sepete dön"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <ShoppingBag className="w-5 h-5 text-[#EA6A20]" />
            <h2 className="text-base font-semibold font-display">
              {step === 'cart'
                ? `Sipariş Sepeti (${enrichedCart.length} Kalem)`
                : step === 'checkout'
                ? 'Kargo ve Ödeme Bilgileri'
                : 'Sipariş Onaylandı ve Barkodlandı'}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setStep('cart');
              onClose();
            }}
            className="p-1.5 text-slate-300 hover:text-white rounded-lg transition-colors"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Drawer Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {step === 'cart' && (
            <>
              {enrichedCart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-3">
                  <ShoppingBag className="w-12 h-12 text-slate-300" />
                  <p className="text-base font-semibold text-[#11161F]">Sepetinizde henüz ürün yok</p>
                  <p className="text-xs text-slate-500 max-w-xs leading-relaxed">
                    Katalogdan perakende veya toptan minimum adet kurallarına göre ürün ekleyerek sipariş oluşturabilirsiniz.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {enrichedCart.map((item) => (
                    <div key={item.productId} className="py-4 first:pt-0 flex gap-4">
                      <img
                        src={item.product.imageUrl}
                        alt={item.product.name}
                        referrerPolicy="no-referrer"
                        className="w-20 h-16 object-cover rounded-lg bg-[#E9EDF2] border border-slate-200 shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-[#11161F] leading-snug line-clamp-2">
                            {item.product.name}
                          </p>
                          <button
                            type="button"
                            onClick={() => onRemoveItem(item.productId)}
                            className="p-1 text-slate-400 hover:text-rose-600 transition-colors shrink-0"
                            aria-label="Ürünü kaldır"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex items-center gap-2 text-[11px] text-slate-500">
                          <span className="font-mono">{item.product.sku}</span>
                          <span>·</span>
                          <span className={item.tier === 'wholesale' ? 'text-emerald-700 font-medium' : ''}>
                            {item.tier === 'wholesale' ? 'Toptan Kademe Uygulandı' : 'Perakende Fiyat'}
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <div className="flex items-center border border-slate-300 rounded-md">
                            <button
                              type="button"
                              disabled={item.quantity <= item.product.minOrderQty}
                              onClick={() =>
                                onUpdateQty(
                                  item.productId,
                                  Math.max(item.product.minOrderQty, item.quantity - item.product.stepQty)
                                )
                              }
                              className="p-1.5 text-slate-600 hover:text-[#11161F] disabled:opacity-40"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="px-3 font-mono text-xs font-semibold tabular-nums">
                              {formatNumber(item.quantity)}
                            </span>
                            <button
                              type="button"
                              disabled={item.quantity >= item.product.stock}
                              onClick={() =>
                                onUpdateQty(
                                  item.productId,
                                  Math.min(item.product.stock, item.quantity + item.product.stepQty)
                                )
                              }
                              className="p-1.5 text-slate-600 hover:text-[#11161F] disabled:opacity-40"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="text-right">
                            <p className="font-mono text-sm font-semibold text-[#11161F] tabular-nums">
                              {formatTRY(item.lineTotal)}
                            </p>
                            <p className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {formatTRY(item.unitPrice)} / {item.product.unit}
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {step === 'checkout' && (
            <form id="checkout-form" onSubmit={handleSubmitOrder} className="space-y-6">
              {/* Hidden Honeypot */}
              <div className="hidden" aria-hidden="true">
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              {/* Delivery Info */}
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-[#11161F] font-display">1. Teslimat ve Fatura Bilgileri</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Ad Soyad *</label>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Telefon *</label>
                    <input
                      type="tel"
                      required
                      maxLength={24}
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="0532 555 44 33"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Firma / Servis Adı</label>
                    <input
                      type="text"
                      maxLength={120}
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Şehir *</label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Açık Adres *</label>
                  <textarea
                    required
                    rows={2}
                    maxLength={300}
                    value={shippingAddress}
                    onChange={(e) => setShippingAddress(e.target.value)}
                    placeholder="Mahalle, cadde, kapı no, ilçe"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                  />
                </div>
              </section>

              {/* Shipping Carrier Selection */}
              <section className="space-y-3 pt-4 border-t border-slate-200">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#D95D1E]" />
                  <h3 className="text-sm font-semibold text-[#11161F] font-display">2. Kargo Firması Seçimi</h3>
                </div>
                <div className="space-y-2">
                  {activeCarriers.map((c) => {
                    const isFree = subtotal >= c.freeThreshold;
                    const active = selectedCarrier?.id === c.id;
                    return (
                      <label
                        key={c.id}
                        className={`flex items-center justify-between p-3.5 rounded-lg border cursor-pointer transition-colors ${
                          active ? 'border-[#D95D1E] bg-[#D95D1E]/5' : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <input
                            type="radio"
                            name="carrier"
                            checked={active}
                            onChange={() => setCarrierId(c.id)}
                            className="accent-[#D95D1E]"
                          />
                          <div>
                            <p className="text-sm font-semibold text-[#11161F]">{c.name}</p>
                            <p className="text-xs text-slate-500">
                              Tahmini {c.estimatedDays} · {formatTRY(c.freeThreshold)} üzeri ücretsiz
                            </p>
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#11161F]">
                          {isFree ? 'Ücretsiz' : formatTRY(c.baseFee)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>

              {/* Payment Method Selection */}
              <section className="space-y-3 pt-4 border-t border-slate-200">
                <h3 className="text-sm font-semibold text-[#11161F] font-display">3. Ödeme Yöntemi</h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('credit_card')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                      paymentMethod === 'credit_card'
                        ? 'border-[#D95D1E] bg-[#D95D1E]/5 text-[#11161F]'
                        : 'border-slate-200 text-slate-600 hover:text-[#11161F]'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" />
                    Kredi Kartı (Demo)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('bank_transfer')}
                    className={`flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors ${
                      paymentMethod === 'bank_transfer'
                        ? 'border-[#D95D1E] bg-[#D95D1E]/5 text-[#11161F]'
                        : 'border-slate-200 text-slate-600 hover:text-[#11161F]'
                    }`}
                  >
                    <Building2 className="w-4 h-4" />
                    Havale / EFT
                  </button>
                </div>

                {paymentMethod === 'credit_card' ? (
                  <div className="p-4 bg-[#F6F7F9] border border-slate-200 rounded-lg space-y-3">
                    <p className="text-[11px] text-slate-500">
                      Güvenlik notu: Demo ortamında kart bilgileriniz veritabanına kaydedilmez; yalnızca son 4 hane sipariş referansı olarak tutulur.
                    </p>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Kart Üzerindeki İsim</label>
                      <input
                        type="text"
                        value={cardHolder}
                        onChange={(e) => setCardHolder(e.target.value)}
                        placeholder="AHMET YILMAZ"
                        className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Kart Numarası (16 Hane)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={19}
                        value={cardNumber}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, '').slice(0, 16);
                          setCardNumber(raw.replace(/(.{4})/g, '$1 ').trim());
                        }}
                        placeholder="4543 6000 0000 4242"
                        className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">SKT (AA/YY)</label>
                        <input
                          type="text"
                          maxLength={5}
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(e.target.value)}
                          placeholder="08/29"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">CVV</label>
                        <input
                          type="password"
                          maxLength={4}
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                          placeholder="***"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-[#F6F7F9] border border-slate-200 rounded-lg space-y-2 text-xs">
                    <p className="font-semibold text-[#11161F]">{BANK_TRANSFER_INFO.bankName}</p>
                    <p className="text-slate-700">Alıcı: {BANK_TRANSFER_INFO.accountHolder}</p>
                    <p className="font-mono text-sm font-semibold text-[#11161F] bg-white px-3 py-2 rounded border border-slate-200 select-all">
                      {BANK_TRANSFER_INFO.iban}
                    </p>
                    <p className="text-slate-600 leading-relaxed">{BANK_TRANSFER_INFO.note}</p>
                  </div>
                )}
              </section>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sipariş Notu (Opsiyonel)</label>
                <input
                  type="text"
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Örn: Fatura firma adına kesilsin, öğleden önce teslim"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                />
              </div>

              {error && <p className="text-xs font-medium text-rose-700">{error}</p>}
            </form>
          )}

          {step === 'confirmed' && confirmedOrder && (
            <div className="space-y-6">
              <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-emerald-800">
                  <CheckCircle2 className="w-5 h-5" />
                  <h3 className="text-base font-bold font-display">Siparişiniz Başarıyla Oluşturuldu</h3>
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  Sipariş kodunuz <span className="font-mono font-semibold">{confirmedOrder.orderCode}</span> ve kargo barkodunuz oluşturuldu. Kargo durumu değişiklikleri <span className="font-semibold">{userEmail}</span> adresine e-posta bildirimi olarak kaydedilecektir.
                </p>
              </div>

              {/* Printable Barcode Shipping Ticket */}
              <div className="p-5 bg-white border border-slate-300 rounded-xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-200 pb-3">
                  <div>
                    <p className="text-xs text-slate-500">Sevkiyat &amp; Barkod Etiketi</p>
                    <p className="font-mono text-base font-bold text-[#11161F]">{confirmedOrder.orderCode}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors no-print"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Etiketi Yazdır
                  </button>
                </div>

                <div className="flex justify-center py-2">
                  <BarcodeSvg value={confirmedOrder.barcode} height={62} />
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
                  <div>
                    <p className="text-slate-500">Kargo Firması</p>
                    <p className="font-semibold text-[#11161F]">{confirmedOrder.carrierName}</p>
                  </div>
                  <div>
                    <p className="text-slate-500">Ödeme Tipi</p>
                    <p className="font-semibold text-[#11161F]">
                      {confirmedOrder.paymentMethod === 'credit_card'
                        ? `Kredi Kartı (**** ${confirmedOrder.cardLast4 || '0000'})`
                        : 'Havale / EFT (Onay Bekliyor)'}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">Toplam Tutar</p>
                    <p className="font-mono font-bold text-[#11161F] tabular-nums">
                      {formatTRY(confirmedOrder.totalAmount)}
                    </p>
                  </div>
                  <div>
                    <p className="text-slate-500">E-posta Bildirimi</p>
                    <p className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <Mail className="w-3.5 h-3.5" />
                      1. Bildirim Kaydedildi
                    </p>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setStep('cart');
                  onClose();
                  onNavigateOrders();
                }}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#11161F] hover:bg-slate-800 rounded-lg transition-colors"
              >
                Siparişlerim &amp; Kargo Takibine Git
              </button>
            </div>
          )}
        </div>

        {/* Sticky Footer Totals */}
        {step !== 'confirmed' && enrichedCart.length > 0 && (
          <div className="p-6 border-t border-slate-200 bg-[#F6F7F9] space-y-3 shrink-0">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Ara Toplam</span>
                <span className="font-mono tabular-nums">{formatTRY(subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>KDV (%20)</span>
                <span className="font-mono tabular-nums">{formatTRY(taxAmount)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Kargo ({selectedCarrier?.name || 'Standart'})</span>
                <span className="font-mono tabular-nums">
                  {shippingFee === 0 ? 'Ücretsiz' : formatTRY(shippingFee)}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-300 text-sm font-bold text-[#11161F]">
                <span>Genel Toplam</span>
                <span className="font-mono tabular-nums">{formatTRY(grandTotal)}</span>
              </div>
            </div>

            {step === 'cart' ? (
              <button
                type="button"
                onClick={handleProceedToCheckout}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] rounded-lg transition-colors"
              >
                Kargo ve Ödeme Adımına Geç
              </button>
            ) : (
              <button
                type="submit"
                form="checkout-form"
                disabled={submitting}
                className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:opacity-60 rounded-lg transition-colors"
              >
                {submitting ? 'Sipariş ve Barkod Oluşturuluyor...' : 'Siparişi Onayla ve Barkod Üret'}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
