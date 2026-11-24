import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { DiscoveredModelModel } from '../src/models/DiscoveredModel';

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

function makeDoc(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    source: 'mercadoLivre',
    searchTerm: 'organizador de mesa',
    sourceUrl: 'https://example.com/item/1',
    title: 'Organizador de mesa',
    demandSignalRaw: 50,
    scoreComponents: { demand: 80, throughput: null, volumeFit: null, margin: null },
    compositeScore: 80,
    isPartialScore: true,
    cachedUntil: new Date(Date.now() + 1000 * 60 * 60 * 24),
    ...overrides,
  };
}

describe('GET /api/discovered-models', () => {
  it('lista ordenado por compositeScore decrescente', async () => {
    await DiscoveredModelModel.create([makeDoc({ compositeScore: 40 }), makeDoc({ compositeScore: 90 })]);
    const app = getTestApp();
    const res = await request(app).get('/api/discovered-models');
    expect(res.status).toBe(200);
    expect(res.body.map((d: { compositeScore: number }) => d.compositeScore)).toEqual([90, 40]);
  });

  it('filtra por source e searchTerm', async () => {
    await DiscoveredModelModel.create([
      makeDoc({ source: 'etsy', searchTerm: 'miniatura' }),
      makeDoc({ source: 'mercadoLivre', searchTerm: 'organizador de mesa' }),
    ]);
    const app = getTestApp();
    const res = await request(app).get('/api/discovered-models?source=etsy');
    expect(res.body).toHaveLength(1);
    expect(res.body[0].source).toBe('etsy');
  });

  it('nunca retorna documentos marcadores de cache vazio (isEmptyMarker)', async () => {
    await DiscoveredModelModel.create([
      makeDoc({ compositeScore: 90 }),
      {
        source: 'makerWorld',
        searchTerm: 'termo-sem-resultados',
        isEmptyMarker: true,
        cachedUntil: new Date(Date.now() + 1000 * 60 * 60 * 24),
      },
    ]);
    const app = getTestApp();
    const res = await request(app).get('/api/discovered-models');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body.every((d: { isEmptyMarker?: boolean }) => !d.isEmptyMarker)).toBe(true);
  });
});
