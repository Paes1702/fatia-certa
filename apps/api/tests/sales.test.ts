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

async function seedBaseFixtures() {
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
  return { channel, printableModel };
}

describe('POST /api/sales', () => {
  it('cria a venda e credita as duas reservas', async () => {
    const app = getTestApp();
    const { channel, printableModel } = await seedBaseFixtures();

    const res = await request(app).post('/api/sales').send({
      modelId: printableModel._id.toString(),
      channelId: channel._id.toString(),
      quantity: 3,
      fiscalRegime: 'pf',
      desiredProfitBRL: 10,
      laborCostPerHourBRL: 20,
      packagingCostBRL: 2,
      estimatedSalesPerMonth: 15,
    });

    expect(res.status).toBe(201);
    expect(res.body.priceBRL).toBeGreaterThan(0);
    // reserveContributions no documento da Sale são POR UNIDADE (não multiplicadas) —
    // vêm do fixture da Task 22: filamento=6, manutenção=0.64.
    expect(res.body.reserveContributions.filamentReserveBRL).toBe(6);
    expect(res.body.reserveContributions.maintenanceReserveBRL).toBe(0.64);

    const ledgerEntries = await ReserveLedgerEntryModel.find({ relatedSaleId: res.body._id });
    expect(ledgerEntries).toHaveLength(2);
    expect(ledgerEntries.map((e: { reserveType: string }) => e.reserveType).sort()).toEqual([
      'filament',
      'maintenance',
    ]);

    const filamentEntry = ledgerEntries.find((e) => e.reserveType === 'filament');
    const maintenanceEntry = ledgerEntries.find((e) => e.reserveType === 'maintenance');
    // amountBRL no ledger deve ser o valor por unidade × quantity (3): 6*3=18, 0.64*3=1.92
    expect(filamentEntry?.amountBRL).toBe(18);
    expect(maintenanceEntry?.amountBRL).toBe(1.92);
  });
});
