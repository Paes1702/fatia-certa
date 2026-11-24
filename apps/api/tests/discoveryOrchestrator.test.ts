import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { setupTestDb, teardownTestDb } from './helpers/testApp';
import { SearchTermModel } from '../src/models/SearchTerm';
import { DiscoveredModelModel } from '../src/models/DiscoveredModel';
import {
  __resetBlockCooldownsForTests,
  getDiscoveryProgress,
  runDiscovery,
} from '../src/integrations/modelDiscovery/orchestrator';
import { SourceBlockedError } from '../src/integrations/modelDiscovery/types';

jest.mock('../src/integrations/modelDiscovery/mercadoLivre', () => ({
  mercadoLivreAdapter: {
    name: 'mercadoLivre',
    isConfigured: jest.fn().mockResolvedValue(false),
    search: jest.fn(),
    startSession: jest.fn().mockResolvedValue(undefined),
    endSession: jest.fn().mockResolvedValue(undefined),
    delayBeforeSearchMs: jest.fn().mockReturnValue(0),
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

  it('isola a falha de UM termo sem abortar os demais termos da mesma fonte', async () => {
    await SearchTermModel.create({ term: 'termo-que-falha' });
    await SearchTermModel.create({ term: 'termo-que-funciona' });

    const { etsyAdapter } = jest.requireMock('../src/integrations/modelDiscovery/etsy') as {
      etsyAdapter: { search: jest.Mock };
    };
    etsyAdapter.search.mockClear();
    etsyAdapter.search
      .mockRejectedValueOnce(new Error('rate limit transitório'))
      .mockResolvedValueOnce([
        { source: 'etsy', searchTerm: 'termo-que-funciona', sourceUrl: 'https://etsy.com/2', title: 'Funcionou', demandSignalRaw: 5 },
      ]);

    await runDiscovery();

    const progress = getDiscoveryProgress();
    // Antes da correção, a falha no primeiro termo marcaria a fonte inteira como 'unavailable' e
    // o segundo termo nunca seria tentado (search só seria chamado 1x, não 2x).
    expect(etsyAdapter.search).toHaveBeenCalledTimes(2);
    expect(progress.sources.etsy.status).toBe('done');
    expect(progress.sources.etsy.resultCount).toBe(1);

    const saved = await DiscoveredModelModel.find({ source: 'etsy', searchTerm: 'termo-que-funciona' });
    expect(saved).toHaveLength(1);
    expect(saved[0].title).toBe('Funcionou');

    const savedFailedTerm = await DiscoveredModelModel.find({ source: 'etsy', searchTerm: 'termo-que-falha' });
    expect(savedFailedTerm).toHaveLength(0);
  });

  it('cacheia um resultado legitimamente vazio (0 listagens) em vez de rebuscar a cada execução', async () => {
    await SearchTermModel.create({ term: 'termo-sem-resultados' });

    const { makerWorldAdapter } = jest.requireMock('../src/integrations/modelDiscovery/makerWorld') as {
      makerWorldAdapter: { search: jest.Mock };
    };
    makerWorldAdapter.search.mockClear();

    await runDiscovery();
    expect(makerWorldAdapter.search).toHaveBeenCalledTimes(1);
    expect(getDiscoveryProgress().sources.makerWorld.resultCount).toBe(0);

    const marker = await DiscoveredModelModel.findOne({ source: 'makerWorld', searchTerm: 'termo-sem-resultados' });
    expect(marker).not.toBeNull();
    expect(marker?.get('isEmptyMarker')).toBe(true);

    makerWorldAdapter.search.mockClear();

    // Antes da correção, a ausência de qualquer marcador de cache faria essa segunda execução
    // rebuscar a fonte makerWorld para o mesmo termo de novo.
    await runDiscovery();

    expect(makerWorldAdapter.search).not.toHaveBeenCalled();
    expect(getDiscoveryProgress().sources.makerWorld.status).toBe('done');
    expect(getDiscoveryProgress().sources.makerWorld.resultCount).toBe(0);
  });
});

describe('runDiscovery — bloqueio de fonte (Mercado Livre)', () => {
  type MlMock = {
    isConfigured: jest.Mock;
    search: jest.Mock;
    startSession: jest.Mock;
    endSession: jest.Mock;
    delayBeforeSearchMs: jest.Mock;
  };
  const { mercadoLivreAdapter: ml } = jest.requireMock('../src/integrations/modelDiscovery/mercadoLivre') as {
    mercadoLivreAdapter: MlMock;
  };

  function mlListing(term: string) {
    return { source: 'mercadoLivre', searchTerm: term, sourceUrl: `https://produto.mercadolivre.com.br/MLB-1${term.length}`, title: `Item ${term}` };
  }

  beforeEach(() => {
    ml.isConfigured.mockResolvedValue(true);
    ml.search.mockReset();
    ml.startSession.mockReset().mockResolvedValue(undefined);
    ml.endSession.mockReset().mockResolvedValue(undefined);
    ml.delayBeforeSearchMs.mockReset().mockReturnValue(0);
  });

  afterEach(() => {
    ml.isConfigured.mockResolvedValue(false);
    __resetBlockCooldownsForTests();
    jest.restoreAllMocks();
  });

  it('para a fonte no primeiro bloqueio, mantém os termos anteriores e marca blocked', async () => {
    await SearchTermModel.create({ term: 'termo-um' });
    await SearchTermModel.create({ term: 'termo-dois' });
    await SearchTermModel.create({ term: 'termo-tres' });
    ml.search
      .mockResolvedValueOnce([mlListing('termo-um')])
      .mockRejectedValueOnce(new SourceBlockedError('mercadoLivre', 'x'));

    await runDiscovery();

    const progress = getDiscoveryProgress();
    expect(ml.search).toHaveBeenCalledTimes(2);
    expect(progress.sources.mercadoLivre.status).toBe('blocked');
    expect(await DiscoveredModelModel.countDocuments({ source: 'mercadoLivre', searchTerm: 'termo-um' })).toBeGreaterThan(0);
    expect(ml.endSession).toHaveBeenCalledTimes(1);
    expect(progress.sources.etsy.status).toBe('done');
    expect(progress.sources.makerWorld.status).toBe('done');
  });

  it('não tenta o Mercado Livre de novo durante a pausa de 6h', async () => {
    await SearchTermModel.create({ term: 'termo-um' });
    ml.search.mockRejectedValue(new SourceBlockedError('mercadoLivre', 'x'));

    await runDiscovery();
    expect(ml.search).toHaveBeenCalledTimes(1);
    expect(ml.startSession).toHaveBeenCalledTimes(1);

    await runDiscovery();
    expect(ml.search).toHaveBeenCalledTimes(1);
    expect(ml.startSession).toHaveBeenCalledTimes(1);
    expect(getDiscoveryProgress().sources.mercadoLivre.status).toBe('blocked');

    const realNow = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(realNow + 6 * 60 * 60 * 1000 + 1);
    ml.search.mockResolvedValue([mlListing('termo-um')]);

    await runDiscovery();
    expect(ml.search).toHaveBeenCalledTimes(2);
    expect(getDiscoveryProgress().sources.mercadoLivre.status).toBe('done');
  });

  it('startSession que falha marca unavailable e segue para as outras fontes', async () => {
    await SearchTermModel.create({ term: 'termo-um' });
    ml.startSession.mockRejectedValue(new Error('Executable doesn\'t exist'));

    await runDiscovery();

    const progress = getDiscoveryProgress();
    expect(progress.running).toBe(false);
    expect(progress.sources.mercadoLivre.status).toBe('unavailable');
    expect(ml.search).not.toHaveBeenCalled();
    expect(progress.sources.etsy.status).toBe('done');
  });

  it('usa delayBeforeSearchMs do adapter quando existe', async () => {
    await SearchTermModel.create({ term: 'termo-um' });
    await SearchTermModel.create({ term: 'termo-dois' });
    ml.search.mockResolvedValue([]);

    await runDiscovery();

    expect(ml.delayBeforeSearchMs).toHaveBeenCalledTimes(2);
    expect(getDiscoveryProgress().sources.mercadoLivre.status).toBe('done');
  });
});
