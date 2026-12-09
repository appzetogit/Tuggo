import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    env: {
      NODE_ENV: 'test',
      UPLOAD_DIR: 'node_modules/.test-uploads',
      JWT_SECRET: 'test-only-secret-test-only-secret-123',
      RAZORPAY_KEY_ID: '',
      RAZORPAY_KEY_SECRET: '',
      RAZORPAY_WEBHOOK_SECRET: 'test-webhook-secret',
    },
    fileParallelism: false,
  },
});
