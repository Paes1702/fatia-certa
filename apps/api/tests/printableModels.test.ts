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

describe('PrintableModel CRUD', () => {
  it('cria um modelo com uso de filamento multicolor', async () => {
    const app = getTestApp();
    const t1 = new mongoose.Types.ObjectId().toString();
    const t2 = new mongoose.Types.ObjectId().toString();
    const res = await request(app).post('/api/printable-models').send({
      name: 'Vaso geométrico',
      filamentUsages: [
        { filamentTypeId: t1, grams: 80 },
        { filamentTypeId: t2, grams: 20 },
      ],
      printTimeMinutes: 180,
      postProcessingMinutes: 10,
      category: 'decoração',
    });
    expect(res.status).toBe(201);
    expect(res.body.filamentUsages).toHaveLength(2);
  });

  it('rejeita um modelo sem nenhum uso de filamento', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/printable-models').send({
      name: 'Vazio',
      filamentUsages: [],
      printTimeMinutes: 60,
    });
    expect(res.status).toBe(400);
  });
});
