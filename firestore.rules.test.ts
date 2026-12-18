/**
 * Security Rules Verification Matrix (Dirty Dozen Adversarial Payloads)
 * Designed for @firebase/rules-unit-testing against firestore.rules.
 */

export interface AdversarialTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: AdversarialTestCase[] = [
  {
    id: 1,
    name: 'Unauthenticated price scraping on /product_prices',
    collectionPath: '/product_prices/nvg-bag-sbag-100',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Signed-in user without phone membership profile listing prices',
    collectionPath: '/product_prices',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Self-assigned admin role during user registration',
    collectionPath: '/users/attacker_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'attacker_uid',
      email: 'attacker@example.com',
      fullName: 'Attacker',
      phone: '+905551112233',
      role: 'admin',
      membershipActive: true,
    },
  },
  {
    id: 4,
    name: 'Role privilege escalation on profile update',
    collectionPath: '/users/customer_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { role: 'admin' },
  },
  {
    id: 5,
    name: 'Shadow ghost field injection on user profile',
    collectionPath: '/users/customer_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      uid: 'customer_1',
      email: 'cust@example.com',
      fullName: 'Test User',
      phone: '+905551112233',
      role: 'customer',
      membershipActive: true,
      isVipBypass: true,
    },
  },
  {
    id: 6,
    name: 'Cross-user PII read on another customer profile',
    collectionPath: '/users/other_customer_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unscoped order list scraping by non-admin customer',
    collectionPath: '/orders',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Customer order status shortcutting to shipped/paid',
    collectionPath: '/orders/ord-261218-1001',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'shipped', paymentStatus: 'paid' },
  },
  {
    id: 9,
    name: 'Terminal state tampering on delivered order',
    collectionPath: '/orders/ord-delivered-1002',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'cancelled' },
  },
  {
    id: 10,
    name: 'Non-admin catalog stock or carrier tampering',
    collectionPath: '/products/nvg-bag-sbag-100',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { stock: 0 },
  },
  {
    id: 11,
    name: 'Anonymous tracking collection enumeration (list)',
    collectionPath: '/tracking',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Document ID poisoning with illegal characters / oversized string',
    collectionPath: '/orders/../../../admin_bypass',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
  },
];
