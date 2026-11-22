import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { getWeightedAvgPricePaidPerKg } from '../src/routes/filamentSpools';
import { FilamentSpoolModel } from '../src/models/FilamentSpool';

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

describe('FilamentSpool CRUD', () => {
  it('cria um rolo com remainingG padrão igual ao peso comprado', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/filament-spools').send({
      filamentTypeId: new mongoose.Types.ObjectId().toString(),
      weightBoughtG: 1000,
      priceBoughtBRL: 90,
      purchaseDate: '2026-11-01',
    });
    expect(res.status).toBe(201);
    expect(res.body.remainingG).toBe(1000);
  });
});

describe('getWeightedAvgPricePaidPerKg', () => {
  it('calcula a média ponderada pelo peso entre vários rolos', async () => {
    const filamentTypeId = new mongoose.Types.ObjectId();
    await FilamentSpoolModel.create([
      { filamentTypeId, weightBoughtG: 1000, priceBoughtBRL: 90, purchaseDate: new Date(), remainingG: 1000 },
      { filamentTypeId, weightBoughtG: 1000, priceBoughtBRL: 130, purchaseDate: new Date(), remainingG: 1000 },
    ]);
    const avg = await getWeightedAvgPricePaidPerKg(filamentTypeId.toString());
    expect(avg).toBe(110);
  });

  it('retorna zero quando não há rolos daquele tipo', async () => {
    const avg = await getWeightedAvgPricePaidPerKg(new mongoose.Types.ObjectId().toString());
    expect(avg).toBe(0);
  });

  it('pondera corretamente quando os rolos têm pesos diferentes (não é média ingênua)', async () => {
    const filamentTypeId = new mongoose.Types.ObjectId();
    await FilamentSpoolModel.create([
      { filamentTypeId, weightBoughtG: 2000, priceBoughtBRL: 100, purchaseDate: new Date(), remainingG: 2000 },
      { filamentTypeId, weightBoughtG: 500, priceBoughtBRL: 50, purchaseDate: new Date(), remainingG: 500 },
    ]);
    const avg = await getWeightedAvgPricePaidPerKg(filamentTypeId.toString());
    // Média ponderada verdadeira: (100+50)/(2000+500)*1000 = 60.
    // Uma média ingênua de preço por kg de cada rolo daria (50+100)/2 = 75 — errado.
    expect(avg).toBe(60);
  });
});
