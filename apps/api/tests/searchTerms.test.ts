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

describe('SearchTerm CRUD', () => {
  it('cria e lista termos de busca', async () => {
    const app = getTestApp();
    await request(app).post('/api/search-terms').send({ term: 'organizador de mesa' });
    const res = await request(app).get('/api/search-terms');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].term).toBe('organizador de mesa');
  });

  it('rejeita termo duplicado', async () => {
    const app = getTestApp();
    await request(app).post('/api/search-terms').send({ term: 'miniatura RPG' });
    const res = await request(app).post('/api/search-terms').send({ term: 'miniatura RPG' });
    expect(res.status).toBe(400);
  });

  it('remove um termo', async () => {
    const app = getTestApp();
    const createRes = await request(app).post('/api/search-terms').send({ term: 'suporte de celular' });
    const deleteRes = await request(app).delete(`/api/search-terms/${createRes.body._id}`);
    expect(deleteRes.status).toBe(204);
    const listRes = await request(app).get('/api/search-terms');
    expect(listRes.body).toHaveLength(0);
  });
});
