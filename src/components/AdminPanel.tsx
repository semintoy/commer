import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Lock,
  LogOut,
  Mail,
  Package,
  Plus,
  Printer,
  Save,
  ScanBarcode,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL } from '../firebase';
import {
  CATEGORY_TREE,
  IMG_HEPA_FILTER,
  IMG_MOTOR_CARBON,
  IMG_PUMP_HEATER,
  IMG_ROBOT_DOCK,
  IMG_VACUUM_BAGS,
} from '../data/catalogSeed';
import {
  AuthorizedAdmin,
  Carrier,
  ExtractedProductDraft,
  OrderRecord,
  OrderStatus,
  PaymentStatus,
  ProductPrice,
  ProductPublic,
  ProductWithOptionalPrice,
  SaleType,
} from '../types/ecommerce';
import {
  ORDER_PIPELINE,
  ORDER_STATUS_META,
  formatNumber,
  formatTRY,
  formatTimestamp,
} from '../utils/format';
import { BarcodeSvg } from './BarcodeSvg';
import { BulkProductImport } from './BulkProductImport';

interface AdminPanelProps {
  isAdmin: boolean;
  userEmail: string | null;
  authorizedAdmins: AuthorizedAdmin[];
  products: ProductWithOptionalPrice[];
  carriers: Carrier[];
  orders: OrderRecord[];
  onOpenAuth: () => void;
  onLogout: () => Promise<void>;
  onReturnStorefront: () => void;
  onSaveProduct: (
    product: Omit<ProductPublic, 'createdAt' | 'updatedAt'>,
    price: Omit<ProductPrice, 'updatedAt'>
  ) => Promise<void>;
  onUpdateStock: (product: ProductWithOptionalPrice, newStock: number) => Promise<void>;
  onUpdateMinOrderQty: (product: ProductWithOptionalPrice, newMinQty: number) => Promise<void>;
  onDeleteProduct: (product: ProductPublic) => Promise<void>;
  onSaveCarrier: (carrier: Omit<Carrier, 'createdAt' | 'updatedAt'>) => Promise<void>;
  onDeleteCarrier: (carrier: Carrier) => Promise<void>;
  onUpdateOrder: (
    order: OrderRecord,
    updates: {
      status: OrderStatus;
      carrierId: string;
      trackingNumber?: string;
      paymentStatus: PaymentStatus;
      sendEmailNotification: boolean;
      customMessage?: string;
    }
  ) => Promise<void>;
  onAddAuthorizedAdmin: (email: string, displayName: string, title?: string) => Promise<void>;
  onRemoveAuthorizedAdmin: (email: string) => Promise<void>;
  onBatchImportProducts: (
    drafts: ExtractedProductDraft[]
  ) => Promise<{ importedCount: number; updatedCount: number }>;
}

const IMAGE_PRESETS = [
  { label: 'Süpürge Torbası', url: IMG_VACUUM_BAGS },
  { label: 'HEPA Filtre', url: IMG_HEPA_FILTER },
  { label: 'Robot Şarj İstasyonu', url: IMG_ROBOT_DOCK },
  { label: 'Motor & Kömür', url: IMG_MOTOR_CARBON },
  { label: 'Pompa & Rezistans', url: IMG_PUMP_HEATER },
];

type AdminTab = 'inventory' | 'import' | 'orders' | 'barcode' | 'carriers' | 'staff';

export const AdminPanel: React.FC<AdminPanelProps> = ({
  isAdmin,
  userEmail,
  authorizedAdmins,
  products,
  carriers,
  orders,
  onOpenAuth,
  onLogout,
  onReturnStorefront,
  onSaveProduct,
  onUpdateStock,
  onUpdateMinOrderQty,
  onDeleteProduct,
  onSaveCarrier,
  onDeleteCarrier,
  onUpdateOrder,
  onAddAuthorizedAdmin,
  onRemoveAuthorizedAdmin,
  onBatchImportProducts,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('inventory');
  const [inventoryQuery, setInventoryQuery] = useState('');
  const [inventoryModeFilter, setInventoryModeFilter] = useState<'all' | 'retail_open' | 'wholesale_only'>('all');
  const [toast, setToast] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Quick inline edit drafts for Stock and Minimum Order Qty
  const [stockDrafts, setStockDrafts] = useState<Record<string, string>>({});
  const [minQtyDrafts, setMinQtyDrafts] = useState<Record<string, string>>({});

  // Product Form Modal
  const [editingProduct, setEditingProduct] = useState<boolean>(false);
  const [pId, setPId] = useState('');
  const [pSku, setPSku] = useState('');
  const [pBarcode, setPBarcode] = useState('');
  const [pName, setPName] = useState('');
  const [pTechName, setPTechName] = useState('');
  const [pBrand, setPBrand] = useState('');
  const [pCategory, setPCategory] = useState(CATEGORY_TREE[0].name);
  const [pSubCategory, setPSubCategory] = useState(CATEGORY_TREE[0].subCategories[0]);
  const [pDesc, setPDesc] = useState('');
  const [pImageUrl, setPImageUrl] = useState(IMG_HEPA_FILTER);
  const [pStock, setPStock] = useState('100');
  const [pMinQty, setPMinQty] = useState('1');
  const [pStepQty, setPStepQty] = useState('1');
  const [pSaleType, setPSaleType] = useState<SaleType>('both');
  const [pUnit, setPUnit] = useState('adet');
  const [pSpecs, setPSpecs] = useState('');
  const [pSynonyms, setPSynonyms] = useState('');
  const [pRetailPrice, setPRetailPrice] = useState('150');
  const [pWholesalePrice, setPWholesalePrice] = useState('110');
  const [pWholesaleMinQty, setPWholesaleMinQty] = useState('10');

  // Order Editor State
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [ordStatus, setOrdStatus] = useState<OrderStatus>('preparing');
  const [ordCarrierId, setOrdCarrierId] = useState('');
  const [ordTrackingNo, setOrdTrackingNo] = useState('');
  const [ordPaymentStatus, setOrdPaymentStatus] = useState<PaymentStatus>('paid');
  const [ordSendEmail, setOrdSendEmail] = useState(true);
  const [ordCustomMsg, setOrdCustomMsg] = useState('');

  // Barcode Scanner Tab State
  const [scanInput, setScanInput] = useState('');

  // New Carrier Form State
  const [cName, setCName] = useState('');
  const [cCode, setCCode] = useState('');
  const [cFee, setCFee] = useState('110');
  const [cThreshold, setCThreshold] = useState('3500');
  const [cDays, setCDays] = useState('1-2 İş Günü');
  const [cUrl, setCUrl] = useState('');

  // New Authorized Admin Staff Form State
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffTitle, setStaffTitle] = useState('Depo / Stok Sorumlusu');
  const [staffError, setStaffError] = useState('');

  const showNotice = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  const filteredProducts = useMemo(() => {
    const q = inventoryQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (inventoryModeFilter === 'retail_open' && p.minOrderQty !== 1) return false;
      if (inventoryModeFilter === 'wholesale_only' && p.minOrderQty <= 1) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.technicalName.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.subCategory.toLowerCase().includes(q)
      );
    });
  }, [products, inventoryQuery, inventoryModeFilter]);

  const handleSaveMinOrderQty = async (prod: ProductWithOptionalPrice, targetMin: number) => {
    const safeMin = Math.max(1, Math.floor(Number(targetMin) || 1));
    setBusyId(`min-${prod.id}`);
    try {
      await onUpdateMinOrderQty(prod, safeMin);
      setMinQtyDrafts((prev) => ({ ...prev, [prod.id]: String(safeMin) }));
      showNotice(
        safeMin === 1
          ? `${prod.sku} için min. adet 1 yapıldı — ürün perakende satışa açıldı.`
          : `${prod.sku} için min. sipariş adedi ${safeMin} ${prod.unit} (Toptan) olarak güncellendi.`
      );
    } finally {
      setBusyId(null);
    }
  };

  const scannedMatch = useMemo(() => {
    const code = scanInput.trim().toUpperCase();
    if (!code) return null;
    const order = orders.find(
      (o) =>
        o.barcode.toUpperCase() === code ||
        o.orderCode.toUpperCase() === code ||
        (o.trackingNumber && o.trackingNumber.toUpperCase() === code)
    );
    if (order) return { type: 'order' as const, order };
    const product = products.find(
      (p) => p.barcode.toUpperCase() === code || p.sku.toUpperCase() === code
    );
    if (product) return { type: 'product' as const, product };
    return null;
  }, [scanInput, orders, products]);

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#11161F] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center space-y-5 shadow-2xl">
          <Lock className="w-10 h-10 text-[#D95D1E] mx-auto" />
          <div className="space-y-2">
            <p className="text-xs font-mono text-slate-500">Nevcanoğlu Elektrik · Özel Yönetim Portalı</p>
            <h1 className="text-xl font-bold text-[#11161F] font-display">Yalnızca Yetkili Personel Girişi</h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              Bu ekran mağaza ziyaretçilerine kapalıdır. Devam etmek için yetkili yönetici listesinde tanımlı e-posta hesabınızla oturum açın.
            </p>
            {userEmail && (
              <p className="text-xs font-mono text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {userEmail} hesabı için yönetim yetkisi tanımlı değil.
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onOpenAuth}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] rounded-lg transition-colors"
            >
              Yetkili Hesap ile Giriş Yap
            </button>
            {userEmail && (
              <button
                type="button"
                onClick={() => void onLogout()}
                className="w-full py-2 px-4 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Başka Hesapla Giriş Yapmak İçin Çıkış Yap
              </button>
            )}
            <button
              type="button"
              onClick={onReturnStorefront}
              className="w-full py-2 px-4 text-xs font-medium text-slate-500 hover:text-[#11161F] transition-colors"
            >
              Müşteri Satış Sayfasına Dön
            </button>
          </div>
        </div>
      </div>
    );
  }

  const openNewProductForm = () => {
    const rand = Math.floor(1000 + Math.random() * 8999);
    setPId(`nvg-part-${rand}`);
    setPSku(`NVG-YP-${rand}`);
    setPBarcode(`869910409${rand}`);
    setPName('');
    setPTechName('');
    setPBrand('');
    setPCategory(CATEGORY_TREE[0].name);
    setPSubCategory(CATEGORY_TREE[0].subCategories[0]);
    setPDesc('');
    setPImageUrl(IMG_HEPA_FILTER);
    setPStock('250');
    setPMinQty('1');
    setPStepQty('1');
    setPSaleType('both');
    setPUnit('adet');
    setPSpecs('');
    setPSynonyms('');
    setPRetailPrice('180');
    setPWholesalePrice('125');
    setPWholesaleMinQty('10');
    setEditingProduct(true);
  };

  const openEditProductForm = (prod: ProductWithOptionalPrice) => {
    setPId(prod.id);
    setPSku(prod.sku);
    setPBarcode(prod.barcode);
    setPName(prod.name);
    setPTechName(prod.technicalName);
    setPBrand(prod.brandCompatibility);
    setPCategory(prod.category);
    setPSubCategory(prod.subCategory);
    setPDesc(prod.description);
    setPImageUrl(prod.imageUrl);
    setPStock(String(prod.stock));
    setPMinQty(String(prod.minOrderQty));
    setPStepQty(String(prod.stepQty));
    setPSaleType(prod.saleType);
    setPUnit(prod.unit);
    setPSpecs(prod.specs || '');
    setPSynonyms(prod.synonyms || '');
    setPRetailPrice(String(prod.price?.retailPrice ?? 100));
    setPWholesalePrice(String(prod.price?.wholesalePrice ?? 80));
    setPWholesaleMinQty(String(prod.price?.wholesaleMinQty ?? Math.max(10, prod.minOrderQty)));
    setEditingProduct(true);
  };

  const handleProductFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyId('product-form');
    try {
      const safeId = pId.replace(/[^a-zA-Z0-9_-]/g, '') || `nvg-${Date.now()}`;
      const safeBarcode = pBarcode.replace(/[^a-zA-Z0-9_-]/g, '') || `8699104${Date.now().toString().slice(-6)}`;
      await onSaveProduct(
        {
          id: safeId,
          sku: pSku,
          barcode: safeBarcode,
          name: pName,
          technicalName: pTechName,
          brandCompatibility: pBrand,
          category: pCategory,
          subCategory: pSubCategory,
          description: pDesc,
          imageUrl: pImageUrl,
          stock: Math.max(0, Number(pStock) || 0),
          minOrderQty: Math.max(1, Number(pMinQty) || 1),
          stepQty: Math.max(1, Number(pStepQty) || 1),
          saleType: pSaleType,
          unit: pUnit || 'adet',
          specs: pSpecs,
          synonyms: pSynonyms,
          active: true,
        },
        {
          productId: safeId,
          retailPrice: Math.max(0.01, Number(pRetailPrice) || 1),
          wholesalePrice: Math.max(0.01, Number(pWholesalePrice) || 1),
          wholesaleMinQty: Math.max(1, Number(pWholesaleMinQty) || 1),
          currency: 'TRY',
          taxRate: 20,
        }
      );
      setEditingProduct(false);
      showNotice(`"${pName}" ürünü ve fiyatları Firestore veritabanına kaydedildi.`);
    } finally {
      setBusyId(null);
    }
  };

  const openOrderEditor = (order: OrderRecord) => {
    setSelectedOrderId(order.id);
    setOrdStatus(order.status);
    setOrdCarrierId(order.carrierId);
    setOrdTrackingNo(order.trackingNumber || '');
    setOrdPaymentStatus(order.paymentStatus);
    setOrdSendEmail(true);
    setOrdCustomMsg('');
  };

  const handleOrderUpdateSubmit = async (order: OrderRecord) => {
    setBusyId(order.id);
    try {
      await onUpdateOrder(order, {
        status: ordStatus,
        carrierId: ordCarrierId,
        trackingNumber: ordTrackingNo,
        paymentStatus: ordPaymentStatus,
        sendEmailNotification: ordSendEmail,
        customMessage: ordCustomMsg,
      });
      setSelectedOrderId(null);
      showNotice(
        `${order.orderCode} güncellendi${ordSendEmail ? ' ve müşteriye e-posta bildirimi kaydedildi.' : '.'}`
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleQuickAdvanceOrder = async (order: OrderRecord, nextStatus: OrderStatus) => {
    setBusyId(order.id);
    try {
      const autoTrack =
        nextStatus === 'shipped' && !order.trackingNumber
          ? `${order.carrierName.slice(0, 2).toUpperCase()}${Math.floor(100000000 + Math.random() * 899999999)}`
          : order.trackingNumber;
      await onUpdateOrder(order, {
        status: nextStatus,
        carrierId: order.carrierId,
        trackingNumber: autoTrack,
        paymentStatus: order.paymentStatus,
        sendEmailNotification: true,
      });
      showNotice(`${order.orderCode} → "${ORDER_STATUS_META[nextStatus].label}" aşamasına geçirildi ve e-posta bildirildi.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateCarrier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cName.trim() || !cCode.trim()) return;
    setBusyId('carrier-new');
    try {
      const id = `carrier-${cCode.toLowerCase().replace(/[^a-z0-9]/g, '')}-${Date.now().toString().slice(-4)}`;
      await onSaveCarrier({
        id,
        name: cName.trim(),
        code: cCode.trim().toUpperCase(),
        baseFee: Number(cFee) || 0,
        freeThreshold: Number(cThreshold) || 0,
        estimatedDays: cDays.trim() || '1-3 İş Günü',
        trackingUrlTemplate: cUrl.trim() || undefined,
        active: true,
      });
      setCName('');
      setCCode('');
      setCUrl('');
      showNotice(`"${cName.trim()}" kargo firması eklendi.`);
    } finally {
      setBusyId(null);
    }
  };

  const totalStockUnits = products.reduce((acc, p) => acc + p.stock, 0);
  const lowStockCount = products.filter((p) => p.stock <= p.minOrderQty * 3).length;
  const activeOrdersCount = orders.filter((o) => !['delivered', 'cancelled'].includes(o.status)).length;
  const totalRevenue = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((acc, o) => acc + o.totalAmount, 0);

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError('');
    if (!staffEmail.trim() || !staffName.trim()) return;
    setBusyId('staff-add');
    try {
      await onAddAuthorizedAdmin(staffEmail, staffName, staffTitle);
      showNotice(`${staffEmail.trim().toLowerCase()} yetkili yönetici olarak eklendi.`);
      setStaffEmail('');
      setStaffName('');
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Yetkili eklenemedi.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9]">
      {/* Isolated Private Admin Portal Header */}
      <header className="h-16 bg-[#11161F] text-white border-b border-slate-800 no-print">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <ShieldCheck className="w-5 h-5 text-[#EA6A20] shrink-0" />
            <span className="text-base font-bold font-display whitespace-nowrap truncate">
              Nevcanoğlu Elektrik · Yönetim Portalı
            </span>
          </div>

          <div className="flex items-center gap-4 text-xs shrink-0">
            <span className="hidden sm:inline font-mono text-slate-300">{userEmail}</span>
            <button
              type="button"
              onClick={onReturnStorefront}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-slate-200 hover:text-white border border-slate-700 hover:border-slate-500 rounded-lg transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Mağazaya Dön
            </button>
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 text-slate-300 hover:text-rose-400 transition-colors whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              Çıkış
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Header & KPI Row */}
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <p className="text-xs text-slate-500 font-mono mb-1">
                Gizli Yönetim Adresi: /yonetim-paneli · {authorizedAdmins.length + 1} Yetkili Kişi
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#11161F] font-display">
                Stok, Fatura Aktarımı ve Sipariş Yönetimi
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('import')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#11161F] bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
                Excel / Fatura Yükle
              </button>
              <button
                type="button"
                onClick={openNewProductForm}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                Tekil Ürün Ekle
              </button>
            </div>
          </div>

          {/* 4-Column KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Aktif Kalem / Toplam Stok</p>
              <p className="font-mono text-2xl font-bold text-[#11161F] tabular-nums mt-1">
                {products.length} <span className="text-sm font-normal text-slate-500">/ {formatNumber(totalStockUnits)}</span>
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Kritik Stok Uyarısı</p>
              <p className={`font-mono text-2xl font-bold tabular-nums mt-1 ${lowStockCount > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                {lowStockCount} kalem
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Açık Siparişler</p>
              <p className="font-mono text-2xl font-bold text-[#11161F] tabular-nums mt-1">
                {activeOrdersCount} <span className="text-sm font-normal text-slate-500">/ {orders.length} toplam</span>
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-5">
              <p className="text-xs text-slate-500">Toplam Sipariş Hacmi</p>
              <p className="font-mono text-2xl font-bold text-[#11161F] tabular-nums mt-1">
                {formatTRY(totalRevenue)}
              </p>
            </div>
          </div>
        </div>

        {toast && (
          <div className="flex items-center gap-2 px-4 py-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Segmented Admin Tabs */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          {(
            [
              { id: 'inventory', label: 'Ürünler & Stok', icon: Package },
              { id: 'import', label: 'Excel / Fatura Aktar', icon: FileSpreadsheet },
              { id: 'orders', label: `Sipariş & Kargo (${orders.length})`, icon: Truck },
              { id: 'barcode', label: 'Barkod Okuyucu', icon: ScanBarcode },
              { id: 'carriers', label: `Kargo Firmaları (${carriers.length})`, icon: Truck },
              { id: 'staff', label: `Yetkili Kişiler (${authorizedAdmins.length + 1})`, icon: Users },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  active ? 'bg-white text-[#11161F] shadow-sm' : 'text-slate-600 hover:text-[#11161F]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* TAB: EXCEL / INVOICE / RECEIPT BULK IMPORT */}
        {activeTab === 'import' && (
          <BulkProductImport
            existingProducts={products}
            onApproveImport={async (drafts) => {
              const res = await onBatchImportProducts(drafts);
              showNotice(
                `Toplu aktarım onaylandı: ${res.importedCount} yeni ürün eklendi, ${res.updatedCount} ürün güncellendi.`
              );
              return res;
            }}
          />
        )}

      {/* TAB 1: INVENTORY & STOCK (UNIFIED WHOLESALE & RETAIL TABLE) */}
      {activeTab === 'inventory' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={inventoryQuery}
                  onChange={(e) => setInventoryQuery(e.target.value)}
                  placeholder="SKU, teknik kod, barkod veya ürün adı ile filtrele..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                />
              </div>

              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-lg text-[11px] font-semibold w-fit">
                {(
                  [
                    { id: 'all', label: `Tümü (${products.length})` },
                    {
                      id: 'retail_open',
                      label: `Perakende Açık · Min 1 (${products.filter((p) => p.minOrderQty === 1).length})`,
                    },
                    {
                      id: 'wholesale_only',
                      label: `Toptan · Min 2+ (${products.filter((p) => p.minOrderQty > 1).length})`,
                    },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setInventoryModeFilter(mode.id)}
                    className={`px-2.5 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                      inventoryModeFilter === mode.id
                        ? 'bg-white text-[#11161F] shadow-sm'
                        : 'text-slate-600 hover:text-[#11161F]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-xs text-slate-500 tabular-nums shrink-0">{filteredProducts.length} kalem listeleniyor</p>
          </div>

          <div className="px-4 py-2.5 bg-[#F6F7F9] border-b border-slate-200 text-[11px] text-slate-600">
            Toptan ve perakende tek tabloda yönetilir: Herhangi bir üründe <strong className="text-[#11161F]">Min. Adet = 1</strong> seçtiğinizde ürün anında <strong className="text-emerald-700">Perakende Satışa</strong> açılır; <strong className="text-[#11161F]">10, 50, 100</strong> gibi adetler girdiğinizde toptan minimum sipariş kuralı uygulanır ve dilediğiniz zaman değiştirilebilir.
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F6F7F9] border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-semibold">Ürün &amp; Teknik Kod</th>
                  <th className="py-3 px-4 font-semibold">Kategori</th>
                  <th className="py-3 px-4 font-semibold min-w-[235px]">Min. Adet &amp; Satış Düzeni (Anlık)</th>
                  <th className="py-3 px-4 font-semibold">Perakende / Toptan</th>
                  <th className="py-3 px-4 font-semibold">Hızlı Stok Güncelle</th>
                  <th className="py-3 px-4 font-semibold text-right">İşlem</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredProducts.map((prod) => {
                  const draftStock = stockDrafts[prod.id] ?? String(prod.stock);
                  const draftMinQty = minQtyDrafts[prod.id] ?? String(prod.minOrderQty);
                  const isMinBusy = busyId === `min-${prod.id}`;
                  const minChanged = Number(draftMinQty) !== prod.minOrderQty;
                  return (
                    <tr key={prod.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <img
                            src={prod.imageUrl}
                            alt={prod.name}
                            referrerPolicy="no-referrer"
                            className="w-12 h-9 object-cover rounded border border-slate-200 bg-slate-100 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-[#11161F] truncate max-w-[240px]">{prod.name}</p>
                            <p className="font-mono text-[11px] text-slate-500">
                              {prod.sku} · {prod.technicalName}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        <span className="block font-medium text-[#11161F]">{prod.subCategory}</span>
                        <span className="text-[11px] text-slate-500">{prod.category}</span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={1}
                              value={draftMinQty}
                              onChange={(e) =>
                                setMinQtyDrafts((prev) => ({ ...prev, [prod.id]: e.target.value }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  void handleSaveMinOrderQty(prod, Number(draftMinQty));
                                }
                              }}
                              aria-label={`${prod.name} minimum sipariş adedi`}
                              className="w-16 px-2 py-1 font-mono text-xs border border-slate-300 rounded-md tabular-nums bg-white"
                            />
                            <button
                              type="button"
                              disabled={isMinBusy}
                              onClick={() => void handleSaveMinOrderQty(prod, Number(draftMinQty))}
                              className={`p-1.5 rounded-md transition-colors disabled:opacity-50 ${
                                minChanged
                                  ? 'bg-[#D95D1E] text-white hover:bg-[#BF4F16]'
                                  : 'bg-[#11161F] text-white hover:bg-slate-800'
                              }`}
                              title="Minimum Adedi Kaydet"
                            >
                              <Save className="w-3.5 h-3.5" />
                            </button>
                            <span
                              className={`text-[11px] font-semibold whitespace-nowrap ${
                                prod.minOrderQty === 1 ? 'text-emerald-700' : 'text-amber-800'
                              }`}
                            >
                              {prod.minOrderQty === 1 ? 'Perakende Açık' : `Toptan (Min ${prod.minOrderQty})`}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {[1, 10, 25, 50, 100].map((preset) => (
                              <button
                                key={preset}
                                type="button"
                                disabled={isMinBusy}
                                onClick={() => void handleSaveMinOrderQty(prod, preset)}
                                className={`px-1.5 py-0.5 font-mono text-[10px] rounded border transition-colors disabled:opacity-50 ${
                                  prod.minOrderQty === preset
                                    ? 'bg-[#11161F] text-white border-[#11161F] font-semibold'
                                    : 'bg-white text-slate-600 border-slate-200 hover:border-[#D95D1E] hover:text-[#11161F]'
                                }`}
                                title={
                                  preset === 1
                                    ? 'Min. 1 yap ve perakendeye aç'
                                    : `Min. sipariş adedini ${preset} yap`
                                }
                              >
                                {preset === 1 ? '1 (Prk)' : preset}
                              </button>
                            ))}
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono tabular-nums">
                        {prod.price ? (
                          <div>
                            <span className="font-semibold text-[#11161F]">{formatTRY(prod.price.retailPrice)}</span>
                            <span className="block text-[11px] text-emerald-700">
                              {prod.price.wholesaleMinQty}+ : {formatTRY(prod.price.wholesalePrice)}
                            </span>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            value={draftStock}
                            onChange={(e) =>
                              setStockDrafts((prev) => ({ ...prev, [prod.id]: e.target.value }))
                            }
                            className="w-20 px-2 py-1.5 font-mono text-xs border border-slate-300 rounded-md tabular-nums"
                          />
                          <button
                            type="button"
                            disabled={busyId === prod.id}
                            onClick={async () => {
                              setBusyId(prod.id);
                              try {
                                await onUpdateStock(prod, Number(draftStock));
                                showNotice(`${prod.sku} stoğu ${draftStock} olarak güncellendi.`);
                              } finally {
                                setBusyId(null);
                              }
                            }}
                            className="p-1.5 text-white bg-[#11161F] hover:bg-slate-800 rounded-md disabled:opacity-50"
                            title="Stoku Kaydet"
                          >
                            <Save className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditProductForm(prod)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-slate-700 hover:text-[#D95D1E] font-medium"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Düzenle
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onDeleteProduct(prod);
                            showNotice(`${prod.sku} katalogdan kaldırıldı.`);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1.5 text-slate-400 hover:text-rose-700"
                          title="Ürünü Sil"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ORDERS & SHIPPING MANAGEMENT */}
      {activeTab === 'orders' && (
        <div className="space-y-4">
          {orders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Henüz gelen sipariş kaydı bulunmuyor. Müşteri tarafında test siparişi oluşturduğunuzda burada anında görünür.
            </div>
          ) : (
            orders.map((order) => {
              const editing = selectedOrderId === order.id;
              const statusMeta = ORDER_STATUS_META[order.status];
              return (
                <div key={order.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-[#11161F]">{order.orderCode}</span>
                        <span className="text-slate-300">·</span>
                        <span className="font-mono text-slate-600">Barkod: {order.barcode}</span>
                        <span className="text-slate-300">·</span>
                        <span className={`font-semibold ${statusMeta.textClass}`}>{statusMeta.label}</span>
                        <span className="text-slate-300">·</span>
                        <span className="text-slate-500">{formatTimestamp(order.createdAt)}</span>
                      </div>
                      <p className="text-sm font-semibold text-[#11161F]">
                        {order.customerName} {order.companyName ? `(${order.companyName})` : ''} · {order.customerPhone} ·{' '}
                        <span className="font-normal text-slate-600">{order.customerEmail}</span>
                      </p>
                      <p className="text-xs text-slate-600">{order.itemsSummary}</p>
                      <p className="text-xs text-slate-500">
                        Adres: {order.shippingAddress}, {order.city} · Kargo: <strong className="text-[#11161F]">{order.carrierName}</strong>
                        {order.trackingNumber ? ` · Takip: ${order.trackingNumber}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <div className="text-right">
                        <p className="font-mono text-base font-bold text-[#11161F] tabular-nums">
                          {formatTRY(order.totalAmount)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {order.paymentMethod === 'credit_card' ? 'Kredi Kartı' : 'Havale / EFT'} ·{' '}
                          {order.paymentStatus === 'paid' ? 'Ödendi' : 'Ödeme Bekliyor'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => (editing ? setSelectedOrderId(null) : openOrderEditor(order))}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-[#11161F] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                      >
                        {editing ? 'Kapat' : 'Yönet & Bildir'}
                      </button>
                    </div>
                  </div>

                  {editing && (
                    <div className="pt-4 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-3 gap-5">
                      <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Sipariş &amp; Kargo Durumu</label>
                          <select
                            value={ordStatus}
                            onChange={(e) => setOrdStatus(e.target.value as OrderStatus)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          >
                            {[...ORDER_PIPELINE, 'cancelled' as OrderStatus].map((st) => (
                              <option key={st} value={st}>
                                {ORDER_STATUS_META[st].label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Ödeme Durumu</label>
                          <select
                            value={ordPaymentStatus}
                            onChange={(e) => setOrdPaymentStatus(e.target.value as PaymentStatus)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="awaiting_transfer">Havale / EFT Bekleniyor</option>
                            <option value="paid">Ödeme Onaylandı</option>
                            <option value="refunded">İade Edildi</option>
                          </select>
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Kargo Firması</label>
                          <select
                            value={ordCarrierId}
                            onChange={(e) => setOrdCarrierId(e.target.value)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                          >
                            {carriers.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block font-medium text-slate-700 mb-1">Kargo Takip Kodu</label>
                          <input
                            type="text"
                            maxLength={64}
                            value={ordTrackingNo}
                            onChange={(e) => setOrdTrackingNo(e.target.value)}
                            placeholder="Örn: YK482910384"
                            className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                          />
                        </div>

                        <div className="sm:col-span-2 space-y-2">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={ordSendEmail}
                              onChange={(e) => setOrdSendEmail(e.target.checked)}
                              className="accent-[#D95D1E]"
                            />
                            <Mail className="w-3.5 h-3.5 text-[#D95D1E]" />
                            <span className="font-medium text-[#11161F]">
                              Müşteriye kargo durumu e-posta bildirimi gönder ({order.customerEmail})
                            </span>
                          </label>
                          {ordSendEmail && (
                            <input
                              type="text"
                              maxLength={400}
                              value={ordCustomMsg}
                              onChange={(e) => setOrdCustomMsg(e.target.value)}
                              placeholder="Opsiyonel ek not (boş bırakırsanız standart kargo bildirim metni gider)"
                              className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                            />
                          )}
                        </div>

                        <div className="sm:col-span-2 flex items-center gap-3 pt-1">
                          <button
                            type="button"
                            disabled={busyId === order.id}
                            onClick={() => void handleOrderUpdateSubmit(order)}
                            className="px-4 py-2 text-xs font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:opacity-50 rounded-lg"
                          >
                            {busyId === order.id ? 'Kaydediliyor...' : 'Durumu Güncelle ve Bildir'}
                          </button>
                          <button
                            type="button"
                            onClick={() => window.print()}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Barkod Etiketi Yazdır
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-col items-center justify-center p-4 bg-[#F6F7F9] border border-slate-200 rounded-lg space-y-2">
                        <span className="text-[11px] font-medium text-slate-500">Sevkiyat Barkodu</span>
                        <BarcodeSvg value={order.barcode} height={54} />
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 3: BARCODE SCANNER & DISPATCH */}
      {activeTab === 'barcode' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-[#11161F] font-display">Depo Barkod Okuyucu ve Hızlı Sevkiyat</h2>
            <p className="text-xs text-slate-600">
              El terminali veya barkod okuyucu ile ürün barkodunu (<span className="font-mono">8699...</span>) ya da sipariş sevkiyat barkodunu (<span className="font-mono">NVGB...</span>) okutarak anında işlem yapın.
            </p>
          </div>

          <div className="relative max-w-xl">
            <ScanBarcode className="w-5 h-5 text-[#D95D1E] absolute left-3.5 top-3" />
            <input
              type="text"
              autoFocus
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value.toUpperCase())}
              placeholder="Barkod okutun veya kod yazın (NVGB..., NVG-..., 8699...)"
              className="w-full pl-11 pr-4 py-3 font-mono text-sm uppercase border-2 border-slate-300 focus:border-[#D95D1E] rounded-lg focus:outline-none"
            />
          </div>

          {orders.length > 0 && !scanInput && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">Hızlı Test İçin Mevcut Sipariş Barkodları:</p>
              <div className="flex flex-wrap gap-2">
                {orders.slice(0, 5).map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setScanInput(o.barcode)}
                    className="px-3 py-1.5 font-mono text-xs bg-[#F6F7F9] hover:bg-slate-200 border border-slate-200 rounded-md"
                  >
                    {o.barcode} ({o.orderCode})
                  </button>
                ))}
              </div>
            </div>
          )}

          {scannedMatch?.type === 'order' && (
            <div className="p-6 bg-[#F6F7F9] border border-slate-200 rounded-xl space-y-5">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-xs text-slate-500">Eşleşen Sipariş Kaydı</p>
                  <h3 className="text-xl font-bold font-mono text-[#11161F]">{scannedMatch.order.orderCode}</h3>
                  <p className="text-sm text-slate-700">
                    {scannedMatch.order.customerName} · {scannedMatch.order.city} · {scannedMatch.order.carrierName}
                  </p>
                  <p className={`text-sm font-semibold ${ORDER_STATUS_META[scannedMatch.order.status].textClass}`}>
                    Mevcut Durum: {ORDER_STATUS_META[scannedMatch.order.status].label}
                  </p>
                </div>
                <BarcodeSvg value={scannedMatch.order.barcode} height={54} />
              </div>

              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200">
                {ORDER_PIPELINE.map((stage) => (
                  <button
                    key={stage}
                    type="button"
                    disabled={busyId === scannedMatch.order.id || scannedMatch.order.status === stage}
                    onClick={() => void handleQuickAdvanceOrder(scannedMatch.order, stage)}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                      scannedMatch.order.status === stage
                        ? 'bg-[#11161F] text-white border-[#11161F]'
                        : 'bg-white text-[#11161F] border-slate-300 hover:border-[#D95D1E]'
                    }`}
                  >
                    {ORDER_STATUS_META[stage].label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {scannedMatch?.type === 'product' && (
            <div className="p-6 bg-[#F6F7F9] border border-slate-200 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs text-slate-500">Eşleşen Depo Ürünü</p>
                <h3 className="text-base font-bold text-[#11161F]">{scannedMatch.product.name}</h3>
                <p className="font-mono text-xs text-slate-600">
                  SKU: {scannedMatch.product.sku} · Teknik: {scannedMatch.product.technicalName}
                </p>
                <p className="text-sm font-semibold text-emerald-700 tabular-nums">
                  Anlık Stok: {formatNumber(scannedMatch.product.stock)} {scannedMatch.product.unit} · Min. Sipariş:{' '}
                  {scannedMatch.product.minOrderQty}
                </p>
              </div>
              <BarcodeSvg value={scannedMatch.product.barcode} height={48} />
            </div>
          )}

          {scanInput && !scannedMatch && (
            <p className="text-xs text-rose-700 font-medium">
              "{scanInput}" barkodu ile eşleşen ürün veya sipariş bulunamadı.
            </p>
          )}
        </div>
      )}

      {/* TAB 4: CARRIERS MANAGEMENT */}
      {activeTab === 'carriers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-bold text-[#11161F] font-display">Kayıtlı Kargo Firmaları</h2>
            </div>
            <div className="divide-y divide-slate-200">
              {carriers.map((carrier) => (
                <div key={carrier.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#11161F]">{carrier.name}</span>
                      <span className="font-mono text-[11px] text-slate-500">({carrier.code})</span>
                      <span className={`text-[11px] font-medium ${carrier.active ? 'text-emerald-700' : 'text-slate-400'}`}>
                        · {carrier.active ? 'Aktif' : 'Pasif'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 font-mono tabular-nums">
                      Ücret: {formatTRY(carrier.baseFee)} · Ücretsiz Kargo Limiti: {formatTRY(carrier.freeThreshold)} ·{' '}
                      {carrier.estimatedDays}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await onSaveCarrier({ ...carrier, active: !carrier.active });
                        showNotice(`${carrier.name} ${!carrier.active ? 'aktif edildi' : 'pasife alındı'}.`);
                      }}
                      className="px-3 py-1.5 text-xs font-medium text-[#11161F] bg-slate-100 hover:bg-slate-200 rounded-lg"
                    >
                      {carrier.active ? 'Pasife Al' : 'Aktif Et'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDeleteCarrier(carrier);
                        showNotice(`${carrier.name} kaldırıldı.`);
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-700"
                      title="Firmayı Kaldır"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Add New Carrier Form */}
          <form onSubmit={handleCreateCarrier} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
            <h3 className="text-base font-bold text-[#11161F] font-display">Yeni Kargo Firması Ekle</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Firma Adı *</label>
                <input
                  type="text"
                  required
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  placeholder="Örn: Sürat Kargo / PTT Kargo"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Kısa Kod *</label>
                  <input
                    type="text"
                    required
                    maxLength={16}
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value.toUpperCase())}
                    placeholder="SURAT"
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Teslimat Süresi</label>
                  <input
                    type="text"
                    value={cDays}
                    onChange={(e) => setCDays(e.target.value)}
                    placeholder="1-3 İş Günü"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Sabit Ücret (TL)</label>
                  <input
                    type="number"
                    min={0}
                    value={cFee}
                    onChange={(e) => setCFee(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Ücretsiz Limit (TL)</label>
                  <input
                    type="number"
                    min={0}
                    value={cThreshold}
                    onChange={(e) => setCThreshold(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Takip URL Şablonu (Opsiyonel)</label>
                <input
                  type="url"
                  value={cUrl}
                  onChange={(e) => setCUrl(e.target.value)}
                  placeholder="https://.../takip?code={code}"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busyId === 'carrier-new'}
              className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:opacity-50 rounded-lg transition-colors"
            >
              Kargo Firmasını Ekle
            </button>
          </form>
        </div>
      )}

        {/* TAB 5: AUTHORIZED ADMIN STAFF */}
        {activeTab === 'staff' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 space-y-1">
                <h2 className="text-base font-bold text-[#11161F] font-display">
                  Yönetim Paneline Erişebilen Yetkili Kişiler
                </h2>
                <p className="text-xs text-slate-500">
                  Müşteri arayüzünde yönetim bağlantısı görünmez. Yalnızca aşağıda tanımlı e-posta hesapları <span className="font-mono">/yonetim-paneli</span> adresinden giriş yapabilir.
                </p>
              </div>

              <div className="divide-y divide-slate-200">
                <div className="p-4 flex items-center justify-between gap-3 bg-slate-50/70">
                  <div>
                    <p className="text-sm font-semibold text-[#11161F]">Ana Kurucu Yönetici</p>
                    <p className="font-mono text-xs text-slate-600">{BOOTSTRAPPED_ADMIN_EMAIL}</p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-700">Kalıcı Yetkili</span>
                </div>

                {authorizedAdmins.map((staff) => (
                  <div key={staff.email} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#11161F]">
                        {staff.displayName}{' '}
                        {staff.title && <span className="font-normal text-xs text-slate-500">· {staff.title}</span>}
                      </p>
                      <p className="font-mono text-xs text-slate-600">{staff.email}</p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await onRemoveAuthorizedAdmin(staff.email);
                        showNotice(`${staff.email} yönetim yetkisi kaldırıldı.`);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Yetkiyi Kaldır
                    </button>
                  </div>
                ))}

                {authorizedAdmins.length === 0 && (
                  <div className="p-5 text-xs text-slate-500">
                    Henüz ek yetkili kişi eklenmedi. Sağdaki formdan ortak veya depo sorumlunuzu e-posta adresiyle yetkilendirebilirsiniz.
                  </div>
                )}
              </div>
            </div>

            <form onSubmit={handleAddStaff} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 h-fit">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#D95D1E]" />
                <h3 className="text-base font-bold text-[#11161F] font-display">Yeni Yetkili Kişi Ekle</h3>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Ad Soyad *</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={staffName}
                    onChange={(e) => setStaffName(e.target.value)}
                    placeholder="Örn: Mehmet Nevcanoğlu"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Yetkili E-posta Adresi *</label>
                  <input
                    type="email"
                    required
                    maxLength={160}
                    value={staffEmail}
                    onChange={(e) => setStaffEmail(e.target.value)}
                    placeholder="yetkili@gmail.com"
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Görev / Unvan</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={staffTitle}
                    onChange={(e) => setStaffTitle(e.target.value)}
                    placeholder="Depo Sorumlusu / Satış Müdürü"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              {staffError && <p className="text-xs text-rose-700 font-medium">{staffError}</p>}
              <button
                type="submit"
                disabled={busyId === 'staff-add'}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:opacity-50 rounded-lg transition-colors"
              >
                {busyId === 'staff-add' ? 'Yetkilendiriliyor...' : 'Yetkili Olarak Ekle'}
              </button>
            </form>
          </div>
        )}

      {/* Product Create / Edit Modal */}
      {editingProduct && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#11161F]/65 backdrop-blur-[2px] p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-auto">
            <div className="flex items-center justify-between px-6 py-4 bg-[#11161F] text-white">
              <h3 className="text-base font-semibold font-display">Ürün &amp; Minimum Sipariş Kuralı Düzenle</h3>
              <button type="button" onClick={() => setEditingProduct(false)} className="p-1 text-slate-300 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleProductFormSubmit} className="p-6 space-y-4 text-xs max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">SKU Kodu *</label>
                  <input
                    type="text"
                    required
                    value={pSku}
                    onChange={(e) => setPSku(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Ürün Barkodu *</label>
                  <input
                    type="text"
                    required
                    value={pBarcode}
                    onChange={(e) => setPBarcode(e.target.value)}
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Teknik Parça Adı *</label>
                  <input
                    type="text"
                    required
                    value={pTechName}
                    onChange={(e) => setPTechName(e.target.value)}
                    placeholder="HEPA-H13-148x112"
                    className="w-full px-3 py-2 font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Ürün Adı *</label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Ana Kategori *</label>
                  <select
                    value={pCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value;
                      setPCategory(nextCat);
                      const found = CATEGORY_TREE.find((c) => c.name === nextCat);
                      if (found) setPSubCategory(found.subCategories[0]);
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
                  >
                    {CATEGORY_TREE.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Alt Kategori *</label>
                  <input
                    type="text"
                    required
                    value={pSubCategory}
                    onChange={(e) => setPSubCategory(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Uyumlu Marka ve Modeller</label>
                <input
                  type="text"
                  value={pBrand}
                  onChange={(e) => setPBrand(e.target.value)}
                  placeholder="Philips FC9925, Roborock S7, Arçelik..."
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">Ürün Açıklaması *</label>
                <textarea
                  required
                  rows={2}
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="space-y-3 p-3.5 bg-[#F6F7F9] border border-slate-200 rounded-lg">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Stok *</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={pStock}
                      onChange={(e) => setPStock(e.target.value)}
                      className="w-full px-2.5 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Min. Sipariş *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={pMinQty}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setPMinQty(raw);
                        const num = Math.max(1, Math.floor(Number(raw) || 1));
                        setPSaleType(num === 1 ? 'both' : 'wholesale');
                        setPStepQty(String(num >= 100 ? 25 : num >= 50 ? 10 : 1));
                        if (num > 1) setPWholesaleMinQty(String(num));
                      }}
                      className="w-full px-2.5 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Artış Adımı *</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={pStepQty}
                      onChange={(e) => setPStepQty(e.target.value)}
                      className="w-full px-2.5 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Satış Düzeni</label>
                    <select
                      value={pSaleType}
                      onChange={(e) => setPSaleType(e.target.value as SaleType)}
                      className="w-full px-2 py-2 bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="both">Perakende Açık &amp; Toptan</option>
                      <option value="wholesale">Toptan (Min. Adetli)</option>
                      <option value="retail">Sadece Perakende</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">Birim</label>
                    <input
                      type="text"
                      value={pUnit}
                      onChange={(e) => setPUnit(e.target.value)}
                      className="w-full px-2.5 py-2 bg-white border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/80 text-[11px]">
                  <span className="text-slate-600">
                    Hızlı Min. Adet: <strong className="text-[#11161F]">1</strong> seçildiğinde perakendeye açılır, <strong className="text-[#11161F]">10 / 50 / 100</strong> seçildiğinde toptan kuralı uygulanır.
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {[1, 10, 25, 50, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setPMinQty(String(preset));
                          setPSaleType(preset === 1 ? 'both' : 'wholesale');
                          setPStepQty(String(preset >= 100 ? 25 : preset >= 50 ? 10 : 1));
                          setPWholesaleMinQty(String(preset === 1 ? 10 : preset));
                        }}
                        className={`px-2 py-1 font-mono text-[11px] rounded border transition-colors ${
                          Number(pMinQty) === preset
                            ? 'bg-[#11161F] text-white border-[#11161F] font-semibold'
                            : 'bg-white text-slate-700 border-slate-300 hover:border-[#D95D1E]'
                        }`}
                      >
                        {preset === 1 ? 'Min 1 (Perakende)' : `Min ${preset}`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 bg-amber-50/60 border border-amber-200/80 rounded-lg">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Perakende Fiyat (TL) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    required
                    value={pRetailPrice}
                    onChange={(e) => setPRetailPrice(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Toptan Fiyat (TL) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    required
                    value={pWholesalePrice}
                    onChange={(e) => setPWholesalePrice(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Toptan Kademe Adedi *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={pWholesaleMinQty}
                    onChange={(e) => setPWholesaleMinQty(e.target.value)}
                    className="w-full px-3 py-2 font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1.5">Ürün Görseli Seçimi</label>
                <div className="flex flex-wrap gap-2">
                  {IMAGE_PRESETS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setPImageUrl(preset.url)}
                      className={`px-3 py-1.5 rounded-lg border text-xs transition-colors ${
                        pImageUrl === preset.url
                          ? 'border-[#D95D1E] bg-[#D95D1E]/10 text-[#11161F] font-semibold'
                          : 'border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingProduct(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  İptal
                </button>
                <button
                  type="submit"
                  disabled={busyId === 'product-form'}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] disabled:opacity-50 rounded-lg"
                >
                  {busyId === 'product-form' ? 'Kaydediliyor...' : 'Ürünü Kaydet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
