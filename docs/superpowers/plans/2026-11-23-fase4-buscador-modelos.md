# Fatia Certa — Fase 4: Buscador de Modelos com Potencial Comercial — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Varrer 5 fontes externas (Mercado Livre, Etsy, Thingiverse, MakerWorld, Printables) sob termos de busca salvos pelo usuário, calcular um score comercial transparente por item (demanda, throughput, encaixe no volume da A1, margem estimada) e apresentar como sugestão de investigação manual — nunca ação automática.

**Architecture:** `apps/api` ganha um módulo `integrations/modelDiscovery/` com um adaptador isolado por fonte (todos implementando a mesma interface `SourceAdapter`), um motor de score puro e testável sem rede/Mongo, um orquestrador que roda todas as fontes configuradas contra todos os termos salvos com cache de 24h e rate limit, e duas coleções novas (`discoveredModels`, `searchTerms`) mais uma de credenciais (`sourceCredentials`). `apps/web` ganha a tela `DiscoveredModelsPage` e uma sub-aba "Fontes de Busca" em Configurações.

**Tech Stack:** Express + Mongoose + Zod (api, padrão já existente); `cheerio` (parsing de HTML) + `playwright` (fallback headless, só para MakerWorld/Printables) como dependências novas do `apps/api`; `fetch` nativo do Node 20 para as três APIs oficiais (sem biblioteca HTTP extra); React + TanStack Query (web, padrão já existente).

**Spec:** `docs/superpowers/specs/2026-11-23-fase4-buscador-modelos-design.md`

## Global Constraints

- Uma fonte sem credencial configurada nunca é chamada — aparece como "não configurado", nunca como erro.
- Uma falha numa fonte (rede, scraping, token) é isolada àquela fonte — nunca propaga como erro pra varredura inteira nem derruba a API (lição da Fase 3: qualquer bootstrap/trigger de integração externa roda em segundo plano, nunca bloqueia a resposta HTTP nem o boot do processo).
- Nenhum componente do score é inventado quando o dado não existe na fonte — vira `null`/"N/D", nunca zero.
- `observedPrice`/`observedPriceCurrency` mantêm a moeda nativa da fonte — **sem conversão de câmbio**. O componente de margem só é calculado quando `observedPriceCurrency === 'BRL'`.
- Varredura é sempre manual (botão "Buscar agora") — sem agendador/cron nesta fase.
- Nenhuma ação automática a partir de um modelo descoberto (sem cadastro automático no catálogo, sem ajuste de preço) — cadastro real continua manual na tela de Modelos já existente.
- Cache de 24h por `(source, searchTerm)` antes de bater na fonte de novo; rate limit de 1 requisição por segundo por fonte.
- Credenciais ficam em texto puro em `sourceCredentials` — mesmo princípio de sistema local sem login já aceito nas Fases 1-3.
- MakerWorld/Printables: tenta HTTP simples + `cheerio` primeiro; cai para Playwright headless só se os seletores esperados não forem encontrados no HTML estático.

---

### Task 1: `sourceCredentials` e `searchTerms` — modelos e rotas

**Files:**
- Create: `apps/api/src/models/SourceCredentials.ts`
- Create: `apps/api/src/services/sourceCredentialsService.ts`
- Create: `apps/api/src/routes/sourceCredentials.ts`
- Create: `apps/api/src/models/SearchTerm.ts`
- Create: `apps/api/src/routes/searchTerms.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/sourceCredentials.test.ts`
- Test: `apps/api/tests/searchTerms.test.ts`

**Interfaces:**
- Produces: `getOrCreateSourceCredentials(): Promise<HydratedDocument>` (singleton, `_id: 'singleton'`, campos `mercadoLivre.{clientId,clientSecret,accessToken,refreshToken,tokenExpiresAt}`, `etsy.apiKey`, `thingiverse.apiToken`, `defaultFilamentTypeId`). Rotas `GET/PUT /api/source-credentials`, `GET/POST /api/search-terms`, `DELETE /api/search-terms/:id`. Consumido pelas Tasks 4-11.

- [ ] **Step 1: Escrever os testes que falham**

Crie `apps/api/tests/sourceCredentials.test.ts`:

```ts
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

describe('SourceCredentials', () => {
  it('cria o singleton vazio na primeira leitura', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/source-credentials');
    expect(res.status).toBe(200);
    expect(res.body._id).toBe('singleton');
    expect(res.body.mercadoLivre?.clientId).toBeUndefined();
  });

  it('atualiza parcialmente as credenciais de uma fonte sem afetar as outras', async () => {
    const app = getTestApp();
    await request(app).put('/api/source-credentials').send({ etsy: { apiKey: 'etsy-key-1' } });
    const res = await request(app)
      .put('/api/source-credentials')
      .send({ thingiverse: { apiToken: 'thing-token-1' } });

    expect(res.status).toBe(200);
    expect(res.body.etsy.apiKey).toBe('etsy-key-1');
    expect(res.body.thingiverse.apiToken).toBe('thing-token-1');
  });

  it('aceita definir o filamento de referência padrão', async () => {
    const app = getTestApp();
    const filamentTypeId = new mongoose.Types.ObjectId().toString();
    const res = await request(app)
      .put('/api/source-credentials')
      .send({ defaultFilamentTypeId: filamentTypeId });
    expect(res.status).toBe(200);
    expect(res.body.defaultFilamentTypeId).toBe(filamentTypeId);
  });
});
```

Crie `apps/api/tests/searchTerms.test.ts`:

```ts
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

describe('SearchTerm CRUD', () => {
  it('cria e lista termos de busca', async () => {
    const app = getTestApp();
    await request(app).post('/api/search-terms').send({ term: 'organizador de mesa' });
    const res = await request(app).get('/api/search-terms');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].term).toBe('organizador de mesa');
  });

  it('rejeita termo duplicado', async () => {
    const app = getTestApp();
    await request(app).post('/api/search-terms').send({ term: 'miniatura RPG' });
    const res = await request(app).post('/api/search-terms').send({ term: 'miniatura RPG' });
    expect(res.status).toBe(400);
  });

  it('remove um termo', async () => {
    const app = getTestApp();
    const createRes = await request(app).post('/api/search-terms').send({ term: 'suporte de celular' });
    const deleteRes = await request(app).delete(`/api/search-terms/${createRes.body._id}`);
    expect(deleteRes.status).toBe(204);
    const listRes = await request(app).get('/api/search-terms');
    expect(listRes.body).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- sourceCredentials searchTerms`
Expected: FAIL — módulos/rotas não existem (404/erro de import).

- [ ] **Step 3: Implementar `SourceCredentials`**

Crie `apps/api/src/models/SourceCredentials.ts`:

```ts
import { Schema, model, Types } from 'mongoose';

const sourceCredentialsSchema = new Schema({
  _id: { type: String, default: 'singleton' },
  mercadoLivre: {
    clientId: { type: String },
    clientSecret: { type: String },
    accessToken: { type: String },
    refreshToken: { type: String },
    tokenExpiresAt: { type: Date },
  },
  etsy: {
    apiKey: { type: String },
  },
  thingiverse: {
    apiToken: { type: String },
  },
  defaultFilamentTypeId: { type: Types.ObjectId, ref: 'FilamentType' },
});

export const SourceCredentialsModel = model('SourceCredentials', sourceCredentialsSchema, 'sourceCredentials');
```

Crie `apps/api/src/services/sourceCredentialsService.ts`:

```ts
import { SourceCredentialsModel } from '../models/SourceCredentials';

export async function getOrCreateSourceCredentials() {
  const existing = await SourceCredentialsModel.findById('singleton');
  if (existing) return existing;
  return SourceCredentialsModel.create({ _id: 'singleton' });
}
```

Crie `apps/api/src/routes/sourceCredentials.ts`:

```ts
import { Router } from 'express';
import { z } from 'zod';
import { SourceCredentialsModel } from '../models/SourceCredentials';
import { getOrCreateSourceCredentials } from '../services/sourceCredentialsService';

const sourceCredentialsInput = z
  .object({
    mercadoLivre: z
      .object({
        clientId: z.string().optional(),
        clientSecret: z.string().optional(),
        accessToken: z.string().optional(),
        refreshToken: z.string().optional(),
        tokenExpiresAt: z.coerce.date().optional(),
      })
      .partial()
      .optional(),
    etsy: z.object({ apiKey: z.string().optional() }).partial().optional(),
    thingiverse: z.object({ apiToken: z.string().optional() }).partial().optional(),
    defaultFilamentTypeId: z.string().optional(),
  })
  .partial();

export const sourceCredentialsRouter = Router();

sourceCredentialsRouter.get('/', async (_req, res) => {
  const config = await getOrCreateSourceCredentials();
  res.json(config);
});

sourceCredentialsRouter.put('/', async (req, res) => {
  const data = sourceCredentialsInput.parse(req.body);
  await getOrCreateSourceCredentials();
  const update: Record<string, unknown> = {};
  if (data.mercadoLivre) {
    for (const [key, value] of Object.entries(data.mercadoLivre)) update[`mercadoLivre.${key}`] = value;
  }
  if (data.etsy) {
    for (const [key, value] of Object.entries(data.etsy)) update[`etsy.${key}`] = value;
  }
  if (data.thingiverse) {
    for (const [key, value] of Object.entries(data.thingiverse)) update[`thingiverse.${key}`] = value;
  }
  if (data.defaultFilamentTypeId !== undefined) update.defaultFilamentTypeId = data.defaultFilamentTypeId;

  const updated = await SourceCredentialsModel.findByIdAndUpdate('singleton', { $set: update }, { new: true });
  res.json(updated);
});
```

(Usar `$set` com chaves pontilhadas, em vez de `findByIdAndUpdate('singleton', data, ...)` direto, evita que um PUT parcial de `etsy` sobrescreva o subdocumento `mercadoLivre` inteiro com `undefined` — cada campo aninhado é atualizado independentemente.)

- [ ] **Step 4: Implementar `SearchTerm`**

Crie `apps/api/src/models/SearchTerm.ts`:

```ts
import { Schema, model } from 'mongoose';

const searchTermSchema = new Schema({
  term: { type: String, required: true, unique: true },
});

export const SearchTermModel = model('SearchTerm', searchTermSchema, 'searchTerms');
```

Crie `apps/api/src/routes/searchTerms.ts`:

```ts
import { Router } from 'express';
import { z } from 'zod';
import { SearchTermModel } from '../models/SearchTerm';
import { AppError } from '../errors/AppError';

const searchTermInput = z.object({ term: z.string().min(1) });

export const searchTermsRouter = Router();

searchTermsRouter.get('/', async (_req, res) => {
  const items = await SearchTermModel.find().sort({ term: 1 });
  res.json(items);
});

searchTermsRouter.post('/', async (req, res) => {
  const data = searchTermInput.parse(req.body);
  const existing = await SearchTermModel.findOne({ term: data.term });
  if (existing) throw new AppError(400, 'Esse termo já está salvo');
  const created = await SearchTermModel.create(data);
  res.status(201).json(created);
});

searchTermsRouter.delete('/:id', async (req, res) => {
  const deleted = await SearchTermModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'Termo não encontrado');
  res.status(204).send();
});
```

- [ ] **Step 5: Montar as rotas**

Em `apps/api/src/app.ts`, adicione os imports `import { sourceCredentialsRouter } from './routes/sourceCredentials';` e `import { searchTermsRouter } from './routes/searchTerms';`, e as linhas `app.use('/api/source-credentials', sourceCredentialsRouter);` e `app.use('/api/search-terms', searchTermsRouter);` junto às demais rotas de domínio (antes de `app.use(errorHandler)`).

- [ ] **Step 6: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- sourceCredentials searchTerms`
Expected: PASS (6 testes).

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/models/SourceCredentials.ts apps/api/src/services/sourceCredentialsService.ts apps/api/src/routes/sourceCredentials.ts apps/api/src/models/SearchTerm.ts apps/api/src/routes/searchTerms.ts apps/api/src/app.ts apps/api/tests/sourceCredentials.test.ts apps/api/tests/searchTerms.test.ts
git commit -m "feat(api): add sourceCredentials singleton and searchTerms CRUD"
```

---

### Task 2: `discoveredModels` — modelo e rota de listagem

**Files:**
- Create: `apps/api/src/models/DiscoveredModel.ts`
- Create: `apps/api/src/routes/discoveredModels.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/discoveredModels.test.ts`

**Interfaces:**
- Consumes: nada de tasks anteriores.
- Produces: `DiscoveredModelModel` com os campos descritos na spec §2.2. Rota `GET /api/discovered-models?source=&searchTerm=` (ordenado por `compositeScore` desc). Consumido pela Task 12 (orquestrador, que cria os documentos) e pela Task 13/14 (frontend).

- [ ] **Step 1: Escrever o teste que falha**

Crie `apps/api/tests/discoveredModels.test.ts`:

```ts
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { DiscoveredModelModel } from '../src/models/DiscoveredModel';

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

function makeDoc(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    source: 'mercadoLivre',
    searchTerm: 'organizador de mesa',
    sourceUrl: 'https://example.com/item/1',
    title: 'Organizador de mesa',
    demandSignalRaw: 50,
    scoreComponents: { demand: 80, throughput: null, volumeFit: null, margin: null },
    compositeScore: 80,
    isPartialScore: true,
    cachedUntil: new Date(Date.now() + 1000 * 60 * 60 * 24),
    ...overrides,
  };
}

describe('GET /api/discovered-models', () => {
  it('lista ordenado por compositeScore decrescente', async () => {
    await DiscoveredModelModel.create([makeDoc({ compositeScore: 40 }), makeDoc({ compositeScore: 90 })]);
    const app = getTestApp();
    const res = await request(app).get('/api/discovered-models');
    expect(res.status).toBe(200);
    expect(res.body.map((d: { compositeScore: number }) => d.compositeScore)).toEqual([90, 40]);
  });

  it('filtra por source e searchTerm', async () => {
    await DiscoveredModelModel.create([
      makeDoc({ source: 'etsy', searchTerm: 'miniatura' }),
      makeDoc({ source: 'mercadoLivre', searchTerm: 'organizador de mesa' }),
    ]);
    const app = getTestApp();
    const res = await request(app).get('/api/discovered-models?source=etsy');
    expect(res.body).toHaveLength(1);
    expect(res.body[0].source).toBe('etsy');
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- discoveredModels`
Expected: FAIL — módulo/rota não existem.

- [ ] **Step 3: Implementar o model**

Crie `apps/api/src/models/DiscoveredModel.ts`:

```ts
import { Schema, model } from 'mongoose';

const scoreComponentsSchema = new Schema(
  {
    demand: { type: Number, default: null },
    throughput: { type: Number, default: null },
    volumeFit: { type: Number, default: null },
    margin: { type: Number, default: null },
  },
  { _id: false }
);

const discoveredModelSchema = new Schema({
  source: {
    type: String,
    enum: ['mercadoLivre', 'etsy', 'thingiverse', 'makerWorld', 'printables'],
    required: true,
  },
  searchTerm: { type: String, required: true },
  sourceUrl: { type: String, required: true },
  title: { type: String, required: true },
  imageUrl: { type: String },
  observedPrice: { type: Number },
  observedPriceCurrency: { type: String, enum: ['BRL', 'USD'] },
  demandSignalRaw: { type: Number },
  printTimeMinutes: { type: Number },
  weightGramsEstimate: { type: Number },
  fitsA1Volume: { type: Boolean, default: null },
  scoreComponents: { type: scoreComponentsSchema, default: () => ({}) },
  compositeScore: { type: Number, default: null },
  isPartialScore: { type: Boolean, default: true },
  discoveredAt: { type: Date, default: Date.now },
  cachedUntil: { type: Date, required: true },
});

export const DiscoveredModelModel = model('DiscoveredModel', discoveredModelSchema, 'discoveredModels');
```

- [ ] **Step 4: Implementar a rota**

Crie `apps/api/src/routes/discoveredModels.ts`:

```ts
import { Router } from 'express';
import { DiscoveredModelModel } from '../models/DiscoveredModel';

export const discoveredModelsRouter = Router();

discoveredModelsRouter.get('/', async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.query.source) filter.source = req.query.source;
  if (req.query.searchTerm) filter.searchTerm = req.query.searchTerm;
  const items = await DiscoveredModelModel.find(filter).sort({ compositeScore: -1 });
  res.json(items);
});
```

- [ ] **Step 5: Montar a rota**

Em `apps/api/src/app.ts`, adicione `import { discoveredModelsRouter } from './routes/discoveredModels';` e `app.use('/api/discovered-models', discoveredModelsRouter);`.

- [ ] **Step 6: Rodar o teste para confirmar que passa**

Run: `pnpm --filter @fatia-certa/api test -- discoveredModels`
Expected: PASS (2 testes).

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/models/DiscoveredModel.ts apps/api/src/routes/discoveredModels.ts apps/api/src/app.ts apps/api/tests/discoveredModels.test.ts
git commit -m "feat(api): add discoveredModels model and list route"
```

---

### Task 3: `scoreEngine.ts` — motor de score puro

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/types.ts`
- Create: `apps/api/src/integrations/modelDiscovery/scoreEngine.ts`
- Test: `apps/api/tests/modelDiscoveryScoreEngine.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `RawListing`, `SourceName`, `ListingForScoring` (= `RawListing & { marginEstimateBRL?: number | null }`), `ScoreComponents`, `ScoredListing` (tipos), e `scoreListings(listings: ListingForScoring[]): ScoredListing[]`. Consumido pela Task 12 (orquestrador).

- [ ] **Step 1: Escrever o teste que falha**

Crie `apps/api/tests/modelDiscoveryScoreEngine.test.ts`:

```ts
import { scoreListings } from '../src/integrations/modelDiscovery/scoreEngine';
import { ListingForScoring } from '../src/integrations/modelDiscovery/types';

function listing(partial: Partial<ListingForScoring>): ListingForScoring {
  return {
    source: 'mercadoLivre',
    searchTerm: 'organizador de mesa',
    sourceUrl: 'https://example.com/1',
    title: 'Item',
    ...partial,
  };
}

describe('scoreListings', () => {
  it('calcula os 4 componentes quando todos os dados estão disponíveis e marca isPartialScore:false', () => {
    const [scored] = scoreListings([
      listing({
        demandSignalRaw: 10,
        printTimeMinutes: 120, // 2h -> throughput ótimo (100)
        fitsA1Volume: true, // 100
        observedPrice: 100,
        observedPriceCurrency: 'BRL',
        marginEstimateBRL: 50, // 50% de margem -> 100
      }),
    ]);
    expect(scored.scoreComponents).toEqual({ demand: 100, throughput: 100, volumeFit: 100, margin: 100 });
    expect(scored.compositeScore).toBe(100);
    expect(scored.isPartialScore).toBe(false);
  });

  it('marca componentes ausentes como null e calcula o score só com os disponíveis (caso Mercado Livre/Etsy/Thingiverse)', () => {
    const [scored] = scoreListings([listing({ demandSignalRaw: 10 })]);
    expect(scored.scoreComponents).toEqual({ demand: 100, throughput: null, volumeFit: null, margin: null });
    expect(scored.compositeScore).toBe(100);
    expect(scored.isPartialScore).toBe(true);
  });

  it('calcula o percentil de demanda relativo ao próprio lote de resultados', () => {
    const scored = scoreListings([
      listing({ demandSignalRaw: 10 }),
      listing({ demandSignalRaw: 20 }),
      listing({ demandSignalRaw: 30 }),
    ]);
    expect(scored.map((s) => s.scoreComponents.demand)).toEqual([0, 50, 100]);
  });

  it('não calcula margem quando a moeda observada não é BRL', () => {
    const [scored] = scoreListings([
      listing({
        printTimeMinutes: 120,
        observedPrice: 20,
        observedPriceCurrency: 'USD',
        marginEstimateBRL: 10,
      }),
    ]);
    expect(scored.scoreComponents.margin).toBeNull();
  });

  it('throughput: até 4h é ótimo (100), 12h+ é ruim (0), linear entre os dois', () => {
    const scored = scoreListings([
      listing({ printTimeMinutes: 60 }), // 1h
      listing({ printTimeMinutes: 480 }), // 8h -> meio do caminho
      listing({ printTimeMinutes: 900 }), // 15h
    ]);
    expect(scored[0].scoreComponents.throughput).toBe(100);
    expect(scored[1].scoreComponents.throughput).toBe(50);
    expect(scored[2].scoreComponents.throughput).toBe(0);
  });

  it('volumeFit: null quando fitsA1Volume é null/undefined, nunca penaliza por falta de dado', () => {
    const [scored] = scoreListings([listing({ fitsA1Volume: undefined })]);
    expect(scored.scoreComponents.volumeFit).toBeNull();
  });

  it('isPartialScore:false só quando os 4 componentes estão presentes; compositeScore:null quando nenhum está', () => {
    const [scored] = scoreListings([listing({})]);
    expect(scored.compositeScore).toBeNull();
    expect(scored.isPartialScore).toBe(true);
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryScoreEngine`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar os tipos**

Crie `apps/api/src/integrations/modelDiscovery/types.ts`:

```ts
export type SourceName = 'mercadoLivre' | 'etsy' | 'thingiverse' | 'makerWorld' | 'printables';

export interface RawListing {
  source: SourceName;
  searchTerm: string;
  sourceUrl: string;
  title: string;
  imageUrl?: string;
  observedPrice?: number;
  observedPriceCurrency?: 'BRL' | 'USD';
  demandSignalRaw?: number;
  printTimeMinutes?: number;
  weightGramsEstimate?: number;
  fitsA1Volume?: boolean | null;
}

export interface ListingForScoring extends RawListing {
  /** Pré-calculada pelo orquestrador via marginEstimateService; null/undefined se não calculável. */
  marginEstimateBRL?: number | null;
}

export interface ScoreComponents {
  demand: number | null;
  throughput: number | null;
  volumeFit: number | null;
  margin: number | null;
}

export interface ScoredListing extends ListingForScoring {
  scoreComponents: ScoreComponents;
  compositeScore: number | null;
  isPartialScore: boolean;
}

export interface SourceAdapter {
  name: SourceName;
  isConfigured(): Promise<boolean>;
  search(term: string): Promise<RawListing[]>;
}
```

- [ ] **Step 4: Implementar o motor de score**

Crie `apps/api/src/integrations/modelDiscovery/scoreEngine.ts`:

```ts
import { ListingForScoring, ScoreComponents, ScoredListing } from './types';

function roundScore(value: number): number {
  return Math.round(value);
}

function computeDemandPercentiles(listings: ListingForScoring[]): (number | null)[] {
  const withSignal = listings
    .map((listing, index) => ({ index, value: listing.demandSignalRaw }))
    .filter((entry): entry is { index: number; value: number } => typeof entry.value === 'number');

  const sorted = [...withSignal].sort((a, b) => a.value - b.value);
  const result: (number | null)[] = listings.map(() => null);

  sorted.forEach((entry, rank) => {
    const percentile = sorted.length === 1 ? 100 : (rank / (sorted.length - 1)) * 100;
    result[entry.index] = roundScore(percentile);
  });

  return result;
}

function calculateThroughputScore(printTimeMinutes?: number): number | null {
  if (printTimeMinutes === undefined || printTimeMinutes <= 0) return null;
  const hours = printTimeMinutes / 60;
  if (hours <= 4) return 100;
  if (hours >= 12) return 0;
  return roundScore(100 - ((hours - 4) / (12 - 4)) * 100);
}

function calculateVolumeFitScore(fitsA1Volume?: boolean | null): number | null {
  if (fitsA1Volume === null || fitsA1Volume === undefined) return null;
  return fitsA1Volume ? 100 : 0;
}

function calculateMarginScore(
  marginEstimateBRL: number | null | undefined,
  observedPrice: number | undefined,
  observedPriceCurrency: 'BRL' | 'USD' | undefined
): number | null {
  if (observedPriceCurrency !== 'BRL') return null;
  if (marginEstimateBRL === null || marginEstimateBRL === undefined) return null;
  if (!observedPrice || observedPrice <= 0) return null;
  const marginPercent = marginEstimateBRL / observedPrice;
  return roundScore(Math.max(0, Math.min(100, marginPercent * 200)));
}

export function scoreListings(listings: ListingForScoring[]): ScoredListing[] {
  const demandPercentiles = computeDemandPercentiles(listings);

  return listings.map((listing, index) => {
    const components: ScoreComponents = {
      demand: demandPercentiles[index],
      throughput: calculateThroughputScore(listing.printTimeMinutes),
      volumeFit: calculateVolumeFitScore(listing.fitsA1Volume),
      margin: calculateMarginScore(listing.marginEstimateBRL, listing.observedPrice, listing.observedPriceCurrency),
    };

    const available = Object.values(components).filter((value): value is number => value !== null);
    const compositeScore = available.length > 0 ? roundScore(available.reduce((sum, v) => sum + v, 0) / available.length) : null;

    return {
      ...listing,
      scoreComponents: components,
      compositeScore,
      isPartialScore: available.length < 4,
    };
  });
}
```

- [ ] **Step 5: Rodar o teste para confirmar que passa**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryScoreEngine`
Expected: PASS (7 testes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/integrations/modelDiscovery/types.ts apps/api/src/integrations/modelDiscovery/scoreEngine.ts apps/api/tests/modelDiscoveryScoreEngine.test.ts
git commit -m "feat(api): add pure commercial score engine for discovered models"
```

---

### Task 4: `marginEstimateService.ts` — margem via motor de custo existente

**Files:**
- Create: `apps/api/src/services/marginEstimateService.ts`
- Test: `apps/api/tests/marginEstimateService.test.ts`

**Interfaces:**
- Consumes: `getOrCreateSourceCredentials` (Task 1), `calculateCostBreakdown`/`EnergyConfig`/`FilamentTypeCostInfo` de `@fatia-certa/core` (já existente), `getOrCreateEnergyConfig`/`getOrCreateMaintenanceItems` (já existentes), `getWeightedAvgPricePaidPerKg` (já existente, exportado de `apps/api/src/routes/filamentSpools.ts`).
- Produces: `estimateMarginBRL(input: { printTimeMinutes: number; weightGramsEstimate: number; observedPriceBRL: number }): Promise<number | null>`. Consumido pela Task 12 (orquestrador).

- [ ] **Step 1: Escrever os testes que falham**

Crie `apps/api/tests/marginEstimateService.test.ts`:

```ts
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
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- marginEstimateService`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/api/src/services/marginEstimateService.ts`:

```ts
import { calculateCostBreakdown, roundCurrency, EnergyConfig } from '@fatia-certa/core';
import { getOrCreateSourceCredentials } from './sourceCredentialsService';
import { getOrCreateEnergyConfig } from './energyConfigService';
import { getOrCreateMaintenanceItems } from './maintenanceItemsService';
import { getWeightedAvgPricePaidPerKg } from '../routes/filamentSpools';
import { FilamentTypeModel } from '../models/FilamentType';
import { PrinterAssetModel } from '../models/PrinterAsset';

export interface EstimateMarginInput {
  printTimeMinutes: number;
  weightGramsEstimate: number;
  observedPriceBRL: number;
}

export async function estimateMarginBRL(input: EstimateMarginInput): Promise<number | null> {
  const credentials = await getOrCreateSourceCredentials();
  if (!credentials.defaultFilamentTypeId) return null;

  const filamentTypeId = credentials.defaultFilamentTypeId.toString();
  const filamentType = await FilamentTypeModel.findById(filamentTypeId);
  if (!filamentType) return null;

  const printerAssets = await PrinterAssetModel.find();
  if (printerAssets.length === 0) return null;

  const weightedAvgPricePaidPerKg = await getWeightedAvgPricePaidPerKg(filamentTypeId);
  const energyConfig = await getOrCreateEnergyConfig();
  const maintenanceItems = await getOrCreateMaintenanceItems();

  const breakdown = calculateCostBreakdown({
    filamentUsages: [{ filamentTypeId, grams: input.weightGramsEstimate }],
    filamentTypesById: new Map([
      [filamentTypeId, { replacementPricePerKg: filamentType.replacementPricePerKg, weightedAvgPricePaidPerKg }],
    ]),
    printTimeMinutes: input.printTimeMinutes,
    postProcessingMinutes: 0,
    laborCostPerHourBRL: 0,
    packagingCostBRL: 0,
    failureRatePercent: 0,
    energyConfig: energyConfig as unknown as EnergyConfig,
    maintenanceItems,
    printerAssets,
  });

  return roundCurrency(input.observedPriceBRL - breakdown.totalCostReplacementBRL);
}
```

- [ ] **Step 4: Rodar o teste para confirmar que passa**

Run: `pnpm --filter @fatia-certa/api test -- marginEstimateService`
Expected: PASS (3 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/services/marginEstimateService.ts apps/api/tests/marginEstimateService.test.ts
git commit -m "feat(api): add margin estimate service reusing the existing cost engine"
```

---

### Task 5: OAuth do Mercado Livre — `start`/`callback`/renovação

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/mercadoLivreAuth.ts`
- Create: `apps/api/src/routes/mercadoLivreAuth.ts`
- Modify: `apps/api/src/app.ts`
- Modify: `apps/api/.env.example` (criar se não existir)
- Test: `apps/api/tests/mercadoLivreAuth.test.ts`

**Interfaces:**
- Consumes: `getOrCreateSourceCredentials`/`SourceCredentialsModel` (Task 1).
- Produces: `buildAuthorizationUrl(state: string): string`, `exchangeCodeForTokens(code: string): Promise<{accessToken,refreshToken,expiresIn}>`, `ensureFreshAccessToken(): Promise<string | null>` (renova via refresh token se `tokenExpiresAt` estiver a menos de 60s de vencer; retorna `null` se não configurado ou renovação falhar). Rotas `GET /api/auth/mercado-livre/start`, `GET /api/auth/mercado-livre/callback`. Consumido pela Task 6 (adaptador do Mercado Livre).

- [ ] **Step 1: Escrever os testes que falham**

Crie `apps/api/tests/mercadoLivreAuth.test.ts`:

```ts
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { SourceCredentialsModel } from '../src/models/SourceCredentials';
import { ensureFreshAccessToken } from '../src/integrations/modelDiscovery/mercadoLivreAuth';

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

describe('GET /api/auth/mercado-livre/start', () => {
  it('retorna 400 quando clientId não está configurado', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/auth/mercado-livre/start');
    expect(res.status).toBe(400);
  });

  it('redireciona para a URL de autorização do Mercado Livre quando configurado', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: { clientId: 'client-123', clientSecret: 'secret-456' },
    });
    const app = getTestApp();
    const res = await request(app).get('/api/auth/mercado-livre/start');
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('client_id=client-123');
    expect(res.headers.location).toContain('auth.mercadolivre.com.br');
  });
});

describe('GET /api/auth/mercado-livre/callback', () => {
  it('retorna 400 para state inválido/expirado', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/auth/mercado-livre/callback?code=abc&state=invalido');
    expect(res.status).toBe(400);
  });

  it('troca o código por tokens e salva em sourceCredentials', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: { clientId: 'client-123', clientSecret: 'secret-456' },
    });
    const app = getTestApp();
    const startRes = await request(app).get('/api/auth/mercado-livre/start');
    const state = new URL(startRes.headers.location).searchParams.get('state');

    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'access-abc', refresh_token: 'refresh-xyz', expires_in: 21600 }),
    } as Response);

    const callbackRes = await request(app).get(`/api/auth/mercado-livre/callback?code=abc123&state=${state}`);
    expect(callbackRes.status).toBe(302);

    const saved = await SourceCredentialsModel.findById('singleton');
    expect(saved?.mercadoLivre?.accessToken).toBe('access-abc');
    expect(saved?.mercadoLivre?.refreshToken).toBe('refresh-xyz');
  });
});

describe('ensureFreshAccessToken', () => {
  it('retorna null quando não há credenciais do Mercado Livre configuradas', async () => {
    const token = await ensureFreshAccessToken();
    expect(token).toBeNull();
  });

  it('retorna o accessToken atual quando ainda não está perto de vencer', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'still-valid', refreshToken: 'r',
        tokenExpiresAt: new Date(Date.now() + 1000 * 60 * 60),
      },
    });
    const token = await ensureFreshAccessToken();
    expect(token).toBe('still-valid');
  });

  it('renova via refresh_token quando o token está vencido ou perto de vencer', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'old', refreshToken: 'refresh-1',
        tokenExpiresAt: new Date(Date.now() - 1000),
      },
    });
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: 'renewed', refresh_token: 'refresh-2', expires_in: 21600 }),
    } as Response);

    const token = await ensureFreshAccessToken();
    expect(token).toBe('renewed');
    const saved = await SourceCredentialsModel.findById('singleton');
    expect(saved?.mercadoLivre?.accessToken).toBe('renewed');
  });

  it('retorna null quando a renovação falha', async () => {
    await SourceCredentialsModel.create({
      _id: 'singleton',
      mercadoLivre: {
        clientId: 'c', clientSecret: 's', accessToken: 'old', refreshToken: 'refresh-1',
        tokenExpiresAt: new Date(Date.now() - 1000),
      },
    });
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: false } as Response);

    const token = await ensureFreshAccessToken();
    expect(token).toBeNull();
  });
});
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- mercadoLivreAuth`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/api/src/integrations/modelDiscovery/mercadoLivreAuth.ts`:

```ts
import { randomBytes } from 'crypto';
import { SourceCredentialsModel } from '../../models/SourceCredentials';
import { getOrCreateSourceCredentials } from '../../services/sourceCredentialsService';

const pendingStates = new Map<string, { createdAt: number }>();
const STATE_TTL_MS = 10 * 60 * 1000;

function getApiPublicUrl(): string {
  return process.env.API_PUBLIC_URL ?? 'http://localhost:4000';
}

function getRedirectUri(): string {
  return `${getApiPublicUrl()}/api/auth/mercado-livre/callback`;
}

export function createState(): string {
  const state = randomBytes(16).toString('hex');
  pendingStates.set(state, { createdAt: Date.now() });
  return state;
}

export function consumeState(state: string): boolean {
  const entry = pendingStates.get(state);
  pendingStates.delete(state);
  if (!entry) return false;
  return Date.now() - entry.createdAt < STATE_TTL_MS;
}

export function buildAuthorizationUrl(clientId: string, state: string): string {
  const url = new URL('https://auth.mercadolivre.com.br/authorization');
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', getRedirectUri());
  url.searchParams.set('state', state);
  return url.toString();
}

export async function exchangeCodeForTokens(
  code: string,
  clientId: string,
  clientSecret: string
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number } | null> {
  const res = await fetch('https://api.mercadolibre.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: getRedirectUri(),
    }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
  return { accessToken: data.access_token, refreshToken: data.refresh_token, expiresIn: data.expires_in };
}

export async function ensureFreshAccessToken(): Promise<string | null> {
  const credentials = await getOrCreateSourceCredentials();
  const ml = credentials.mercadoLivre;
  if (!ml?.accessToken || !ml.refreshToken || !ml.clientId || !ml.clientSecret) return null;

  const expiresAt = ml.tokenExpiresAt?.getTime() ?? 0;
  if (expiresAt > Date.now() + 60_000) return ml.accessToken;

  const res = await fetch('https://api.mercadolibre.com/oauth/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: ml.clientId,
      client_secret: ml.clientSecret,
      refresh_token: ml.refreshToken,
    }),
  });
  if (!res.ok) return null;

  const data = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
  await SourceCredentialsModel.findByIdAndUpdate('singleton', {
    $set: {
      'mercadoLivre.accessToken': data.access_token,
      'mercadoLivre.refreshToken': data.refresh_token,
      'mercadoLivre.tokenExpiresAt': new Date(Date.now() + data.expires_in * 1000),
    },
  });
  return data.access_token;
}
```

**Nota:** `buildAuthorizationUrl`/`exchangeCodeForTokens`/`ensureFreshAccessToken` seguem o formato documentado publicamente da API do Mercado Livre (`https://auth.mercadolivre.com.br/authorization`, `https://api.mercadolibre.com/oauth/token`, campos `access_token`/`refresh_token`/`expires_in`). Se ao testar com credenciais reais o formato de resposta divergir, ajuste `exchangeCodeForTokens`/`ensureFreshAccessToken` e documente no commit o que foi confirmado — mesmo princípio já usado na Fase 3 para o parser de `.gcode`.

Crie `apps/api/src/routes/mercadoLivreAuth.ts`:

```ts
import { Router } from 'express';
import { getOrCreateSourceCredentials } from '../services/sourceCredentialsService';
import { SourceCredentialsModel } from '../models/SourceCredentials';
import { AppError } from '../errors/AppError';
import { buildAuthorizationUrl, consumeState, createState, exchangeCodeForTokens } from '../integrations/modelDiscovery/mercadoLivreAuth';

export const mercadoLivreAuthRouter = Router();

mercadoLivreAuthRouter.get('/start', async (_req, res) => {
  const credentials = await getOrCreateSourceCredentials();
  const clientId = credentials.mercadoLivre?.clientId;
  if (!clientId) throw new AppError(400, 'Configure o clientId do Mercado Livre antes de conectar');
  const state = createState();
  res.redirect(buildAuthorizationUrl(clientId, state));
});

mercadoLivreAuthRouter.get('/callback', async (req, res) => {
  const { code, state } = req.query;
  if (typeof state !== 'string' || !consumeState(state)) {
    throw new AppError(400, 'Autorização inválida ou expirada — tente conectar novamente');
  }
  if (typeof code !== 'string') throw new AppError(400, 'Código de autorização ausente');

  const credentials = await getOrCreateSourceCredentials();
  const clientId = credentials.mercadoLivre?.clientId;
  const clientSecret = credentials.mercadoLivre?.clientSecret;
  if (!clientId || !clientSecret) throw new AppError(400, 'Credenciais do Mercado Livre não configuradas');

  const tokens = await exchangeCodeForTokens(code, clientId, clientSecret);
  if (!tokens) throw new AppError(400, 'Falha ao trocar o código por tokens do Mercado Livre');

  await SourceCredentialsModel.findByIdAndUpdate('singleton', {
    $set: {
      'mercadoLivre.accessToken': tokens.accessToken,
      'mercadoLivre.refreshToken': tokens.refreshToken,
      'mercadoLivre.tokenExpiresAt': new Date(Date.now() + tokens.expiresIn * 1000),
    },
  });

  res.redirect('/configuracoes?mercadoLivreConectado=1');
});
```

- [ ] **Step 4: Montar a rota e documentar a variável de ambiente**

Em `apps/api/src/app.ts`, adicione `import { mercadoLivreAuthRouter } from './routes/mercadoLivreAuth';` e `app.use('/api/auth/mercado-livre', mercadoLivreAuthRouter);`.

Se `apps/api/.env.example` não existir, crie-o com:
```
API_PUBLIC_URL=http://localhost:4000
```
Se já existir, adicione essa linha com um comentário acima: `# URL pela qual o Mercado Livre consegue alcançar o callback OAuth — precisa bater exatamente com o redirect_uri registrado no app do Mercado Livre Developers.`

- [ ] **Step 5: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- mercadoLivreAuth`
Expected: PASS (7 testes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/integrations/modelDiscovery/mercadoLivreAuth.ts apps/api/src/routes/mercadoLivreAuth.ts apps/api/src/app.ts apps/api/.env.example apps/api/tests/mercadoLivreAuth.test.ts
git commit -m "feat(api): add Mercado Livre OAuth start/callback/refresh flow"
```

---

### Task 6: Adaptador do Mercado Livre

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/mercadoLivre.ts`
- Test: `apps/api/tests/modelDiscoveryMercadoLivre.test.ts`

**Interfaces:**
- Consumes: `ensureFreshAccessToken` (Task 5), `SourceAdapter`/`RawListing` (Task 3).
- Produces: `mercadoLivreAdapter: SourceAdapter`. Consumido pela Task 12 (orquestrador).

- [ ] **Step 1: Escrever os testes que falham**

Crie `apps/api/tests/modelDiscoveryMercadoLivre.test.ts`:

```ts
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
});
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryMercadoLivre`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/api/src/integrations/modelDiscovery/mercadoLivre.ts`:

```ts
import { SourceAdapter, RawListing } from './types';
import { ensureFreshAccessToken } from './mercadoLivreAuth';

interface MercadoLivreSearchResult {
  permalink: string;
  title: string;
  thumbnail?: string;
  price?: number;
  sold_quantity?: number;
}

export const mercadoLivreAdapter: SourceAdapter = {
  name: 'mercadoLivre',

  async isConfigured() {
    const token = await ensureFreshAccessToken();
    return token !== null;
  },

  async search(term: string): Promise<RawListing[]> {
    const token = await ensureFreshAccessToken();
    if (!token) throw new Error('Mercado Livre não configurado ou token inválido');

    const url = `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(term)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Mercado Livre respondeu ${res.status}`);

    const data = (await res.json()) as { results?: MercadoLivreSearchResult[] };
    return (data.results ?? []).map((item): RawListing => ({
      source: 'mercadoLivre',
      searchTerm: term,
      sourceUrl: item.permalink,
      title: item.title,
      imageUrl: item.thumbnail,
      observedPrice: item.price,
      observedPriceCurrency: 'BRL',
      demandSignalRaw: item.sold_quantity,
    }));
  },
};
```

**Nota:** endpoint e formato de campos (`permalink`, `thumbnail`, `price`, `sold_quantity`, site `MLB`) seguem a documentação pública da API do Mercado Livre para o Brasil. Validar/ajustar contra uma chamada real se o formato divergir, documentando no commit.

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryMercadoLivre`
Expected: PASS (5 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/integrations/modelDiscovery/mercadoLivre.ts apps/api/tests/modelDiscoveryMercadoLivre.test.ts
git commit -m "feat(api): add Mercado Livre search adapter"
```

---

### Task 7: Adaptador da Etsy

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/etsy.ts`
- Test: `apps/api/tests/modelDiscoveryEtsy.test.ts`

**Interfaces:**
- Consumes: `getOrCreateSourceCredentials` (Task 1), `SourceAdapter`/`RawListing` (Task 3).
- Produces: `etsyAdapter: SourceAdapter`. Consumido pela Task 12.

- [ ] **Step 1: Escrever os testes que falham**

Crie `apps/api/tests/modelDiscoveryEtsy.test.ts`:

```ts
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
});
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryEtsy`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/api/src/integrations/modelDiscovery/etsy.ts`:

```ts
import { SourceAdapter, RawListing } from './types';
import { getOrCreateSourceCredentials } from '../../services/sourceCredentialsService';

interface EtsyListing {
  url: string;
  title: string;
  images?: { url_170x135?: string }[];
  price?: { amount: number; divisor: number; currency_code: string };
  num_favorers?: number;
}

export const etsyAdapter: SourceAdapter = {
  name: 'etsy',

  async isConfigured() {
    const credentials = await getOrCreateSourceCredentials();
    return Boolean(credentials.etsy?.apiKey);
  },

  async search(term: string): Promise<RawListing[]> {
    const credentials = await getOrCreateSourceCredentials();
    const apiKey = credentials.etsy?.apiKey;
    if (!apiKey) throw new Error('Etsy não configurado');

    const url = `https://openapi.etsy.com/v3/application/listings/active?keywords=${encodeURIComponent(term)}`;
    const res = await fetch(url, { headers: { 'x-api-key': apiKey } });
    if (!res.ok) throw new Error(`Etsy respondeu ${res.status}`);

    const data = (await res.json()) as { results?: EtsyListing[] };
    return (data.results ?? []).map((item): RawListing => ({
      source: 'etsy',
      searchTerm: term,
      sourceUrl: item.url,
      title: item.title,
      imageUrl: item.images?.[0]?.url_170x135,
      observedPrice: item.price ? item.price.amount / item.price.divisor : undefined,
      observedPriceCurrency: item.price?.currency_code === 'USD' ? 'USD' : undefined,
      demandSignalRaw: item.num_favorers,
    }));
  },
};
```

**Nota:** endpoint/campos (`listings/active`, header `x-api-key`, `price.amount`/`price.divisor`, `num_favorers`) seguem a documentação pública da Etsy Open API v3. Validar/ajustar contra uma chamada real se divergir.

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryEtsy`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/integrations/modelDiscovery/etsy.ts apps/api/tests/modelDiscoveryEtsy.test.ts
git commit -m "feat(api): add Etsy search adapter"
```

---

### Task 8: Adaptador do Thingiverse

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/thingiverse.ts`
- Test: `apps/api/tests/modelDiscoveryThingiverse.test.ts`

**Interfaces:**
- Consumes: `getOrCreateSourceCredentials` (Task 1), `SourceAdapter`/`RawListing` (Task 3).
- Produces: `thingiverseAdapter: SourceAdapter`. Consumido pela Task 12.

- [ ] **Step 1: Escrever os testes que falham**

Crie `apps/api/tests/modelDiscoveryThingiverse.test.ts`:

```ts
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
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryThingiverse`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/api/src/integrations/modelDiscovery/thingiverse.ts`:

```ts
import { SourceAdapter, RawListing } from './types';
import { getOrCreateSourceCredentials } from '../../services/sourceCredentialsService';

interface ThingiverseHit {
  public_url: string;
  name: string;
  thumbnail?: string;
  like_count?: number;
  download_count?: number;
}

export const thingiverseAdapter: SourceAdapter = {
  name: 'thingiverse',

  async isConfigured() {
    const credentials = await getOrCreateSourceCredentials();
    return Boolean(credentials.thingiverse?.apiToken);
  },

  async search(term: string): Promise<RawListing[]> {
    const credentials = await getOrCreateSourceCredentials();
    const apiToken = credentials.thingiverse?.apiToken;
    if (!apiToken) throw new Error('Thingiverse não configurado');

    const url = `https://api.thingiverse.com/search/${encodeURIComponent(term)}?access_token=${encodeURIComponent(apiToken)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Thingiverse respondeu ${res.status}`);

    const data = (await res.json()) as { hits?: ThingiverseHit[] };
    return (data.hits ?? []).map((item): RawListing => ({
      source: 'thingiverse',
      searchTerm: term,
      sourceUrl: item.public_url,
      title: item.name,
      imageUrl: item.thumbnail,
      demandSignalRaw: (item.like_count ?? 0) + (item.download_count ?? 0),
    }));
  },
};
```

**Nota:** endpoint/campos (`search/<termo>?access_token=`, `hits[].public_url/name/thumbnail/like_count/download_count`) seguem a documentação pública da API do Thingiverse. Validar/ajustar contra uma chamada real se divergir.

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryThingiverse`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/integrations/modelDiscovery/thingiverse.ts apps/api/tests/modelDiscoveryThingiverse.test.ts
git commit -m "feat(api): add Thingiverse search adapter"
```

---

### Task 9: `htmlFetcher.ts` — HTTP leve com fallback Playwright, e Dockerfile

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/htmlFetcher.ts`
- Modify: `apps/api/package.json`
- Modify: `apps/api/Dockerfile`
- Test: `apps/api/tests/modelDiscoveryHtmlFetcher.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `fetchHtml(url: string, hasExpectedContent: (html: string) => boolean): Promise<string>` — tenta `fetch` simples primeiro; se `hasExpectedContent(html)` for `false`, cai para Playwright headless e tenta de novo. Consumido pelas Tasks 10 e 11.

- [ ] **Step 1: Adicionar as dependências e corrigir o Dockerfile**

Em `apps/api/package.json`, adicione `"cheerio": "^1.0.0"` e `"playwright": "^1.48.0"` em `dependencies`. Rode:

```bash
pnpm install
```

**Importante — incompatibilidade Alpine/Playwright:** o Chromium embutido do Playwright exige `glibc`; a imagem `node:20-alpine` usada hoje no `apps/api/Dockerfile` usa `musl` (Alpine), que **não é suportada** pelo Playwright. Substitua as duas imagens base do Dockerfile por uma variante Debian, e instale as dependências de sistema do Chromium. Substitua o conteúdo de `apps/api/Dockerfile` por:

```dockerfile
# node:20-alpine foi trocado por node:20-bookworm-slim (Debian) nas duas etapas:
# o Chromium que o Playwright usa (Task 9, buscador de modelos) exige glibc,
# que o Alpine (musl) não fornece — sem isso o Playwright falha silenciosamente
# ao abrir o navegador headless.
FROM node:20-bookworm-slim AS builder
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
COPY pnpm-workspace.yaml package.json ./
COPY pnpm-lock.yaml ./
COPY packages/core/package.json packages/core/package.json
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile
RUN npx playwright install --with-deps chromium
COPY packages/core packages/core
COPY apps/api apps/api
RUN pnpm --filter @fatia-certa/core build
RUN pnpm --filter @fatia-certa/api build

FROM node:20-bookworm-slim
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
COPY --from=builder /repo ./
ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
```

- [ ] **Step 2: Escrever o teste que falha**

Crie `apps/api/tests/modelDiscoveryHtmlFetcher.test.ts`:

```ts
import { fetchHtml } from '../src/integrations/modelDiscovery/htmlFetcher';

jest.mock('playwright', () => ({
  chromium: { launch: jest.fn() },
}));

import { chromium } from 'playwright';

describe('fetchHtml', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retorna o HTML do fetch simples quando já tem o conteúdo esperado', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      text: async () => '<div class="model-card">Vaso</div>',
    } as Response);

    const html = await fetchHtml('https://example.com/search?q=vaso', (h) => h.includes('model-card'));
    expect(html).toContain('model-card');
    expect(chromium.launch).not.toHaveBeenCalled();
  });

  it('cai para o navegador headless quando o fetch simples não tem o conteúdo esperado', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      text: async () => '<div id="app"></div>', // casca vazia, renderizada por JS
    } as Response);

    const mockPage = {
      goto: jest.fn(),
      waitForSelector: jest.fn(),
      content: jest.fn().mockResolvedValue('<div class="model-card">Vaso (renderizado)</div>'),
    };
    const mockBrowser = {
      newPage: jest.fn().mockResolvedValue(mockPage),
      close: jest.fn(),
    };
    (chromium.launch as jest.Mock).mockResolvedValue(mockBrowser);

    const html = await fetchHtml('https://example.com/search?q=vaso', (h) => h.includes('model-card'));
    expect(html).toContain('renderizado');
    expect(chromium.launch).toHaveBeenCalledTimes(1);
    expect(mockBrowser.close).toHaveBeenCalledTimes(1);
  });

  it('lança erro quando nem o fetch simples nem o headless têm o conteúdo esperado', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, text: async () => '<div id="app"></div>' } as Response);
    const mockPage = {
      goto: jest.fn(),
      waitForSelector: jest.fn().mockRejectedValue(new Error('timeout')),
      content: jest.fn().mockResolvedValue('<div id="app"></div>'),
    };
    const mockBrowser = { newPage: jest.fn().mockResolvedValue(mockPage), close: jest.fn() };
    (chromium.launch as jest.Mock).mockResolvedValue(mockBrowser);

    await expect(fetchHtml('https://example.com/search?q=vaso', (h) => h.includes('model-card'))).rejects.toThrow();
    expect(mockBrowser.close).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 3: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryHtmlFetcher`
Expected: FAIL com "Cannot find module".

- [ ] **Step 4: Implementar**

Crie `apps/api/src/integrations/modelDiscovery/htmlFetcher.ts`:

```ts
import { chromium } from 'playwright';

export async function fetchHtml(url: string, hasExpectedContent: (html: string) => boolean): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': 'FatiaCertaBot/1.0 (+uso pessoal, varredura leve e educada)' } });
  if (res.ok) {
    const html = await res.text();
    if (hasExpectedContent(html)) return html;
  }

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(url, { timeout: 15000 });
    try {
      await page.waitForSelector('body', { timeout: 10000 });
    } catch {
      // segue mesmo assim — o conteúdo final é validado abaixo
    }
    const html = await page.content();
    if (!hasExpectedContent(html)) {
      throw new Error(`Conteúdo esperado não encontrado em ${url}, mesmo após renderização headless`);
    }
    return html;
  } finally {
    await browser.close();
  }
}
```

- [ ] **Step 5: Rodar o teste para confirmar que passa**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryHtmlFetcher`
Expected: PASS (3 testes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/Dockerfile apps/api/src/integrations/modelDiscovery/htmlFetcher.ts apps/api/tests/modelDiscoveryHtmlFetcher.test.ts
git commit -m "feat(api): add HTTP-first/headless-fallback HTML fetcher, switch API image to Debian for Playwright"
```

---

### Task 10: Adaptador do MakerWorld

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/makerWorld.ts`
- Test: `apps/api/tests/modelDiscoveryMakerWorld.test.ts`

**Interfaces:**
- Consumes: `fetchHtml` (Task 9), `SourceAdapter`/`RawListing` (Task 3). `cheerio` (nova dependência, já instalada na Task 9).
- Produces: `makerWorldAdapter: SourceAdapter`. Consumido pela Task 12.

- [ ] **Step 1: Escrever os testes que falham**

Crie `apps/api/tests/modelDiscoveryMakerWorld.test.ts`:

```ts
jest.mock('../src/integrations/modelDiscovery/htmlFetcher');

import { fetchHtml } from '../src/integrations/modelDiscovery/htmlFetcher';
import { makerWorldAdapter } from '../src/integrations/modelDiscovery/makerWorld';

const sampleHtml = `
<div class="model-card">
  <a class="model-card__link" href="https://makerworld.com/en/models/123">
    <img class="model-card__image" src="https://img.makerworld.com/1.jpg" />
    <span class="model-card__title">Organizador modular</span>
  </a>
  <span class="model-card__likes">87</span>
  <span class="model-card__print-time">3h 20m</span>
</div>
`;

describe('makerWorldAdapter', () => {
  it('isConfigured() é sempre true (fonte pública, sem credencial)', async () => {
    expect(await makerWorldAdapter.isConfigured()).toBe(true);
  });

  it('search() extrai título, link, curtidas e tempo de impressão do HTML', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue(sampleHtml);

    const results = await makerWorldAdapter.search('organizador');
    expect(results).toEqual([
      {
        source: 'makerWorld',
        searchTerm: 'organizador',
        sourceUrl: 'https://makerworld.com/en/models/123',
        title: 'Organizador modular',
        imageUrl: 'https://img.makerworld.com/1.jpg',
        demandSignalRaw: 87,
        printTimeMinutes: 200,
      },
    ]);
  });

  it('search() retorna lista vazia quando não há cartões de resultado (0 resultados legítimo)', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue('<div id="app"><p>Nenhum resultado</p></div>');
    const results = await makerWorldAdapter.search('termo-inexistente-xyz');
    expect(results).toEqual([]);
  });

  it('search() propaga o erro quando fetchHtml falha (indisponível, não 0 resultados)', async () => {
    (fetchHtml as jest.Mock).mockRejectedValue(new Error('timeout'));
    await expect(makerWorldAdapter.search('termo')).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryMakerWorld`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/api/src/integrations/modelDiscovery/makerWorld.ts`:

```ts
import * as cheerio from 'cheerio';
import { SourceAdapter, RawListing } from './types';
import { fetchHtml } from './htmlFetcher';

function parsePrintTimeToMinutes(text: string): number | undefined {
  const hoursMatch = text.match(/(\d+)\s*h/);
  const minutesMatch = text.match(/(\d+)\s*m/);
  const hours = hoursMatch ? Number(hoursMatch[1]) : 0;
  const minutes = minutesMatch ? Number(minutesMatch[1]) : 0;
  if (!hoursMatch && !minutesMatch) return undefined;
  return hours * 60 + minutes;
}

export const makerWorldAdapter: SourceAdapter = {
  name: 'makerWorld',

  async isConfigured() {
    return true; // fonte pública, sem credencial
  },

  async search(term: string): Promise<RawListing[]> {
    const url = `https://makerworld.com/en/search/models?keyword=${encodeURIComponent(term)}`;
    const html = await fetchHtml(url, (h) => h.includes('model-card'));

    const $ = cheerio.load(html);
    const listings: RawListing[] = [];

    $('.model-card').each((_, element) => {
      const card = $(element);
      const link = card.find('.model-card__link').attr('href');
      const title = card.find('.model-card__title').first().text().trim();
      if (!link || !title) return;

      const imageUrl = card.find('.model-card__image').attr('src');
      const likesText = card.find('.model-card__likes').first().text().trim();
      const printTimeText = card.find('.model-card__print-time').first().text().trim();

      listings.push({
        source: 'makerWorld',
        searchTerm: term,
        sourceUrl: link,
        title,
        imageUrl,
        demandSignalRaw: likesText ? Number(likesText) : undefined,
        printTimeMinutes: printTimeText ? parsePrintTimeToMinutes(printTimeText) : undefined,
      });
    });

    return listings;
  },
};
```

**Nota importante:** os seletores CSS (`.model-card`, `.model-card__link`, `.model-card__title`, `.model-card__image`, `.model-card__likes`, `.model-card__print-time`) são um melhor-esforço — não havia acesso ao HTML real do MakerWorld no momento desta spec. **Antes de considerar esta task concluída de verdade, valide os seletores contra `https://makerworld.com/en/search/models?keyword=...` real e ajuste-os se os nomes de classe divergirem** (abra a página, inspecione o DOM). Documente no commit quais seletores foram confirmados contra o site real. Os testes usam um fixture artesanal que bate com os seletores escolhidos — eles continuam passando independentemente do ajuste; são os seletores em si que precisam ser conferidos contra a realidade.

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryMakerWorld`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/integrations/modelDiscovery/makerWorld.ts apps/api/tests/modelDiscoveryMakerWorld.test.ts
git commit -m "feat(api): add MakerWorld scraping adapter (best-effort selectors, see note)"
```

---

### Task 11: Adaptador do Printables

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/printables.ts`
- Test: `apps/api/tests/modelDiscoveryPrintables.test.ts`

**Interfaces:**
- Consumes: `fetchHtml` (Task 9), `SourceAdapter`/`RawListing` (Task 3).
- Produces: `printablesAdapter: SourceAdapter`. Consumido pela Task 12.

- [ ] **Step 1: Escrever os testes que falham**

Crie `apps/api/tests/modelDiscoveryPrintables.test.ts`:

```ts
jest.mock('../src/integrations/modelDiscovery/htmlFetcher');

import { fetchHtml } from '../src/integrations/modelDiscovery/htmlFetcher';
import { printablesAdapter } from '../src/integrations/modelDiscovery/printables';

const sampleHtml = `
<div class="print-card">
  <a class="print-card__link" href="https://www.printables.com/model/456">
    <img class="print-card__image" src="https://img.printables.com/1.jpg" />
    <span class="print-card__title">Suporte de celular</span>
  </a>
  <span class="print-card__likes">212</span>
  <span class="print-card__print-time">1h 45m</span>
</div>
`;

describe('printablesAdapter', () => {
  it('isConfigured() é sempre true (fonte pública, sem credencial)', async () => {
    expect(await printablesAdapter.isConfigured()).toBe(true);
  });

  it('search() extrai título, link, curtidas e tempo de impressão do HTML', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue(sampleHtml);

    const results = await printablesAdapter.search('suporte de celular');
    expect(results).toEqual([
      {
        source: 'printables',
        searchTerm: 'suporte de celular',
        sourceUrl: 'https://www.printables.com/model/456',
        title: 'Suporte de celular',
        imageUrl: 'https://img.printables.com/1.jpg',
        demandSignalRaw: 212,
        printTimeMinutes: 105,
      },
    ]);
  });

  it('search() retorna lista vazia quando não há cartões de resultado', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue('<div id="app"><p>Nenhum resultado</p></div>');
    const results = await printablesAdapter.search('termo-inexistente-xyz');
    expect(results).toEqual([]);
  });

  it('search() propaga o erro quando fetchHtml falha', async () => {
    (fetchHtml as jest.Mock).mockRejectedValue(new Error('timeout'));
    await expect(printablesAdapter.search('termo')).rejects.toThrow();
  });
});
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryPrintables`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/api/src/integrations/modelDiscovery/printables.ts`:

```ts
import * as cheerio from 'cheerio';
import { SourceAdapter, RawListing } from './types';
import { fetchHtml } from './htmlFetcher';

function parsePrintTimeToMinutes(text: string): number | undefined {
  const hoursMatch = text.match(/(\d+)\s*h/);
  const minutesMatch = text.match(/(\d+)\s*m/);
  const hours = hoursMatch ? Number(hoursMatch[1]) : 0;
  const minutes = minutesMatch ? Number(minutesMatch[1]) : 0;
  if (!hoursMatch && !minutesMatch) return undefined;
  return hours * 60 + minutes;
}

export const printablesAdapter: SourceAdapter = {
  name: 'printables',

  async isConfigured() {
    return true; // fonte pública, sem credencial
  },

  async search(term: string): Promise<RawListing[]> {
    const url = `https://www.printables.com/search/models?q=${encodeURIComponent(term)}`;
    const html = await fetchHtml(url, (h) => h.includes('print-card'));

    const $ = cheerio.load(html);
    const listings: RawListing[] = [];

    $('.print-card').each((_, element) => {
      const card = $(element);
      const link = card.find('.print-card__link').attr('href');
      const title = card.find('.print-card__title').first().text().trim();
      if (!link || !title) return;

      const imageUrl = card.find('.print-card__image').attr('src');
      const likesText = card.find('.print-card__likes').first().text().trim();
      const printTimeText = card.find('.print-card__print-time').first().text().trim();

      listings.push({
        source: 'printables',
        searchTerm: term,
        sourceUrl: link,
        title,
        imageUrl,
        demandSignalRaw: likesText ? Number(likesText) : undefined,
        printTimeMinutes: printTimeText ? parsePrintTimeToMinutes(printTimeText) : undefined,
      });
    });

    return listings;
  },
};
```

**Nota importante:** mesma ressalva da Task 10 — os seletores CSS são melhor-esforço e precisam ser validados contra `https://www.printables.com/search/models?q=...` real antes de confiar na extração em produção. O Printables também expõe uma API GraphQL própria (`https://api.printables.com/graphql/`) usada pelo próprio frontend dele — se o implementador tiver acesso pra investigar, consultar esse endpoint diretamente pode ser mais robusto que scraping de HTML, mas isso está fora do escopo desta task (ficaria para uma revisão futura; o scraping documentado aqui já atende ao princípio "funciona sem acesso de rede ao site real durante o desenvolvimento").

- [ ] **Step 4: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- modelDiscoveryPrintables`
Expected: PASS (4 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/integrations/modelDiscovery/printables.ts apps/api/tests/modelDiscoveryPrintables.test.ts
git commit -m "feat(api): add Printables scraping adapter (best-effort selectors, see note)"
```

---

### Task 12: Orquestrador, progresso e rotas de disparo

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/discoveryProgressStore.ts`
- Create: `apps/api/src/integrations/modelDiscovery/orchestrator.ts`
- Create: `apps/api/src/routes/discovery.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/discoveryOrchestrator.test.ts`
- Test: `apps/api/tests/discoveryRoute.test.ts`

**Interfaces:**
- Consumes: `scoreListings` (Task 3), `estimateMarginBRL` (Task 4), os 5 adaptadores (`mercadoLivreAdapter`, `etsyAdapter`, `thingiverseAdapter`, `makerWorldAdapter`, `printablesAdapter` — Tasks 6-8, 10-11), `SearchTermModel` (Task 1), `DiscoveredModelModel` (Task 2).
- Produces: `getDiscoveryProgress()/setDiscoveryProgress()`, `runDiscovery(): Promise<void>`, rotas `POST /api/discovery/search` (dispara em segundo plano, responde 202 imediatamente) e `GET /api/discovery/status`. Consumido pela Task 13 (hooks do frontend).

- [ ] **Step 1: Escrever o teste do progress store + orquestrador que falha**

Crie `apps/api/tests/discoveryOrchestrator.test.ts`:

```ts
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
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- discoveryOrchestrator`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar o progress store**

Crie `apps/api/src/integrations/modelDiscovery/discoveryProgressStore.ts`:

```ts
import { SourceName } from './types';

export interface SourceProgress {
  status: 'pending' | 'searching' | 'done' | 'unconfigured' | 'unavailable';
  resultCount?: number;
}

export interface DiscoveryProgress {
  running: boolean;
  sources: Record<SourceName, SourceProgress>;
}

const ALL_SOURCES: SourceName[] = ['mercadoLivre', 'etsy', 'thingiverse', 'makerWorld', 'printables'];

function freshSources(): Record<SourceName, SourceProgress> {
  return Object.fromEntries(ALL_SOURCES.map((source) => [source, { status: 'pending' as const }])) as Record<
    SourceName,
    SourceProgress
  >;
}

let current: DiscoveryProgress = { running: false, sources: freshSources() };

export function getDiscoveryProgress(): DiscoveryProgress {
  return current;
}

export function setDiscoveryProgress(progress: DiscoveryProgress): void {
  current = progress;
}

export function updateSourceProgress(source: SourceName, update: SourceProgress): void {
  current = { ...current, sources: { ...current.sources, [source]: update } };
}

export function resetDiscoveryProgress(): void {
  current = { running: true, sources: freshSources() };
}
```

- [ ] **Step 4: Implementar o orquestrador**

Crie `apps/api/src/integrations/modelDiscovery/orchestrator.ts`:

```ts
import { SearchTermModel } from '../../models/SearchTerm';
import { DiscoveredModelModel } from '../../models/DiscoveredModel';
import { SourceAdapter, RawListing, ListingForScoring } from './types';
import { scoreListings } from './scoreEngine';
import { estimateMarginBRL } from '../../services/marginEstimateService';
import { mercadoLivreAdapter } from './mercadoLivre';
import { etsyAdapter } from './etsy';
import { thingiverseAdapter } from './thingiverse';
import { makerWorldAdapter } from './makerWorld';
import { printablesAdapter } from './printables';
import {
  getDiscoveryProgress,
  resetDiscoveryProgress,
  setDiscoveryProgress,
  updateSourceProgress,
} from './discoveryProgressStore';

const ADAPTERS: SourceAdapter[] = [mercadoLivreAdapter, etsyAdapter, thingiverseAdapter, makerWorldAdapter, printablesAdapter];
const CACHE_DURATION_MS = 24 * 60 * 60 * 1000;
const RATE_LIMIT_MS = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export { getDiscoveryProgress };

async function scoreAndPersist(source: string, term: string, rawListings: RawListing[]) {
  const listingsWithMargin: ListingForScoring[] = await Promise.all(
    rawListings.map(async (listing) => {
      const canEstimateMargin =
        listing.printTimeMinutes !== undefined &&
        listing.weightGramsEstimate !== undefined &&
        listing.observedPrice !== undefined &&
        listing.observedPriceCurrency === 'BRL';
      const marginEstimateBRL = canEstimateMargin
        ? await estimateMarginBRL({
            printTimeMinutes: listing.printTimeMinutes as number,
            weightGramsEstimate: listing.weightGramsEstimate as number,
            observedPriceBRL: listing.observedPrice as number,
          })
        : null;
      return { ...listing, marginEstimateBRL };
    })
  );

  const scored = scoreListings(listingsWithMargin);
  const cachedUntil = new Date(Date.now() + CACHE_DURATION_MS);

  await DiscoveredModelModel.deleteMany({ source, searchTerm: term });
  if (scored.length === 0) return [];
  return DiscoveredModelModel.insertMany(scored.map((item) => ({ ...item, cachedUntil })));
}

export async function runDiscovery(): Promise<void> {
  if (getDiscoveryProgress().running) return;
  resetDiscoveryProgress();

  const terms = await SearchTermModel.find();

  for (const adapter of ADAPTERS) {
    const configured = await adapter.isConfigured();
    if (!configured) {
      updateSourceProgress(adapter.name, { status: 'unconfigured' });
      continue;
    }

    updateSourceProgress(adapter.name, { status: 'searching' });
    let totalResults = 0;

    try {
      for (const termDoc of terms) {
        const cachedExists = await DiscoveredModelModel.exists({
          source: adapter.name,
          searchTerm: termDoc.term,
          cachedUntil: { $gt: new Date() },
        });

        if (cachedExists) {
          totalResults += await DiscoveredModelModel.countDocuments({ source: adapter.name, searchTerm: termDoc.term });
          continue;
        }

        await sleep(RATE_LIMIT_MS);
        const rawListings = await adapter.search(termDoc.term);
        const saved = await scoreAndPersist(adapter.name, termDoc.term, rawListings);
        totalResults += saved.length;
      }
      updateSourceProgress(adapter.name, { status: 'done', resultCount: totalResults });
    } catch (err) {
      // eslint-disable-next-line no-console
      console.error(`Erro na varredura da fonte ${adapter.name}:`, err);
      updateSourceProgress(adapter.name, { status: 'unavailable' });
    }
  }

  setDiscoveryProgress({ ...getDiscoveryProgress(), running: false });
}
```

- [ ] **Step 5: Rodar o teste do orquestrador para confirmar que passa**

Run: `pnpm --filter @fatia-certa/api test -- discoveryOrchestrator`
Expected: PASS (2 testes).

- [ ] **Step 6: Escrever o teste da rota que falha**

Crie `apps/api/tests/discoveryRoute.test.ts`:

```ts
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

describe('POST /api/discovery/search', () => {
  it('responde 202 imediatamente, sem esperar a varredura terminar', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/discovery/search');
    expect(res.status).toBe(202);
    expect(res.body.started).toBe(true);
  });
});

describe('GET /api/discovery/status', () => {
  it('retorna o progresso atual', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/discovery/status');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('running');
    expect(res.body).toHaveProperty('sources');
  });
});
```

- [ ] **Step 7: Rodar o teste da rota para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- discoveryRoute`
Expected: FAIL — rota não existe.

- [ ] **Step 8: Implementar a rota**

Crie `apps/api/src/routes/discovery.ts`:

```ts
import { Router } from 'express';
import { getDiscoveryProgress, runDiscovery } from '../integrations/modelDiscovery/orchestrator';

export const discoveryRouter = Router();

discoveryRouter.post('/search', (_req, res) => {
  runDiscovery().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Erro ao rodar a varredura de descoberta de modelos:', err);
  });
  res.status(202).json({ started: true });
});

discoveryRouter.get('/status', (_req, res) => {
  res.json(getDiscoveryProgress());
});
```

(Fiel à lição da Fase 3: `runDiscovery()` nunca é `await`ado antes de responder — a rota devolve 202 na hora, e a varredura roda em segundo plano, com qualquer erro capturado e logado sem derrubar o processo.)

- [ ] **Step 9: Montar a rota**

Em `apps/api/src/app.ts`, adicione `import { discoveryRouter } from './routes/discovery';` e `app.use('/api/discovery', discoveryRouter);`.

- [ ] **Step 10: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test`
Expected: PASS — toda a suíte do `apps/api`.

- [ ] **Step 11: Commit**

```bash
git add apps/api/src/integrations/modelDiscovery/discoveryProgressStore.ts apps/api/src/integrations/modelDiscovery/orchestrator.ts apps/api/src/routes/discovery.ts apps/api/src/app.ts apps/api/tests/discoveryOrchestrator.test.ts apps/api/tests/discoveryRoute.test.ts
git commit -m "feat(api): add discovery orchestrator with caching, rate limiting and background trigger route"
```

---

### Task 13: Frontend — hooks de API

**Files:**
- Create: `apps/web/src/api/searchTerms.ts`
- Create: `apps/web/src/api/discoveredModels.ts`
- Create: `apps/web/src/api/sourceCredentials.ts`
- Create: `apps/web/src/api/discovery.ts`

**Interfaces:**
- Consumes: `apiFetch` (já existente).
- Produces: `useSearchTerms`, `useCreateSearchTerm`, `useDeleteSearchTerm`; `useDiscoveredModels(filters)`; `useSourceCredentials`, `useUpdateSourceCredentials`; `useDiscoveryStatus` (polling), `useTriggerDiscoverySearch`. Consumido pela Task 14 e 15.

- [ ] **Step 1: Criar `api/searchTerms.ts`**

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface SearchTerm {
  _id: string;
  term: string;
}

export function useSearchTerms() {
  return useQuery({
    queryKey: ['searchTerms'],
    queryFn: () => apiFetch<SearchTerm[]>('/search-terms'),
  });
}

export function useCreateSearchTerm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (term: string) => apiFetch<SearchTerm>('/search-terms', { method: 'POST', body: JSON.stringify({ term }) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['searchTerms'] }),
  });
}

export function useDeleteSearchTerm() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/search-terms/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['searchTerms'] }),
  });
}
```

- [ ] **Step 2: Criar `api/discoveredModels.ts`**

```ts
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

export type SourceName = 'mercadoLivre' | 'etsy' | 'thingiverse' | 'makerWorld' | 'printables';

export interface ScoreComponents {
  demand: number | null;
  throughput: number | null;
  volumeFit: number | null;
  margin: number | null;
}

export interface DiscoveredModel {
  _id: string;
  source: SourceName;
  searchTerm: string;
  sourceUrl: string;
  title: string;
  imageUrl?: string;
  observedPrice?: number;
  observedPriceCurrency?: 'BRL' | 'USD';
  demandSignalRaw?: number;
  printTimeMinutes?: number;
  weightGramsEstimate?: number;
  fitsA1Volume?: boolean | null;
  scoreComponents: ScoreComponents;
  compositeScore: number | null;
  isPartialScore: boolean;
  discoveredAt: string;
}

export interface DiscoveredModelFilters {
  source?: SourceName;
  searchTerm?: string;
}

export function useDiscoveredModels(filters: DiscoveredModelFilters = {}) {
  const params = new URLSearchParams();
  if (filters.source) params.set('source', filters.source);
  if (filters.searchTerm) params.set('searchTerm', filters.searchTerm);
  const query = params.toString();

  return useQuery({
    queryKey: ['discoveredModels', filters],
    queryFn: () => apiFetch<DiscoveredModel[]>(`/discovered-models${query ? `?${query}` : ''}`),
  });
}
```

- [ ] **Step 3: Criar `api/sourceCredentials.ts`**

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface SourceCredentials {
  _id: string;
  mercadoLivre?: {
    clientId?: string;
    clientSecret?: string;
    accessToken?: string;
    refreshToken?: string;
    tokenExpiresAt?: string;
  };
  etsy?: { apiKey?: string };
  thingiverse?: { apiToken?: string };
  defaultFilamentTypeId?: string;
}

export function useSourceCredentials() {
  return useQuery({
    queryKey: ['sourceCredentials'],
    queryFn: () => apiFetch<SourceCredentials>('/source-credentials'),
  });
}

export function useUpdateSourceCredentials() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<SourceCredentials>) =>
      apiFetch<SourceCredentials>('/source-credentials', { method: 'PUT', body: JSON.stringify(data) }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['sourceCredentials'] }),
  });
}
```

- [ ] **Step 4: Criar `api/discovery.ts`**

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import { SourceName } from './discoveredModels';

export interface SourceProgress {
  status: 'pending' | 'searching' | 'done' | 'unconfigured' | 'unavailable';
  resultCount?: number;
}

export interface DiscoveryProgress {
  running: boolean;
  sources: Record<SourceName, SourceProgress>;
}

export function useDiscoveryStatus(options: { pollWhileRunning: boolean }) {
  return useQuery({
    queryKey: ['discoveryStatus'],
    queryFn: () => apiFetch<DiscoveryProgress>('/discovery/status'),
    refetchInterval: options.pollWhileRunning ? 2000 : false,
  });
}

export function useTriggerDiscoverySearch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<{ started: boolean }>('/discovery/search', { method: 'POST' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['discoveryStatus'] });
      queryClient.invalidateQueries({ queryKey: ['discoveredModels'] });
    },
  });
}
```

**Nota:** estes quatro arquivos não ganham testes próprios nesta task — mesma convenção já estabelecida no projeto (nenhum `apps/web/src/api/*.ts` tem teste isolado; são exercitados pelas páginas que os consomem, nas Tasks 14 e 15).

- [ ] **Step 5: Rodar a suíte completa do `web` para confirmar que nada quebrou**

Run: `pnpm --filter @fatia-certa/web test`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/api/searchTerms.ts apps/web/src/api/discoveredModels.ts apps/web/src/api/sourceCredentials.ts apps/web/src/api/discovery.ts
git commit -m "feat(web): add API hooks for search terms, discovered models, source credentials and discovery trigger"
```

---

### Task 14: `DiscoveredModelsPage`

**Files:**
- Create: `apps/web/src/pages/DiscoveredModelsPage.tsx`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/components/layout/Sidebar.tsx`
- Test: `apps/web/tests/DiscoveredModelsPage.test.tsx`

**Interfaces:**
- Consumes: `useSearchTerms`/`useCreateSearchTerm`/`useDeleteSearchTerm`, `useDiscoveredModels`, `useDiscoveryStatus`/`useTriggerDiscoverySearch` (Task 13).
- Produces: rota `/modelos-descobertos`, item de menu "Modelos Descobertos".

- [ ] **Step 1: Escrever o teste que falha**

Crie `apps/web/tests/DiscoveredModelsPage.test.tsx`:

```tsx
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import DiscoveredModelsPage from '../src/pages/DiscoveredModelsPage';

const discoveredModel = {
  _id: 'dm-1',
  source: 'mercadoLivre',
  searchTerm: 'organizador de mesa',
  sourceUrl: 'https://produto.mercadolivre.com.br/1',
  title: 'Organizador de mesa',
  observedPrice: 49.9,
  observedPriceCurrency: 'BRL',
  demandSignalRaw: 120,
  scoreComponents: { demand: 100, throughput: null, volumeFit: null, margin: null },
  compositeScore: 100,
  isPartialScore: true,
  discoveredAt: '2026-11-23T10:00:00.000Z',
};

function stubFetch(overrides: { onCreateTerm?: (body: unknown) => void; onTrigger?: () => void } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/search-terms') && init?.method === 'POST') {
        overrides.onCreateTerm?.(JSON.parse(String(init.body)));
        return Promise.resolve({ ok: true, status: 201, json: async () => ({ _id: 'term-1', term: 'organizador de mesa' }) });
      }
      if (url.includes('/search-terms')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'term-1', term: 'organizador de mesa' }] });
      }
      if (url.includes('/discovery/status')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            running: false,
            sources: {
              mercadoLivre: { status: 'done', resultCount: 1 },
              etsy: { status: 'unconfigured' },
              thingiverse: { status: 'unconfigured' },
              makerWorld: { status: 'unavailable' },
              printables: { status: 'pending' },
            },
          }),
        });
      }
      if (url.includes('/discovery/search') && init?.method === 'POST') {
        overrides.onTrigger?.();
        return Promise.resolve({ ok: true, status: 202, json: async () => ({ started: true }) });
      }
      if (url.includes('/discovered-models')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [discoveredModel] });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    })
  );
}

describe('DiscoveredModelsPage', () => {
  it('lista os termos de busca salvos e permite adicionar um novo', async () => {
    const onCreateTerm = vi.fn();
    stubFetch({ onCreateTerm });
    renderWithClient(<DiscoveredModelsPage />);

    await waitFor(() => expect(screen.getByText('organizador de mesa')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Novo termo de busca'), { target: { value: 'miniatura RPG' } });
    fireEvent.click(screen.getByText('Adicionar termo'));

    await waitFor(() => expect(onCreateTerm).toHaveBeenCalledWith({ term: 'miniatura RPG' }));
  });

  it('mostra o status de cada fonte durante/depois da varredura', async () => {
    stubFetch();
    renderWithClient(<DiscoveredModelsPage />);

    await waitFor(() => expect(screen.getByText('Etsy: não configurado')).toBeInTheDocument());
    expect(screen.getByText('MakerWorld: indisponível agora')).toBeInTheDocument();
  });

  it('dispara a varredura ao clicar em "Buscar agora"', async () => {
    const onTrigger = vi.fn();
    stubFetch({ onTrigger });
    renderWithClient(<DiscoveredModelsPage />);

    await waitFor(() => expect(screen.getByText('Buscar agora')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Buscar agora'));

    await waitFor(() => expect(onTrigger).toHaveBeenCalled());
  });

  it('lista os resultados com score parcial indicado e componentes N/D', async () => {
    stubFetch();
    renderWithClient(<DiscoveredModelsPage />);

    await waitFor(() => expect(screen.getByText('Organizador de mesa')).toBeInTheDocument());
    expect(screen.getByText('Score parcial')).toBeInTheDocument();
    expect(screen.getAllByText('N/D').length).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/web test -- DiscoveredModelsPage`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/web/src/pages/DiscoveredModelsPage.tsx`:

```tsx
import { useState } from 'react';
import {
  useSearchTerms,
  useCreateSearchTerm,
  useDeleteSearchTerm,
} from '../api/searchTerms';
import { useDiscoveredModels, DiscoveredModel, SourceName } from '../api/discoveredModels';
import { useDiscoveryStatus, useTriggerDiscoverySearch, SourceProgress } from '../api/discovery';

const sourceLabels: Record<SourceName, string> = {
  mercadoLivre: 'Mercado Livre',
  etsy: 'Etsy',
  thingiverse: 'Thingiverse',
  makerWorld: 'MakerWorld',
  printables: 'Printables',
};

const statusLabels: Record<SourceProgress['status'], (count?: number) => string> = {
  pending: () => 'aguardando',
  searching: () => 'buscando...',
  done: (count) => `${count ?? 0} resultados`,
  unconfigured: () => 'não configurado',
  unavailable: () => 'indisponível agora',
};

function formatScore(value: number | null): string {
  return value === null ? 'N/D' : String(value);
}

function SearchTermsPanel() {
  const { data: terms } = useSearchTerms();
  const createMutation = useCreateSearchTerm();
  const deleteMutation = useDeleteSearchTerm();
  const [newTerm, setNewTerm] = useState('');

  function handleAdd() {
    if (!newTerm.trim()) return;
    createMutation.mutate(newTerm.trim(), { onSuccess: () => setNewTerm('') });
  }

  return (
    <div className="mb-4">
      <h3 className="font-semibold mb-2">Termos de busca salvos</h3>
      <ul className="mb-2">
        {(terms ?? []).map((term) => (
          <li key={term._id} className="flex items-center justify-between text-sm py-1">
            <span>{term.term}</span>
            <button onClick={() => deleteMutation.mutate(term._id)} className="text-red-600 text-xs">
              Remover
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <label htmlFor="new-term-input" className="sr-only">
          Novo termo de busca
        </label>
        <input
          id="new-term-input"
          aria-label="Novo termo de busca"
          value={newTerm}
          onChange={(e) => setNewTerm(e.target.value)}
          className="flex-1 rounded border p-2 text-sm"
          placeholder="ex.: organizador de mesa"
        />
        <button onClick={handleAdd} disabled={createMutation.isPending} className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm">
          Adicionar termo
        </button>
      </div>
    </div>
  );
}

function SourcesProgressPanel() {
  const { data: status } = useDiscoveryStatus({ pollWhileRunning: true });
  const triggerMutation = useTriggerDiscoverySearch();

  const sourceNames: SourceName[] = ['mercadoLivre', 'etsy', 'thingiverse', 'makerWorld', 'printables'];

  return (
    <div className="mb-4">
      <button
        onClick={() => triggerMutation.mutate()}
        disabled={triggerMutation.isPending || status?.running}
        className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm mb-2"
      >
        Buscar agora
      </button>
      {triggerMutation.isError && (
        <p className="text-sm text-red-600 mb-2">{(triggerMutation.error as Error).message}</p>
      )}
      <ul className="text-sm text-gray-600">
        {sourceNames.map((source) => {
          const progress = status?.sources[source];
          const statusText = progress ? statusLabels[progress.status](progress.resultCount) : 'aguardando';
          return (
            <li key={source}>
              {sourceLabels[source]}: {statusText}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ResultsTable() {
  const [sourceFilter, setSourceFilter] = useState<SourceName | ''>('');
  const [termFilter, setTermFilter] = useState('');
  const { data: results } = useDiscoveredModels({
    source: sourceFilter || undefined,
    searchTerm: termFilter || undefined,
  });

  return (
    <div>
      <h3 className="font-semibold mb-2">Resultados</h3>
      <div className="flex gap-2 mb-2">
        <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as SourceName | '')} className="rounded border p-2 text-sm">
          <option value="">Todas as fontes</option>
          {(Object.keys(sourceLabels) as SourceName[]).map((source) => (
            <option key={source} value={source}>
              {sourceLabels[source]}
            </option>
          ))}
        </select>
        <input
          value={termFilter}
          onChange={(e) => setTermFilter(e.target.value)}
          placeholder="Filtrar por termo"
          className="rounded border p-2 text-sm"
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left border-b">
              <th className="p-2">Título</th>
              <th className="p-2">Fonte</th>
              <th className="p-2">Preço</th>
              <th className="p-2">Demanda</th>
              <th className="p-2">Throughput</th>
              <th className="p-2">Encaixe A1</th>
              <th className="p-2">Margem</th>
              <th className="p-2">Score</th>
            </tr>
          </thead>
          <tbody>
            {(results ?? []).map((item: DiscoveredModel) => (
              <tr key={item._id} className="border-b">
                <td className="p-2">
                  <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-600">
                    {item.title}
                  </a>
                </td>
                <td className="p-2">{sourceLabels[item.source]}</td>
                <td className="p-2">
                  {item.observedPrice !== undefined ? `${item.observedPriceCurrency} ${item.observedPrice.toFixed(2)}` : 'N/D'}
                </td>
                <td className="p-2">{formatScore(item.scoreComponents.demand)}</td>
                <td className="p-2">{formatScore(item.scoreComponents.throughput)}</td>
                <td className="p-2">{formatScore(item.scoreComponents.volumeFit)}</td>
                <td className="p-2">{formatScore(item.scoreComponents.margin)}</td>
                <td className="p-2">
                  {item.compositeScore ?? 'N/D'}
                  {item.isPartialScore && <span className="ml-1 text-xs text-amber-600">Score parcial</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function DiscoveredModelsPage() {
  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold mb-4">Modelos Descobertos</h2>
      <SearchTermsPanel />
      <SourcesProgressPanel />
      <ResultsTable />
    </div>
  );
}
```

- [ ] **Step 4: Montar a rota e o item de menu**

Em `apps/web/src/App.tsx`, adicione `import DiscoveredModelsPage from './pages/DiscoveredModelsPage';` e a rota `<Route path="/modelos-descobertos" element={<DiscoveredModelsPage />} />` (logo após a rota `/impressoes`).

Em `apps/web/src/components/layout/Sidebar.tsx`, adicione ao array `navItems`, logo após o item `Impressões`:

```ts
  { to: '/modelos-descobertos', label: 'Modelos Descobertos' },
```

- [ ] **Step 5: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/web test`
Expected: PASS — toda a suíte do `apps/web`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/pages/DiscoveredModelsPage.tsx apps/web/src/App.tsx apps/web/src/components/layout/Sidebar.tsx apps/web/tests/DiscoveredModelsPage.test.tsx
git commit -m "feat(web): add DiscoveredModelsPage with search terms, progress and results table"
```

---

### Task 15: Sub-aba "Fontes de Busca" em Configurações

**Files:**
- Create: `apps/web/src/pages/SettingsSourcesPage.tsx`
- Modify: `apps/web/src/pages/SettingsPage.tsx`
- Test: `apps/web/tests/SettingsSourcesPage.test.tsx`

**Interfaces:**
- Consumes: `useSourceCredentials`/`useUpdateSourceCredentials` (Task 13), `useFilamentTypes` (já existente, Fase 1/2).
- Produces: sub-aba "Fontes de Busca" dentro de `SettingsPage`.

- [ ] **Step 1: Escrever o teste que falha**

Crie `apps/web/tests/SettingsSourcesPage.test.tsx`:

```tsx
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import SettingsSourcesPage from '../src/pages/SettingsSourcesPage';

function stubFetch(overrides: { onSave?: (body: unknown) => void } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/source-credentials') && init?.method === 'PUT') {
        overrides.onSave?.(JSON.parse(String(init.body)));
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ _id: 'singleton' }) });
      }
      if (url.includes('/source-credentials')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ _id: 'singleton' }) });
      }
      if (url.includes('/filament-types')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'ft-1', name: 'PLA Preto', material: 'PLA', brand: 'Bambu Lab', color: 'Preto', replacementPricePerKg: 100 }] });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    })
  );
}

describe('SettingsSourcesPage', () => {
  it('salva a apiKey da Etsy', async () => {
    const onSave = vi.fn();
    stubFetch({ onSave });
    renderWithClient(<SettingsSourcesPage />);

    await waitFor(() => expect(screen.getByLabelText('Etsy — API Key')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Etsy — API Key'), { target: { value: 'etsy-key-1' } });
    fireEvent.click(screen.getByText('Salvar'));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ etsy: { apiKey: 'etsy-key-1' } })));
  });

  it('mostra o link "Conectar Mercado Livre" apontando pra rota de start do OAuth', async () => {
    stubFetch();
    renderWithClient(<SettingsSourcesPage />);
    await waitFor(() => expect(screen.getByText('Conectar Mercado Livre')).toBeInTheDocument());
    expect(screen.getByText('Conectar Mercado Livre').closest('a')).toHaveAttribute('href', '/api/auth/mercado-livre/start');
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/web test -- SettingsSourcesPage`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/web/src/pages/SettingsSourcesPage.tsx`:

```tsx
import { useEffect, useState } from 'react';
import { useSourceCredentials, useUpdateSourceCredentials, SourceCredentials } from '../api/sourceCredentials';
import { useFilamentTypes } from '../api/filamentTypes';

export default function SettingsSourcesPage() {
  const { data } = useSourceCredentials();
  const { data: filamentTypes } = useFilamentTypes();
  const updateMutation = useUpdateSourceCredentials();
  const [form, setForm] = useState<SourceCredentials | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (data && !form) setForm(data);
  }, [data, form]);

  if (!form) return <p className="p-4">Carregando...</p>;

  function handleSave() {
    updateMutation.mutate(
      {
        mercadoLivre: { clientId: form.mercadoLivre?.clientId, clientSecret: form.mercadoLivre?.clientSecret },
        etsy: { apiKey: form.etsy?.apiKey },
        thingiverse: { apiToken: form.thingiverse?.apiToken },
        defaultFilamentTypeId: form.defaultFilamentTypeId,
      },
      {
        onSuccess: () => setMessage('Configuração salva.'),
        onError: (e) => setMessage(e instanceof Error ? e.message : 'Erro ao salvar.'),
      }
    );
  }

  const mercadoLivreConnected = Boolean(form.mercadoLivre?.accessToken);

  return (
    <div className="max-w-md space-y-4">
      <div>
        <h4 className="font-medium mb-1">Mercado Livre</h4>
        <label htmlFor="ml-client-id" className="block text-sm font-medium mb-1">
          Client ID
        </label>
        <input
          id="ml-client-id"
          value={form.mercadoLivre?.clientId ?? ''}
          onChange={(e) => setForm({ ...form, mercadoLivre: { ...form.mercadoLivre, clientId: e.target.value } })}
          className="w-full rounded border p-2 mb-2"
        />
        <label htmlFor="ml-client-secret" className="block text-sm font-medium mb-1">
          Client Secret
        </label>
        <input
          id="ml-client-secret"
          type="password"
          value={form.mercadoLivre?.clientSecret ?? ''}
          onChange={(e) => setForm({ ...form, mercadoLivre: { ...form.mercadoLivre, clientSecret: e.target.value } })}
          className="w-full rounded border p-2 mb-2"
        />
        <p className="text-sm mb-1">{mercadoLivreConnected ? 'Conectado.' : 'Não conectado.'}</p>
        <a href="/api/auth/mercado-livre/start" className="text-blue-600 text-sm">
          Conectar Mercado Livre
        </a>
      </div>

      <div>
        <label htmlFor="etsy-key" className="block text-sm font-medium mb-1">
          Etsy — API Key
        </label>
        <input
          id="etsy-key"
          value={form.etsy?.apiKey ?? ''}
          onChange={(e) => setForm({ ...form, etsy: { apiKey: e.target.value } })}
          className="w-full rounded border p-2"
        />
      </div>

      <div>
        <label htmlFor="thingiverse-token" className="block text-sm font-medium mb-1">
          Thingiverse — API Token
        </label>
        <input
          id="thingiverse-token"
          value={form.thingiverse?.apiToken ?? ''}
          onChange={(e) => setForm({ ...form, thingiverse: { apiToken: e.target.value } })}
          className="w-full rounded border p-2"
        />
      </div>

      <div>
        <label htmlFor="default-filament" className="block text-sm font-medium mb-1">
          Filamento de referência para estimativas de margem
        </label>
        <select
          id="default-filament"
          value={form.defaultFilamentTypeId ?? ''}
          onChange={(e) => setForm({ ...form, defaultFilamentTypeId: e.target.value })}
          className="w-full rounded border p-2"
        >
          <option value="">Selecione...</option>
          {(filamentTypes ?? []).map((ft) => (
            <option key={ft._id} value={ft._id}>
              {ft.name} ({ft.brand})
            </option>
          ))}
        </select>
      </div>

      <button onClick={handleSave} disabled={updateMutation.isPending} className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm">
        Salvar
      </button>
      {message && <p className="text-sm text-blue-700 mt-2">{message}</p>}
    </div>
  );
}
```

- [ ] **Step 4: Montar a sub-aba**

Em `apps/web/src/pages/SettingsPage.tsx`, adicione o import `import SettingsSourcesPage from './SettingsSourcesPage';` e a aba `{ label: 'Fontes de Busca', content: <SettingsSourcesPage /> }` ao array `tabs` (após `Fiscal`).

- [ ] **Step 5: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/web test`
Expected: PASS — toda a suíte do `apps/web`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/pages/SettingsSourcesPage.tsx apps/web/src/pages/SettingsPage.tsx apps/web/tests/SettingsSourcesPage.test.tsx
git commit -m "feat(web): add Fontes de Busca settings tab (source credentials, Mercado Livre OAuth link, default filament)"
```

---

## Verificação final (antes da revisão de branch)

Depois da Task 15, rode a suíte completa do monorepo:

```bash
pnpm --filter @fatia-certa/core build
pnpm --filter @fatia-certa/core test
pnpm --filter @fatia-certa/api test
pnpm --filter @fatia-certa/api build
pnpm --filter @fatia-certa/web test
pnpm --filter @fatia-certa/web build
```

Todos devem passar/compilar limpo antes de prosseguir para a revisão final de branch (whole-branch review) do processo `subagent-driven-development`.

**Nota para a revisão final:** o `apps/api/Dockerfile` muda de base `node:20-alpine` para `node:20-bookworm-slim` (Task 9) — isso não pode ser verificado pela suíte de testes (Jest não constrói a imagem Docker). Se o processo de build/CI local permitir, vale a pena rodar `docker build -f apps/api/Dockerfile .` manualmente antes do merge para confirmar que a imagem constrói com o Playwright instalado.
