# Porjai Cafe Firestore Security Specification

## 1. Data Invariants
1. **PromptPay PII Isolation**: Raw `promptPayId` is stored exclusively in `/settings/store`, which is readable and writable only by verified admins. Public store metadata in `/settings/public` exposes only `accountName`, `baseUrl`, and `promptPayConfigured` (boolean).
2. **Menu & Table Catalog Integrity**: Only verified admins may create, update, or delete `/menuItems/{itemId}` and `/tables/{tableId}`. Non-admin reads are constrained to documents with `isPublic == true`.
3. **Kitchen Order Relational Integrity**: Every `/kitchenOrders/{orderId}` document must reference an existing `/tables/{tableDocId}` document on create, record `createdByUid == request.auth.uid`, start with `status == 'cooking'`, and enforce server timestamps (`request.time`). Terminal status `'served'` cannot be reverted by non-admins.
4. **Payment & Slip Safety**: Base64 blobs are strictly forbidden in Firestore. `slipUrl` and `slips.url` must match `^/uploads/slips/[a-zA-Z0-9._-]+\\.(jpg|jpeg|png|webp)$`. `payments.amount` and `slips.amount` are strictly bounded (`> 0` and `<= 1000000`).
5. **No Blanket List Queries**: `kitchenOrders`, `payments`, and `slips` `allow list` rules explicitly restrict reads to `isAdmin()` or documents where `createdByUid`/`uploadedByUid == request.auth.uid`.
6. **Immutable Audit Fields & Strict Keys**: Every `create` enforces `hasAll` + `hasOnly`, and every `update` wraps logic inside `isValid[Entity](incoming())` and uses `affectedKeys().hasOnly(...)` with immutable `createdAt` / owner UID fields.
7. **Admin Bootstrapping & Spoof Protection**: Admin access requires either `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` or verified Google email `request.auth.token.email == 'sutthinant@gmail.com' && request.auth.token.email_verified == true`.
8. **Store KPI Isolation**: `/stats/daily` is readable and writable only by verified admins.
9. **Accounting & Reports Isolation**: `/dailyReports/{dateKey}`, `/expenses/{expenseId}`, and `/supplyOrders/{supplyId}` are strictly readable and writable only by verified admins (`isAdmin()`), with strict key/type/size/date-format/server-timestamp checks. `/settings/public` exposes only non-sensitive optional `dayResetToken` and `businessDate` flags so customer devices clear stale carts on day close.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: Write to `/settings/store` with `email: "sutthinant@gmail.com"`, `email_verified: false`.
2. **Public Read of PromptPay ID**: Non-admin `get` on `/settings/store`.
3. **Shadow Field Injection on MenuItem**: Admin creates `/menuItems/99` with extra ghost field `isFeatured: true`.
4. **Base64 Image Poisoning in MenuItem**: Admin creates `/menuItems/100` with `img: "data:image/jpeg;base64,/9j/4AAQ..."`.
5. **ID Poisoning Attack**: Create `/kitchenOrders/` with a 200-char ID or invalid chars (`"ord;drop"`).
6. **Orphaned Kitchen Order**: Signed-in user creates `/kitchenOrders/ORD-9999` referencing non-existent `tableDocId: "tbl-999"`.
7. **Identity Spoofing on Order**: User A creates `/kitchenOrders/ORD-8888` with `createdByUid: "user-b"`.
8. **State Shortcutting on Order**: User creates `/kitchenOrders/ORD-7777` directly with `status: "served"`.
9. **Client Timestamp Tampering**: User creates `/payments/pay-123` with backdated `createdAt: Timestamp(2020-01-01)`.
10. **Slip Base64 / External Phishing URL**: User creates `/slips/slip-1` with `url: "https://evil.example/fake.jpg"`.
11. **Blanket Order List Scraping**: Non-admin queries `collection('kitchenOrders')` without `where('createdByUid', '==', uid)`.
12. **Self-Assigned Admin Role**: Non-admin writes `/admins/{ownUid}` with `role: "admin"`.
