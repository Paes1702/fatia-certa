import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { FilamentTypeModel } from '../src/models/FilamentType';
import { FilamentSpoolModel } from '../src/models/FilamentSpool';
import { MaintenanceItemModel } from '../src/models/MaintenanceItem';
import { PrinterAssetModel } from '../src/models/PrinterAsset';
import { ChannelModel } from '../src/models/Channel';
import { PrintableModelModel } from '../src/models/PrintableModel';
import { EnergyConfigModel } from '../src/models/EnergyConfig';
import { FiscalConfigModel } from '../src/models/FiscalConfig';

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

describe('POST /api/pricing/quote', () => {
  it('calcula o breakdown de custo e a comparação fiscal', async () => {
    const app = getTestApp();

    const filamentType = await FilamentTypeModel.create({
      name: 'PLA Basic Preto',
      material: 'PLA',
      brand: 'Bambu Lab',
      color: 'Preto',
      replacementPricePerKg: 120,
    });
    await FilamentSpoolModel.create({
      filamentTypeId: filamentType._id,
      weightBoughtG: 1000,
      priceBoughtBRL: 100,
      purchaseDate: new Date(),
      remainingG: 1000,
    });
    await MaintenanceItemModel.create([
      { name: 'Bico', category: 'printer', replacementCostBRL: 60, lifespanHours: 250 },
      { name: 'PTFE', category: 'printer', replacementCostBRL: 40, lifespanHours: 500 },
    ]);
    await PrinterAssetModel.create({ name: 'A1+AMS', purchasePriceBRL: 4000, lifespanHours: 4000 });
    await EnergyConfigModel.create({
      _id: 'singleton',
      tariffPerKwhBRL: 0.8,
      currentFlag: 'verde',
      flagSurchargePer100KwhBRL: { verde: 0, amarela: 2.0, vermelha1: 4.5, vermelha2: 7.9 },
      printerAveragePowerW: 150,
    });
    await FiscalConfigModel.create({
      _id: 'singleton',
      mei: { dasMonthlyBRL: 76, annualRevenueLimitBRL: 81000 },
      simples: {
        brackets: [
          { revenueUpToBRL: 180000, effectiveRatePercent: 0.06 },
          { revenueUpToBRL: 360000, effectiveRatePercent: 0.112 },
          { revenueUpToBRL: null, effectiveRatePercent: 0.135 },
        ],
      },
      atualizadoEm: new Date('2026-11-22'),
    });
    const channel = await ChannelModel.create({
      name: 'Mercado Livre',
      type: 'marketplace',
      feePercent: 0.1,
      fixedFeeBRL: 1.5,
      paymentFeePercent: 0.05,
      requiresInvoice: true,
    });
    const printableModel = await PrintableModelModel.create({
      name: 'Vaso',
      filamentUsages: [{ filamentTypeId: filamentType._id, grams: 50 }],
      printTimeMinutes: 120,
      postProcessingMinutes: 30,
    });

    const res = await request(app).post('/api/pricing/quote').send({
      modelId: printableModel._id.toString(),
      channelId: channel._id.toString(),
      desiredProfitBRL: 10,
      laborCostPerHourBRL: 20,
      packagingCostBRL: 2,
      estimatedSalesPerMonth: 15,
    });

    expect(res.status).toBe(200);
    expect(res.body.costBreakdown.filamentCostReplacementBRL).toBe(6);
    expect(res.body.costBreakdown.totalCostReplacementBRL).toBe(20.88);
    expect(res.body.fiscalCompare.pf.priceBRL).toBe(38.09);
    expect(res.body.fiscalCompare.simples.effectiveRatePercent).toBe(0.06);
  });

  it('retorna 400 quando não há ativo de impressora cadastrado', async () => {
    const app = getTestApp();
    const filamentType = await FilamentTypeModel.create({
      name: 'PLA',
      material: 'PLA',
      brand: 'Bambu Lab',
      color: 'Branco',
      replacementPricePerKg: 120,
    });
    const channel = await ChannelModel.create({
      name: 'ML',
      type: 'marketplace',
      feePercent: 0.1,
      fixedFeeBRL: 1.5,
      paymentFeePercent: 0.05,
      requiresInvoice: true,
    });
    const printableModel = await PrintableModelModel.create({
      name: 'Vaso',
      filamentUsages: [{ filamentTypeId: filamentType._id, grams: 50 }],
      printTimeMinutes: 60,
    });

    const res = await request(app).post('/api/pricing/quote').send({
      modelId: printableModel._id.toString(),
      channelId: channel._id.toString(),
      desiredProfitBRL: 10,
      laborCostPerHourBRL: 20,
      packagingCostBRL: 2,
      estimatedSalesPerMonth: 15,
    });
    expect(res.status).toBe(400);
  });

  it('usa os itens de manutenção padrão (auto-seed) mesmo sem chamar GET /api/maintenance-items antes', async () => {
    const app = getTestApp();

    const filamentType = await FilamentTypeModel.create({
      name: 'PLA Basic Preto',
      material: 'PLA',
      brand: 'Bambu Lab',
      color: 'Preto',
      replacementPricePerKg: 120,
    });
    await FilamentSpoolModel.create({
      filamentTypeId: filamentType._id,
      weightBoughtG: 1000,
      priceBoughtBRL: 100,
      purchaseDate: new Date(),
      remainingG: 1000,
    });
    // Deliberadamente NÃO cria MaintenanceItem nem chama GET /api/maintenance-items.
    await PrinterAssetModel.create({ name: 'A1+AMS', purchasePriceBRL: 4000, lifespanHours: 4000 });
    await EnergyConfigModel.create({
      _id: 'singleton',
      tariffPerKwhBRL: 0.8,
      currentFlag: 'verde',
      flagSurchargePer100KwhBRL: { verde: 0, amarela: 2.0, vermelha1: 4.5, vermelha2: 7.9 },
      printerAveragePowerW: 150,
    });
    await FiscalConfigModel.create({
      _id: 'singleton',
      mei: { dasMonthlyBRL: 76, annualRevenueLimitBRL: 81000 },
      simples: {
        brackets: [
          { revenueUpToBRL: 180000, effectiveRatePercent: 0.06 },
          { revenueUpToBRL: 360000, effectiveRatePercent: 0.112 },
          { revenueUpToBRL: null, effectiveRatePercent: 0.135 },
        ],
      },
      atualizadoEm: new Date('2026-11-22'),
    });
    const channel = await ChannelModel.create({
      name: 'Mercado Livre',
      type: 'marketplace',
      feePercent: 0.1,
      fixedFeeBRL: 1.5,
      paymentFeePercent: 0.05,
      requiresInvoice: true,
    });
    const printableModel = await PrintableModelModel.create({
      name: 'Vaso',
      filamentUsages: [{ filamentTypeId: filamentType._id, grams: 50 }],
      printTimeMinutes: 120,
      postProcessingMinutes: 30,
    });

    expect(await MaintenanceItemModel.countDocuments()).toBe(0);

    const res = await request(app).post('/api/pricing/quote').send({
      modelId: printableModel._id.toString(),
      channelId: channel._id.toString(),
      desiredProfitBRL: 10,
      laborCostPerHourBRL: 20,
      packagingCostBRL: 2,
      estimatedSalesPerMonth: 15,
    });

    expect(res.status).toBe(200);
    expect(res.body.costBreakdown.wearCostBRL).toBeGreaterThan(0);
    // Confirma que o auto-seed de fato populou a coleção (os 7 itens padrão).
    expect(await MaintenanceItemModel.countDocuments()).toBe(7);
  });
});
