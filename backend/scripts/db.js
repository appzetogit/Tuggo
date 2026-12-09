// Project ka apna MongoDB (single-node replica set) port 27018 par.
// System ki MongoDB service (27017) ko ye touch nahi karta.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

const PORT = 27018;
const dbPath = fileURLToPath(new URL('../../.mongo-data', import.meta.url));
const installed = 'C:\\Program Files\\MongoDB\\Server\\8.2\\bin\\mongod.exe';
const bin = process.env.MONGOD_PATH || (existsSync(installed) ? installed : 'mongod');

mkdirSync(dbPath, { recursive: true });
const mongod = spawn(
  bin,
  ['--dbpath', dbPath, '--port', String(PORT), '--bind_ip', '127.0.0.1', '--replSet', 'rs0', '--quiet'],
  { stdio: ['ignore', 'ignore', 'inherit'] },
);
mongod.on('error', (err) => {
  console.error('mongod start nahi hua:', err.message);
  process.exit(1);
});
mongod.on('exit', (code) => {
  console.log(`mongod band hua (code ${code})`);
  process.exit(code ?? 0);
});

const conn = await mongoose
  .createConnection(`mongodb://127.0.0.1:${PORT}/admin?directConnection=true`, { serverSelectionTimeoutMS: 30000 })
  .asPromise();
try {
  await conn.db.admin().command({
    replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${PORT}` }] },
  });
} catch (err) {
  if (err.codeName !== 'AlreadyInitialized') throw err;
}
await conn.close();
console.log(`MongoDB ready: 127.0.0.1:${PORT} (rs0). Band karne ke liye Ctrl+C.`);
