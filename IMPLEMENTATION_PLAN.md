# Tuggo: Car Rental Platform, Implementation Plan

Status: Phase 0 se 8 complete. Baaki: asli Razorpay test, source refund, Phase 2 backlog.

## 1. Scope

| Part | Hum kya banayenge |
|---|---|
| Backend (Node.js + Express.js) | Pura rental service: User app, Owner app aur Admin teeno ki APIs |
| Admin Panel (React.js) | Pura frontend |
| User App / Owner App UI | Scope me nahi. Unke liye sirf APIs + API docs |
| Database | MongoDB (local) |
| Payment | Sirf online + User wallet |

### Machine check (E:\Tuggo)
- Node v24.13.0, npm 11.6.2, Git 2.56.1: ready.
- MongoDB 8.2.4: service running hai.
- `backend/` folder khali hai.
- `mongosh` PATH me nahi mila. Install karna hoga.
- **Replica set:** wallet aur booking transactions ke liye zaroori. Project apna single-node replica set port 27018 par chalata hai (`npm run db`); system MongoDB service ko change nahi kiya.

## 2. Roles

- **User:** car search, book, pay, wallet, trip, review.
- **Owner:** car onboard, pricing, availability, booking handle, earnings, payout.
- **Admin:** approval, commission, radius, bookings, finance, support, settings.

Recommendation: User aur Owner ke liye ek hi `users` collection, `roles: ['user','owner']` (ek phone number dono app me chal sake). Admin alag `admins` collection.

## 3. Requirements

### 3.1 Aapne jo bataye
1. Owner car onboard karega.
2. Rent plans: hourly, daily, weekly, monthly, yearly.
3. Onboarding ke baad admin approval, tabhi car user ko dikhegi.
4. Admin radius set karega; user ko usi distance ke andar ki cars dikhengi.
5. Admin ki earning commission basis par, car model ke hisaab se.
6. Online payment only + user wallet.
7. Professional, user-friendly admin panel.

### 3.2 Jo aur chahiye honge

**Must have (MVP)**
- OTP login (user/owner), email + password login (admin).
- KYC: User ka Driving Licence + ID; Owner ka ID + bank details; admin verify karega.
- Car documents: RC, insurance, PUC, permit, photos, aur expiry dates.
- Document expire hote hi car search se auto-hide.
- Car location (map pin).
- Availability calendar aur double-booking prevention.
- Security deposit.
- Cancellation + refund policy.
- Trip start/end: OTP, photos, odometer, fuel level.
- Late return fee, extra km charge, damage charge.
- Owner earning ledger aur payout.
- Notifications (in-app; push/SMS baad me).
- Invoice.
- Audit log (kis admin ne kya kiya).

**Phase 2**
- Reviews/ratings, support tickets, coupons, sub-admin permissions, reports export, delivery to doorstep, GPS tracking, push notifications.

## 4. Business Rules

### 4.1 Car approval flow
```
DRAFT -> PENDING_APPROVAL -> APPROVED <-> PAUSED (owner)
                |               |
                v               v
             REJECTED        SUSPENDED (admin)
        (reason + resubmit)
```
User ko car tabhi dikhegi jab: status APPROVED, owner KYC verified aur active, documents valid, radius ke andar, aur selected time slot free.

Approved car me edit: photos, documents, model ya registration number badalne par car wapas DRAFT me jati hai aur owner ko dobara submit karna hota hai; price, location, deposit change par nahi.

### 4.2 Pricing
Owner har car par jo plans chahe enable karega:

| Plan | Unit | Example rate | Example km limit |
|---|---|---|---|
| Hourly | 1 hour (min 4) | ₹150 | 10 km/hour |
| Daily | 24 hours | ₹2,000 | 200 km |
| Weekly | 7 days | ₹11,000 | 1,200 km |
| Monthly | 1 calendar month | ₹35,000 | 3,000 km |
| Yearly | 12 months | ₹3,60,000 | 30,000 km |

- User ek plan + quantity chunega (jaise Daily x 3). Plans ko apne aap mix karna MVP me nahi.
- Price hamesha server calculate karega. App se aaya amount trust nahi hoga.
- Booking ke time rate, commission % aur tax ka **snapshot** booking me save hoga, taaki baad ke changes purani booking ko na badlein.
- Saara paisa integer **paise** me store hoga.
- Monthly/Yearly: poora advance lene ke bajay **month-wise billing** recommend hai.

### 4.3 Commission (car model basis)
Admin `Brand -> Model` master banayega; owner onboarding me isi list se model chunega (free text nahi, warna commission map nahi hoga).

Rate priority: **Model rate -> Category rate (Hatchback/Sedan/SUV/Luxury) -> Global default**

Example: rent ₹10,000, commission 15% => Admin ₹1,500, Owner ₹8,500.

- Commission sirf rent amount par; security deposit par nahi.
- Late fee / extra km par commission lagega ya nahi: setting.
- Cancellation fee ka admin/owner split: setting.
- GST/TDS ka treatment CA se confirm karna hoga.

### 4.4 Radius based discovery
- Admin settings: default radius (km), user ke liye max limit, optional city-wise override.
- App user ka `lat, lng` bhejegi; backend MongoDB `2dsphere` index + `$geoNear` se cars nikalega, distance ke saath, nearest first.
- Ye seedhi (straight-line) distance hai, road distance nahi.
- User app radius ko admin max se zyada nahi kar sakti.

### 4.5 Booking flow
```
PAYMENT_PENDING -> REQUESTED -> CONFIRMED -> ONGOING -> RETURNED -> COMPLETED
      |               |             |
   EXPIRED     REJECTED/EXPIRED  CANCELLED        (RETURNED -> DISPUTED -> COMPLETED)
```
- PAYMENT_PENDING slot ko 10 minute hold karega.
- Owner accept/reject window (jaise 30 min), ya car par "instant booking". Reject/expire par full refund.
- Do bookings ke beech buffer time (jaise 1 hour).
- Double booking rokne ke liye: transaction ke andar car document update (lock) + overlap check + booking insert.

### 4.6 Wallet aur payment
- Gateway: **Razorpay test mode** (recommendation).
- Local me webhook ke liye tunnel (ngrok/cloudflared) chahiye; checkout signature verification bina tunnel chalega.
- Pay options: wallet, online, ya wallet + online (split).
- Wallet = **ledger**: har credit/debit ki alag entry, balance usi se match. Entry kabhi edit/delete nahi, sirf reversal.
- Har payment/webhook idempotent (ek payment do baar credit na ho).
- Refund: wallet me (instant) ya original source par.
- Security deposit: booking ke saath collect, return ke baad deductions kaat kar refund.
- Admin manual wallet adjustment: reason mandatory + audit log.
- Wallet se bank withdrawal MVP me nahi. Wallet ke legal (RBI PPI) rules launch se pehle check karne honge.

### 4.7 Owner payout
Booking COMPLETED -> owner ledger me earning (kuch din ka hold) -> admin payout batch banaye -> bank se manually transfer -> UTR daal kar "Paid" mark. Auto payout baad me.

## 5. Technical Architecture

```
User App ----\
Owner App ----> Express REST API (/api/v1) ---> MongoDB (rs0)
Admin Panel --/        |-- Razorpay (test)
                       |-- Local file storage (uploads/)
                       |-- Cron jobs
```

**Backend:** Express 5, Mongoose, Zod (validation), JWT access + refresh token, bcrypt, Multer (local; baad me S3/Cloudinary), node-cron, Helmet, CORS, rate limit, Pino logs, Swagger docs, Vitest + Supertest.

**Admin:** React + Vite, Tailwind CSS (apne UI components), React Router, TanStack Query, Google Maps (Radius page; key `VITE_GOOGLE_MAPS_API_KEY`). Tables, forms aur charts apne chhote components se bane (`components/ui.jsx`, `components/charts.jsx`); TanStack Table, React Hook Form aur Recharts ki zaroorat nahi padi.

Language: JavaScript (aap chahein to TypeScript).

**Local mode:** OTP console me print hoga; SMS/push ki jagah mock service, taaki baad me sirf provider badalna pade.

### Folder structure
```
Tuggo/
  backend/
    src/
      config/  middlewares/  utils/  jobs/
      modules/
        auth/ users/ kyc/ catalog/ cars/ search/ pricing/
        bookings/ payments/ wallet/ commission/ payouts/
        reviews/ support/ notifications/ settings/ reports/ audit/
      routes/  app.js  server.js
    uploads/  tests/  seed/
  admin/
    src/ api/ components/ layouts/ pages/ hooks/ lib/
```

### Database collections

| Collection | Main fields |
|---|---|
| users | name, phone, email, roles, status |
| admins | email, passwordHash, role, permissions |
| kycDocuments | userId, type, fileUrl, status, reason, expiry |
| brands, carModels | name, category, seats, fuel, transmission |
| cars | ownerId, modelId, regNo (unique), year, photos, documents, location (GeoJSON), plans, deposit, status, rejectReason |
| carBlocks | carId, from, to, reason |
| bookings | userId, ownerId, carId, plan, qty, start, end, priceSnapshot, commissionSnapshot, status, handover, return |
| payments, refunds | bookingId, gatewayIds, amount, status, idempotencyKey |
| wallets, walletTransactions | userId, balance; type, amount, balanceAfter, ref |
| commissionRules | scope (global/category/model), refId, percent |
| ownerLedger, payouts | ownerId, bookingId, amount, status, utr |
| settings | radius, buffer, hold time, cancellation slabs, tax |
| notifications, reviews, tickets, auditLogs | |

Indexes: `cars.location` (2dsphere), `cars.status`, `cars.regNo` (unique), `bookings {carId, start, end, status}`, unique gateway payment id.

### API groups
| Base | Kaam |
|---|---|
| `/api/v1/auth` | OTP request/verify, refresh, logout, admin login |
| `/api/v1/user` | profile, KYC, car search, car detail, price quote, bookings, cancel, wallet top-up/history, reviews |
| `/api/v1/owner` | profile, KYC, bank, cars CRUD + submit, pricing, availability, accept/reject, handover/return, earnings, payouts |
| `/api/v1/admin` | dashboard, users, owners, KYC, car approvals, catalog, commission, bookings, refunds, wallets, payouts, settings, reports, audit |
| `/api/v1/payments/webhook` | gateway webhook |

### Cron jobs
Payment hold expiry, owner response timeout, document expiry check, return reminder / late flag, monthly billing, payout eligibility.

## 6. Admin Panel

### Pages
| Page | Kya hoga |
|---|---|
| Login | Email + password |
| Dashboard | GMV, commission earning, bookings, active cars, pending approvals, charts |
| Car Approvals | Pending queue, photos + documents viewer, map, Approve / Reject with reason |
| Cars | All cars, filters, suspend/activate |
| Users / Owners | List, detail, KYC verify, block, booking history |
| Brands & Models | Catalog CRUD |
| Commission | Global, category, model rates + preview calculator |
| Radius & Locations | Radius slider, city override, map par circle preview |
| Bookings | List, status timeline, cancel, refund, dispute |
| Payments & Wallet | Transactions, refunds, wallet ledger, adjustment |
| Payouts | Pending earnings, batch, mark paid |
| Reports | Earnings by model/city/owner/date, CSV export |
| Settings | Cancellation policy, tax, buffer, hold time |
| Support, Audit Log, Admin Users | Phase 2 (audit log recording Phase 1 se) |

### UI guidelines
- Left sidebar (collapsible) + top bar with search aur notifications.
- Neutral background, ek primary accent (indigo/blue), status colour badges.
- Dashboard par KPI cards + trend charts.
- Tables: server-side pagination, search, filter, sort, export.
- Approval detail side drawer me, taaki queue na chhute.
- Loading skeletons, empty states, toast, destructive action par confirm dialog.
- Dark mode, laptop aur tablet responsive.

## 7. Security
Role-based access on har route, ownership check (owner sirf apni car), OTP rate limit + expiry, KYC files public folder me nahi (auth ke baad hi serve), file type/size validation, webhook signature verify, secrets `.env` me, input validation, audit log.

## 8. Phases

Estimate ek full-time developer ka rough andaza hai.

| Phase | Kaam | Done kab maana jaye | Days |
|---|---|---|---|
| 0 | Setup: replica set, Express skeleton, React skeleton, error handling, seed | Dono locally chalein, test transaction pass | 2 |
| 1 | Auth, roles, profiles, KYC, uploads, admin login + layout | OTP login aur KYC approve end to end | 5 |
| 2 | Catalog, car onboarding, approval flow + admin pages | Car submit -> approve/reject | 5 |
| 3 | Radius settings, geo search, availability, price quote | Sirf approved, in-radius, free cars dikhein | 4 |
| 4 | Booking engine, handover/return, charges, cancellation | Parallel booking test me ek hi pass ho | 7 |
| 5 | Razorpay, wallet, refunds, deposit | Duplicate webhook se double credit na ho | 6 |
| 6 | Commission, owner ledger, payouts, finance pages | Har booking ka hisaab total se match | 4 |
| 7 | Dashboard, reports, notifications, UI polish | Admin panel complete | 5 |
| 8 | Testing, Swagger docs, Postman collection, hardening | App developers ko handover ready | 4 |

Total: lagbhag 42 working days. Phase 2 features alag.

Commission rules ka basic model Phase 4 se pehle banega (booking snapshot ke liye); Phase 6 me uski UI aur settlement.

## 9. Final decisions

Neeche ke recommended defaults final maane gaye hain.

| # | Sawal | Final decision |
|---|---|---|
| 1 | Self-drive ya driver ke saath? | MVP sirf self-drive |
| 2 | Commission percentage ya fixed amount, model par? | Percentage |
| 3 | Radius poore platform ka ek, ya city-wise? | Global + optional city override |
| 4 | Owner accept karega ya instant booking? | Owner choose kare |
| 5 | Monthly/Yearly payment advance ya month-wise? | Month-wise |
| 6 | Security deposit kaun set kare? | Owner, admin ki min/max limit me |
| 7 | Payment gateway? | Razorpay |
| 8 | Country/currency? | India, INR |
| 9 | User/Owner apps kis technology me, kaun banayega? | API contract Swagger se denge |
| 10 | Car pickup owner location se ya home delivery? | MVP me pickup |
| 11 | App/brand ka naam, logo, colour? | "Tuggo" maan kar chal rahe hain |

**Launch se pehle (code se alag):** self-drive rental ke liye commercial permit/licence, insurance cover, GST aur wallet rules legal/CA se verify karein.

Agla step: Razorpay test aur Phase 2 backlog.
