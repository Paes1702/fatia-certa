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

  it('atualiza atualizadoEm para a data atual após um PUT', async () => {
    const app = getTestApp();
    const getRes = await request(app).get('/api/fiscal-config');
    const originalAtualizadoEm = getRes.body.atualizadoEm;

    const putRes = await request(app)
      .put('/api/fiscal-config')
      .send({ mei: { dasMonthlyBRL: 80, annualRevenueLimitBRL: 81000 } });
    expect(putRes.status).toBe(200);
    expect(putRes.body.atualizadoEm).not.toBe(originalAtualizadoEm);
    expect(new Date(putRes.body.atualizadoEm).getTime()).toBeGreaterThan(new Date(originalAtualizadoEm).getTime());
  });

  it('rejeita PUT com brackets vazio (400)', async () => {
    const app = getTestApp();
    await request(app).get('/api/fiscal-config');
    const putRes = await request(app)
      .put('/api/fiscal-config')
      .send({ simples: { brackets: [] } });
    expect(putRes.status).toBe(400);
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

  it('ordena faixas fora de ordem de forma ascendente, com a faixa nula/Infinity por último', () => {
    const converted = toCoreFiscalConfig({
      mei: { dasMonthlyBRL: 76, annualRevenueLimitBRL: 81000 },
      simples: {
        brackets: [
          { revenueUpToBRL: null, effectiveRatePercent: 0.135 },
          { revenueUpToBRL: 360000, effectiveRatePercent: 0.112 },
          { revenueUpToBRL: 180000, effectiveRatePercent: 0.06 },
        ],
      },
    } as never);
    expect(converted.simples.brackets.map((b) => b.revenueUpToBRL)).toEqual([180000, 360000, Infinity]);
    expect(converted.simples.brackets[2].effectiveRatePercent).toBe(0.135);
  });
});
