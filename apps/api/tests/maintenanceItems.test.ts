import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb(mongod);
});

afterEach(async () => {
  await mongoose.connection.db?.dropDatabase();
});

describe('MaintenanceItem', () => {
  it('popula os defaults da A1 + AMS Lite na primeira listagem', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/maintenance-items');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(7);
    expect(res.body.map((i: { name: string }) => i.name)).toContain('Bico (nozzle) 0.4mm');
  });

  it('não duplica os defaults numa segunda listagem', async () => {
    const app = getTestApp();
    await request(app).get('/api/maintenance-items');
    const res = await request(app).get('/api/maintenance-items');
    expect(res.body).toHaveLength(7);
  });

  it('permite editar o custo e a vida útil de um item', async () => {
    const app = getTestApp();
    const listRes = await request(app).get('/api/maintenance-items');
    const id = listRes.body[0]._id;
    const patchRes = await request(app).patch(`/api/maintenance-items/${id}`).send({ lifespanHours: 999 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.lifespanHours).toBe(999);
  });
});
