import React, { useEffect, useState } from 'react';
import { Lock, Minus, Package, Plus, ShoppingCart } from 'lucide-react';
import { ProductWithOptionalPrice } from '../types/ecommerce';
import { formatNumber, formatTRY, getEffectiveUnitPrice } from '../utils/format';

interface ProductCardProps {
  product: ProductWithOptionalPrice;
  isMember: boolean;
  onOpenDetail: (product: ProductWithOptionalPrice) => void;
  onOpenAuth: () => void;
  onAddToCart: (product: ProductWithOptionalPrice, qty: number) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  isMember,
  onOpenDetail,
  onOpenAuth,
  onAddToCart,
}) => {
  const [qty, setQty] = useState(product.minOrderQty);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setQty(product.minOrderQty);
  }, [product.minOrderQty]);

  const safeQty = Math.min(Math.max(qty, product.minOrderQty), Math.max(product.minOrderQty, product.stock));
  const saleLabel = product.minOrderQty === 1 ? 'Perakende Açık' : 'Toptan';

  const outOfStock = product.stock < product.minOrderQty;
  const lowStock = !outOfStock && product.stock <= product.minOrderQty * 3;

  const effective = product.price ? getEffectiveUnitPrice(product.price, safeQty) : null;

  const handleStep = (delta: number) => {
    const next = safeQty + delta * product.stepQty;
    if (next < product.minOrderQty) {
      setQty(product.minOrderQty);
    } else if (next > product.stock) {
      setQty(product.stock);
    } else {
      setQty(next);
    }
  };

  return (
    <article className="group bg-white border border-slate-200/90 rounded-xl overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
      {/* Studio Image Area (4:3 uniform aspect ratio) */}
      <button
        type="button"
        onClick={() => onOpenDetail(product)}
        className="relative aspect-[4/3] w-full bg-[#E9EDF2] overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D95D1E]"
      >
        {!imgError && product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={product.name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center p-6 text-slate-500">
            <Package className="w-10 h-10 mb-2 text-slate-400" />
            <span className="text-xs font-mono text-center">{product.sku}</span>
          </div>
        )}
      </button>

      {/* Card Body */}
      <div className="p-5 flex-1 flex flex-col gap-3">
        {/* Clean Unboxed Metadata */}
        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
          <span className="truncate">{product.subCategory}</span>
          <span className="font-mono text-[11px] text-slate-500 shrink-0 tabular-nums">{product.sku}</span>
        </div>

        {/* Title & Technical Code */}
        <div className="space-y-1">
          <button
            type="button"
            onClick={() => onOpenDetail(product)}
            className="text-left text-[15px] font-semibold text-[#11161F] leading-snug hover:text-[#D95D1E] transition-colors line-clamp-2"
          >
            {product.name}
          </button>
          <p className="font-mono text-[11px] text-slate-500 truncate" title={product.technicalName}>
            Teknik Kod: {product.technicalName}
          </p>
        </div>

        {/* Description Snippet */}
        <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">{product.description}</p>

        {/* Stock & Min-Order Line (Always visible even to guests) */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
          <span
            className={`font-medium tabular-nums ${
              outOfStock ? 'text-rose-700' : lowStock ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {outOfStock
              ? 'Stok Tükendi'
              : `Stok: ${formatNumber(product.stock)} ${product.unit}`}
          </span>
          <span className="text-slate-600 tabular-nums">
            Min. {formatNumber(product.minOrderQty)} {product.unit} · {saleLabel}
          </span>
        </div>

        {/* Member-Only Pricing & Action Footer */}
        <div className="mt-auto pt-3 border-t border-slate-200/80">
          {!isMember || !product.price || !effective ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#11161F] bg-[#F6F7F9] hover:bg-[#11161F] hover:text-white border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              Fiyatı Görmek İçin Üye Girişi Yapın
            </button>
          ) : (
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className="font-mono text-lg font-semibold text-[#11161F] tabular-nums">
                    {formatTRY(effective.unitPrice)}
                  </span>
                  <span className="text-[11px] text-slate-500 ml-1">/ {product.unit} + KDV</span>
                </div>
                <span className="text-[11px] font-medium text-slate-600 tabular-nums whitespace-nowrap">
                  {effective.tier === 'wholesale'
                    ? 'Toptan Fiyat'
                    : `${formatNumber(product.price.wholesaleMinQty)}+ ${formatTRY(product.price.wholesalePrice)}`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center border border-slate-300 rounded-lg bg-white shrink-0">
                  <button
                    type="button"
                    disabled={safeQty <= product.minOrderQty || outOfStock}
                    onClick={() => handleStep(-1)}
                    className="p-2 text-slate-600 hover:text-[#11161F] disabled:opacity-40 transition-colors"
                    aria-label="Adet azalt"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    min={product.minOrderQty}
                    max={product.stock}
                    step={product.stepQty}
                    disabled={outOfStock}
                    value={safeQty}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (!Number.isNaN(val)) setQty(val);
                    }}
                    onBlur={() => {
                      const clamped = Math.min(Math.max(qty, product.minOrderQty), Math.max(product.minOrderQty, product.stock));
                      setQty(clamped);
                    }}
                    className="w-14 text-center font-mono text-xs font-semibold text-[#11161F] tabular-nums focus:outline-none"
                    aria-label="Sipariş adedi"
                  />
                  <button
                    type="button"
                    disabled={safeQty >= product.stock || outOfStock}
                    onClick={() => handleStep(1)}
                    className="p-2 text-slate-600 hover:text-[#11161F] disabled:opacity-40 transition-colors"
                    aria-label="Adet artır"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => onAddToCart(product, safeQty)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:bg-slate-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
                  Sepete Ekle
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </article>
  );
};
