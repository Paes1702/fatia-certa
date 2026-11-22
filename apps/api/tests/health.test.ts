import request from 'supertest';
import { getTestApp } from './helpers/testApp';

describe('GET /health', () => {
  it('retorna status ok', async () => {
    const app = getTestApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
