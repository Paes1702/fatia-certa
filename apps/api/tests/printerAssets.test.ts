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

describe('PrinterAsset CRUD', () => {
  it('não tem defaults — lista vazia até o usuário cadastrar', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/printer-assets');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('cria um ativo de impressora', async () => {
    const app = getTestApp();
    const res = await request(app)
      .post('/api/printer-assets')
      .send({ name: 'Bambu Lab A1 + AMS Lite', purchasePriceBRL: 4000, lifespanHours: 4000 });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Bambu Lab A1 + AMS Lite');
  });
});
