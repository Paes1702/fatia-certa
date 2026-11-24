import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { setupTestDb, teardownTestDb } from './helpers/testApp';
import { SourceCredentialsModel } from '../src/models/SourceCredentials';
import { etsyAdapter } from '../src/integrations/modelDiscovery/etsy';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb(mongod);
});

afterEach(async () => {
  await mongoose.connection.db?.dropDatabase();
  jest.restoreAllMocks();
});

describe('etsyAdapter', () => {
  it('isConfigured() é false sem apiKey', async () => {
    expect(await etsyAdapter.isConfigured()).toBe(false);
  });

  it('isConfigured() é true com apiKey', async () => {
    await SourceCredentialsModel.create({ _id: 'singleton', etsy: { apiKey: 'etsy-key' } });
    expect(await etsyAdapter.isConfigured()).toBe(true);
  });

  it('search() mapeia os resultados da Etsy para RawListing, com preço em USD', async () => {
    await SourceCredentialsModel.create({ _id: 'singleton', etsy: { apiKey: 'etsy-key' } });
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          {
            url: 'https://www.etsy.com/listing/1',
            title: 'Desk organizer',
            images: [{ url_170x135: 'https://img/1.jpg' }],
            price: { amount: 2499, divisor: 100, currency_code: 'USD' },
            num_favorers: 42,
          },
        ],
      }),
    } as Response);

    const results = await etsyAdapter.search('desk organizer');
    expect(results).toEqual([
      {
        source: 'etsy',
        searchTerm: 'desk organizer',
        sourceUrl: 'https://www.etsy.com/listing/1',
        title: 'Desk organizer',
        imageUrl: 'https://img/1.jpg',
        observedPrice: 24.99,
        observedPriceCurrency: 'USD',
        demandSignalRaw: 42,
      },
    ]);
  });

  it('search() lança erro quando não configurado', async () => {
    await expect(etsyAdapter.search('termo')).rejects.toThrow();
  });

  it('search() omite observedPrice e observedPriceCurrency quando a moeda não é USD (ex.: CAD)', async () => {
    await SourceCredentialsModel.create({ _id: 'singleton', etsy: { apiKey: 'etsy-key' } });
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          {
            url: 'https://www.etsy.com/listing/2',
            title: 'Desk organizer CAD',
            price: { amount: 1200, divisor: 100, currency_code: 'CAD' },
            num_favorers: 5,
          },
        ],
      }),
    } as Response);

    const [result] = await etsyAdapter.search('desk organizer');
    expect(result.observedPrice).toBeUndefined();
    expect(result.observedPriceCurrency).toBeUndefined();
  });
});
