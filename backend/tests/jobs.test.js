import mongoose from 'mongoose';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectDb } from '../src/config/db.js';
import { JobLease, withLease } from '../src/jobs/lease.js';

beforeAll(async () => {
  await connectDb('mongodb://127.0.0.1:27018/tuggo_jobs?replicaSet=rs0');
  await mongoose.connection.dropDatabase();
  await JobLease.init();
});
afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

describe('job lease', () => {
  it('lets only one runner in at a time, then frees the lease', async () => {
    let running = 0;
    let max = 0;
    const work = async () => {
      running += 1;
      max = Math.max(max, running);
      await new Promise((r) => setTimeout(r, 50));
      running -= 1;
    };
    const results = await Promise.all([1, 2, 3].map(() => withLease('t', 60_000, work)));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(max).toBe(1);
    expect(await withLease('t', 60_000, work)).toBe(true); // pichhla run khatam, lease khul gayi
  });

  it('takes over a lease left behind by a crashed server', async () => {
    await JobLease.create({ _id: 'crashed', holder: 'dead-server', until: new Date(Date.now() - 1) });
    expect(await withLease('crashed', 60_000, async () => {})).toBe(true);
    await JobLease.updateOne({ _id: 'crashed' }, { holder: 'other', until: new Date(Date.now() + 60_000) });
    expect(await withLease('crashed', 60_000, async () => {})).toBe(false);
  });

  it('frees the lease even when the job fails', async () => {
    await expect(withLease('fail', 60_000, async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(await withLease('fail', 60_000, async () => {})).toBe(true);
  });
});
