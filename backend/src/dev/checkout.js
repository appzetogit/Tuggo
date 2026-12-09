// Sirf development: Razorpay test checkout ko bina User app ke aazmane ka page
import { Router } from 'express';

const HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Tuggo checkout test</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 26rem; margin: 2rem auto; padding: 0 1rem; }
    form { display: flex; gap: .5rem; margin: .75rem 0; }
    input { flex: 1; min-width: 0; padding: .5rem; }
    button { padding: .5rem 1rem; }
    pre { background: #f1f5f9; color: #0f172a; padding: .75rem; white-space: pre-wrap; }
  </style>
</head>
<body>
  <h1>Razorpay test checkout</h1>
  <p>Wallet top-up. Sirf test mode, asli paisa nahi katta.</p>
  <form id="phone"><input name="v" placeholder="10 digit phone" pattern="[6-9][0-9]{9}" required><button>OTP bhejein</button></form>
  <form id="otp" hidden><input name="v" placeholder="OTP (backend console me)" required><button>Login</button></form>
  <form id="pay" hidden><input name="v" type="number" min="1" max="100000" value="10" required><button>₹ top-up</button></form>
  <pre id="log" role="status"></pre>
  <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  <script src="checkout.js"></script>
</body>
</html>`;

const SCRIPT = String.raw`
let phone;
let token;
const $ = (id) => document.getElementById(id);
const log = (text) => { $('log').textContent += text + '\n'; };

async function api(path, body) {
  const res = await fetch('/api/v1' + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    body: body && JSON.stringify(body),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.details?.[0]?.message || json.message);
  return json.data;
}

const onSubmit = (id, work) => $(id).addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await work(e.target.elements.v.value.trim()); } catch (err) { log('Error: ' + err.message); }
});

const balance = async () => log('Wallet balance: ₹' + (await api('/user/wallet')).balance / 100);

onSubmit('phone', async (value) => {
  phone = value;
  await api('/auth/otp/request', { phone });
  $('otp').hidden = false;
  log('OTP backend console me dekhein.');
});

onSubmit('otp', async (otp) => {
  token = (await api('/auth/otp/verify', { phone, otp, role: 'user' })).accessToken;
  $('pay').hidden = false;
  log('Login ho gaya.');
  await balance();
});

onSubmit('pay', async (rupees) => {
  const order = await api('/user/wallet/topup', { amount: Math.round(Number(rupees) * 100) });
  if (order.gateway !== 'razorpay') throw new Error('Razorpay keys set nahi hain');
  log('Order: ' + order.orderId);
  const checkout = new Razorpay({
    key: order.keyId,
    order_id: order.orderId,
    amount: order.amount,
    currency: order.currency,
    name: 'Tuggo (test)',
    handler: async (r) => {
      try {
        const result = await api('/user/payments/' + order.paymentId + '/verify', {
          razorpayPaymentId: r.razorpay_payment_id,
          signature: r.razorpay_signature,
        });
        log('Verify ho gaya, payment ' + result.status);
        await balance();
      } catch (err) { log('Verify fail: ' + err.message); }
    },
  });
  checkout.on('payment.failed', (r) => log('Payment fail: ' + r.error.description));
  checkout.open();
});
`;

export const devCheckoutRouter = Router();

// Razorpay ka script, iframe aur bank popup chalne ke liye sirf is page par headers dheele
devCheckoutRouter.use((_req, res, next) => {
  res.set(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' https://*.razorpay.com; style-src 'self' 'unsafe-inline'; " +
      "frame-src https://*.razorpay.com; connect-src 'self' https://*.razorpay.com; img-src 'self' data: https://*.razorpay.com",
  );
  res.set('Cross-Origin-Opener-Policy', 'unsafe-none');
  next();
});
devCheckoutRouter.get('/checkout', (_req, res) => res.type('html').send(HTML));
devCheckoutRouter.get('/checkout.js', (_req, res) => res.type('js').send(SCRIPT));
