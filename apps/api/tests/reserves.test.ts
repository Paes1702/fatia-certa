import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { ReserveLedgerEntryModel } from '../src/models/ReserveLedgerEntry';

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

describe('GET /api/reserves/balance', () => {
  it('soma créditos e débitos por tipo de reserva', async () => {
    const app = getTestApp();
    await ReserveLedgerEntryModel.create([
      { reserveType: 'filament', direction: 'credit', amountBRL: 10 },
      { reserveType: 'filament', direction: 'credit', amountBRL: 5 },
      { reserveType: 'filament', direction: 'debit', amountBRL: 8, note: 'Comprei um rolo novo' },
      { reserveType: 'maintenance', direction: 'credit', amountBRL: 3 },
    ]);

    const res = await request(app).get('/api/reserves/balance');
    expect(res.status).toBe(200);
    expect(res.body.filamentBalanceBRL).toBe(7);
    expect(res.body.maintenanceBalanceBRL).toBe(3);
  });

  it('retorna zero quando não há lançamentos', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/reserves/balance');
    expect(res.body).toEqual({ filamentBalanceBRL: 0, maintenanceBalanceBRL: 0 });
  });
});

describe('POST /api/reserves/withdraw', () => {
  it('registra uma retirada manual da reserva', async () => {
    const app = getTestApp();
    const res = await request(app)
      .post('/api/reserves/withdraw')
      .send({ reserveType: 'maintenance', amountBRL: 180, note: 'Troquei o hotend' });
    expect(res.status).toBe(201);
    expect(res.body.direction).toBe('debit');
  });
});
