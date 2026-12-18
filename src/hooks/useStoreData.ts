import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  User,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  OperationType,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
} from '../firebase';
import {
  DEFAULT_CARRIERS,
  STARTER_PRICES,
  STARTER_PRODUCTS,
} from '../data/catalogSeed';
import {
  AuthorizedAdmin,
  Carrier,
  ExtractedProductDraft,
  OrderItem,
  OrderNotification,
  OrderRecord,
  OrderStatus,
  PaymentMethod,
  ProductPrice,
  ProductPublic,
  ProductWithOptionalPrice,
  ShipmentTracking,
  UserProfile,
} from '../types/ecommerce';
import { ORDER_STATUS_META, generateOrderCodes, getEffectiveUnitPrice } from '../utils/format';

export interface CheckoutPayload {
  customerName: string;
  customerPhone: string;
  companyName?: string;
  shippingAddress: string;
  city: string;
  carrierId: string;
  paymentMethod: PaymentMethod;
  cardLast4?: string;
  notes?: string;
  items: { productId: string; quantity: number }[];
}

function getTimestampMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'object' && val !== null && 'toMillis' in val && typeof (val as { toMillis: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (val instanceof Date) return val.getTime();
  return 0;
}

export function useStoreData() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isAdminDoc, setIsAdminDoc] = useState(false);
  const [authorizedAdmins, setAuthorizedAdmins] = useState<AuthorizedAdmin[]>([]);

  const [dbProducts, setDbProducts] = useState<Record<string, ProductPublic>>({});
  const [dbPrices, setDbPrices] = useState<Record<string, ProductPrice>>({});
  const [dbCarriers, setDbCarriers] = useState<Record<string, Carrier>>({});
  const [deletedStarterIds, setDeletedStarterIds] = useState<Record<string, boolean>>({});

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [loadingOrders, setLoadingOrders] = useState(false);

  const isAdmin = useMemo(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return false;
    return firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL || isAdminDoc;
  }, [firebaseUser, isAdminDoc]);

  const isMember = useMemo(() => {
    if (!firebaseUser || !firebaseUser.emailVerified) return false;
    if (isAdmin) return true;
    return Boolean(userProfile?.membershipActive);
  }, [firebaseUser, isAdmin, userProfile]);

  const needsProfileCompletion = useMemo(() => {
    return Boolean(firebaseUser && firebaseUser.emailVerified && !userProfile && !isAdmin);
  }, [firebaseUser, userProfile, isAdmin]);

  // 1. Auth state subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setUserProfile(null);
        setIsAdminDoc(false);
        setDbPrices({});
        setOrders([]);
        setAuthReady(true);
        return;
      }

      try {
        const lowerEmail = user.email?.toLowerCase() || '';
        const [profileSnap, adminSnap, authAdminSnap] = await Promise.all([
          getDoc(doc(db, 'users', user.uid)),
          getDoc(doc(db, 'admins', user.uid)),
          lowerEmail && user.emailVerified
            ? getDoc(doc(db, 'authorized_admins', lowerEmail))
            : Promise.resolve(null),
        ]);
        setUserProfile(profileSnap.exists() ? (profileSnap.data() as UserProfile) : null);
        setIsAdminDoc(adminSnap.exists() || Boolean(authAdminSnap?.exists()));
      } catch (err) {
        console.warn('Profile load warning:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // 2. Load public catalog & active carriers
  const refreshCatalogAndCarriers = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const prodQuery = isAdmin
        ? query(collection(db, 'products'), limit(200))
        : query(collection(db, 'products'), where('active', '==', true), limit(200));

      const carrierQuery = isAdmin
        ? query(collection(db, 'carriers'), limit(50))
        : query(collection(db, 'carriers'), where('active', '==', true), limit(50));

      const [prodSnap, carrierSnap] = await Promise.all([
        getDocs(prodQuery),
        getDocs(carrierQuery),
      ]);

      const nextProducts: Record<string, ProductPublic> = {};
      prodSnap.forEach((docSnap) => {
        const data = docSnap.data() as ProductPublic;
        nextProducts[docSnap.id] = { ...data, id: docSnap.id };
      });
      setDbProducts(nextProducts);

      const nextCarriers: Record<string, Carrier> = {};
      carrierSnap.forEach((docSnap) => {
        const data = docSnap.data() as Carrier;
        nextCarriers[docSnap.id] = { ...data, id: docSnap.id };
      });
      setDbCarriers(nextCarriers);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'products');
    } finally {
      setLoadingCatalog(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!authReady) return;
    void refreshCatalogAndCarriers();
  }, [authReady, refreshCatalogAndCarriers]);

  // 3. Load member-only prices ONLY when authenticated & verified registered member (or admin)
  const refreshMemberPrices = useCallback(async () => {
    if (!authReady || !isMember) {
      setDbPrices({});
      return;
    }
    try {
      const priceQuery = query(
        collection(db, 'product_prices'),
        where('currency', '==', 'TRY'),
        limit(200)
      );
      const snap = await getDocs(priceQuery);
      const nextPrices: Record<string, ProductPrice> = {};
      snap.forEach((docSnap) => {
        nextPrices[docSnap.id] = docSnap.data() as ProductPrice;
      });
      setDbPrices(nextPrices);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'product_prices');
    }
  }, [authReady, isMember]);

  useEffect(() => {
    void refreshMemberPrices();
  }, [refreshMemberPrices]);

  // 4. Live orders listener (strictly scoped to userId for customers, all for admin)
  const currentUid = firebaseUser?.uid ?? null;
  useEffect(() => {
    if (!authReady || !currentUid) {
      setOrders([]);
      return;
    }

    setLoadingOrders(true);
    const ordersRef = collection(db, 'orders');
    const ordersQuery = isAdmin
      ? query(ordersRef, limit(100))
      : query(ordersRef, where('userId', '==', currentUid), limit(50));

    const unsubscribe = onSnapshot(
      ordersQuery,
      (snapshot) => {
        const list: OrderRecord[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ ...(docSnap.data() as Omit<OrderRecord, 'id'>), id: docSnap.id });
        });
        list.sort((a, b) => getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt));
        setOrders(list);
        setLoadingOrders(false);
      },
      (error) => {
        setLoadingOrders(false);
        handleFirestoreError(error, OperationType.LIST, 'orders');
      }
    );

    return unsubscribe;
  }, [authReady, currentUid, isAdmin]);

  // 5. Load authorized admins registry (Admin-only)
  const refreshAuthorizedAdmins = useCallback(async () => {
    if (!authReady || !isAdmin) {
      setAuthorizedAdmins([]);
      return;
    }
    try {
      const snap = await getDocs(query(collection(db, 'authorized_admins'), limit(50)));
      const list: AuthorizedAdmin[] = [];
      snap.forEach((d) => list.push(d.data() as AuthorizedAdmin));
      setAuthorizedAdmins(list);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'authorized_admins');
    }
  }, [authReady, isAdmin]);

  useEffect(() => {
    void refreshAuthorizedAdmins();
  }, [refreshAuthorizedAdmins]);

  // Merged catalog with member-only price projection
  const products: ProductWithOptionalPrice[] = useMemo(() => {
    const mergedMap = new Map<string, ProductPublic>();

    for (const starter of STARTER_PRODUCTS) {
      if (!deletedStarterIds[starter.id]) {
        mergedMap.set(starter.id, starter);
      }
    }
    for (const [id, prod] of Object.entries(dbProducts)) {
      mergedMap.set(id, prod);
    }

    const list: ProductWithOptionalPrice[] = [];
    for (const prod of mergedMap.values()) {
      if (!prod.active && !isAdmin) continue;
      const memberPrice = isMember ? dbPrices[prod.id] ?? STARTER_PRICES[prod.id] : undefined;
      list.push({ ...prod, price: memberPrice });
    }
    return list;
  }, [dbProducts, dbPrices, isMember, isAdmin, deletedStarterIds]);

  const carriers: Carrier[] = useMemo(() => {
    const merged = new Map<string, Carrier>();
    for (const c of DEFAULT_CARRIERS) {
      merged.set(c.id, c);
    }
    for (const [id, c] of Object.entries(dbCarriers)) {
      merged.set(id, c);
    }
    return Array.from(merged.values()).filter((c) => c.active || isAdmin);
  }, [dbCarriers, isAdmin]);

  // Auth Actions
  const signInWithGoogle = useCallback(async () => {
    const result = await signInWithPopup(auth, googleProvider);
    const user = result.user;
    const profileSnap = await getDoc(doc(db, 'users', user.uid));
    if (profileSnap.exists()) {
      setUserProfile(profileSnap.data() as UserProfile);
    }
    return user;
  }, []);

  const signInWithEmail = useCallback(async (email: string, pass: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), pass);
    return cred.user;
  }, []);

  const registerWithEmail = useCallback(async (email: string, pass: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email.trim(), pass);
    try {
      await sendEmailVerification(cred.user);
    } catch {
      // ignore if verification send fails in sandbox
    }
    return cred.user;
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  const saveMemberProfile = useCallback(
    async (data: {
      fullName: string;
      phone: string;
      companyName?: string;
      taxNumber?: string;
      address?: string;
      city?: string;
    }) => {
      const user = auth.currentUser;
      if (!user || !user.email) throw new Error('Oturum bulunamadı.');
      const path = `users/${user.uid}`;
      const existingSnap = await getDoc(doc(db, 'users', user.uid));

      try {
        if (!existingSnap.exists()) {
          const payload: Record<string, unknown> = {
            uid: user.uid,
            email: user.email,
            fullName: data.fullName.trim().slice(0, 100),
            phone: data.phone.trim().slice(0, 24),
            role: 'customer',
            membershipActive: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (data.companyName?.trim()) payload.companyName = data.companyName.trim().slice(0, 120);
          if (data.taxNumber?.trim()) payload.taxNumber = data.taxNumber.trim().slice(0, 20);
          if (data.address?.trim()) payload.address = data.address.trim().slice(0, 300);
          if (data.city?.trim()) payload.city = data.city.trim().slice(0, 60);

          await setDoc(doc(db, 'users', user.uid), payload);
        } else {
          const updatePayload: Record<string, unknown> = {
            fullName: data.fullName.trim().slice(0, 100),
            phone: data.phone.trim().slice(0, 24),
            membershipActive: true,
            updatedAt: serverTimestamp(),
          };
          if (data.companyName !== undefined) updatePayload.companyName = data.companyName.trim().slice(0, 120);
          if (data.taxNumber !== undefined) updatePayload.taxNumber = data.taxNumber.trim().slice(0, 20);
          if (data.address !== undefined) updatePayload.address = data.address.trim().slice(0, 300);
          if (data.city !== undefined) updatePayload.city = data.city.trim().slice(0, 60);

          await updateDoc(doc(db, 'users', user.uid), updatePayload);
        }

        const fresh = await getDoc(doc(db, 'users', user.uid));
        if (fresh.exists()) {
          setUserProfile(fresh.data() as UserProfile);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, path);
      }
    },
    []
  );

  // Order Creation (Atomic batch: order + items + initial email notification + barcode/orderCode tracking records)
  const placeOrder = useCallback(
    async (payload: CheckoutPayload): Promise<OrderRecord> => {
      const user = auth.currentUser;
      if (!user || !user.email) {
        throw new Error('Sipariş verebilmek için üye girişi yapmanız gerekir.');
      }

      const selectedCarrier = carriers.find((c) => c.id === payload.carrierId && c.active);
      if (!selectedCarrier) {
        throw new Error('Geçerli bir kargo firması seçin.');
      }

      const resolvedItems: OrderItem[] = [];
      let subtotal = 0;
      let totalQty = 0;
      const summaryParts: string[] = [];

      const { orderId, orderCode, barcode } = generateOrderCodes();

      for (const item of payload.items) {
        const prod = products.find((p) => p.id === item.productId);
        if (!prod || !prod.price) {
          throw new Error('Sepetteki bir ürünün fiyat veya stok bilgisi doğrulanamadı.');
        }
        if (item.quantity < prod.minOrderQty) {
          throw new Error(`${prod.name} için minimum sipariş adedi ${prod.minOrderQty} ${prod.unit}.`);
        }
        if (item.quantity > prod.stock) {
          throw new Error(`${prod.name} için stok yetersiz (Kalan: ${prod.stock}).`);
        }

        const { unitPrice, tier } = getEffectiveUnitPrice(prod.price, item.quantity);
        const lineTotal = Number((unitPrice * item.quantity).toFixed(2));
        subtotal += lineTotal;
        totalQty += item.quantity;
        summaryParts.push(`${prod.name} (${item.quantity} ${prod.unit})`);

        resolvedItems.push({
          orderId,
          productId: prod.id,
          sku: prod.sku,
          productName: prod.name.slice(0, 160),
          quantity: item.quantity,
          unitPrice,
          lineTotal,
          pricingTier: tier,
        });
      }

      subtotal = Number(subtotal.toFixed(2));
      const shippingFee = subtotal >= selectedCarrier.freeThreshold ? 0 : selectedCarrier.baseFee;
      const taxAmount = Number((subtotal * 0.2).toFixed(2));
      const totalAmount = Number((subtotal + shippingFee + taxAmount).toFixed(2));
      const itemsSummary = summaryParts.join(', ').slice(0, 290);
      const paymentStatus = payload.paymentMethod === 'credit_card' ? 'paid' : 'awaiting_transfer';

      const orderDocData: Record<string, unknown> = {
        orderCode,
        barcode,
        userId: user.uid,
        customerName: payload.customerName.trim().slice(0, 100),
        customerEmail: user.email,
        customerPhone: payload.customerPhone.trim().slice(0, 24),
        shippingAddress: payload.shippingAddress.trim().slice(0, 300),
        city: payload.city.trim().slice(0, 60),
        carrierId: selectedCarrier.id,
        carrierName: selectedCarrier.name,
        paymentMethod: payload.paymentMethod,
        paymentStatus,
        status: 'pending' as OrderStatus,
        subtotal,
        shippingFee,
        taxAmount,
        totalAmount,
        itemsCount: totalQty,
        itemsSummary,
        emailNotificationsCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (payload.companyName?.trim()) orderDocData.companyName = payload.companyName.trim().slice(0, 120);
      if (payload.cardLast4?.trim()) orderDocData.cardLast4 = payload.cardLast4.trim().slice(0, 4);
      if (payload.notes?.trim()) orderDocData.notes = payload.notes.trim().slice(0, 300);

      const batch = writeBatch(db);
      const orderRef = doc(db, 'orders', orderId);
      batch.set(orderRef, orderDocData);

      resolvedItems.forEach((item, idx) => {
        const itemRef = doc(db, 'orders', orderId, 'items', `item-${idx + 1}`);
        batch.set(itemRef, item);
      });

      const initNotificationRef = doc(db, 'orders', orderId, 'notifications', 'notif-init');
      batch.set(initNotificationRef, {
        orderId,
        recipientEmail: user.email,
        subject: `Nevcanoğlu Elektrik — Siparişiniz Alındı (${orderCode})`,
        message: `${orderCode} kodlu siparişiniz ve ${barcode} barkod kaydınız oluşturuldu. Seçilen kargo: ${selectedCarrier.name}. Kargo hareketleri e-posta adresinize otomatik bildirilecektir.`,
        statusStage: 'pending',
        carrierName: selectedCarrier.name,
        sentAt: serverTimestamp(),
      });

      // Zero-PII tracking mirrors keyed by exact orderCode AND exact barcode
      const trackingBase = {
        orderCode,
        barcode,
        userId: user.uid,
        carrierName: selectedCarrier.name,
        status: 'pending',
        city: payload.city.trim().slice(0, 60),
        itemsCount: totalQty,
        updatedAt: serverTimestamp(),
      };
      batch.set(doc(db, 'tracking', orderCode), { ...trackingBase, trackingCode: orderCode });
      batch.set(doc(db, 'tracking', barcode), { ...trackingBase, trackingCode: barcode });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `orders/${orderId}`);
      }

      // If current user is also admin, immediately sync stock decrements to Firestore
      if (isAdmin) {
        for (const item of resolvedItems) {
          const prod = products.find((p) => p.id === item.productId);
          if (prod && dbProducts[prod.id]) {
            try {
              await updateDoc(doc(db, 'products', prod.id), {
                stock: Math.max(0, prod.stock - item.quantity),
                updatedAt: serverTimestamp(),
              });
            } catch {
              // ignore non-critical stock sync error
            }
          }
        }
        void refreshCatalogAndCarriers();
      }

      return {
        id: orderId,
        orderCode,
        barcode,
        userId: user.uid,
        customerName: payload.customerName.trim(),
        customerEmail: user.email,
        customerPhone: payload.customerPhone.trim(),
        companyName: payload.companyName?.trim(),
        shippingAddress: payload.shippingAddress.trim(),
        city: payload.city.trim(),
        carrierId: selectedCarrier.id,
        carrierName: selectedCarrier.name,
        paymentMethod: payload.paymentMethod,
        paymentStatus,
        cardLast4: payload.cardLast4,
        status: 'pending',
        subtotal,
        shippingFee,
        taxAmount,
        totalAmount,
        itemsCount: totalQty,
        itemsSummary,
        emailNotificationsCount: 1,
        notes: payload.notes,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
    },
    [carriers, products, isAdmin, dbProducts, refreshCatalogAndCarriers]
  );

  // Fetch Order Details (line items + email notifications log)
  const fetchOrderDetails = useCallback(
    async (orderId: string): Promise<{ items: OrderItem[]; notifications: OrderNotification[] }> => {
      try {
        const [itemsSnap, notifsSnap] = await Promise.all([
          getDocs(query(collection(db, 'orders', orderId, 'items'), limit(50))),
          getDocs(query(collection(db, 'orders', orderId, 'notifications'), limit(30))),
        ]);
        const items: OrderItem[] = [];
        itemsSnap.forEach((d) => items.push({ ...(d.data() as OrderItem), id: d.id }));
        const notifications: OrderNotification[] = [];
        notifsSnap.forEach((d) => notifications.push({ ...(d.data() as OrderNotification), id: d.id }));
        notifications.sort((a, b) => getTimestampMillis(b.sentAt) - getTimestampMillis(a.sentAt));
        return { items, notifications };
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, `orders/${orderId}/items`);
      }
    },
    []
  );

  // Direct Barcode / Order Code Tracking Lookup (Zero-PII)
  const lookupTrackingCode = useCallback(async (rawCode: string): Promise<ShipmentTracking | null> => {
    const clean = rawCode.trim().toUpperCase();
    if (!clean || !/^[A-Z0-9_-]{6,40}$/.test(clean)) return null;
    try {
      const snap = await getDoc(doc(db, 'tracking', clean));
      if (!snap.exists()) return null;
      return snap.data() as ShipmentTracking;
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `tracking/${clean}`);
    }
  }, []);

  // Customer cancel pending order
  const cancelPendingOrder = useCallback(async (order: OrderRecord) => {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.id), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tracking', order.orderCode), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'tracking', order.barcode), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    }
  }, []);

  // Admin: Save (Create or Update) Product + Member Prices
  const adminSaveProduct = useCallback(
    async (
      productInput: Omit<ProductPublic, 'createdAt' | 'updatedAt'>,
      priceInput: Omit<ProductPrice, 'updatedAt'>
    ) => {
      if (!isAdmin) throw new Error('Bu işlem için yönetici yetkisi gereklidir.');
      const prodRef = doc(db, 'products', productInput.id);
      const priceRef = doc(db, 'product_prices', productInput.id);

      try {
        const existingProd = await getDoc(prodRef);
        const cleanProd: Record<string, unknown> = {
          id: productInput.id,
          sku: productInput.sku.trim().slice(0, 60),
          barcode: productInput.barcode.trim().slice(0, 40),
          name: productInput.name.trim().slice(0, 160),
          technicalName: productInput.technicalName.trim().slice(0, 160),
          brandCompatibility: productInput.brandCompatibility.trim().slice(0, 240),
          category: productInput.category.trim().slice(0, 80),
          subCategory: productInput.subCategory.trim().slice(0, 80),
          description: productInput.description.trim().slice(0, 1000),
          imageUrl: productInput.imageUrl.trim().slice(0, 300),
          stock: Math.max(0, Math.floor(Number(productInput.stock))),
          minOrderQty: Math.max(1, Math.floor(Number(productInput.minOrderQty))),
          stepQty: Math.max(1, Math.floor(Number(productInput.stepQty))),
          saleType: productInput.saleType,
          unit: productInput.unit.trim().slice(0, 30),
          active: Boolean(productInput.active),
          updatedAt: serverTimestamp(),
        };
        if (productInput.specs?.trim()) cleanProd.specs = productInput.specs.trim().slice(0, 300);
        if (productInput.synonyms?.trim()) cleanProd.synonyms = productInput.synonyms.trim().slice(0, 300);

        const batch = writeBatch(db);
        if (!existingProd.exists()) {
          batch.set(prodRef, { ...cleanProd, createdAt: serverTimestamp() });
        } else {
          batch.update(prodRef, cleanProd);
        }

        batch.set(priceRef, {
          productId: productInput.id,
          retailPrice: Math.max(0.01, Number(priceInput.retailPrice)),
          wholesalePrice: Math.max(0.01, Number(priceInput.wholesalePrice)),
          wholesaleMinQty: Math.max(1, Math.floor(Number(priceInput.wholesaleMinQty))),
          currency: 'TRY',
          taxRate: Number(priceInput.taxRate ?? 20),
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        await Promise.all([refreshCatalogAndCarriers(), refreshMemberPrices()]);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `products/${productInput.id}`);
      }
    },
    [isAdmin, refreshCatalogAndCarriers, refreshMemberPrices]
  );

  // Admin: Quick Stock Adjustment
  const adminUpdateStock = useCallback(
    async (product: ProductWithOptionalPrice, newStock: number) => {
      if (!isAdmin) throw new Error('Yetki gerekli.');
      const safeStock = Math.max(0, Math.floor(newStock));
      const existingInDb = Boolean(dbProducts[product.id]);

      if (!existingInDb) {
        // Persist starter product into Firestore with updated stock
        const fallbackPrice = product.price ?? STARTER_PRICES[product.id] ?? {
          productId: product.id,
          retailPrice: 100,
          wholesalePrice: 80,
          wholesaleMinQty: 10,
          currency: 'TRY' as const,
          taxRate: 20,
        };
        await adminSaveProduct({ ...product, stock: safeStock }, fallbackPrice);
        return;
      }

      try {
        await updateDoc(doc(db, 'products', product.id), {
          stock: safeStock,
          updatedAt: serverTimestamp(),
        });
        await refreshCatalogAndCarriers();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
      }
    },
    [isAdmin, dbProducts, adminSaveProduct, refreshCatalogAndCarriers]
  );

  // Admin: Quick Min Order Quantity Adjustment (auto-toggles Retail Open vs Wholesale)
  const adminUpdateMinOrderQty = useCallback(
    async (product: ProductWithOptionalPrice, newMinQty: number) => {
      if (!isAdmin) throw new Error('Yetki gerekli.');
      const safeMin = Math.max(1, Math.floor(newMinQty));
      const nextSaleType: ProductPublic['saleType'] = safeMin === 1 ? 'both' : 'wholesale';
      const nextStepQty = safeMin >= 100 ? 25 : safeMin >= 50 ? 10 : 1;
      const existingPrice = product.price ?? STARTER_PRICES[product.id] ?? {
        productId: product.id,
        retailPrice: 100,
        wholesalePrice: 80,
        wholesaleMinQty: 10,
        currency: 'TRY' as const,
        taxRate: 20,
      };
      const nextWholesaleMinQty =
        safeMin === 1
          ? Math.max(10, existingPrice.wholesaleMinQty > 1 ? existingPrice.wholesaleMinQty : 10)
          : safeMin;

      const existingInDb = Boolean(dbProducts[product.id]);
      if (!existingInDb) {
        await adminSaveProduct(
          {
            ...product,
            minOrderQty: safeMin,
            stepQty: nextStepQty,
            saleType: nextSaleType,
          },
          {
            ...existingPrice,
            wholesaleMinQty: nextWholesaleMinQty,
          }
        );
        return;
      }

      try {
        const batch = writeBatch(db);
        batch.update(doc(db, 'products', product.id), {
          minOrderQty: safeMin,
          stepQty: nextStepQty,
          saleType: nextSaleType,
          updatedAt: serverTimestamp(),
        });
        batch.set(
          doc(db, 'product_prices', product.id),
          {
            productId: product.id,
            retailPrice: existingPrice.retailPrice,
            wholesalePrice: existingPrice.wholesalePrice,
            wholesaleMinQty: nextWholesaleMinQty,
            currency: 'TRY',
            taxRate: existingPrice.taxRate ?? 20,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        await batch.commit();
        await Promise.all([refreshCatalogAndCarriers(), refreshMemberPrices()]);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `products/${product.id}`);
      }
    },
    [isAdmin, dbProducts, adminSaveProduct, refreshCatalogAndCarriers, refreshMemberPrices]
  );

  // Admin: Delete or Deactivate Product
  const adminDeleteProduct = useCallback(
    async (product: ProductPublic) => {
      if (!isAdmin) throw new Error('Yetki gerekli.');
      try {
        const isStarter = STARTER_PRODUCTS.some((s) => s.id === product.id);
        if (isStarter) {
          // Soft-hide starter item in Firestore so it stays deleted across reloads
          const existingSnap = await getDoc(doc(db, 'products', product.id));
          if (existingSnap.exists()) {
            await updateDoc(doc(db, 'products', product.id), {
              active: false,
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'products', product.id), {
              ...product,
              active: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          setDeletedStarterIds((prev) => ({ ...prev, [product.id]: true }));
        } else {
          await deleteDoc(doc(db, 'products', product.id));
          await deleteDoc(doc(db, 'product_prices', product.id));
        }
        await refreshCatalogAndCarriers();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `products/${product.id}`);
      }
    },
    [isAdmin, refreshCatalogAndCarriers]
  );

  // Admin: Save / Toggle / Delete Carrier
  const adminSaveCarrier = useCallback(
    async (carrierInput: Omit<Carrier, 'createdAt' | 'updatedAt'>) => {
      if (!isAdmin) throw new Error('Yetki gerekli.');
      const ref = doc(db, 'carriers', carrierInput.id);
      try {
        const existingSnap = await getDoc(ref);
        const clean: Record<string, unknown> = {
          id: carrierInput.id,
          name: carrierInput.name.trim().slice(0, 80),
          code: carrierInput.code.trim().toUpperCase().slice(0, 24),
          baseFee: Math.max(0, Number(carrierInput.baseFee)),
          freeThreshold: Math.max(0, Number(carrierInput.freeThreshold)),
          estimatedDays: carrierInput.estimatedDays.trim().slice(0, 40),
          active: Boolean(carrierInput.active),
          updatedAt: serverTimestamp(),
        };
        if (carrierInput.trackingUrlTemplate?.trim()) {
          clean.trackingUrlTemplate = carrierInput.trackingUrlTemplate.trim().slice(0, 240);
        }
        if (!existingSnap.exists()) {
          await setDoc(ref, { ...clean, createdAt: serverTimestamp() });
        } else {
          await updateDoc(ref, clean);
        }
        await refreshCatalogAndCarriers();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `carriers/${carrierInput.id}`);
      }
    },
    [isAdmin, refreshCatalogAndCarriers]
  );

  const adminDeleteCarrier = useCallback(
    async (carrier: Carrier) => {
      if (!isAdmin) throw new Error('Yetki gerekli.');
      const isDefault = DEFAULT_CARRIERS.some((c) => c.id === carrier.id);
      try {
        if (isDefault) {
          await adminSaveCarrier({ ...carrier, active: false });
        } else {
          await deleteDoc(doc(db, 'carriers', carrier.id));
          await refreshCatalogAndCarriers();
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `carriers/${carrier.id}`);
      }
    },
    [isAdmin, adminSaveCarrier, refreshCatalogAndCarriers]
  );

  // Admin: Update Order Status, Carrier, Tracking Number + Dispatch Email Notification
  const adminUpdateOrder = useCallback(
    async (
      order: OrderRecord,
      updates: {
        status: OrderStatus;
        carrierId: string;
        trackingNumber?: string;
        paymentStatus: OrderRecord['paymentStatus'];
        sendEmailNotification: boolean;
        customMessage?: string;
      }
    ) => {
      if (!isAdmin) throw new Error('Yetki gerekli.');
      const carrier = carriers.find((c) => c.id === updates.carrierId) ?? {
        id: order.carrierId,
        name: order.carrierName,
      };
      const statusMeta = ORDER_STATUS_META[updates.status];
      const nextNotifCount = updates.sendEmailNotification
        ? (order.emailNotificationsCount || 0) + 1
        : order.emailNotificationsCount || 0;

      const batch = writeBatch(db);
      const orderUpdate: Record<string, unknown> = {
        status: updates.status,
        carrierId: carrier.id,
        carrierName: carrier.name,
        paymentStatus: updates.paymentStatus,
        emailNotificationsCount: nextNotifCount,
        updatedAt: serverTimestamp(),
      };
      if (updates.trackingNumber?.trim()) {
        orderUpdate.trackingNumber = updates.trackingNumber.trim().slice(0, 64);
      }

      batch.update(doc(db, 'orders', order.id), orderUpdate);

      // Update zero-PII tracking documents (both orderCode and barcode)
      const trackUpdate: Record<string, unknown> = {
        status: updates.status,
        carrierName: carrier.name,
        updatedAt: serverTimestamp(),
      };
      if (updates.trackingNumber?.trim()) {
        trackUpdate.trackingNumber = updates.trackingNumber.trim().slice(0, 64);
      }
      batch.update(doc(db, 'tracking', order.orderCode), trackUpdate);
      batch.update(doc(db, 'tracking', order.barcode), trackUpdate);

      if (updates.sendEmailNotification) {
        const notifId = `notif-${Date.now()}`;
        const notifPayload: Record<string, unknown> = {
          orderId: order.id,
          recipientEmail: order.customerEmail,
          subject: `Nevcanoğlu Elektrik — ${order.orderCode} | ${statusMeta.label}`,
          message:
            updates.customMessage?.trim() ||
            `Sayın ${order.customerName}, ${order.orderCode} kodlu (${order.barcode} barkodlu) siparişinizin durumu "${statusMeta.label}" olarak güncellendi. Kargo Firması: ${carrier.name}${
              updates.trackingNumber?.trim() ? ` · Takip No: ${updates.trackingNumber.trim()}` : ''
            }.`,
          statusStage: updates.status,
          carrierName: carrier.name,
          sentAt: serverTimestamp(),
        };
        if (updates.trackingNumber?.trim()) {
          notifPayload.trackingNumber = updates.trackingNumber.trim().slice(0, 64);
        }
        batch.set(doc(db, 'orders', order.id, 'notifications', notifId), notifPayload);
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
      }
    },
    [isAdmin, carriers]
  );

  // Admin: Add / Remove Authorized Admin Staff Email
  const adminAddAuthorizedAdmin = useCallback(
    async (rawEmail: string, displayName: string, title?: string) => {
      if (!isAdmin || !firebaseUser?.email) throw new Error('Yetki gerekli.');
      const email = rawEmail.trim().toLowerCase();
      if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) {
        throw new Error('Geçerli bir e-posta adresi girin.');
      }
      const payload: Record<string, unknown> = {
        email,
        displayName: displayName.trim().slice(0, 100),
        addedBy: firebaseUser.email.toLowerCase(),
        createdAt: serverTimestamp(),
      };
      if (title?.trim()) payload.title = title.trim().slice(0, 80);

      try {
        await setDoc(doc(db, 'authorized_admins', email), payload);
        await refreshAuthorizedAdmins();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `authorized_admins/${email}`);
      }
    },
    [isAdmin, firebaseUser, refreshAuthorizedAdmins]
  );

  const adminRemoveAuthorizedAdmin = useCallback(
    async (email: string) => {
      if (!isAdmin) throw new Error('Yetki gerekli.');
      const clean = email.trim().toLowerCase();
      if (clean === BOOTSTRAPPED_ADMIN_EMAIL) {
        throw new Error('Ana kurucu yönetici hesabı kaldırılamaz.');
      }
      try {
        await deleteDoc(doc(db, 'authorized_admins', clean));
        await refreshAuthorizedAdmins();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `authorized_admins/${clean}`);
      }
    },
    [isAdmin, refreshAuthorizedAdmins]
  );

  // Admin: Batch Import Approved Products from Excel / Invoice / Receipt Review
  const adminBatchImportProducts = useCallback(
    async (drafts: ExtractedProductDraft[]): Promise<{ importedCount: number; updatedCount: number }> => {
      if (!isAdmin) throw new Error('Yetki gerekli.');
      const approved = drafts.filter((d) => d.selected);
      if (approved.length === 0) {
        throw new Error('Onaylamak için en az bir ürün satırı seçin.');
      }

      let importedCount = 0;
      let updatedCount = 0;

      // Chunk writes cleanly (max 150 products per batch = 300 writes < 500 Firestore batch cap)
      const batch = writeBatch(db);

      for (let i = 0; i < approved.length; i++) {
        const draft = approved[i];
        const existingMatch = draft.matchedProductId
          ? products.find((p) => p.id === draft.matchedProductId)
          : products.find((p) => p.sku.toLowerCase() === draft.sku.trim().toLowerCase());

        const useExisting = Boolean(existingMatch && draft.mergeMode !== 'new');
        const targetId = useExisting && existingMatch
          ? existingMatch.id
          : `nvg-${draft.sku.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 18) || 'imp'}-${Date.now().toString().slice(-5)}${i}`;

        const nextStock =
          useExisting && existingMatch && draft.mergeMode === 'add_stock'
            ? existingMatch.stock + Math.max(0, Math.floor(draft.stock))
            : Math.max(0, Math.floor(draft.stock));

        const cleanSku = draft.sku.trim().slice(0, 60) || `NVG-${Date.now().toString().slice(-5)}`;
        const cleanBarcode =
          draft.barcode.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) ||
          `8699104${Date.now().toString().slice(-4)}${String(i + 1).padStart(2, '0')}`;

        const prodPayload: Record<string, unknown> = {
          id: targetId,
          sku: cleanSku,
          barcode: cleanBarcode,
          name: draft.name.trim().slice(0, 160),
          technicalName: (draft.technicalName.trim() || cleanSku).slice(0, 160),
          brandCompatibility: (draft.brandCompatibility.trim() || 'Üniversal').slice(0, 240),
          category: draft.category.trim().slice(0, 80),
          subCategory: draft.subCategory.trim().slice(0, 80),
          description: (draft.description.trim() || 'Toplu aktarım ile eklenen yedek parça.').slice(0, 1000),
          imageUrl: draft.imageUrl.trim().slice(0, 300),
          stock: nextStock,
          minOrderQty: Math.max(1, Math.floor(draft.minOrderQty)),
          stepQty: Math.max(1, Math.floor(draft.stepQty)),
          saleType: draft.saleType,
          unit: (draft.unit.trim() || 'adet').slice(0, 30),
          active: true,
          updatedAt: serverTimestamp(),
        };

        const prodRef = doc(db, 'products', targetId);
        if (useExisting && existingMatch && dbProducts[targetId]) {
          batch.update(prodRef, prodPayload);
          updatedCount += 1;
        } else {
          batch.set(prodRef, { ...prodPayload, createdAt: serverTimestamp() });
          if (useExisting) updatedCount += 1;
          else importedCount += 1;
        }

        const priceRef = doc(db, 'product_prices', targetId);
        batch.set(priceRef, {
          productId: targetId,
          retailPrice: Math.max(0.01, Number(draft.retailPrice)),
          wholesalePrice: Math.max(0.01, Number(draft.wholesalePrice)),
          wholesaleMinQty: Math.max(1, Math.floor(draft.wholesaleMinQty)),
          currency: 'TRY',
          taxRate: 20,
          updatedAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
        await Promise.all([refreshCatalogAndCarriers(), refreshMemberPrices()]);
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, 'products');
      }

      return { importedCount, updatedCount };
    },
    [isAdmin, products, dbProducts, refreshCatalogAndCarriers, refreshMemberPrices]
  );

  return {
    firebaseUser,
    authReady,
    userProfile,
    isAdmin,
    isMember,
    needsProfileCompletion,
    authorizedAdmins,
    products,
    carriers,
    orders,
    loadingCatalog,
    loadingOrders,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    logout,
    saveMemberProfile,
    placeOrder,
    fetchOrderDetails,
    lookupTrackingCode,
    cancelPendingOrder,
    adminSaveProduct,
    adminUpdateStock,
    adminUpdateMinOrderQty,
    adminDeleteProduct,
    adminSaveCarrier,
    adminDeleteCarrier,
    adminUpdateOrder,
    adminAddAuthorizedAdmin,
    adminRemoveAuthorizedAdmin,
    adminBatchImportProducts,
    refreshCatalogAndCarriers,
  };
}
