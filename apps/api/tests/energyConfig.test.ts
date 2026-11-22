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

describe('EnergyConfig', () => {
  it('cria valores default na primeira leitura', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/energy-config');
    expect(res.status).toBe(200);
    expect(res.body.currentFlag).toBe('verde');
    expect(res.body.printerAveragePowerW).toBe(150);
  });

  it('permite atualizar a tarifa e a bandeira', async () => {
    const app = getTestApp();
    await request(app).get('/api/energy-config');
    const putRes = await request(app)
      .put('/api/energy-config')
      .send({ tariffPerKwhBRL: 0.95, currentFlag: 'vermelha1' });
    expect(putRes.status).toBe(200);
    expect(putRes.body.tariffPerKwhBRL).toBe(0.95);
    expect(putRes.body.currentFlag).toBe('vermelha1');
  });
});
