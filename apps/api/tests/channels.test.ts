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

describe('Channel CRUD', () => {
  it('cria um canal de marketplace com taxas', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/channels').send({
      name: 'Mercado Livre',
      type: 'marketplace',
      feePercent: 0.12,
      fixedFeeBRL: 5,
      paymentFeePercent: 0.03,
      requiresInvoice: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.type).toBe('marketplace');
  });

  it('cria um canal pessoal sem taxas', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/channels').send({
      name: 'Amigo/Família',
      type: 'pessoal',
      feePercent: 0,
      fixedFeeBRL: 0,
      paymentFeePercent: 0,
      requiresInvoice: false,
    });
    expect(res.status).toBe(201);
  });
});
