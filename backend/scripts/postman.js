// docs/openapi.js se Postman collection: npm run postman
import { writeFileSync } from 'node:fs';
import { operations } from '../src/docs/openapi.js';

const folders = new Map();
for (const op of operations) {
  const path = op.path.replace(/:(\w+)/g, '{{$1}}');
  const query = Object.entries(op.query ?? {}).map(([key, value]) => ({ key, value: String(value), disabled: !['lat', 'lng', 'by', 'from', 'to', 'radiusKm'].includes(key) }));
  const body = op.form
    ? { mode: 'formdata', formdata: Object.entries(op.form).map(([key, value]) => (value === null ? { key, type: 'file', src: [] } : { key, type: 'text', value })) }
    : op.body && { mode: 'raw', raw: JSON.stringify(op.body, null, 2), options: { raw: { language: 'json' } } };
  const token = op.path.startsWith('/admin') || op.path.startsWith('/auth/admin') ? 'adminToken' : op.path.startsWith('/owner') ? 'ownerToken' : 'userToken';

  if (!folders.has(op.tag)) folders.set(op.tag, []);
  folders.get(op.tag).push({
    name: op.summary,
    request: {
      method: op.method,
      auth: op.public ? { type: 'noauth' } : { type: 'bearer', bearer: [{ key: 'token', value: `{{${token}}}` }] },
      url: { raw: `{{baseUrl}}${path}`, host: ['{{baseUrl}}'], path: path.slice(1).split('/'), query },
      ...(body && { body }),
    },
  });
}

writeFileSync(
  new URL('../docs/tuggo.postman_collection.json', import.meta.url),
  `${JSON.stringify(
    {
      info: { name: 'Tuggo API', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
      variable: ['userToken', 'ownerToken', 'adminToken', 'id'].map((key) => ({ key, value: '' })).concat({ key: 'baseUrl', value: 'http://localhost:5000/api/v1' }),
      item: [...folders].map(([name, item]) => ({ name, item })),
    },
    null,
    2,
  )}\n`,
);
console.log(`${operations.length} requests -> docs/tuggo.postman_collection.json`);
