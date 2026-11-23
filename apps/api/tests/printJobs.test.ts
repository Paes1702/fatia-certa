import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import AdmZip from 'adm-zip';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { getFailureRatePercent } from '../src/routes/printJobs';
import { PrintJobModel } from '../src/models/PrintJob';
import { FilamentTypeModel } from '../src/models/FilamentType';
import { backfillMissingStatus } from '../src/startup/backfillMissingStatus';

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

const sampleSliceInfoXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="prediction" value="3045"/>
    <filament id="1" type="PLA" color="#FFFFFFFF" used_m="3.5" used_g="12.50"/>
    <filament id="2" type="PLA" color="#000000FF" used_m="1.2" used_g="4.30"/>
  </plate>
</config>`;

describe('POST /api/print-jobs/import', () => {
  it('importa um .3mf e cria um printJob pendente com os dados extraídos', async () => {
    const app = getTestApp();
    const zip = new AdmZip();
    zip.addFile('Metadata/slice_info.config', Buffer.from(sampleSliceInfoXml, 'utf-8'));

    const res = await request(app)
      .post('/api/print-jobs/import')
      .attach('file', zip.toBuffer(), 'peca.3mf');

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending_review');
    expect(res.body.source).toBe('upload');
    expect(res.body.sourceFileName).toBe('peca.3mf');
    expect(res.body.inferredFilamentUsages).toHaveLength(2);
    expect(res.body.inferredFilamentUsages[0].grams).toBe(12.5);
    expect(res.body.actualPrintTimeMinutes).toBe(51);
  });

  it('retorna 400 para um .3mf sem Metadata/slice_info.config', async () => {
    const app = getTestApp();
    const zip = new AdmZip();
    zip.addFile('Metadata/outro.config', Buffer.from('x'));
    const res = await request(app).post('/api/print-jobs/import').attach('file', zip.toBuffer(), 'peca.3mf');
    expect(res.status).toBe(400);
  });

  it('retorna 400 para uma extensão não suportada', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/print-jobs/import').attach('file', Buffer.from('x'), 'peca.stl');
    expect(res.status).toBe(400);
  });

  it('retorna 400 quando nenhum arquivo é enviado', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/print-jobs/import');
    expect(res.status).toBe(400);
  });

  it('sugere automaticamente um FilamentType quando material e cor batem exatamente com um cadastrado', async () => {
    const app = getTestApp();
    const filamentType = await FilamentTypeModel.create({
      name: 'PLA Branco Teste',
      material: 'PLA',
      brand: 'Bambu Lab',
      color: '#FFFFFFFF',
      replacementPricePerKg: 120,
    });
    const zip = new AdmZip();
    zip.addFile('Metadata/slice_info.config', Buffer.from(sampleSliceInfoXml, 'utf-8'));

    const res = await request(app).post('/api/print-jobs/import').attach('file', zip.toBuffer(), 'peca.3mf');
    expect(res.body.inferredFilamentUsages[0].filamentTypeId).toBe(filamentType._id.toString());
    expect(res.body.inferredFilamentUsages[1].filamentTypeId).toBeNull();
  });

  it('define inferenceUncertain: true quando algum uso de filamento não tem FilamentType correspondente', async () => {
    const app = getTestApp();
    // Nenhum FilamentType cadastrado — nenhuma cor/material do .3mf vai casar.
    const zip = new AdmZip();
    zip.addFile('Metadata/slice_info.config', Buffer.from(sampleSliceInfoXml, 'utf-8'));

    const res = await request(app).post('/api/print-jobs/import').attach('file', zip.toBuffer(), 'peca.3mf');
    expect(res.status).toBe(201);
    expect(res.body.inferenceUncertain).toBe(true);
  });
});

describe('backfillMissingStatus', () => {
  it('preenche status: confirmed em documentos pré-existentes sem o campo status', async () => {
    // Usamos insertOne diretamente na collection (bypassando o Mongoose) para simular
    // fielmente um documento gravado pela Fase 1/2, antes do campo `status` existir —
    // PrintJobModel.create() aplicaria o default e não reproduziria o bug.
    const modelId = new mongoose.Types.ObjectId();
    const insertResult = await PrintJobModel.collection.insertOne({
      modelId,
      source: 'manual',
      actualPrintTimeMinutes: 120,
      success: true,
      date: new Date(),
    });

    const beforeDoc = await PrintJobModel.collection.findOne({ _id: insertResult.insertedId });
    expect(beforeDoc?.status).toBeUndefined();

    await backfillMissingStatus();

    const afterDoc = await PrintJobModel.collection.findOne({ _id: insertResult.insertedId });
    expect(afterDoc?.status).toBe('confirmed');

    const confirmedJobs = await PrintJobModel.find({ status: 'confirmed' });
    expect(confirmedJobs.map((j) => j._id.toString())).toContain(insertResult.insertedId.toString());
  });
});
