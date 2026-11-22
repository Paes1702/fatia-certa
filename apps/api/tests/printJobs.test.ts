import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { getFailureRatePercent } from '../src/routes/printJobs';
import { PrintJobModel } from '../src/models/PrintJob';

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

describe('PrintJob', () => {
  it('registra uma impressão manual', async () => {
    const app = getTestApp();
    const modelId = new mongoose.Types.ObjectId().toString();
    const res = await request(app).post('/api/print-jobs').send({
      modelId,
      actualPrintTimeMinutes: 190,
      success: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.source).toBe('manual');
  });
});

describe('getFailureRatePercent', () => {
  it('retorna 0 quando não há histórico', async () => {
    const rate = await getFailureRatePercent(new mongoose.Types.ObjectId().toString());
    expect(rate).toBe(0);
  });

  it('calcula a fração de falhas sobre o total de tentativas', async () => {
    const modelId = new mongoose.Types.ObjectId();
    await PrintJobModel.create([
      { modelId, source: 'manual', actualPrintTimeMinutes: 180, success: true, date: new Date() },
      { modelId, source: 'manual', actualPrintTimeMinutes: 180, success: false, failureReason: 'spaghetti', date: new Date() },
      { modelId, source: 'manual', actualPrintTimeMinutes: 180, success: true, date: new Date() },
      { modelId, source: 'manual', actualPrintTimeMinutes: 180, success: true, date: new Date() },
    ]);
    const rate = await getFailureRatePercent(modelId.toString());
    expect(rate).toBe(0.25);
  });

  it('limita (cap) a taxa de falha em 0.5 quando a amostra é pequena e falhou 100%', async () => {
    const modelId = new mongoose.Types.ObjectId();
    await PrintJobModel.create([
      { modelId, source: 'manual', actualPrintTimeMinutes: 180, success: false, failureReason: 'spaghetti', date: new Date() },
    ]);
    const rate = await getFailureRatePercent(modelId.toString());
    expect(rate).toBe(0.5);
  });
});
