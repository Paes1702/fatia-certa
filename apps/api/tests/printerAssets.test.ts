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

describe('PrinterAsset CRUD', () => {
  it('não tem defaults — lista vazia até o usuário cadastrar', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/printer-assets');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('cria um ativo de impressora', async () => {
    const app = getTestApp();
    const res = await request(app)
      .post('/api/printer-assets')
      .send({ name: 'Bambu Lab A1 + AMS Lite', purchasePriceBRL: 4000, lifespanHours: 4000 });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Bambu Lab A1 + AMS Lite');
  });

  it('aceita e persiste os campos de conectividade MQTT e amsTraySlots', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/printer-assets').send({
      name: 'Bambu Lab A1 + AMS Lite',
      purchasePriceBRL: 4000,
      lifespanHours: 4000,
      ipAddress: '192.168.0.50',
      accessCode: '12345678',
      serialNumber: 'AC12345',
      mqttEnabled: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.ipAddress).toBe('192.168.0.50');
    expect(res.body.mqttEnabled).toBe(true);
    expect(res.body.amsTraySlots).toEqual([
      { slotIndex: 0, filamentTypeId: null },
      { slotIndex: 1, filamentTypeId: null },
      { slotIndex: 2, filamentTypeId: null },
      { slotIndex: 3, filamentTypeId: null },
    ]);
  });

  it('atualiza amsTraySlots mapeando um FilamentType a um slot', async () => {
    const app = getTestApp();
    const createRes = await request(app)
      .post('/api/printer-assets')
      .send({ name: 'A1', purchasePriceBRL: 4000, lifespanHours: 4000 });
    const id = createRes.body._id;
    const filamentTypeId = new mongoose.Types.ObjectId().toString();

    const patchRes = await request(app)
      .patch(`/api/printer-assets/${id}`)
      .send({
        amsTraySlots: [
          { slotIndex: 0, filamentTypeId },
          { slotIndex: 1, filamentTypeId: null },
          { slotIndex: 2, filamentTypeId: null },
          { slotIndex: 3, filamentTypeId: null },
        ],
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.amsTraySlots[0].filamentTypeId).toBe(filamentTypeId);
  });

  it('rejeita um ipAddress mal formado com 400 (ex.: URL colada em vez de IP puro)', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/printer-assets').send({
      name: 'A1',
      purchasePriceBRL: 4000,
      lifespanHours: 4000,
      ipAddress: 'http://192.168.0.50',
    });
    expect(res.status).toBe(400);
  });
});
