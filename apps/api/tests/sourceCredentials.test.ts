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

describe('SourceCredentials', () => {
  it('cria o singleton vazio na primeira leitura', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/source-credentials');
    expect(res.status).toBe(200);
    expect(res.body._id).toBe('singleton');
    expect(res.body.mercadoLivre?.clientId).toBeUndefined();
  });

  it('atualiza parcialmente as credenciais de uma fonte sem afetar as outras', async () => {
    const app = getTestApp();
    await request(app).put('/api/source-credentials').send({ etsy: { apiKey: 'etsy-key-1' } });
    const res = await request(app)
      .put('/api/source-credentials')
      .send({ thingiverse: { apiToken: 'thing-token-1' } });

    expect(res.status).toBe(200);
    expect(res.body.etsy.apiKey).toBe('etsy-key-1');
    expect(res.body.thingiverse.apiToken).toBe('thing-token-1');
  });

  it('aceita definir o filamento de referência padrão', async () => {
    const app = getTestApp();
    const filamentTypeId = new mongoose.Types.ObjectId().toString();
    const res = await request(app)
      .put('/api/source-credentials')
      .send({ defaultFilamentTypeId: filamentTypeId });
    expect(res.status).toBe(200);
    expect(res.body.defaultFilamentTypeId).toBe(filamentTypeId);
  });
});
