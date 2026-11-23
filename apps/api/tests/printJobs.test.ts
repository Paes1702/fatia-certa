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

describe('fila de confirmação (status pending_review)', () => {
  it('cria jobs pendentes diretamente no model e filtra por status na listagem', async () => {
    const app = getTestApp();
    await PrintJobModel.create({
      source: 'upload',
      status: 'pending_review',
      actualPrintTimeMinutes: 90,
      success: true,
      sourceFileName: 'peca.3mf',
    });
    await request(app).post('/api/print-jobs').send({
      modelId: new mongoose.Types.ObjectId().toString(),
      actualPrintTimeMinutes: 100,
      success: true,
    });

    const pendingRes = await request(app).get('/api/print-jobs?status=pending_review');
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body).toHaveLength(1);
    expect(pendingRes.body[0].sourceFileName).toBe('peca.3mf');

    const confirmedRes = await request(app).get('/api/print-jobs?status=confirmed');
    expect(confirmedRes.body).toHaveLength(1);
  });

  it('confirma um job pendente associando um modelId e ajustando os valores', async () => {
    const app = getTestApp();
    const job = await PrintJobModel.create({
      source: 'mqtt',
      status: 'pending_review',
      actualPrintTimeMinutes: 90,
      success: true,
      inferredFilamentUsages: [{ grams: 12.5 }],
    });
    const modelId = new mongoose.Types.ObjectId().toString();
    const filamentTypeId = new mongoose.Types.ObjectId().toString();

    const res = await request(app)
      .patch(`/api/print-jobs/${job._id}/confirm`)
      .send({
        modelId,
        actualFilamentUsages: [{ filamentTypeId, grams: 13 }],
        actualPrintTimeMinutes: 95,
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('confirmed');
    expect(res.body.modelId).toBe(modelId);
    expect(res.body.actualFilamentUsages).toEqual([{ filamentTypeId, grams: 13 }]);
    expect(res.body.actualPrintTimeMinutes).toBe(95);
  });

  it('permite corrigir success/failureReason ao confirmar', async () => {
    const app = getTestApp();
    const job = await PrintJobModel.create({
      source: 'mqtt',
      status: 'pending_review',
      actualPrintTimeMinutes: 90,
      success: true,
    });
    const res = await request(app)
      .patch(`/api/print-jobs/${job._id}/confirm`)
      .send({ modelId: new mongoose.Types.ObjectId().toString(), success: false, failureReason: 'spaghetti' });
    expect(res.body.success).toBe(false);
    expect(res.body.failureReason).toBe('spaghetti');
  });

  it('retorna 404 ao confirmar um id inexistente', async () => {
    const app = getTestApp();
    const res = await request(app)
      .patch(`/api/print-jobs/${new mongoose.Types.ObjectId()}/confirm`)
      .send({ modelId: new mongoose.Types.ObjectId().toString() });
    expect(res.status).toBe(404);
  });

  it('descarta um job pendente', async () => {
    const app = getTestApp();
    const job = await PrintJobModel.create({
      source: 'upload',
      status: 'pending_review',
      actualPrintTimeMinutes: 90,
      success: true,
    });
    const deleteRes = await request(app).delete(`/api/print-jobs/${job._id}`);
    expect(deleteRes.status).toBe(204);

    const listRes = await request(app).get('/api/print-jobs?status=pending_review');
    expect(listRes.body).toHaveLength(0);
  });

  it('getFailureRatePercent ignora jobs pending_review mesmo que tenham modelId preenchido', async () => {
    const modelId = new mongoose.Types.ObjectId();
    await PrintJobModel.create([
      { modelId, source: 'manual', status: 'confirmed', actualPrintTimeMinutes: 180, success: true, date: new Date() },
      { modelId, source: 'mqtt', status: 'pending_review', actualPrintTimeMinutes: 180, success: false, date: new Date() },
    ]);
    const rate = await getFailureRatePercent(modelId.toString());
    expect(rate).toBe(0);
  });
});
