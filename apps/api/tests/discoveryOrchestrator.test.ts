import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { setupTestDb, teardownTestDb } from './helpers/testApp';
import { SearchTermModel } from '../src/models/SearchTerm';
import { DiscoveredModelModel } from '../src/models/DiscoveredModel';
import { getDiscoveryProgress, runDiscovery } from '../src/integrations/modelDiscovery/orchestrator';

jest.mock('../src/integrations/modelDiscovery/mercadoLivre', () => ({
  mercadoLivreAdapter: {
    name: 'mercadoLivre',
    isConfigured: jest.fn().mockResolvedValue(false),
    search: jest.fn(),
  },
}));
jest.mock('../src/integrations/modelDiscovery/etsy', () => ({
  etsyAdapter: {
    name: 'etsy',
    isConfigured: jest.fn().mockResolvedValue(true),
    search: jest.fn().mockResolvedValue([
      { source: 'etsy', searchTerm: 'vaso', sourceUrl: 'https://etsy.com/1', title: 'Vaso', demandSignalRaw: 10 },
    ]),
  },
}));
jest.mock('../src/integrations/modelDiscovery/thingiverse', () => ({
  thingiverseAdapter: {
    name: 'thingiverse',
    isConfigured: jest.fn().mockResolvedValue(true),
    search: jest.fn().mockRejectedValue(new Error('indisponível')),
  },
}));
jest.mock('../src/integrations/modelDiscovery/makerWorld', () => ({
  makerWorldAdapter: { name: 'makerWorld', isConfigured: jest.fn().mockResolvedValue(true), search: jest.fn().mockResolvedValue([]) },
}));
jest.mock('../src/integrations/modelDiscovery/printables', () => ({
  printablesAdapter: { name: 'printables', isConfigured: jest.fn().mockResolvedValue(true), search: jest.fn().mockResolvedValue([]) },
}));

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

describe('runDiscovery', () => {
  it('roda todas as fontes configuradas, marca a não-configurada e isola a que falhou', async () => {
    await SearchTermModel.create({ term: 'vaso' });

    await runDiscovery();

    const progress = getDiscoveryProgress();
    expect(progress.running).toBe(false);
    expect(progress.sources.mercadoLivre.status).toBe('unconfigured');
    expect(progress.sources.etsy.status).toBe('done');
    expect(progress.sources.etsy.resultCount).toBe(1);
    expect(progress.sources.thingiverse.status).toBe('unavailable');
    expect(progress.sources.makerWorld.status).toBe('done');
    expect(progress.sources.makerWorld.resultCount).toBe(0);

    const saved = await DiscoveredModelModel.find({ source: 'etsy' });
    expect(saved).toHaveLength(1);
    expect(saved[0].title).toBe('Vaso');
  });

  it('reaproveita um resultado em cache (cachedUntil no futuro) em vez de buscar de novo', async () => {
    await SearchTermModel.create({ term: 'vaso' });
    await DiscoveredModelModel.create({
      source: 'etsy',
      searchTerm: 'vaso',
      sourceUrl: 'https://etsy.com/cached',
      title: 'Vaso em cache',
      scoreComponents: {},
      isPartialScore: true,
      cachedUntil: new Date(Date.now() + 1000 * 60 * 60),
    });

    const { etsyAdapter } = jest.requireMock('../src/integrations/modelDiscovery/etsy') as {
      etsyAdapter: { search: jest.Mock };
    };
    etsyAdapter.search.mockClear();

    await runDiscovery();

    expect(etsyAdapter.search).not.toHaveBeenCalled();
    const saved = await DiscoveredModelModel.find({ source: 'etsy', searchTerm: 'vaso' });
    expect(saved).toHaveLength(1);
    expect(saved[0].title).toBe('Vaso em cache');
  });

  it('reseta running para false mesmo quando SearchTermModel.find() lança um erro, e permite uma nova tentativa real depois', async () => {
    const findSpy = jest.spyOn(SearchTermModel, 'find').mockRejectedValueOnce(new Error('erro transitório de banco'));

    // A promise retornada por runDiscovery ainda rejeita (comportamento preservado: a rota
    // já trata isso com .catch()) — mas o `finally` interno DEVE garantir que running volte a false.
    await expect(runDiscovery()).rejects.toThrow('erro transitório de banco');

    expect(getDiscoveryProgress().running).toBe(false);

    findSpy.mockRestore();

    const { etsyAdapter } = jest.requireMock('../src/integrations/modelDiscovery/etsy') as {
      etsyAdapter: { isConfigured: jest.Mock };
    };
    etsyAdapter.isConfigured.mockClear();

    await SearchTermModel.create({ term: 'vaso' });

    // Prova que o guard de reentrância se autocurou: uma segunda chamada deve de fato
    // tentar rodar de novo (chamando isConfigured de um adaptador), e não retornar
    // silenciosamente por achar que ainda está `running`.
    await runDiscovery();

    expect(etsyAdapter.isConfigured).toHaveBeenCalled();
    expect(getDiscoveryProgress().running).toBe(false);
  });
});
