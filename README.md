# Tuggo

Car rental platform. Plan: [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md)

## Local run

Teen alag terminals me:

```powershell
cd backend; npm install; npm run db
```

```powershell
cd backend; npm run seed; npm run dev
```

```powershell
cd admin; npm install; npm run dev
```

- API: http://localhost:5000/api/v1/health
- Admin: http://localhost:5174
- MongoDB: project ka apna replica set, port 27018, data `.mongo-data/` me. System service (27017) use nahi hoti.
- Pehli baar `backend/.env.example` ko `backend/.env` me copy karke admin password set karein.
- Tests: `cd backend; npm test` (database chalna chahiye).

## Phase 1 APIs (base `/api/v1`)

| Route | Kaam |
|---|---|
| `POST /auth/otp/request` `{phone}` | OTP backend console me print hota hai |
| `POST /auth/otp/verify` `{phone, otp, role}` | role: `user` ya `owner` |
| `POST /auth/refresh`, `/auth/logout` `{refreshToken}` | |
| `GET, PATCH /user/profile`, `/owner/profile` | `{name, email}` |
| `GET, POST /user/kyc`, `/owner/kyc` | multipart: `type`, `expiry`, `file` (JPG/PNG/PDF, 5 MB) |
| `PUT /owner/bank` | `{accountName, accountNumber, ifsc}` |
| `POST /auth/admin/login`, `/admin/refresh`, `/admin/logout` (`/auth` ke andar) | Admin session |
| `GET /admin/users`, `/admin/users/:id`, `PATCH /admin/users/:id/status` | |
| `GET /admin/kyc/:id/file`, `PATCH /admin/kyc/:id` | KYC review |

Demo data: `cd backend; npm run seed:demo`

## Phase 2 APIs

Owner (`/owner`):

| Route | Kaam |
|---|---|
| `GET /catalog` | Active brands aur models |
| `GET, POST /cars`, `GET, PATCH /cars/:id` | `{modelId, regNo, year, color, address, location:{lat,lng}, plans, deposit, extraKmRate, instantBooking}` |
| `POST /cars/:id/photos`, `DELETE /cars/:id/photos/:fileId` | multipart `file`, 3 se 10 photos |
| `POST /cars/:id/documents` | multipart `type` (rc, insurance, puc, permit), `expiry`, `file` |
| `POST /cars/:id/submit`, `/pause`, `/resume` | |

Paisa hamesha **paise** me: `plans.daily = {price: 200000, kmLimit: 200, minUnits: 1}` matlab ₹2,000. Plan band karne ke liye `null` bhejein.

Admin (`/admin`): `/catalog`, `/catalog/brands`, `/catalog/models`, `/cars`, `/cars/:id`, `/cars/:id/review` `{decision, revision, reason}`, `/cars/:id/suspend`, `/cars/:id/activate`.

## Phase 3 APIs

| Route | Kaam |
|---|---|
| `GET /user/cars?lat&lng` | Optional: `radiusKm, plan, qty, start, category, fuel, transmission, page, limit` |
| `GET /user/cars/:id`, `/user/cars/:id/photos/:photoId` | Car detail aur photo |
| `POST /user/cars/:id/quote` `{plan, qty, start, lat, lng}` | Server price + availability |
| `GET, POST /owner/cars/:id/blocks`, `DELETE .../:blockId` | Owner unavailable dates `{from, to, reason}` |
| `GET, PUT /admin/radius`, `POST /admin/radius/cities`, `DELETE /admin/radius/cities/:id`, `GET /admin/radius/preview` | Radius settings |

`start`, `from`, `to` ISO format me timezone ke saath bhejein (`2027-01-31T10:00:00+05:30`). Quote me tax abhi shamil nahi hai.

## Phase 4 APIs

| Route | Kaam |
|---|---|
| `GET, POST /user/bookings` `{carId, plan, qty, start, lat, lng}` | Booking (10 min payment hold) |
| `POST /user/bookings/:id/pay-mock` | Sirf development; Phase 5 me asli payment |
| `POST /user/bookings/:id/cancel`, `/confirm-return`, `/dispute` `{reason}` | |
| `GET /owner/bookings`, `POST /owner/bookings/:id/accept`, `/reject`, `/cancel` | reject/cancel me `{reason}` |
| `POST /owner/bookings/:id/handover`, `/return` `{otp, odometer, fuelPercent}` | OTP user app me dikhta hai |
| `POST /user/bookings/:id/return-otp` | User "return" dabaye tab OTP banta hai, 15 minute chalta hai; yahi return time hai |
| `POST /user|owner/bookings/:id/report-issue` `{reason}` | Start ke baad handover na ho; admin refund % tay karta hai. Is time ke baad user khud cancel nahi kar sakta |
| Owner charges | Pehle return photo zaroori; return ke baad review window me hi; har charge par user ki window dobara shuru |
| `POST /owner/bookings/:id/charges` `{type, amount, note}`, `/photos` (`stage`, `file`) | |
| `GET /admin/bookings`, `/:id`, `POST /:id/cancel`, `/:id/resolve` | |
| `GET, PUT /admin/rules` | Tax, hold, buffer, cancellation, late fee |

Cron: har minute unpaid holds, bina jawab wali requests expire aur review window ke baad bookings complete hoti hain (`npm run dev` ke saath chalta hai). Kai API servers chalein to bhi database lease (`jobleases` collection) ki wajah se ek time par ek hi server ye kaam karta hai.

## Phase 5: payments aur wallet

`backend/.env` me `RAZORPAY_KEY_ID` aur `RAZORPAY_KEY_SECRET` (test) khali hon to **mock gateway** chalta hai. Keys daalne ke baad backend restart karein. Webhook ke liye `RAZORPAY_WEBHOOK_SECRET` aur public tunnel chahiye (`POST /api/v1/payments/webhook`, event `payment.captured`). Razorpay account me auto-capture on rakhein.

| Route | Kaam |
|---|---|
| `GET /user/wallet`, `POST /user/wallet/topup` `{amount}` | Balance, history, top-up order |
| `POST /user/bookings/:id/pay` `{useWallet}` | Wallet, gateway ya dono |
| `POST /user/payments/:id/verify` `{razorpayPaymentId, signature}` | Checkout ke baad. Razorpay se `captured` confirm hone par hi paisa lagta hai; 409/502 aaye to app thodi der me dobara bheje |
| `POST /user/payments/:id/mock-complete` | Sirf mock gateway |
| `POST /user/bookings/:id/pay-dues` | Kist/baaki wallet se (pehle top-up) |
| `GET /admin/finance/transactions`, `/payments`, `/summary`, `POST /admin/finance/adjust` | Admin |
| `POST /admin/bookings/:id/force-return`, `GET /admin/bookings?attention=true` | Atki hui trips |

Saare refunds aur deposit wapsi **wallet** me jate hain.

## Phase 6: commission aur payouts

| Route | Kaam |
|---|---|
| `GET /owner/earnings` | Owner ki kamai (available, hold, processing, paid) aur payouts |
| `GET /admin/commission`, `PUT /default`, `PUT /rules` `{scope, key, percent}`, `DELETE /rules/:id` | Commission rates |
| `GET /admin/payouts`, `POST /admin/payouts/owners/:ownerId` | Payout banana |
| `POST /admin/payouts/:id/paid` `{utr}`, `/:id/cancel` | Bank transfer ke baad |

Earning tab available hoti hai jab hold din (`payoutHoldDays`, default 2) nikal jayein aur us booking par user ka koi paisa baaki na ho. Cancellation fee me owner ka hissa default 50% (Settings me badlein). Tax owner ko nahi jata.

## Phase 7: dashboard, reports, notifications

| Route | Kaam |
|---|---|
| `GET /admin/stats/dashboard`, `/alerts` | KPI, 30 din ka trend, pending kaam |
| `GET /admin/stats/report?by=day\|model\|city\|owner&from&to&format=json\|csv` | Earning reports |
| `GET /user/notifications`, `/owner/notifications`, `POST .../:id/read` | In-app notifications |

Report me tareekh us din ki hai jab earning bani (trip complete ya cancel). City wahi hai jo Radius page par bani ho, baaki "Other". Push/SMS notification abhi nahi hai.

Har earning entry me `tax` bhi hai: user se us booking par sach me liya gaya tax (monthly kiston ka bhi; cancellation fee ka tax hissa bhi). Ye owner ya commission me nahi judta, platform ko sarkar ko dena hai. Report aur CSV me "Tax collected" column, dashboard par total. Is badlav se pehle bani entries me tax 0 dikhega.

## Reviews aur feedback

| Route | Kaam |
|---|---|
| `POST /user/bookings/:id/review`, `/owner/bookings/:id/review` `{rating, comment, tags}` | Sirf completed booking; har side ek baar |
| `GET /user/cars/:id/reviews` | Car ke published reviews + average |
| `GET /user/reviews` | User ke apne likhe reviews |
| `GET /owner/reviews?carId`, `POST /owner/reviews/:id/reply` `{text}` | Owner ko mile reviews, jawab |
| `GET, POST /user/feedback`, `/owner/feedback` `{category, rating, subject, message, bookingId}` | App feedback (bug, feature, service, other) |
| `GET /admin/reviews`, `PATCH /admin/reviews/:id` `{status, moderationNote}` | Review hide/publish |
| `GET /admin/feedback`, `PATCH /admin/feedback/:id` `{status, adminNote}` | Feedback new → reviewed → resolved |

Tags: `clean, well_maintained, smooth_pickup, on_time, polite, value_for_money`. Hidden review average me nahi ginta.

## Admin access control

Super admin panel me **Team & Access** page se admin banata hai aur har module par `No access`, `view` ya `manage` deta hai. Permission server par check hoti hai; badlav turant lagta hai.

| API | Kaam |
|---|---|
| `GET /admin/team`, `POST /admin/team` | List aur naya admin (sirf super admin) |
| `PATCH /admin/team/:id` | Naam, permissions, active/inactive |
| `POST /admin/team/:id/password` | Password reset, admin ke sessions band |
| `POST /auth/admin/password` | Apna password badlein |

Super admin sirf seed se banta hai aur Team page se badla nahi ja sakta. Password reset ke baad purana access token zyada se zyada 15 minute chal sakta hai; deactivate turant lagta hai.

## App developers ke liye

- Swagger UI: http://localhost:5000/api/v1/docs (production me band)
- Postman: `backend/docs/tuggo.postman_collection.json` import karein. `userToken`, `ownerToken`, `adminToken` aur `id` variables bharein. Routes badalne par `cd backend; npm run postman`.

## Production se pehle

- [ ] SMS provider (abhi OTP console par; production me error deta hai)
- [ ] Razorpay test mode me poora checkout + webhook, phir live keys
- [ ] Card/bank me refund (abhi sirf wallet)
- [ ] Uploads ko S3/Cloudinary jaisi storage aur database/file backup
- [ ] MongoDB replica set with authentication; HTTPS; reverse proxy ke peeche `.env` me `TRUST_PROXY=1` (warna rate limit sabka ek)
- [ ] Admin 2FA
- [ ] Aadhaar/bank jaise data ki encryption aur retention policy
- [ ] Legal: self-drive permit, insurance, GST/TDS, wallet rules
- [ ] Independent security review

## Razorpay checkout test (sirf development)

`rzp_test_` key ke saath: http://localhost:5000/dev/checkout kholein, phone se login karein (OTP backend console me), amount daal kar top-up karein. Success par page "Verify ho gaya" aur naya wallet balance dikhata hai.
