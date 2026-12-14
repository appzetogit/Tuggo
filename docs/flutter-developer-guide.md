# Tuggo: Flutter Developer Guide

Tuggo is a self-drive car rental platform. This guide covers the two mobile apps:

- **User app**: a renter finds a car nearby, books it, pays and takes a trip.
- **Owner app**: a car owner lists cars, handles bookings and earns money.

Both apps use the same API. Only the `role` sent at login differs.

## Contents

1. [Basics](#1-basics)
2. [Login and tokens](#2-login-and-tokens)
3. [Profile and KYC (both apps)](#3-profile-and-kyc-both-apps)
4. [User app: finding a car](#4-user-app-finding-a-car)
5. [User app: booking and payment](#5-user-app-booking-and-payment)
6. [Booking object and statuses](#6-booking-object-and-statuses)
7. [User app: trip](#7-user-app-trip)
8. [User app: wallet](#8-user-app-wallet)
9. [Owner app: onboarding and approval](#9-owner-app-onboarding-and-approval)
10. [Owner app: cars](#10-owner-app-cars)
11. [Owner app: bookings and trip](#11-owner-app-bookings-and-trip)
12. [Owner app: earnings](#12-owner-app-earnings)
13. [Notifications, reviews and feedback](#13-notifications-reviews-and-feedback)
14. [Screen checklist](#14-screen-checklist)
15. [Not available yet](#15-not-available-yet)

---

## 1. Basics

**Base URL:** `https://taxi.tuggo.in/api/v1`

**Health check:** `GET /health` returns `{ "success": true, "data": { "api": "up", "database": "up" } }`

**Auth header** on every call except `/auth/*` and `/health`:

```
Authorization: Bearer <accessToken>
```

### Response format

Success:

```json
{ "success": true, "data": { } }
```

Some actions (logout, mark as read, delete block) return only `{ "success": true }`.

Error:

```json
{
  "success": false,
  "message": "Validation failed",
  "details": [{ "field": "phone", "message": "Enter a 10-digit mobile number" }]
}
```

Show `message` to the user. `details` appears on validation errors, and on car submit it is a list of missing items (strings).

### Status codes

| Code | Meaning | What the app should do |
|---|---|---|
| 400 | Bad input or rule not met | Show `message` |
| 401 | Access token invalid or expired | Refresh the token once, then retry |
| 403 | Blocked account, wrong role, or KYC not approved | Show `message` |
| 404 | Not found | Show `message` and go back |
| 409 | Wrong state (slot taken, already done) | Show `message` and reload the screen |
| 429 | Too many requests | Ask the user to wait |
| 501 | Feature not configured on the server | Show `message` |
| 502 | Payment gateway problem | Offer retry |

### Conventions

| Topic | Rule |
|---|---|
| Money | Always an integer in **paise**. `250000` means ₹2,500.00. Never calculate prices in the app. |
| Dates | ISO 8601 with timezone, for example `2027-01-31T10:00:00+05:30` |
| Location in requests | `lat` and `lng` |
| Location in owner car responses | GeoJSON: `location.coordinates = [lng, lat]` (**longitude first**) |
| IDs | Cars, bookings, users, KYC documents and reviews use `id`. Notifications, wallet transactions, brands, models, blocks, earnings and payouts use `_id`. |
| Phone | 10-digit Indian mobile starting 6-9, without `+91` |
| File upload | `multipart/form-data`, field name `file`, max 5 MB. JPG or PNG (PDF also for documents) |
| Photos | All photos are private. Send the `Authorization` header when loading an image |
| Rate limit | 300 requests per minute per IP. OTP request and verify: 30 per 15 minutes per IP |

Loading a private image in Flutter:

```dart
Image.network(
  '$baseUrl/user/cars/$carId/photos/$photoId',
  headers: {'Authorization': 'Bearer $accessToken'},
);
```

### Suggested packages

`dio` (HTTP and interceptors), `flutter_secure_storage` (tokens), `razorpay_flutter` (payments), `geolocator` (location), `google_maps_flutter` (map), `image_picker` (uploads).

---

## 2. Login and tokens

```
Phone screen -> Request OTP -> OTP screen -> Verify -> Home
```

### `POST /auth/otp/request`

```json
{ "phone": "9000000101" }
```

Response: `{ "expiresInSeconds": 300 }`. A new OTP can be requested only after 30 seconds (otherwise 429).

### `POST /auth/otp/verify`

```json
{ "phone": "9000000101", "otp": "1234", "role": "user" }
```

- `role` is `"user"` in the User app and `"owner"` in the Owner app.
- The OTP field must accept **4 to 6 digits**.
- After 5 wrong attempts the OTP stops working; request a new one.
- A new phone number is registered automatically.

Response:

```json
{
  "accessToken": "...",
  "refreshToken": "...",
  "user": {
    "id": "665f...",
    "phone": "9000000101",
    "name": "",
    "roles": ["user"],
    "status": "active",
    "bank": null,
    "createdAt": "2027-01-01T10:00:00.000Z"
  }
}
```

> **Test server:** SMS is not connected yet. Ask the backend team for the test OTP.

### `POST /auth/refresh`

```json
{ "refreshToken": "..." }
```

Returns a new `accessToken` **and** a new `refreshToken`.

### `POST /auth/logout`

```json
{ "refreshToken": "..." }
```

### Token rules (important)

- The access token lives **15 minutes**, the refresh token **30 days**.
- A refresh token works **only once**. Save both new tokens after every refresh.
- Run **only one refresh at a time**. Queue other requests while it runs, or the user gets logged out. `QueuedInterceptorsWrapper` in `dio` does this.
- If refresh fails with 401 or 403, clear tokens and show the login screen.

---

## 3. Profile and KYC (both apps)

Replace `{role}` with `user` or `owner`.

| Method | Path | Body | Notes |
|---|---|---|---|
| GET | `/{role}/profile` | | Profile with `kycStatus`. Owners also get `ownerApproval`, `ownerRejectReason` |
| PATCH | `/{role}/profile` | `{ "name": "Ravi", "email": "ravi@example.com" }` | Send one or both |
| GET | `/{role}/kyc` | | `{ "status": "...", "documents": [...] }` |
| POST | `/{role}/kyc` | multipart: `type`, `expiry`, `file` | Upload or replace a document |

**Required documents**

| App | Documents |
|---|---|
| User | `driving_licence` (with `expiry`) **and** `id_proof` |
| Owner | `id_proof` |

**KYC status values:** `missing`, `pending`, `approved`, `rejected`, `expired`

Document object:

```json
{ "id": "...", "type": "id_proof", "status": "rejected", "reason": "Photo is blurry", "expiry": null, "mime": "image/jpeg", "createdAt": "..." }
```

Show `reason` when a document is rejected and let the person upload again.

---

## 4. User app: finding a car

### `GET /user/cars`

| Query | Required | Values |
|---|---|---|
| `lat`, `lng` | yes | Device or picked location |
| `radiusKm` | no | Limited by the admin's maximum |
| `plan` | no | `hourly`, `daily`, `weekly`, `monthly`, `yearly` |
| `qty`, `start` | no | For availability. Send `plan`, `qty` and `start` **together** |
| `category` | no | `hatchback`, `sedan`, `suv`, `muv`, `luxury` |
| `fuel` | no | `petrol`, `diesel`, `cng`, `electric`, `hybrid` |
| `transmission` | no | `manual`, `automatic` |
| `page`, `limit` | no | `limit` up to 50, default 20 |

Maximum `qty` per plan: hourly 168, daily 90, weekly 12, monthly 24, yearly 3.

Response:

```json
{
  "items": [
    {
      "id": "...",
      "brand": "Maruti",
      "model": "Swift",
      "category": "hatchback",
      "fuel": "petrol",
      "transmission": "manual",
      "seats": 5,
      "year": 2023,
      "color": "White",
      "plans": { "daily": { "price": 200000, "kmLimit": 200, "minUnits": 1 } },
      "deposit": 500000,
      "extraKmRate": 1000,
      "instantBooking": false,
      "photos": ["photoId1", "photoId2"],
      "distanceKm": 2.4,
      "rating": { "average": 4.5, "count": 12 }
    }
  ],
  "total": 1,
  "page": 1,
  "radiusKm": 10,
  "maxRadiusKm": 50,
  "zone": "Pune Central",
  "serviceable": true
}
```

- `serviceable: false` means the service is not offered at this location. Show "Not available in your area".
- `zone` is the admin's zone name, or `null`.
- Registration number and exact address are hidden until the booking is confirmed.

### Car detail

| Method | Path | Returns |
|---|---|---|
| GET | `/user/cars/:id` | Same object as a list item |
| GET | `/user/cars/:id/photos/:photoId` | Image |
| GET | `/user/cars/:id/reviews?page=1&limit=10` | `{ items, summary: { average, count }, total, page, limit }` |

### `POST /user/cars/:id/quote`

Call this before showing the "Book" button.

```json
{ "plan": "daily", "qty": 2, "start": "2027-01-31T10:00:00+05:30", "lat": 18.5204, "lng": 73.8567 }
```

Response:

```json
{
  "plan": "daily",
  "qty": 2,
  "start": "...",
  "end": "...",
  "rate": 200000,
  "rent": 400000,
  "kmLimit": 400,
  "extraKmRate": 1000,
  "deposit": 500000,
  "total": 900000,
  "payableNow": 900000,
  "installments": [{ "dueDate": "...", "amount": 400000 }]
}
```

Tax is **not** in the quote. It is added when the booking is created, so show the booking's `price` before payment.

---

## 5. User app: booking and payment

```
Quote -> Create booking (payment_pending, held 10 minutes) -> Pay -> Verify
      -> instant booking: confirmed
      -> otherwise: requested -> owner accepts -> confirmed
```

### `POST /user/bookings`

```json
{ "carId": "...", "plan": "daily", "qty": 2, "start": "2027-01-31T10:00:00+05:30", "lat": 18.5204, "lng": 73.8567 }
```

Returns the booking (status `payment_pending`) with `price` and `holdExpiresAt`. Show a countdown.

`price` fields: `rate`, `rent`, `taxPercent`, `tax`, `deposit`, `total`, `payableNow`, `installments`, `kmLimit`, `extraKmRate`, `lateHourRate`.

It fails when:

- KYC is not approved (403)
- The driving licence expires before the trip ends (400)
- The car is taken for those dates (409)
- Another booking is still waiting for payment (409)
- Old dues are unpaid (409)

### `POST /user/bookings/:id/pay`

```json
{ "useWallet": true }
```

**If the wallet covers everything:**

```json
{ "paid": true, "booking": { } }
```

**Otherwise:**

```json
{
  "paid": false,
  "walletAmount": 0,
  "checkout": {
    "paymentId": "...",
    "gateway": "razorpay",
    "orderId": "order_...",
    "amount": 900000,
    "currency": "INR",
    "keyId": "rzp_...",
    "status": "created"
  }
}
```

### Razorpay

```dart
razorpay.open({
  'key': checkout['keyId'],
  'order_id': checkout['orderId'],
  'amount': checkout['amount'],
  'currency': checkout['currency'],
  'name': 'Tuggo',
});
```

On success, send the values to the server:

### `POST /user/payments/:paymentId/verify`

```json
{ "razorpayPaymentId": "pay_...", "signature": "..." }
```

- `200`: payment recorded. Reload the booking.
- `409` "Payment is not captured yet": retry after a few seconds.
- If Razorpay fails or the user closes it, allow retry until `holdExpiresAt`.

> **Test server:** online payment returns **501** until Razorpay keys are added on the server.

---

## 6. Booking object and statuses

### Statuses

| Status | Meaning | Next |
|---|---|---|
| `payment_pending` | Held, waiting for payment | `requested`, `confirmed`, `expired`, `cancelled` |
| `requested` | Paid, waiting for the owner | `confirmed`, `rejected`, `expired` (no answer in 30 min), `cancelled` |
| `confirmed` | Accepted | `ongoing`, `cancelled` |
| `ongoing` | Car is with the renter | `returned` |
| `returned` | Charges under review | `completed`, `disputed` |
| `disputed` | Admin is deciding | `completed` |
| `completed` | Finished | |
| `cancelled`, `rejected`, `expired` | Closed | |

The waiting times are admin settings, so read `holdExpiresAt` and `respondBy` from the booking.

### Object

```json
{
  "id": "...",
  "status": "confirmed",
  "plan": "daily",
  "qty": 2,
  "start": "...",
  "end": "...",
  "instantBooking": false,
  "holdExpiresAt": "...",
  "respondBy": "...",
  "paidAt": "...",
  "price": { },
  "car": { "name": "Maruti Swift", "regNo": "MH12AB1234", "address": "...", "lat": 18.52, "lng": 73.85 },
  "user": { "name": "Ravi", "phone": "9000000101" },
  "owner": { "name": "Amit", "phone": "9000000102" },
  "pickup": { "at": "...", "odometer": 1000, "fuelPercent": 80 },
  "dropoff": { "at": "...", "odometer": 1250, "fuelPercent": 70 },
  "photos": [{ "id": "...", "stage": "pickup", "mime": "image/jpeg" }],
  "charges": [{ "type": "extra_km", "amount": 50000, "note": "50 km extra" }],
  "dues": [{ "kind": "installment", "dueDate": "...", "amount": 100000, "paidAt": null }],
  "history": [{ "status": "confirmed", "by": "owner", "at": "..." }],
  "cancellation": { "by": "user", "reason": "...", "refund": 900000, "fee": 0 },
  "settlement": { "charges": 0, "depositRefund": 500000, "balanceDue": 0 },
  "startOtp": "4821"
}
```

Visibility rules:

- Phone numbers, address, coordinates and (for the renter) `regNo` appear only from `confirmed`.
- `startOtp` is sent **only to the renter**, only while `confirmed`.
- `endOtp` is sent **only to the renter**, only while `ongoing` and for 15 minutes after starting a return.

---

## 7. User app: trip

| Method | Path | Body |
|---|---|---|
| GET | `/user/bookings` | Latest 100 bookings |
| GET | `/user/bookings/:id` | One booking |
| GET | `/user/bookings/:id/photos/:photoId` | Pickup or return photo |
| POST | `/user/bookings/:id/return-otp` | |
| POST | `/user/bookings/:id/confirm-return` | |
| POST | `/user/bookings/:id/dispute` | `{ "reason": "..." }` (5-500 characters) |
| POST | `/user/bookings/:id/cancel` | `{ "reason": "..." }` (optional) |
| POST | `/user/bookings/:id/report-issue` | `{ "reason": "..." }` (5-500 characters) |
| POST | `/user/bookings/:id/pay-dues` | Pays due amounts from the wallet |
| POST | `/user/bookings/:id/review` | See [reviews](#13-notifications-reviews-and-feedback) |

### Trip flow

1. **Pickup:** show `startOtp` large on screen. The renter tells it to the owner.
2. **Return:** the renter taps "Return car" -> `return-otp` returns `{ "endOtp": "1234", "validMinutes": 15 }`. **This moment counts as the return time**, so tell the user to tap it only when handing back the car. If it expires, call it again.
3. **Review charges:** status is `returned`. Show `charges` (`extra_km`, `late`, `damage`, `fuel`, `cleaning`, `other`) with return photos. The user accepts (`confirm-return`) or disagrees (`dispute`).
4. If the user does nothing, the booking completes automatically after the review window.

### Cancel and refund

Refunds go to the **wallet**, and the deposit is always returned. A renter cannot cancel a confirmed booking after its start time; use `report-issue` if the car was not handed over.

---

## 8. User app: wallet

### `GET /user/wallet`

```json
{
  "balance": 150000,
  "transactions": [
    { "_id": "...", "amount": 50000, "kind": "topup", "balanceAfter": 150000, "bookingId": null, "createdAt": "..." }
  ]
}
```

`kind`: `topup`, `booking`, `refund`, `deposit_refund`, `due`, `adjustment`. A negative `amount` is money spent.

### `POST /user/wallet/topup`

```json
{ "amount": 50000 }
```

Minimum `100` (₹1). Returns a checkout object. Complete it with Razorpay and `verify`, as for a booking.

---

## 9. Owner app: onboarding and approval

```
Login -> Profile -> Upload ID proof -> Bank details -> Admin approves KYC and owner -> Cars go live
```

| Method | Path | Body |
|---|---|---|
| GET | `/owner/profile` | |
| PATCH | `/owner/profile` | `{ "name": "...", "email": "..." }` |
| POST | `/owner/kyc` | multipart: `type=id_proof`, `file` |
| PUT | `/owner/bank` | `{ "accountName": "Amit", "accountNumber": "123456789012", "ifsc": "HDFC0001234" }` |

`ownerApproval` in the profile:

| Value | Screen |
|---|---|
| `pending` | "Your account is under review" |
| `approved` | Normal app |
| `rejected` | Show `ownerRejectReason`. Uploading a new document sends the account for review again |

An owner can add cars while `pending`, but renters see them only after approval.

The account number is never returned in full; you get `accountLast4`.

---

## 10. Owner app: cars

### `GET /owner/catalog`

```json
{
  "brands": [{ "_id": "b1", "name": "Maruti", "isActive": true }],
  "models": [{ "_id": "m1", "brandId": "b1", "name": "Swift", "category": "hatchback", "seats": 5, "fuel": "petrol", "transmission": "manual" }]
}
```

### `POST /owner/cars`

```json
{
  "modelId": "m1",
  "regNo": "MH12AB1234",
  "year": 2023,
  "color": "White",
  "address": "Kothrud, Pune",
  "location": { "lat": 18.5074, "lng": 73.8077 },
  "plans": {
    "daily": { "price": 200000, "kmLimit": 200, "minUnits": 1 },
    "weekly": { "price": 1200000, "kmLimit": 1200 }
  },
  "deposit": 500000,
  "extraKmRate": 1000,
  "instantBooking": false
}
```

Required: `modelId`, `regNo`, `year` (2005 onwards). The rest can be added later. `price` minimum is `100`.

### `PATCH /owner/cars/:id`

Send only the fields that change. To remove a plan send `"plans": { "weekly": null }`. Changing the model or registration number sends a live car back to approval.

### Photos and documents

| Method | Path | Body |
|---|---|---|
| POST | `/owner/cars/:id/photos` | multipart: `file` (JPG or PNG). 3 to 10 photos |
| DELETE | `/owner/cars/:id/photos/:photoId` | |
| POST | `/owner/cars/:id/documents` | multipart: `type`, `expiry`, `file` |
| GET | `/owner/cars/:id/files/:fileId` | Loads a photo or document. `fileId` is its `id` |

Document `type`: `rc`, `insurance`, `puc`, `permit`. All four are required. `expiry` is required except for `rc`.

### Car object

```json
{
  "id": "...",
  "modelId": "m1",
  "regNo": "MH12AB1234",
  "status": "draft",
  "reason": null,
  "location": { "type": "Point", "coordinates": [73.8077, 18.5074] },
  "plans": { },
  "photos": [{ "id": "...", "mime": "image/jpeg" }],
  "documents": [{ "id": "...", "type": "rc", "mime": "application/pdf", "expiry": null }],
  "missing": ["At least 3 photos", "PUC document"]
}
```

`missing` lists what is still needed. Enable **Submit** only when it is empty.

### Car status

| Status | Meaning |
|---|---|
| `draft` | Being filled. Can submit |
| `pending_approval` | With the admin. Cannot be changed |
| `approved` | Live |
| `paused` | Hidden by the owner |
| `rejected` | Show `reason`, fix, submit again |
| `suspended` | Blocked by the admin. Contact support |

Adding or removing photos or documents on a live car moves it back to `draft`, so **warn the owner first**.

| Method | Path |
|---|---|
| GET | `/owner/cars` |
| GET | `/owner/cars/:id` |
| POST | `/owner/cars/:id/submit` |
| POST | `/owner/cars/:id/pause` |
| POST | `/owner/cars/:id/resume` |

### Blocking dates

| Method | Path | Body |
|---|---|---|
| GET | `/owner/cars/:id/blocks` | |
| POST | `/owner/cars/:id/blocks` | `{ "from": "...", "to": "...", "reason": "Service" }` |
| DELETE | `/owner/cars/:id/blocks/:blockId` | |

Blocking fails with 409 if a booking exists on those dates.

---

## 11. Owner app: bookings and trip

Only **paid** bookings are listed.

| Method | Path | Body | When |
|---|---|---|---|
| GET | `/owner/bookings` | | Latest 100 |
| GET | `/owner/bookings/:id` | | |
| POST | `/owner/bookings/:id/accept` | | `requested`, before `respondBy` |
| POST | `/owner/bookings/:id/reject` | `{ "reason": "..." }` | `requested` |
| POST | `/owner/bookings/:id/cancel` | `{ "reason": "..." }` | `confirmed` |
| POST | `/owner/bookings/:id/photos` | multipart: `stage`, `file` | `stage=pickup` or `return`, max 20 photos |
| GET | `/owner/bookings/:id/photos/:photoId` | | |
| POST | `/owner/bookings/:id/handover` | see below | `confirmed`, from 1 hour before `start` |
| POST | `/owner/bookings/:id/return` | see below | `ongoing` |
| POST | `/owner/bookings/:id/charges` | see below | `returned`, within 24 hours |
| POST | `/owner/bookings/:id/report-issue` | `{ "reason": "..." }` | Renter did not show up (after `start`) |

### Handover and return

```json
{ "otp": "4821", "odometer": 1000, "fuelPercent": 80 }
```

- Handover: `otp` is the renter's **start OTP**.
- Return: `otp` is the renter's **return OTP** (valid 15 minutes). Return `odometer` cannot be lower than at pickup.
- After 5 wrong OTPs the booking is locked (429).
- Extra-km and late fees are added automatically at return.

### Extra charges

```json
{ "type": "damage", "amount": 100000, "note": "Scratch on left door" }
```

`type`: `damage`, `fuel`, `cleaning`, `other`. At least one **return photo** must be uploaded first.

---

## 12. Owner app: earnings

### `GET /owner/earnings`

```json
{
  "summary": { "available": 340000, "onHold": 170000, "processing": 0, "paid": 500000 },
  "entries": [
    { "_id": "...", "bookingId": "...", "type": "trip", "gross": 400000, "commission": 60000, "amount": 340000, "availableAt": "...", "createdAt": "..." }
  ],
  "payouts": [
    { "_id": "...", "amount": 500000, "count": 2, "status": "paid", "utr": "...", "paidAt": "...", "bank": { "ifsc": "HDFC0001234", "accountLast4": "9012" } }
  ]
}
```

- `amount` is the owner's share.
- `onHold` becomes `available` after the holding days.
- The admin creates payouts. Payout `status`: `pending`, `paid`, `cancelled`.

---

## 13. Notifications, reviews and feedback

### Notifications (both apps, `{role}` = `user` or `owner`)

| Method | Path |
|---|---|
| GET | `/{role}/notifications` |
| POST | `/{role}/notifications/:id/read` |

```json
{
  "items": [
    { "_id": "...", "title": "Booking confirmed", "body": null, "bookingId": "...", "carId": null, "readAt": null, "createdAt": "..." }
  ],
  "unread": 1
}
```

There is no push yet. Reload on app open, on pull to refresh, and on a timer while a booking screen is open. Tap opens `bookingId` or `carId`.

### Reviews (only after `completed`, one per booking per side)

| Method | Path | App |
|---|---|---|
| POST | `/user/bookings/:id/review` | User |
| GET | `/user/reviews` | User |
| POST | `/owner/bookings/:id/review` | Owner |
| GET | `/owner/reviews?carId=...` | Owner: reviews received, with `summary` |
| POST | `/owner/reviews/:id/reply` | Owner: `{ "text": "Thank you!" }` |

```json
{ "rating": 5, "comment": "Great car", "tags": ["clean", "on_time"] }
```

`tags`: `clean`, `well_maintained`, `smooth_pickup`, `on_time`, `polite`, `value_for_money`.

### Feedback to Tuggo

| Method | Path |
|---|---|
| GET, POST | `/user/feedback` |
| GET, POST | `/owner/feedback` |

```json
{ "category": "service", "rating": 4, "subject": "Pickup", "message": "Pickup was delayed", "bookingId": "..." }
```

`category`: `bug`, `feature`, `service`, `other`. Only `message` is required (5-2000 characters).

---

## 14. Screen checklist

**User app**

- [ ] Splash (token check)
- [ ] Phone and OTP
- [ ] Profile and KYC upload with status
- [ ] Home: location, search filters, car list, "not available here"
- [ ] Car detail: photos, plans, reviews
- [ ] Booking: dates, quote, price summary, countdown
- [ ] Payment (Razorpay and wallet)
- [ ] My bookings and booking detail (start OTP, return OTP, charges, dispute)
- [ ] Wallet and top-up
- [ ] Notifications, reviews, feedback

**Owner app**

- [ ] Phone and OTP
- [ ] Profile, KYC, bank details, approval status
- [ ] My cars, add and edit car, photos, documents, submit
- [ ] Blocked dates calendar
- [ ] Booking requests with accept and reject
- [ ] Handover and return (OTP, odometer, fuel, photos)
- [ ] Extra charges
- [ ] Earnings and payouts
- [ ] Notifications, reviews, feedback

---

## 15. Not available yet

- **Push notifications**
- **SMS OTP** (the test server uses a fixed OTP)
- **Online payment on the test server** (Razorpay keys are not added yet)

Ask the backend team before designing screens that depend on these.
