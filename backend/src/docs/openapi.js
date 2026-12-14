// API docs ka ek hi source: Swagger UI aur Postman collection dono yahin se bante hain.
// Naya route jodein to yahan bhi jodein, warna docs test fail hoga.

const ID = '665f00000000000000000000';
const START = '2027-01-31T10:00:00+05:30';
const point = { lat: 18.5204, lng: 73.8567 };
const trip = { plan: 'daily', qty: 1, start: START, ...point };
const zone = {
  name: 'Pune', defaultRadiusKm: 15, maxRadiusKm: 40,
  points: [{ lat: 18.4, lng: 73.75 }, { lat: 18.4, lng: 73.95 }, { lat: 18.65, lng: 73.95 }, { lat: 18.65, lng: 73.75 }],
};
const inspect = { otp: '1234', odometer: 1000, fuelPercent: 80 };
const reason = { reason: 'Write the reason' };

// [METHOD, path, summary, extra]. extra: body, query, form (multipart), public
const open = { public: true };
const routes = {
  System: [['GET', '/health', 'API and database status', open]],
  Auth: [
    ['POST', '/auth/otp/request', 'Send OTP (printed to the console locally)', { ...open, body: { phone: '9000000101' } }],
    ['POST', '/auth/otp/verify', 'Verify OTP and get tokens', { ...open, body: { phone: '9000000101', otp: '123456', role: 'user' } }],
    ['POST', '/auth/refresh', 'New tokens (a refresh token works once)', { ...open, body: { refreshToken: '' } }],
    ['POST', '/auth/logout', 'Logout', { ...open, body: { refreshToken: '' } }],
    ['POST', '/auth/admin/login', 'Admin login (sets the refresh cookie)', { ...open, body: { email: 'admin@tuggo.local', password: '' } }],
    ['POST', '/auth/admin/refresh', 'Admin session refresh (cookie)', open],
    ['POST', '/auth/admin/logout', 'Admin logout', open],
    ['GET', '/auth/admin/me', 'Logged in admin'],
    ['POST', '/auth/admin/password', 'Change your password', { body: { currentPassword: '', newPassword: '' } }],
  ],
  'User: account': [
    ['GET', '/user/profile', 'Profile and KYC status'],
    ['PATCH', '/user/profile', 'Profile update', { body: { name: 'Name', email: 'user@example.com' } }],
    ['GET', '/user/kyc', 'KYC documents'],
    ['POST', '/user/kyc', 'KYC upload', { form: { type: 'driving_licence', expiry: '2030-01-01', file: null } }],
    ['GET', '/user/notifications', 'Notifications'],
    ['POST', '/user/notifications/:id/read', 'Read mark'],
  ],
  'User: cars and bookings': [
    ['GET', '/user/cars', 'Cars within the radius', { query: { ...point, radiusKm: 10, plan: 'daily', qty: 1, start: START, category: 'suv', fuel: 'petrol', transmission: 'manual', page: 1, limit: 20 } }],
    ['GET', '/user/cars/:id', 'Car detail'],
    ['GET', '/user/cars/:id/reviews', 'Car reviews and rating summary', { query: { page: 1, limit: 10 } }],
    ['GET', '/user/cars/:id/photos/:photoId', 'Car photo'],
    ['POST', '/user/cars/:id/quote', 'Price and availability', { body: trip }],
    ['GET', '/user/bookings', 'My bookings'],
    ['POST', '/user/bookings', 'Create a booking', { body: { carId: ID, ...trip } }],
    ['GET', '/user/bookings/:id', 'Booking detail (the OTP is shown here)'],
    ['GET', '/user/bookings/:id/photos/:photoId', 'Pickup/return photo'],
    ['POST', '/user/bookings/:id/pay', 'Start payment', { body: { useWallet: true } }],
    ['POST', '/user/bookings/:id/pay-mock', 'Dev only: mock payment'],
    ['POST', '/user/bookings/:id/pay-dues', 'Pay remaining instalments from wallet'],
    ['POST', '/user/bookings/:id/cancel', 'Cancel', { body: reason }],
    ['POST', '/user/bookings/:id/report-issue', 'Car not received: report to admin', { body: reason }],
    ['POST', '/user/bookings/:id/return-otp', 'Start return; the OTP is valid for 15 minutes'],
    ['POST', '/user/bookings/:id/confirm-return', 'Accept charges and complete the trip'],
    ['POST', '/user/bookings/:id/dispute', 'Dispute charges', { body: reason }],
    ['POST', '/user/bookings/:id/review', 'Submit trip review', { body: { rating: 5, comment: 'Great car and smooth pickup', tags: ['clean', 'on_time'] } }],
    ['GET', '/user/reviews', 'My submitted reviews', { query: { page: 1, limit: 10 } }],
    ['GET', '/user/feedback', 'My submitted feedback', { query: { page: 1, limit: 10 } }],
    ['POST', '/user/feedback', 'Submit platform feedback', { body: { category: 'service', rating: 5, subject: 'Smooth booking', message: 'Everything worked great!' } }],
  ],
  'User: wallet and payments': [
    ['GET', '/user/wallet', 'Balance and history'],
    ['POST', '/user/wallet/topup', 'Top-up order (amount in paise)', { body: { amount: 50000 } }],
    ['POST', '/user/payments/:id/verify', 'Razorpay checkout verify', { body: { razorpayPaymentId: 'pay_xxx', signature: '' } }],
    ['POST', '/user/payments/:id/mock-complete', 'Dev only: mock payment complete'],
    ['POST', '/payments/webhook', 'Razorpay webhook (X-Razorpay-Signature)', { ...open, body: { event: 'payment.captured' } }],
  ],
  'Owner: account': [
    ['GET', '/owner/profile', 'Profile and KYC status'],
    ['PATCH', '/owner/profile', 'Profile update', { body: { name: 'Name' } }],
    ['GET', '/owner/kyc', 'KYC documents'],
    ['POST', '/owner/kyc', 'KYC upload', { form: { type: 'id_proof', file: null } }],
    ['PUT', '/owner/bank', 'Bank details', { body: { accountName: 'Name', accountNumber: '000000000000', ifsc: 'TEST0000001' } }],
    ['GET', '/owner/earnings', 'Earnings and payouts'],
    ['GET', '/owner/notifications', 'Notifications'],
    ['POST', '/owner/notifications/:id/read', 'Read mark'],
  ],
  'Owner: cars': [
    ['GET', '/owner/catalog', 'Brands and models'],
    ['GET', '/owner/cars', 'My cars'],
    ['POST', '/owner/cars', 'Add a car (amounts in paise)', { body: { modelId: ID, regNo: 'MH12AB1234', year: 2023, address: 'Pune', location: point, plans: { daily: { price: 200000, kmLimit: 200 } }, deposit: 500000, extraKmRate: 1000, instantBooking: false } }],
    ['GET', '/owner/cars/:id', 'Car detail'],
    ['GET', '/owner/cars/:id/files/:fileId', 'Own car photo or document'],
    ['PATCH', '/owner/cars/:id', 'Car update', { body: { plans: { daily: { price: 250000, kmLimit: 200 } } } }],
    ['POST', '/owner/cars/:id/photos', 'Photo upload', { form: { file: null } }],
    ['DELETE', '/owner/cars/:id/photos/:fileId', 'Delete photo'],
    ['POST', '/owner/cars/:id/documents', 'RC/insurance/PUC/permit', { form: { type: 'insurance', expiry: '2030-01-01', file: null } }],
    ['POST', '/owner/cars/:id/submit', 'Submit for approval'],
    ['POST', '/owner/cars/:id/pause', 'Pause'],
    ['POST', '/owner/cars/:id/resume', 'Resume'],
    ['GET', '/owner/cars/:id/blocks', 'Unavailable dates'],
    ['POST', '/owner/cars/:id/blocks', 'Block dates', { body: { from: START, to: '2027-02-02T10:00:00+05:30' } }],
    ['DELETE', '/owner/cars/:id/blocks/:blockId', 'Delete block'],
  ],
  'Owner: bookings': [
    ['GET', '/owner/bookings', 'Bookings'],
    ['GET', '/owner/bookings/:id', 'Detail'],
    ['GET', '/owner/bookings/:id/photos/:photoId', 'Pickup/return photo'],
    ['POST', '/owner/bookings/:id/accept', 'Accept'],
    ['POST', '/owner/bookings/:id/reject', 'Reject', { body: reason }],
    ['POST', '/owner/bookings/:id/cancel', 'Cancel', { body: reason }],
    ['POST', '/owner/bookings/:id/report-issue', 'User did not show up: report to admin', { body: reason }],
    ['POST', '/owner/bookings/:id/handover', 'Start trip', { body: inspect }],
    ['POST', '/owner/bookings/:id/return', 'Return car', { body: inspect }],
    ['POST', '/owner/bookings/:id/charges', 'Extra charge', { body: { type: 'damage', amount: 100000, note: 'Detail' } }],
    ['POST', '/owner/bookings/:id/photos', 'Pickup/return photo', { form: { stage: 'pickup', file: null } }],
    ['POST', '/owner/bookings/:id/review', 'Review renter after completed trip', { body: { rating: 5, comment: 'Returned on time in clean condition', tags: ['on_time', 'polite'] } }],
    ['GET', '/owner/reviews', 'Reviews received on owner cars', { query: { page: 1, limit: 10 } }],
    ['POST', '/owner/reviews/:id/reply', 'Reply to a renter review', { body: { text: 'Thank you for riding with us!' } }],
    ['GET', '/owner/feedback', 'Owner submitted feedback', { query: { page: 1, limit: 10 } }],
    ['POST', '/owner/feedback', 'Submit owner platform feedback', { body: { category: 'feature', subject: 'Calendar sync', message: 'Would love bulk date blocking.' } }],
  ],
  'Admin: team (super admin only)': [
    ['GET', '/admin/team', 'Admins and permission modules'],
    ['POST', '/admin/team', 'New admin', { body: { name: 'Name', email: 'staff@tuggo.local', password: '', permissions: ['cars:manage'] } }],
    ['PATCH', '/admin/team/:id', 'Name, access or active status', { body: { permissions: ['users:view'], isActive: true } }],
    ['POST', '/admin/team/:id/password', 'Password reset', { body: { password: '' } }],
  ],
  'Admin: people and cars': [
    ['GET', '/admin/users', 'Users/owners', { query: { role: 'owner', status: 'active', pendingKyc: 'true', search: '', page: 1, limit: 10 } }],
    ['GET', '/admin/users/:id', 'Detail'],
    ['PATCH', '/admin/users/:id/status', 'Block/unblock', { body: { status: 'blocked' } }],
    ['PATCH', '/admin/users/:id/owner-approval', 'Approve or reject an owner', { body: { status: 'approved' } }],
    ['GET', '/admin/kyc/:id/file', 'KYC file'],
    ['PATCH', '/admin/kyc/:id', 'KYC review', { body: { status: 'rejected', ...reason } }],
    ['GET', '/admin/cars', 'Cars', { query: { status: 'pending_approval', search: '', page: 1, limit: 10 } }],
    ['GET', '/admin/cars/:id', 'Car detail'],
    ['GET', '/admin/cars/:id/files/:fileId', 'Photo/document'],
    ['POST', '/admin/cars/:id/review', 'Approve/reject', { body: { decision: 'approve', revision: 1 } }],
    ['POST', '/admin/cars/:id/suspend', 'Suspend', { body: reason }],
    ['POST', '/admin/cars/:id/activate', 'Activate'],
    ['GET', '/admin/catalog', 'Catalog'],
    ['POST', '/admin/catalog/brands', 'Brand add', { body: { name: 'Maruti' } }],
    ['PATCH', '/admin/catalog/brands/:id', 'Brand update', { body: { isActive: false } }],
    ['POST', '/admin/catalog/models', 'Model add', { body: { brandId: ID, name: 'Swift', category: 'hatchback', seats: 5, fuel: 'petrol', transmission: 'manual' } }],
    ['PATCH', '/admin/catalog/models/:id', 'Model update', { body: { isActive: false } }],
  ],
  'Admin: settings': [
    ['GET', '/admin/radius', 'Radius settings'],
    ['PUT', '/admin/radius', 'Global radius', { body: { defaultRadiusKm: 10, maxRadiusKm: 50 } }],
    ['POST', '/admin/radius/zones', 'Create a zone', { body: zone }],
    ['PUT', '/admin/radius/zones/:id', 'Update a zone', { body: zone }],
    ['DELETE', '/admin/radius/zones/:id', 'Delete a zone'],
    ['GET', '/admin/radius/preview', 'Map preview', { query: { ...point, radiusKm: 10 } }],
    ['GET', '/admin/rules', 'Booking rules'],
    ['PUT', '/admin/rules', 'Rules save (saare fields)', { body: { paymentHoldMinutes: 10, ownerResponseMinutes: 30, bookingBufferMinutes: 60, taxPercent: 0, freeCancelHours: 24, lateCancelHours: 6, lateCancelRefundPercent: 50, lateGraceMinutes: 30, lateFeeMultiplier: 1.5, returnReviewHours: 24, payoutHoldDays: 2, cancellationOwnerPercent: 50, commissionOnCharges: false } }],
    ['GET', '/admin/commission', 'Commission rates'],
    ['PUT', '/admin/commission/default', 'Global rate', { body: { percent: 15 } }],
    ['PUT', '/admin/commission/rules', 'Category/model rate', { body: { scope: 'category', key: 'suv', percent: 12 } }],
    ['DELETE', '/admin/commission/rules/:id', 'Delete rule'],
  ],
  'Admin: bookings and finance': [
    ['GET', '/admin/bookings', 'Bookings', { query: { status: 'disputed', attention: 'true', page: 1, limit: 10 } }],
    ['GET', '/admin/bookings/:id', 'Detail'],
    ['GET', '/admin/bookings/:id/photos/:photoId', 'Trip photo'],
    ['POST', '/admin/bookings/:id/cancel', 'Cancel', { body: { ...reason, refundPercent: 100 } }],
    ['POST', '/admin/bookings/:id/force-return', 'Bina OTP return', { body: { odometer: 1000, fuelPercent: 80, returnedAt: '2026-12-01T10:00:00+05:30', note: 'Wajah' } }],
    ['POST', '/admin/bookings/:id/resolve', 'Dispute resolve', { body: { note: 'Faisla', charges: [] } }],
    ['GET', '/admin/finance/transactions', 'Wallet ledger', { query: { phone: '9000000101', page: 1 } }],
    ['GET', '/admin/finance/payments', 'Gateway payments', { query: { page: 1 } }],
    ['GET', '/admin/finance/summary', 'Wallet liability'],
    ['POST', '/admin/finance/adjust', 'Wallet adjustment', { body: { phone: '9000000101', amount: 10000, reason: 'Goodwill', requestId: '3f0c1a2e-8b4d-4c6a-9e1f-2a7b5c9d0e11' } }],
    ['GET', '/admin/payouts', 'Payouts'],
    ['POST', '/admin/payouts/owners/:ownerId', 'Create payout'],
    ['POST', '/admin/payouts/:id/paid', 'Paid mark', { body: { utr: 'UTR123456789' } }],
    ['POST', '/admin/payouts/:id/cancel', 'Payout cancel'],
    ['GET', '/admin/stats/dashboard', 'Dashboard'],
    ['GET', '/admin/stats/alerts', 'Pending kaam'],
    ['GET', '/admin/stats/report', 'Report', { query: { by: 'model', from: '2026-11-01', to: '2026-12-01', format: 'json' } }],
  ],
  'Admin: reviews and feedback': [
    ['GET', '/admin/reviews', 'List and filter trip reviews', { query: { authorRole: 'user', status: 'published', rating: 5, page: 1, limit: 10 } }],
    ['PATCH', '/admin/reviews/:id', 'Moderate a review (publish or hide)', { body: { status: 'hidden', moderationNote: 'Inappropriate language' } }],
    ['GET', '/admin/feedback', 'List and filter platform feedback', { query: { status: 'new', category: 'bug', role: 'user', page: 1, limit: 10 } }],
    ['PATCH', '/admin/feedback/:id', 'Update feedback status and admin note', { body: { status: 'resolved', adminNote: 'Fixed in latest release' } }],
  ],
};

export const operations = Object.entries(routes).flatMap(([tag, list]) =>
  list.map(([method, path, summary, extra = {}]) => ({ tag, method, path, summary, ...extra })),
);

function toOperation(op) {
  const parameters = [
    ...[...op.path.matchAll(/:(\w+)/g)].map(([, name]) => ({ name, in: 'path', required: true, schema: { type: 'string' } })),
    ...Object.entries(op.query ?? {}).map(([name, example]) => ({ name, in: 'query', example, schema: { type: typeof example } })),
  ];
  const content = op.form
    ? {
        'multipart/form-data': {
          schema: {
            type: 'object',
            properties: Object.fromEntries(
              Object.entries(op.form).map(([k, v]) => [k, v === null ? { type: 'string', format: 'binary' } : { type: 'string', example: v }]),
            ),
          },
        },
      }
    : op.body && { 'application/json': { schema: { type: 'object' }, example: op.body } };

  return {
    tags: [op.tag],
    summary: op.summary,
    ...(parameters.length && { parameters }),
    ...(content && { requestBody: { content } }),
    security: op.public ? [] : [{ bearer: [] }],
    responses: { 200: { description: '{ success, data }' }, 400: { description: '{ success: false, message, details }' } },
  };
}

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'Tuggo API',
    version: '1.0.0',
    description:
      'Car rental API. All amounts are in **paise**. Times are ISO 8601 with timezone. Token: `Authorization: Bearer <accessToken>` (15 minutes).',
  },
  servers: [{ url: '/api/v1' }],
  components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  paths: operations.reduce((paths, op) => {
    const path = op.path.replace(/:(\w+)/g, '{$1}');
    paths[path] = { ...paths[path], [op.method.toLowerCase()]: toOperation(op) };
    return paths;
  }, {}),
};
