import React, { useState } from 'react';
import { Check, Lock, Minus, Package, Plus, ShoppingCart, X } from 'lucide-react';
import { ProductWithOptionalPrice } from '../types/ecommerce';
import { formatNumber, formatTRY, getEffectiveUnitPrice } from '../utils/format';
import { BarcodeSvg } from './BarcodeSvg';

interface ProductDetailModalProps {
  product: ProductWithOptionalPrice;
  isMember: boolean;
  onClose: () => void;
  onOpenAuth: () => void;
  onAddToCart: (product: ProductWithOptionalPrice, qty: number) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  isMember,
  onClose,
  onOpenAuth,
  onAddToCart,
}) => {
  const [qty, setQty] = useState(product.minOrderQty);
  const [imgError, setImgError] = useState(false);

  const safeQty = Math.min(Math.max(qty, product.minOrderQty), Math.max(product.minOrderQty, product.stock));
  const outOfStock = product.stock < product.minOrderQty;
  const effective = product.price ? getEffectiveUnitPrice(product.price, safeQty) : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#11161F]/65 backdrop-blur-[2px] p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
    >
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-auto">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-2 text-xs text-slate-600 truncate">
            <span>{product.category}</span>
            <span aria-hidden="true">/</span>
            <span className="text-[#11161F] font-medium">{product.subCategory}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{product.sku}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg transition-colors"
            aria-label="Kapat"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-0">
          {/* Left: Product Image + Barcode + Technical Specs */}
          <div className="p-6 bg-[#F6F7F9] border-b md:border-b-0 md:border-r border-slate-200 flex flex-col gap-5">
            <div className="aspect-[4/3] w-full bg-[#E9EDF2] rounded-lg overflow-hidden border border-slate-200">
              {!imgError && product.imageUrl ? (
                <img
                  src={product.imageUrl}
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center text-slate-500">
                  <Package className="w-12 h-12 mb-2 text-slate-400" />
                  <span className="font-mono text-xs">{product.sku}</span>
                </div>
              )}
            </div>

            <div className="space-y-2.5 text-xs">
              <div>
                <p className="text-slate-500 mb-0.5">Teknik Parça Adı / Kodu</p>
                <p className="font-mono font-medium text-[#11161F]">{product.technicalName}</p>
              </div>
              <div>
                <p className="text-slate-500 mb-0.5">Uyumlu Marka ve Modeller</p>
                <p className="text-slate-800 leading-relaxed">{product.brandCompatibility}</p>
              </div>
              {product.specs && (
                <div>
                  <p className="text-slate-500 mb-0.5">Teknik Özellikler</p>
                  <p className="text-slate-800">{product.specs}</p>
                </div>
              )}
            </div>

            <div className="pt-2">
              <p className="text-[11px] text-slate-500 mb-1.5">Ürün Stok Barkodu</p>
              <BarcodeSvg value={product.barcode} height={44} />
            </div>
          </div>

          {/* Right: Contiguous Purchase Module */}
          <div className="p-6 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              <div>
                <h2 id="pdp-title" className="text-xl font-bold text-[#11161F] font-display leading-snug">
                  {product.name}
                </h2>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed">{product.description}</p>
              </div>

              {/* Availability & Order Rules Table */}
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200 text-xs">
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-500">Anlık Depo Stoğu</span>
                  <span className={`font-mono font-semibold tabular-nums ${outOfStock ? 'text-rose-700' : 'text-emerald-700'}`}>
                    {outOfStock ? 'Stok Tükendi' : `${formatNumber(product.stock)} ${product.unit}`}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-500">Minimum Sipariş Adedi</span>
                  <span className="font-mono font-semibold text-[#11161F] tabular-nums">
                    {formatNumber(product.minOrderQty)} {product.unit}
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-500">Artış Katsayısı</span>
                  <span className="font-mono font-medium text-slate-700 tabular-nums">
                    {formatNumber(product.stepQty)} {product.unit} ve katları
                  </span>
                </div>
                <div className="flex items-center justify-between px-4 py-2.5">
                  <span className="text-slate-500">Satış Düzeni</span>
                  <span className="font-medium text-[#11161F]">
                    {product.minOrderQty === 1
                      ? 'Perakendeye Açık (1+ Adet) & Toptan'
                      : `Toptan Satış (Min. ${formatNumber(product.minOrderQty)} ${product.unit})`}
                  </span>
                </div>
              </div>

              {/* Pricing Block */}
              {!isMember || !product.price || !effective ? (
                <div className="p-5 bg-[#F6F7F9] border border-slate-200 rounded-lg space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#11161F]">
                    <Lock className="w-4 h-4 text-[#D95D1E]" />
                    Üyelere Özel Fiyatlandırma
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    E-posta ve telefon numaranızla giriş yaptığınızda bu ürünün perakende birim fiyatı ve toptan kademe indirimi anında görüntülenir.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenAuth();
                    }}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] rounded-lg transition-colors"
                  >
                    Üye Ol / Giriş Yap ve Fiyatı Gör
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Tier Breakdown */}
                  <div className="grid grid-cols-2 gap-3">
                    <div
                      className={`p-3.5 rounded-lg border ${
                        effective.tier === 'retail'
                          ? 'border-[#D95D1E] bg-[#D95D1E]/5'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <p className="text-[11px] text-slate-500">Standart Birim Fiyat</p>
                      <p className="font-mono text-lg font-bold text-[#11161F] tabular-nums mt-0.5">
                        {formatTRY(product.price.retailPrice)}
                      </p>
                      <p className="text-[11px] text-slate-500">+ %{product.price.taxRate} KDV</p>
                    </div>
                    <div
                      className={`p-3.5 rounded-lg border ${
                        effective.tier === 'wholesale'
                          ? 'border-[#D95D1E] bg-[#D95D1E]/5'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] text-slate-500">
                          Toptan ({formatNumber(product.price.wholesaleMinQty)}+ {product.unit})
                        </p>
                        {effective.tier === 'wholesale' && <Check className="w-3.5 h-3.5 text-[#D95D1E]" />}
                      </div>
                      <p className="font-mono text-lg font-bold text-[#11161F] tabular-nums mt-0.5">
                        {formatTRY(product.price.wholesalePrice)}
                      </p>
                      <p className="text-[11px] text-emerald-700 font-medium">
                        Birim başı {formatTRY(Math.max(0, product.price.retailPrice - product.price.wholesalePrice))} avantaj
                      </p>
                    </div>
                  </div>

                  {/* Quantity & Line Total */}
                  <div className="flex items-center justify-between gap-4 pt-2">
                    <div className="flex items-center border border-slate-300 rounded-lg bg-white">
                      <button
                        type="button"
                        disabled={safeQty <= product.minOrderQty || outOfStock}
                        onClick={() => setQty(Math.max(product.minOrderQty, safeQty - product.stepQty))}
                        className="p-2.5 text-slate-600 hover:text-[#11161F] disabled:opacity-40"
                        aria-label="Adet azalt"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        min={product.minOrderQty}
                        max={product.stock}
                        step={product.stepQty}
                        value={safeQty}
                        onChange={(e) => {
                          const v = parseInt(e.target.value, 10);
                          if (!Number.isNaN(v)) setQty(v);
                        }}
                        className="w-20 text-center font-mono text-sm font-semibold text-[#11161F] tabular-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={safeQty >= product.stock || outOfStock}
                        onClick={() => setQty(Math.min(product.stock, safeQty + product.stepQty))}
                        className="p-2.5 text-slate-600 hover:text-[#11161F] disabled:opacity-40"
                        aria-label="Adet artır"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="text-right">
                      <p className="text-[11px] text-slate-500">Ara Toplam (KDV Hariç)</p>
                      <p className="font-mono text-xl font-bold text-[#11161F] tabular-nums">
                        {formatTRY(effective.unitPrice * safeQty)}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={outOfStock}
                    onClick={() => {
                      onAddToCart(product, safeQty);
                      onClose();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:bg-slate-300 rounded-lg transition-colors"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    Sepete Ekle ({formatNumber(safeQty)} {product.unit})
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
