import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { env } from '../../config/env.js';
import { ApiError } from '../../utils/ApiError.js';

const rootOf = (folder) => path.resolve(env.UPLOAD_DIR, folder);

export const uploadSingle = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
}).single('file');

// Client ke bataye type par bharosa nahi: file ke pehle bytes check hote hain
const SIGNATURES = [
  { mime: 'image/jpeg', ext: 'jpg', bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', ext: 'png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { mime: 'application/pdf', ext: 'pdf', bytes: [0x25, 0x50, 0x44, 0x46] },
];

export async function saveFile(file, folder = 'kyc') {
  if (!file) throw new ApiError(400, 'File required');
  const type = SIGNATURES.find((s) => s.bytes.every((b, i) => file.buffer[i] === b));
  if (!type) throw new ApiError(400, 'Only JPG, PNG or PDF files are allowed');
  const root = rootOf(folder);
  await mkdir(root, { recursive: true });
  const fileName = `${randomUUID()}.${type.ext}`;
  await writeFile(path.join(root, fileName), file.buffer);
  return { fileName, mime: type.mime };
}

export const filePath = (fileName, folder = 'kyc') => path.join(rootOf(folder), path.basename(fileName));
export const removeFile = (fileName, folder = 'kyc') => unlink(filePath(fileName, folder)).catch(() => {});
