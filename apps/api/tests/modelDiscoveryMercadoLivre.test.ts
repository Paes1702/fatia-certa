import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { setupTestDb, teardownTestDb } from './helpers/testApp';
import { SourceCredentialsModel } from '../src/models/SourceCredentials';
import { mercadoLivreAdapter } from '../src/integrations/modelDiscovery/mercadoLivre';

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

describe('mercadoLivreAdapter', () => {
  it('isConfigured() é false sem token válido', async () => {
    expect(await mercadoLivreAdapter.isConfigured()).toBe(false);
  });

  it('isConfigured() é true com token válido', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'token-1', refreshToken: 'r',
        tokenExpiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    expect(await mercadoLivreAdapter.isConfigured()).toBe(true);
  });

  it('search() mapeia os resultados do Mercado Livre para RawListing', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'token-1', refreshToken: 'r',
        tokenExpiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          { permalink: 'https://produto.mercadolivre.com.br/1', title: 'Organizador', thumbnail: 'https://img/1.jpg', price: 49.9, sold_quantity: 120 },
        ],
      }),
    } as Response);

    const results = await mercadoLivreAdapter.search('organizador de mesa');
    expect(results).toEqual([
      {
        source: 'mercadoLivre',
        searchTerm: 'organizador de mesa',
        sourceUrl: 'https://produto.mercadolivre.com.br/1',
        title: 'Organizador',
        imageUrl: 'https://img/1.jpg',
        observedPrice: 49.9,
        observedPriceCurrency: 'BRL',
        demandSignalRaw: 120,
      },
    ]);
  });

  it('search() lança erro quando não há token (não configurado)', async () => {
    await expect(mercadoLivreAdapter.search('termo')).rejects.toThrow();
  });

  it('search() lança erro quando a API responde com erro', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'token-1', refreshToken: 'r',
        tokenExpiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false, status: 500 } as Response);
    await expect(mercadoLivreAdapter.search('termo')).rejects.toThrow();
  });

  it('search() não define observedPriceCurrency quando o item não tem price', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'token-1', refreshToken: 'r',
        tokenExpiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [
          { permalink: 'https://produto.mercadolivre.com.br/2', title: 'Sem preço', sold_quantity: 3 },
        ],
      }),
    } as Response);

    const [result] = await mercadoLivreAdapter.search('termo');
    expect(result.observedPrice).toBeUndefined();
    expect(result.observedPriceCurrency).toBeUndefined();
  });
});
