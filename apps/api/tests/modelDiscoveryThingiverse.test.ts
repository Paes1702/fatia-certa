import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { setupTestDb, teardownTestDb } from './helpers/testApp';
import { SourceCredentialsModel } from '../src/models/SourceCredentials';
import { thingiverseAdapter } from '../src/integrations/modelDiscovery/thingiverse';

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

describe('thingiverseAdapter', () => {
  it('isConfigured() é false sem apiToken', async () => {
    expect(await thingiverseAdapter.isConfigured()).toBe(false);
  });

  it('isConfigured() é true com apiToken', async () => {
    await SourceCredentialsModel.create({ _id: 'singleton', thingiverse: { apiToken: 'thing-token' } });
    expect(await thingiverseAdapter.isConfigured()).toBe(true);
  });

  it('search() mapeia likes+makes somados como demandSignalRaw', async () => {
    await SourceCredentialsModel.create({ _id: 'singleton', thingiverse: { apiToken: 'thing-token' } });
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        hits: [
          { public_url: 'https://www.thingiverse.com/thing:1', name: 'Vaso', thumbnail: 'https://img/1.jpg', like_count: 30, download_count: 10 },
        ],
      }),
    } as Response);

    const results = await thingiverseAdapter.search('vaso');
    expect(results).toEqual([
      {
        source: 'thingiverse',
        searchTerm: 'vaso',
        sourceUrl: 'https://www.thingiverse.com/thing:1',
        title: 'Vaso',
        imageUrl: 'https://img/1.jpg',
        demandSignalRaw: 40,
      },
    ]);
  });

  it('search() lança erro quando não configurado', async () => {
    await expect(thingiverseAdapter.search('termo')).rejects.toThrow();
  });
});
