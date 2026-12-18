import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronRight,
  Lock,
  LogOut,
  Menu,
  ScanBarcode,
  Search,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { CATEGORY_TREE, IMG_HERO } from './data/catalogSeed';
import { useBotGuard } from './hooks/useBotGuard';
import { useStoreData } from './hooks/useStoreData';
import { AppView, CartItem, ProductWithOptionalPrice, SaleType } from './types/ecommerce';
import { smartSearchProducts } from './utils/smartSearch';
import { formatNumber } from './utils/format';
import { AuthModal } from './components/AuthModal';
import { BotVerificationModal } from './components/BotVerificationModal';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import { ProductCard } from './components/ProductCard';
import { ProductDetailModal } from './components/ProductDetailModal';
import { TrackingAndOrdersView } from './components/TrackingAndOrdersView';
import { AdminPanel } from './components/AdminPanel';

const QUICK_SEARCH_EXAMPLES = [
  'filtre',
  'Philips FC9925',
  'toz torbası',
  'Roborock şarj',
  'CBB60-16uF',
  'tahliye pompası',
];

const ADMIN_PATH = '/yonetim-paneli';

function isAdminRoutePath(pathname: string): boolean {
  const clean = pathname.toLowerCase().replace(/\/+$/, '');
  return clean === ADMIN_PATH || clean === '/yonetim' || clean === '/admin';
}

export default function App() {
  const store = useStoreData();
  const botGuard = useBotGuard();

  const [isPrivateAdminRoute, setIsPrivateAdminRoute] = useState<boolean>(() =>
    isAdminRoutePath(window.location.pathname)
  );
  const [view, setView] = useState<AppView>('catalog');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Catalog Filters & Search
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [selectedSubCategory, setSelectedSubCategory] = useState<string>('ALL');
  const [saleFilter, setSaleFilter] = useState<'all' | SaleType>('all');
  const [onlyInStock, setOnlyInStock] = useState(false);

  // Modals & Drawers
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<ProductWithOptionalPrice | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartToast, setCartToast] = useState('');

  // Sync browser history navigation (/ <-> /yonetim-paneli)
  useEffect(() => {
    const onPopState = () => {
      setIsPrivateAdminRoute(isAdminRoutePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToPrivateAdmin = () => {
    window.history.pushState({}, '', ADMIN_PATH);
    setIsPrivateAdminRoute(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToStorefront = () => {
    window.history.pushState({}, '', '/');
    setIsPrivateAdminRoute(false);
    setView('catalog');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Prompt phone completion right after Google login if profile is missing (on customer storefront)
  useEffect(() => {
    if (!isPrivateAdminRoute && store.needsProfileCompletion) {
      setAuthModalOpen(true);
    }
  }, [isPrivateAdminRoute, store.needsProfileCompletion]);

  const activeProducts = useMemo(() => store.products.filter((p) => p.active), [store.products]);

  const filteredCatalog = useMemo(() => {
    let list = activeProducts;

    if (selectedCategory !== 'ALL') {
      list = list.filter((p) => p.category === selectedCategory);
    }
    if (selectedSubCategory !== 'ALL') {
      list = list.filter((p) => p.subCategory === selectedSubCategory);
    }
    if (saleFilter === 'retail') {
      list = list.filter((p) => p.minOrderQty === 1);
    } else if (saleFilter === 'wholesale') {
      list = list.filter((p) => p.minOrderQty > 1);
    }
    if (onlyInStock) {
      list = list.filter((p) => p.stock >= p.minOrderQty);
    }

    return smartSearchProducts(list, activeQuery);
  }, [activeProducts, selectedCategory, selectedSubCategory, saleFilter, onlyInStock, activeQuery]);

  const totalCartLines = cart.length;
  const totalStockAvailable = useMemo(
    () => activeProducts.reduce((acc, p) => acc + p.stock, 0),
    [activeProducts]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    botGuard.guardAction('Katalog Arama', () => {
      setActiveQuery(searchInput);
    });
  };

  const handleQuickSearch = (term: string) => {
    setSearchInput(term);
    botGuard.guardAction(`"${term}" Araması`, () => {
      setSelectedCategory('ALL');
      setSelectedSubCategory('ALL');
      setActiveQuery(term);
    });
  };

  const handleSelectCategory = (cat: string, sub = 'ALL') => {
    botGuard.guardAction('Kategori Filtreleme', () => {
      setSelectedCategory(cat);
      setSelectedSubCategory(sub);
    });
  };

  const handleAddToCart = (product: ProductWithOptionalPrice, qty: number) => {
    if (!store.isMember) {
      setAuthModalOpen(true);
      return;
    }
    botGuard.guardAction(`${product.sku} Sepete Ekleme`, () => {
      setCart((prev) => {
        const existing = prev.find((i) => i.productId === product.id);
        if (existing) {
          const nextQty = Math.min(product.stock, existing.quantity + qty);
          return prev.map((i) => (i.productId === product.id ? { ...i, quantity: nextQty } : i));
        }
        return [...prev, { productId: product.id, quantity: Math.max(product.minOrderQty, qty) }];
      });
      setCartToast(`${product.name} (${formatNumber(qty)} ${product.unit}) sepete eklendi.`);
      setTimeout(() => setCartToast(''), 3200);
    });
  };

  const handleUpdateCartQty = (productId: string, qty: number) => {
    setCart((prev) => prev.map((item) => (item.productId === productId ? { ...item, quantity: qty } : item)));
  };

  const handleRemoveCartItem = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const handleOpenProductDetail = (product: ProductWithOptionalPrice) => {
    botGuard.guardAction(`${product.sku} Ürün Detayı`, () => {
      setSelectedProduct(product);
    });
  };

  // Dedicated Private Admin Portal (/yonetim-paneli) — completely separated from public storefront
  if (isPrivateAdminRoute) {
    return (
      <>
        <AdminPanel
          isAdmin={store.isAdmin}
          userEmail={store.firebaseUser?.email ?? null}
          authorizedAdmins={store.authorizedAdmins}
          products={store.products}
          carriers={store.carriers}
          orders={store.orders}
          onOpenAuth={() => setAuthModalOpen(true)}
          onLogout={store.logout}
          onReturnStorefront={navigateToStorefront}
          onSaveProduct={store.adminSaveProduct}
          onUpdateStock={store.adminUpdateStock}
          onUpdateMinOrderQty={store.adminUpdateMinOrderQty}
          onDeleteProduct={store.adminDeleteProduct}
          onSaveCarrier={store.adminSaveCarrier}
          onDeleteCarrier={store.adminDeleteCarrier}
          onUpdateOrder={store.adminUpdateOrder}
          onAddAuthorizedAdmin={store.adminAddAuthorizedAdmin}
          onRemoveAuthorizedAdmin={store.adminRemoveAuthorizedAdmin}
          onBatchImportProducts={store.adminBatchImportProducts}
        />

        {authModalOpen && (
          <AuthModal
            firebaseUser={store.firebaseUser}
            userProfile={store.userProfile}
            isAdmin={store.isAdmin}
            onClose={() => setAuthModalOpen(false)}
            onGoogleSignIn={store.signInWithGoogle}
            onEmailSignIn={store.signInWithEmail}
            onEmailRegister={store.registerWithEmail}
            onSaveProfile={store.saveMemberProfile}
            onBotHoneypotTriggered={() => {
              setAuthModalOpen(false);
              botGuard.guardAction('Yetkili Giriş Doğrulaması', () => setAuthModalOpen(true), {
                force: true,
                reason: 'suspicious_form',
              });
            }}
          />
        )}

        {botGuard.challenge && (
          <BotVerificationModal
            reason={botGuard.challenge.reason}
            actionLabel={botGuard.challenge.actionLabel}
            onSuccess={botGuard.completeChallenge}
            onCancel={botGuard.cancelChallenge}
          />
        )}
      </>
    );
  }

  // Public Storefront Navigation (STRICTLY customer-facing; no Admin link exposed)
  const navItems: { id: AppView; label: string }[] = [
    { id: 'catalog', label: 'Katalog' },
    { id: 'tracking', label: 'Kargo Takip' },
    { id: 'orders', label: 'Siparişlerim' },
  ];

  const activeCarriersList = store.carriers.filter((c) => c.active);

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-[#11161F]">
      {/* Strict 3-Zone Top Bar Contract (Customer-Only Storefront) */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-sm border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              setView('catalog');
              setMobileMenuOpen(false);
            }}
            className="text-lg font-bold tracking-tight text-[#11161F] font-display whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D95D1E] rounded"
          >
            Nevcanoğlu Elektrik
          </button>

          {/* Zone 2: Clean Single-Line Customer Navigation Links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Ana menü">
            {navItems.map((item) => {
              const isActive = view === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setView(item.id)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                    isActive
                      ? 'text-[#11161F] border-[#D95D1E] font-semibold'
                      : 'border-transparent hover:text-[#11161F] hover:border-slate-300'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            {store.isMember ? (
              <button
                type="button"
                onClick={() => setCartOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span className="tabular-nums">Sepet ({totalCartLines})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#11161F] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5" />
                Üye Girişi
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 text-slate-700 hover:text-[#11161F] rounded-lg"
              aria-label="Menüyü aç"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Nav Drawer */}
        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-b border-slate-200 px-4 py-3 flex flex-col gap-1 shadow-lg">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`text-left px-3 py-2.5 text-sm font-medium rounded-lg ${
                  view === item.id ? 'bg-slate-100 text-[#11161F] font-semibold' : 'text-slate-600'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Cart Add Toast */}
      {cartToast && (
        <div className="fixed bottom-5 right-5 z-40 max-w-sm bg-[#11161F] text-white px-4 py-3 rounded-xl shadow-xl border border-slate-700 flex items-center justify-between gap-4 no-print">
          <p className="text-xs font-medium">{cartToast}</p>
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="text-xs font-semibold text-[#EA6A20] hover:underline whitespace-nowrap shrink-0"
          >
            Sepete Git
          </button>
        </div>
      )}

      {/* MAIN STOREFRONT VIEW ROUTING */}
      <main className="flex-1">
        {view === 'catalog' && (
          <>
            {/* SECTION 1: Architectural Split Storefront Hero */}
            <section className="bg-[#11161F] text-white border-b border-slate-800">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
                  <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
                    <div className="space-y-4">
                      <p className="text-xs font-medium text-slate-300 tracking-wide">
                        İkitelli Konteyner Deposu · Toptan &amp; Perakende Yedek Parça
                      </p>
                      <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold font-display leading-[1.12] tracking-tight [text-wrap:balance]">
                        Elektrik ve Tamir Parçalarında Doğrudan Depo Stoğu
                      </h1>
                      <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
                        Süpürge torbasından robot süpürge şarj istasyonuna, H13 HEPA filtreden çamaşır makinesi pompasına kadar toptan ve perakende tek katalog. Anlık stok görünür, fiyatlar e-posta ve telefon üyeliği ile anında açılır.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <a
                        href="#katalog-alani"
                        className="px-5 py-3 text-sm font-semibold text-white bg-[#D95D1E] hover:bg-[#BF4F16] rounded-lg transition-colors whitespace-nowrap"
                      >
                        Kataloğu İncele
                      </a>
                      {!store.isMember && (
                        <button
                          type="button"
                          onClick={() => setAuthModalOpen(true)}
                          className="px-5 py-3 text-sm font-semibold text-white border border-slate-600 hover:border-slate-400 rounded-lg transition-colors whitespace-nowrap"
                        >
                          Üye Ol ve Fiyatları Aç
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-3 gap-4 pt-5 border-t border-slate-800 text-xs">
                      <div>
                        <p className="font-mono text-lg font-bold text-white tabular-nums">
                          {formatNumber(totalStockAvailable)}+
                        </p>
                        <p className="text-slate-400 mt-0.5">Hazır Konteyner Stoğu</p>
                      </div>
                      <div>
                        <p className="font-mono text-lg font-bold text-white tabular-nums">500–1000</p>
                        <p className="text-slate-400 mt-0.5">Ölçeklenebilir Kalem Yapısı</p>
                      </div>
                      <div>
                        <p className="font-mono text-lg font-bold text-white tabular-nums">
                          {activeCarriersList.length} Firma
                        </p>
                        <p className="text-slate-400 mt-0.5">Barkodlu Kargo Çıkışı</p>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-6">
                    <div className="h-full min-h-[260px] lg:min-h-[360px] rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
                      <img
                        src={IMG_HERO}
                        alt="Nevcanoğlu Elektrik yedek parça koleksiyonu: bakır sargılı motor, HEPA filtre, rezistans, kömür ve robot şarj istasyonu"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* SECTION 2: Smart Search + Member Workspace Bar + Branching Catalog */}
            <section id="katalog-alani" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
              {/* Smart Search & Account Status Bar */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <form onSubmit={handleSearchSubmit} className="flex-1 flex flex-col sm:flex-row gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                      <input
                        type="text"
                        value={searchInput}
                        onChange={(e) => {
                          setSearchInput(e.target.value);
                          if (e.target.value === '') setActiveQuery('');
                        }}
                        placeholder="Teknik kod (HEPA-H13, CBB60-16uF), marka/model (Philips FC9925, Roborock) veya genel ad (filtre, torba)..."
                        className="w-full pl-10 pr-9 py-3 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#D95D1E]"
                      />
                      {searchInput && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchInput('');
                            setActiveQuery('');
                          }}
                          className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
                          aria-label="Aramayı temizle"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                    <button
                      type="submit"
                      className="px-6 py-3 text-sm font-semibold text-white bg-[#11161F] hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      Parça Ara
                    </button>
                  </form>

                  {/* Account / Pricing Gate Strip (Admin shortcut rendered ONLY when signed in as verified Admin) */}
                  <div className="flex items-center justify-between lg:justify-end gap-3 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100 shrink-0">
                    {store.isMember ? (
                      <div className="flex flex-wrap items-center gap-3 text-xs">
                        <button
                          type="button"
                          onClick={() => setAuthModalOpen(true)}
                          className="inline-flex items-center gap-1.5 text-emerald-800 font-semibold hover:underline"
                        >
                          <UserCheck className="w-4 h-4" />
                          <span className="max-w-[150px] truncate">
                            {store.userProfile?.fullName || store.firebaseUser?.email}
                          </span>
                        </button>
                        {store.isAdmin && (
                          <>
                            <span className="text-slate-300">|</span>
                            <button
                              type="button"
                              onClick={navigateToPrivateAdmin}
                              className="inline-flex items-center gap-1 text-[#D95D1E] font-semibold hover:underline whitespace-nowrap"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              Yönetim Portalı
                            </button>
                          </>
                        )}
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => void store.logout()}
                          className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-700 transition-colors whitespace-nowrap"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Çıkış
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setAuthModalOpen(true)}
                        className="inline-flex items-center gap-2 text-xs font-semibold text-[#D95D1E] hover:underline whitespace-nowrap"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        Fiyatlar gizli · Üye girişi ile hemen açın
                      </button>
                    )}
                  </div>
                </div>

                {/* Quick Technical & General Search Examples */}
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
                  <span>Hızlı aramalar:</span>
                  {QUICK_SEARCH_EXAMPLES.map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => handleQuickSearch(term)}
                      className="text-slate-700 hover:text-[#D95D1E] underline decoration-slate-300 underline-offset-4 transition-colors"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>

              {/* Approximate Match Banner */}
              {activeQuery && filteredCatalog.isApproximate && (
                <div className="px-5 py-3.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
                  <p>
                    <strong className="font-semibold">"{activeQuery}"</strong> için birebir teknik eşleşme bulunamadı — aramanıza en yakın yedek parçalar aşağıda sıralandı.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setActiveQuery('');
                    }}
                    className="font-semibold underline whitespace-nowrap shrink-0"
                  >
                    Tüm Kataloğu Göster
                  </button>
                </div>
              )}

              {/* Workspace Grid: Left Hierarchical Category Rail + Right Product Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <aside className="lg:col-span-3 bg-white border border-slate-200 rounded-xl p-5 space-y-5 lg:sticky lg:top-20">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#11161F] font-display">
                      <SlidersHorizontal className="w-4 h-4 text-[#D95D1E]" />
                      Kategori Dalları
                    </div>
                    {(selectedCategory !== 'ALL' || saleFilter !== 'all' || onlyInStock) && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategory('ALL');
                          setSelectedSubCategory('ALL');
                          setSaleFilter('all');
                          setOnlyInStock(false);
                        }}
                        className="text-[11px] font-medium text-[#D95D1E] hover:underline"
                      >
                        Sıfırla
                      </button>
                    )}
                  </div>

                  {/* Sale Type Segmented Filter */}
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-slate-500">Satış Düzeni</p>
                    <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                      {(
                        [
                          { id: 'all', label: 'Tümü' },
                          { id: 'retail', label: '1 Adet+' },
                          { id: 'wholesale', label: 'Toptan' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            botGuard.guardAction('Satış Tipi Filtresi', () => setSaleFilter(opt.id))
                          }
                          className={`py-1.5 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap ${
                            saleFilter === opt.id
                              ? 'bg-white text-[#11161F] shadow-sm'
                              : 'text-slate-600 hover:text-[#11161F]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Category Branches */}
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => handleSelectCategory('ALL', 'ALL')}
                      className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg transition-colors ${
                        selectedCategory === 'ALL'
                          ? 'bg-[#11161F] text-white font-semibold'
                          : 'text-slate-700 hover:bg-slate-100 font-medium'
                      }`}
                    >
                      <span>Tüm Yedek Parçalar</span>
                      <span className="font-mono tabular-nums text-[11px] opacity-80">
                        {activeProducts.length}
                      </span>
                    </button>

                    <div className="space-y-3 pt-1">
                      {CATEGORY_TREE.map((branch) => {
                        const branchCount = activeProducts.filter((p) => p.category === branch.name).length;
                        const branchSelected = selectedCategory === branch.name;
                        return (
                          <div key={branch.name} className="space-y-1">
                            <button
                              type="button"
                              onClick={() => handleSelectCategory(branch.name, 'ALL')}
                              className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg transition-colors ${
                                branchSelected && selectedSubCategory === 'ALL'
                                  ? 'bg-[#D95D1E]/10 text-[#D95D1E] font-semibold'
                                  : 'text-[#11161F] hover:bg-slate-100 font-semibold'
                              }`}
                            >
                              <span className="truncate text-left">{branch.name}</span>
                              <span className="font-mono text-[11px] text-slate-500 tabular-nums shrink-0">
                                {branchCount}
                              </span>
                            </button>

                            <div className="pl-3 space-y-0.5">
                              {branch.subCategories.map((sub) => {
                                const subCount = activeProducts.filter(
                                  (p) => p.category === branch.name && p.subCategory === sub
                                ).length;
                                const subSelected = branchSelected && selectedSubCategory === sub;
                                return (
                                  <button
                                    key={sub}
                                    type="button"
                                    onClick={() => handleSelectCategory(branch.name, sub)}
                                    className={`w-full flex items-center justify-between px-2.5 py-1.5 text-xs rounded-md transition-colors ${
                                      subSelected
                                        ? 'text-[#D95D1E] font-semibold bg-[#D95D1E]/5'
                                        : 'text-slate-600 hover:text-[#11161F] hover:bg-slate-50'
                                    }`}
                                  >
                                    <span className="inline-flex items-center gap-1.5 truncate">
                                      <ChevronRight className="w-3 h-3 shrink-0 opacity-60" />
                                      <span className="truncate">{sub}</span>
                                    </span>
                                    <span className="font-mono text-[11px] text-slate-400 tabular-nums shrink-0">
                                      {subCount}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <label className="flex items-center gap-2 pt-3 border-t border-slate-200 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={onlyInStock}
                      onChange={(e) => setOnlyInStock(e.target.checked)}
                      className="accent-[#D95D1E]"
                    />
                    Yalnızca stokta olanları göster
                  </label>
                </aside>

                <div className="lg:col-span-9 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-[#11161F] font-display">
                        {selectedSubCategory !== 'ALL'
                          ? selectedSubCategory
                          : selectedCategory !== 'ALL'
                          ? selectedCategory
                          : activeQuery
                          ? `"${activeQuery}" Arama Sonuçları`
                          : 'Konteyner Çıkışlı Yedek Parça Kataloğu'}
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        {filteredCatalog.items.length} ürün gösteriliyor · Minimum adetler ürüne göre yönetilir
                      </p>
                    </div>
                  </div>

                  {store.loadingCatalog ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <div key={n} className="bg-white border border-slate-200 rounded-xl h-96 animate-pulse" />
                      ))}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                      {filteredCatalog.items.map((product) => (
                        <ProductCard
                          key={product.id}
                          product={product}
                          isMember={store.isMember}
                          onOpenDetail={handleOpenProductDetail}
                          onOpenAuth={() => setAuthModalOpen(true)}
                          onAddToCart={handleAddToCart}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* SECTION 3: Logistics, Barcode & Security Guarantees */}
            <section className="bg-white border-t border-slate-200 py-14">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-8">
                <div className="space-y-2.5">
                  <Truck className="w-6 h-6 text-[#D95D1E]" />
                  <h3 className="text-base font-bold text-[#11161F] font-display">
                    Anlaşmalı Kargo Ağı
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Aktif kargo seçenekleri: {activeCarriersList.map((c) => c.name).join(', ')}. Hızlı sevkiyat ve barkodlu takip imkanı.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <ScanBarcode className="w-6 h-6 text-[#D95D1E]" />
                  <h3 className="text-base font-bold text-[#11161F] font-display">
                    Otomatik Barkod &amp; E-posta Takibi
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Her siparişe özel sevkiyat barkodu üretilir. Depodan kargoya verilen her adım müşteriye e-posta bildirimi ile iletilir ve barkod ekranından izlenir.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <ShieldCheck className="w-6 h-6 text-[#D95D1E]" />
                  <h3 className="text-base font-bold text-[#11161F] font-display">
                    Üyelere Özel Fiyat &amp; Bot Koruması
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Fiyat verileri doğrulanmış üye profili olmadan gizlenir; periyodik ve hızlı işlem bot koruması stok güvenliğini korur.
                  </p>
                </div>
              </div>
            </section>
          </>
        )}

        {(view === 'tracking' || view === 'orders') && (
          <TrackingAndOrdersView
            mode={view}
            isSignedIn={Boolean(store.firebaseUser)}
            orders={store.orders}
            carriers={store.carriers}
            loadingOrders={store.loadingOrders}
            onOpenAuth={() => setAuthModalOpen(true)}
            onLookupTracking={store.lookupTrackingCode}
            onFetchOrderDetails={store.fetchOrderDetails}
            onCancelOrder={store.cancelPendingOrder}
            onGuardedAction={botGuard.guardAction}
          />
        )}
      </main>

      {/* Clean Customer-Only Footer (No Admin link exposed) */}
      <footer className="bg-[#11161F] text-slate-400 border-t border-slate-800 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display font-semibold text-white">Nevcanoğlu Elektrik</span>
            <span aria-hidden="true">·</span>
            <span>Toptan &amp; Perakende Elektrik ve Beyaz Eşya Yedek Parça</span>
          </div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => setView('catalog')} className="hover:text-white transition-colors">
              Katalog
            </button>
            <button type="button" onClick={() => setView('tracking')} className="hover:text-white transition-colors">
              Barkod Takip
            </button>
            <button type="button" onClick={() => setView('orders')} className="hover:text-white transition-colors">
              Siparişlerim
            </button>
          </div>
        </div>
      </footer>

      {/* MODALS & DRAWERS */}
      {authModalOpen && (
        <AuthModal
          firebaseUser={store.firebaseUser}
          userProfile={store.userProfile}
          isAdmin={store.isAdmin}
          onClose={() => setAuthModalOpen(false)}
          onGoogleSignIn={store.signInWithGoogle}
          onEmailSignIn={store.signInWithEmail}
          onEmailRegister={store.registerWithEmail}
          onSaveProfile={store.saveMemberProfile}
          onBotHoneypotTriggered={() => {
            setAuthModalOpen(false);
            botGuard.guardAction('Üyelik Formu Doğrulaması', () => setAuthModalOpen(true), {
              force: true,
              reason: 'suspicious_form',
            });
          }}
        />
      )}

      {selectedProduct && (
        <ProductDetailModal
          product={selectedProduct}
          isMember={store.isMember}
          onClose={() => setSelectedProduct(null)}
          onOpenAuth={() => setAuthModalOpen(true)}
          onAddToCart={handleAddToCart}
        />
      )}

      <CartCheckoutDrawer
        open={cartOpen}
        cart={cart}
        products={store.products}
        carriers={store.carriers}
        userProfile={store.userProfile}
        userEmail={store.firebaseUser?.email ?? null}
        isMember={store.isMember}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onClearCart={() => setCart([])}
        onOpenAuth={() => {
          setCartOpen(false);
          setAuthModalOpen(true);
        }}
        onPlaceOrder={store.placeOrder}
        onNavigateOrders={() => setView('orders')}
        onBotHoneypotTriggered={() => {
          setCartOpen(false);
          botGuard.guardAction('Sipariş Güvenlik Doğrulaması', () => setCartOpen(true), {
            force: true,
            reason: 'suspicious_form',
          });
        }}
      />

      {botGuard.challenge && (
        <BotVerificationModal
          reason={botGuard.challenge.reason}
          actionLabel={botGuard.challenge.actionLabel}
          onSuccess={botGuard.completeChallenge}
          onCancel={botGuard.cancelChallenge}
        />
      )}
    </div>
  );
}
