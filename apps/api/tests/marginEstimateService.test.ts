import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { setupTestDb, teardownTestDb } from './helpers/testApp';
import { estimateMarginBRL } from '../src/services/marginEstimateService';
import { SourceCredentialsModel } from '../src/models/SourceCredentials';
import { FilamentTypeModel } from '../src/models/FilamentType';
import { PrinterAssetModel } from '../src/models/PrinterAsset';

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

describe('estimateMarginBRL', () => {
  it('retorna null quando não há filamento de referência configurado', async () => {
    const result = await estimateMarginBRL({ printTimeMinutes: 120, weightGramsEstimate: 50, observedPriceBRL: 80 });
    expect(result).toBeNull();
  });

  it('retorna null quando não há nenhum PrinterAsset cadastrado', async () => {
    const filamentType = await FilamentTypeModel.create({
      name: 'PLA Teste', material: 'PLA', brand: 'Bambu Lab', color: 'Preto', replacementPricePerKg: 100,
    });
    await SourceCredentialsModel.create({ _id: 'singleton', defaultFilamentTypeId: filamentType._id });
    const result = await estimateMarginBRL({ printTimeMinutes: 120, weightGramsEstimate: 50, observedPriceBRL: 80 });
    expect(result).toBeNull();
  });

  it('calcula a margem estimada reaproveitando o motor de custo', async () => {
    const filamentType = await FilamentTypeModel.create({
      name: 'PLA Teste', material: 'PLA', brand: 'Bambu Lab', color: 'Preto', replacementPricePerKg: 100,
    });
    await SourceCredentialsModel.create({ _id: 'singleton', defaultFilamentTypeId: filamentType._id });
    await PrinterAssetModel.create({ name: 'A1', purchasePriceBRL: 4000, lifespanHours: 4000 });

    const result = await estimateMarginBRL({ printTimeMinutes: 120, weightGramsEstimate: 50, observedPriceBRL: 80 });
    expect(result).not.toBeNull();
    expect(typeof result).toBe('number');
    // 50g a R$100/kg = R$5 de filamento; o resto (energia/desgaste/depreciação) com os
    // defaults de referência é pequeno, então a margem deve ficar bem próxima de 80-5=75,
    // sem ser exatamente igual (energia/desgaste/depreciação entram também).
    expect(result).toBeLessThan(80);
    expect(result).toBeGreaterThan(60);
  });
});
