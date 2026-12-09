import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app.js';
import { operations } from '../src/docs/openapi.js';
import { apiRouter } from '../src/routes/index.js';

// Express me jitne method+route hain
const countRoutes = (router) =>
  router.stack.reduce((sum, layer) => {
    if (layer.route) return sum + Object.keys(layer.route.methods).length;
    return sum + (layer.handle?.stack ? countRoutes(layer.handle) : 0);
  }, 0);

describe('API docs', () => {
  it('documents as many operations as the app serves', () => {
    // account router user aur owner dono par mount hota hai, isliye har mount alag gina jata hai
    expect(operations.length).toBe(countRoutes(apiRouter));
    expect(new Set(operations.map((o) => `${o.method} ${o.path}`)).size).toBe(operations.length);
  });

  it('every protected operation exists and rejects anonymous calls', async () => {
    for (const op of operations.filter((o) => !o.public)) {
      const url = `/api/v1${op.path.replace(/:\w+/g, '665f00000000000000000000')}`;
      const res = await request(app)[op.method.toLowerCase()](url);
      expect(res.status, `${op.method} ${op.path}`).toBe(401);
    }
  });

  it('serves Swagger UI', async () => {
    const res = await request(app).get('/api/v1/docs/').expect(200);
    expect(res.text).toContain('swagger-ui');
  });
});
