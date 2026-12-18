# Security Specification — Nevcanoğlu Elektrik Firestore Rules

## 1. Data Invariants
1. **Member-Only Pricing Isolation**: Public `/products/{productId}` documents MUST NEVER contain price fields. All prices reside in `/product_prices/{productId}` and are readable ONLY by verified registered members (`/users/{uid}` with `membershipActive == true` and `email_verified == true`) or admins.
2. **PII Strict Isolation**: `/users/{userId}` and `/orders/{orderId}` contain PII (email, phone, address, taxNumber) and are readable ONLY by the owning user (`userId == request.auth.uid`) or a verified admin.
3. **Zero-PII Public Barcode Tracking**: `/tracking/{trackingCode}` stores strictly non-PII logistics metadata (`status`, `carrierName`, `trackingNumber`, `city`, `itemsCount`) and allows `get` only by exact valid ID; `list` is strictly denied to prevent enumeration.
4. **No Self-Assigned Admin Privileges**: Creating a `/users/{uid}` profile strictly enforces `role == 'customer'`. Users cannot elevate their own role on update.
5. **Relational Master Gate on Subcollections**: `/orders/{orderId}/items/{itemId}` and `/orders/{orderId}/notifications/{notificationId}` verify ownership against parent `/orders/{orderId}` via `get()`.
6. **Temporal Integrity & Immutable Identity**: `createdAt`, `uid`/`userId`, `orderCode`, and `barcode` cannot be altered after creation. Timestamps must match `request.time`.
7. **Terminal State Locking**: Once an order reaches `delivered` or `cancelled`, non-admin updates are permanently rejected.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Price Scraping**: `GET /product_prices/prod-vac-bag-100` without auth → `PERMISSION_DENIED`.
2. **Unregistered Auth User Price Read**: Signed-in user without completed `/users/{uid}` phone profile reads `/product_prices` → `PERMISSION_DENIED`.
3. **Self-Assigned Admin Registration**: `CREATE /users/{uid}` with `{ role: "admin", ... }` → `PERMISSION_DENIED`.
4. **Role Escalation Update**: `UPDATE /users/{uid}` modifying `role` to `"admin"` → `PERMISSION_DENIED`.
5. **Shadow Ghost Field Injection**: `CREATE /users/{uid}` with extra field `{ isVerifiedVip: true }` → `PERMISSION_DENIED`.
6. **Cross-User PII Read**: Authenticated Customer B reads `GET /users/{customerA}` or `GET /orders/{orderOfA}` → `PERMISSION_DENIED`.
7. **Unfiltered Order List Scraping**: Customer B runs `LIST /orders` without matching `userId == request.auth.uid` → `PERMISSION_DENIED`.
8. **Order Status Shortcutting**: Customer updates own order from `pending` directly to `shipped` or `paid` → `PERMISSION_DENIED`.
9. **Terminal Order Tampering**: Customer attempts to modify a `delivered` or `cancelled` order → `PERMISSION_DENIED`.
10. **Catalog Price / Stock Tampering by Non-Admin**: Customer writes to `/products/{id}` or `/carriers/{id}` → `PERMISSION_DENIED`.
11. **Tracking Enumeration Attack**: Anonymous or authenticated user attempts `LIST /tracking` to dump all shipments → `PERMISSION_DENIED`.
12. **ID Poisoning & Payload Exhaustion**: Document ID > 128 chars or with illegal characters (`../admin`), or `notes` > 300 chars, or client-forged `createdAt` timestamp → `PERMISSION_DENIED`.
