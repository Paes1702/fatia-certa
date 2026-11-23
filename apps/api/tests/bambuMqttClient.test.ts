import { EventEmitter } from 'events';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { setupTestDb, teardownTestDb } from './helpers/testApp';
import { PrinterAssetModel } from '../src/models/PrinterAsset';
import { getStatus } from '../src/integrations/bambuMqtt/statusStore';

jest.mock('mqtt', () => ({ connect: jest.fn() }));

import mqtt from 'mqtt';
import { startBambuMqttIfConfigured } from '../src/integrations/bambuMqtt/client';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb(mongod);
});

afterEach(async () => {
  await mongoose.connection.db?.dropDatabase();
  jest.clearAllMocks();
});

function makeFakeClient() {
  const fakeClient = new EventEmitter() as EventEmitter & { subscribe: jest.Mock; publish: jest.Mock };
  fakeClient.subscribe = jest.fn();
  fakeClient.publish = jest.fn();
  return fakeClient;
}

describe('startBambuMqttIfConfigured', () => {
  it('não conecta quando mqttEnabled é false', async () => {
    await PrinterAssetModel.create({ name: 'A1', purchasePriceBRL: 4000, lifespanHours: 4000, mqttEnabled: false });
    const client = await startBambuMqttIfConfigured();
    expect(client).toBeNull();
    expect(mqtt.connect).not.toHaveBeenCalled();
  });

  it('não conecta quando faltam credenciais mesmo com mqttEnabled true', async () => {
    await PrinterAssetModel.create({ name: 'A1', purchasePriceBRL: 4000, lifespanHours: 4000, mqttEnabled: true });
    const client = await startBambuMqttIfConfigured();
    expect(client).toBeNull();
  });

  it('conecta com mqtts://, usuário bblp e rejectUnauthorized:false quando totalmente configurado', async () => {
    await PrinterAssetModel.create({
      name: 'A1',
      purchasePriceBRL: 4000,
      lifespanHours: 4000,
      mqttEnabled: true,
      ipAddress: '192.168.0.50',
      accessCode: '12345678',
      serialNumber: 'AC12345',
    });
    const fakeClient = makeFakeClient();
    (mqtt.connect as jest.Mock).mockReturnValue(fakeClient);

    await startBambuMqttIfConfigured();

    expect(mqtt.connect).toHaveBeenCalledWith(
      'mqtts://192.168.0.50:8883',
      expect.objectContaining({ username: 'bblp', password: '12345678', rejectUnauthorized: false })
    );

    fakeClient.emit('connect');
    expect(fakeClient.subscribe).toHaveBeenCalledWith('device/AC12345/report');
    expect(fakeClient.publish).toHaveBeenCalledWith('device/AC12345/request', expect.stringContaining('pushall'));
  });

  it('atualiza o statusStore ao receber uma mensagem de report válida', async () => {
    await PrinterAssetModel.create({
      name: 'A1',
      purchasePriceBRL: 4000,
      lifespanHours: 4000,
      mqttEnabled: true,
      ipAddress: '192.168.0.50',
      accessCode: '12345678',
      serialNumber: 'AC12345',
    });
    const fakeClient = makeFakeClient();
    (mqtt.connect as jest.Mock).mockReturnValue(fakeClient);

    await startBambuMqttIfConfigured();
    const payload = Buffer.from(JSON.stringify({ print: { gcode_state: 'RUNNING', mc_percent: 10 } }));
    fakeClient.emit('message', 'device/AC12345/report', payload);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(getStatus()).toEqual(expect.objectContaining({ connected: true, gcodeState: 'RUNNING', percent: 10 }));
  });

  it('marca connected:false ao fechar a conexão', async () => {
    await PrinterAssetModel.create({
      name: 'A1',
      purchasePriceBRL: 4000,
      lifespanHours: 4000,
      mqttEnabled: true,
      ipAddress: '192.168.0.50',
      accessCode: '12345678',
      serialNumber: 'AC12345',
    });
    // Toda chamada a mqtt.connect (incluindo a reconexão interna agendada por setTimeout
    // após o 'close') precisa retornar um client válido, senão o setTimeout pendente
    // quebra de forma assíncrona depois que o teste já terminou.
    (mqtt.connect as jest.Mock).mockImplementation(() => makeFakeClient());

    const client = await startBambuMqttIfConfigured();
    client!.emit('close');

    expect(getStatus().connected).toBe(false);
  });
});
