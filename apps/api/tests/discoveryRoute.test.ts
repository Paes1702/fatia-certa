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

describe('POST /api/discovery/search', () => {
  it('responde 202 imediatamente, sem esperar a varredura terminar', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/discovery/search');
    expect(res.status).toBe(202);
    expect(res.body.started).toBe(true);
  });
});

describe('GET /api/discovery/status', () => {
  it('retorna o progresso atual', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/discovery/status');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('running');
    expect(res.body).toHaveProperty('sources');
  });
});
