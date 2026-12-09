import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';

beforeAll(() => connectDb('mongodb://127.0.0.1:27018/tuggo_test?replicaSet=rs0'));
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('phase 0', () => {
  it('health reports database up', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.data.database).toBe('up');
  });

  it('unknown route returns JSON 404', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });

  it('transaction commits and rolls back', async () => {
    const col = mongoose.connection.collection('tx_check');
    await col.insertOne({ n: 0 });
    await mongoose.connection.transaction((session) => col.insertOne({ n: 1 }, { session }));
    await expect(
      mongoose.connection.transaction(async (session) => {
        await col.insertOne({ n: 2 }, { session });
        throw new Error('rollback');
      }),
    ).rejects.toThrow('rollback');
    expect(await col.countDocuments()).toBe(2);
  });
});
