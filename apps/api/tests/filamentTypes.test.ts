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

describe('FilamentType CRUD', () => {
  it('cria e lista tipos de filamento', async () => {
    const app = getTestApp();
    const createRes = await request(app).post('/api/filament-types').send({
      name: 'PLA Basic Preto Bambu',
      material: 'PLA',
      brand: 'Bambu Lab',
      color: 'Preto',
      replacementPricePerKg: 120,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.name).toBe('PLA Basic Preto Bambu');

    const listRes = await request(app).get('/api/filament-types');
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
  });

  it('rejeita preço de reposição negativo', async () => {
    const app = getTestApp();
    const res = await request(app)
      .post('/api/filament-types')
      .send({ name: 'X', material: 'PLA', brand: 'Y', color: 'Z', replacementPricePerKg: -5 });
    expect(res.status).toBe(400);
  });

  it('atualiza e remove um tipo de filamento', async () => {
    const app = getTestApp();
    const createRes = await request(app).post('/api/filament-types').send({
      name: 'PETG Transparente',
      material: 'PETG',
      brand: 'Bambu Lab',
      color: 'Transparente',
      replacementPricePerKg: 140,
    });
    const id = createRes.body._id;

    const patchRes = await request(app).patch(`/api/filament-types/${id}`).send({ replacementPricePerKg: 150 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.replacementPricePerKg).toBe(150);

    const deleteRes = await request(app).delete(`/api/filament-types/${id}`);
    expect(deleteRes.status).toBe(204);

    const getRes = await request(app).get(`/api/filament-types/${id}`);
    expect(getRes.status).toBe(404);
  });

  it('retorna 400 (não 500) para um ObjectId malformado', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/filament-types/not-a-valid-object-id');
    expect(res.status).toBe(400);
  });
});
