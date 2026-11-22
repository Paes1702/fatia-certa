import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { toCoreFiscalConfig } from '../src/services/fiscalConfigService';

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

describe('FiscalConfig', () => {
  it('cria valores default na primeira leitura', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/fiscal-config');
    expect(res.status).toBe(200);
    expect(res.body.mei.dasMonthlyBRL).toBe(76);
    expect(res.body.simples.brackets).toHaveLength(3);
  });

  it('permite atualizar o valor do DAS', async () => {
    const app = getTestApp();
    await request(app).get('/api/fiscal-config');
    const putRes = await request(app).put('/api/fiscal-config').send({ mei: { dasMonthlyBRL: 80, annualRevenueLimitBRL: 81000 } });
    expect(putRes.status).toBe(200);
    expect(putRes.body.mei.dasMonthlyBRL).toBe(80);
  });
});

describe('toCoreFiscalConfig', () => {
  it('converte revenueUpToBRL nulo para Infinity', () => {
    const converted = toCoreFiscalConfig({
      mei: { dasMonthlyBRL: 76, annualRevenueLimitBRL: 81000 },
      simples: {
        brackets: [
          { revenueUpToBRL: 180000, effectiveRatePercent: 0.06 },
          { revenueUpToBRL: null, effectiveRatePercent: 0.135 },
        ],
      },
    } as never);
    expect(converted.simples.brackets[1].revenueUpToBRL).toBe(Infinity);
  });
});
