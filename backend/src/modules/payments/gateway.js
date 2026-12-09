import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

// Keys .env me hon to Razorpay, warna mock
export const gatewayName = env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET ? 'razorpay' : 'mock';
export const isMock = () => gatewayName === 'mock' && env.NODE_ENV !== 'production';

export async function createOrder(amount, receipt) {
  if (gatewayName === 'mock') {
    if (!isMock()) throw new ApiError(501, 'Payment gateway configure nahi hai');
    return `order_mock_${randomBytes(9).toString('hex')}`;
  }
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: authHeader(),
    },
    body: JSON.stringify({ amount, currency: 'INR', receipt }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new ApiError(502, 'Payment gateway ne order nahi banaya');
  return (await res.json()).id;
}

const authHeader = () => `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString('base64')}`;

// Signature sirf ye batata hai ki payment hui; paisa aaya ya nahi ye Razorpay se poochhte hain
export async function assertCaptured(paymentId, { orderId, amount }) {
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: authHeader() },
    signal: AbortSignal.timeout(15_000),
  }).catch(() => null);
  if (!res?.ok) throw new ApiError(502, 'Payment status check nahi ho paya, thodi der me dobara try karein');
  const payment = await res.json();
  if (payment.order_id !== orderId || payment.amount !== amount || payment.currency !== 'INR') {
    throw new ApiError(400, 'Payment verify nahi hua');
  }
  if (payment.status !== 'captured') throw new ApiError(409, 'Payment abhi capture nahi hua, thodi der me dobara check karein');
}

export function validSignature(payload, signature, secret) {
  if (!secret || !signature) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(payload).digest('hex'));
  const given = Buffer.from(String(signature));
  return expected.length === given.length && timingSafeEqual(expected, given);
}
