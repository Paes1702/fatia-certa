# Fatia Certa — Fase 3: Parser `.3mf`/`.gcode` + Integração MQTT — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Alimentar `printJobs` automaticamente a partir de upload de arquivo `.3mf`/`.gcode` do Bambu Studio e da telemetria MQTT local da Bambu A1, com uma fila de confirmação no frontend que resolve a qual `PrintableModel` cada job pertence.

**Architecture:** `apps/api` ganha um parser de arquivo puro (`sliceFileParser.ts`), um módulo MQTT isolado (`integrations/bambuMqtt/`) com três peças testáveis separadamente (parser de report, máquina de estados do job, cliente de conexão), e extensões aos modelos `PrinterAsset`/`printJobs` existentes. `apps/web` ganha a primeira tela de `printJobs` do projeto (`/impressoes`), reaproveitando os componentes genéricos (`FormField`, tipos `relation-select`/`usage-list`) da Fase 2 e adicionando um tipo de campo novo (`ams-slot-list`).

**Tech Stack:** Express + Mongoose + Zod (api, padrão já existente) + `mqtt`, `adm-zip`, `multer` (novas deps do api); React + TanStack Query + FormField genérico (web, padrão já existente).

**Spec:** `docs/superpowers/specs/2026-11-23-fase3-parser-mqtt-design.md`

## Global Constraints

- Rotas REST seguem o padrão kebab-case já estabelecido no projeto (`/api/print-jobs/...`, `/api/printer/status`).
- `PrinterAsset.accessCode` é armazenado em texto puro — sistema local sem login, mesmo princípio das Fases 1/2.
- Conexão MQTT: `mqtts://<ipAddress>:8883`, usuário `bblp`, senha = `accessCode`, `rejectUnauthorized: false`.
- Backoff de reconexão MQTT: 1s → 2s → 4s... teto de 60s.
- `amsTraySlots`: exatamente 4 posições fixas, `slotIndex` de 0 a 3.
- Upload de arquivo: limite de 50MB, `multer.memoryStorage()` (nunca grava em disco), `fileFilter` por extensão `.3mf`/`.gcode`.
- `.3mf` (via `Metadata/slice_info.config`) é a fonte de parsing primária; `.gcode` (cabeçalho de comentários) é o fallback best-effort.
- Nenhuma collection nova — só extensão de `PrinterAsset` e `printJobs` já existentes.
- Nenhuma mudança em `docker-compose.yml` (sem serviço novo, sem volume novo).
- Dependências novas em `apps/api`: `mqtt`, `adm-zip`, `multer`, `@types/multer`.
- Qualquer erro de MQTT/upload nunca derruba a API nem vira 500 silencioso — ver spec §6.

---

### Task 1: `PrinterAsset` — campos de conectividade MQTT e slots do AMS

**Files:**
- Modify: `apps/api/src/models/PrinterAsset.ts`
- Modify: `apps/api/src/routes/printerAssets.ts`
- Test: `apps/api/tests/printerAssets.test.ts`

**Interfaces:**
- Produces: `PrinterAssetModel` com campos `ipAddress?: string`, `accessCode?: string`, `serialNumber?: string`, `mqttEnabled: boolean` (default `false`), `amsTraySlots: { slotIndex: number; filamentTypeId: ObjectId | null }[]` (default 4 posições com `filamentTypeId: null`). Consumido pelas Tasks 7 e 8.

- [ ] **Step 1: Escrever o teste que falha**

Adicione ao final de `apps/api/tests/printerAssets.test.ts` (dentro do `describe('PrinterAsset CRUD', ...)`):

```ts
  it('aceita e persiste os campos de conectividade MQTT e amsTraySlots', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/printer-assets').send({
      name: 'Bambu Lab A1 + AMS Lite',
      purchasePriceBRL: 4000,
      lifespanHours: 4000,
      ipAddress: '192.168.0.50',
      accessCode: '12345678',
      serialNumber: 'AC12345',
      mqttEnabled: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.ipAddress).toBe('192.168.0.50');
    expect(res.body.mqttEnabled).toBe(true);
    expect(res.body.amsTraySlots).toEqual([
      { slotIndex: 0, filamentTypeId: null },
      { slotIndex: 1, filamentTypeId: null },
      { slotIndex: 2, filamentTypeId: null },
      { slotIndex: 3, filamentTypeId: null },
    ]);
  });

  it('atualiza amsTraySlots mapeando um FilamentType a um slot', async () => {
    const app = getTestApp();
    const createRes = await request(app)
      .post('/api/printer-assets')
      .send({ name: 'A1', purchasePriceBRL: 4000, lifespanHours: 4000 });
    const id = createRes.body._id;
    const filamentTypeId = new mongoose.Types.ObjectId().toString();

    const patchRes = await request(app)
      .patch(`/api/printer-assets/${id}`)
      .send({
        amsTraySlots: [
          { slotIndex: 0, filamentTypeId },
          { slotIndex: 1, filamentTypeId: null },
          { slotIndex: 2, filamentTypeId: null },
          { slotIndex: 3, filamentTypeId: null },
        ],
      });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.amsTraySlots[0].filamentTypeId).toBe(filamentTypeId);
  });
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- printerAssets`
Expected: FAIL — `res.body.ipAddress` é `undefined`, `amsTraySlots` não existe no documento criado.

- [ ] **Step 3: Estender o model**

Substitua o conteúdo de `apps/api/src/models/PrinterAsset.ts` por:

```ts
import { Schema, model, Types } from 'mongoose';

const amsTraySlotSchema = new Schema(
  {
    slotIndex: { type: Number, required: true, min: 0, max: 3 },
    filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType', default: null },
  },
  { _id: false }
);

function defaultAmsTraySlots() {
  return [0, 1, 2, 3].map((slotIndex) => ({ slotIndex, filamentTypeId: null }));
}

const printerAssetSchema = new Schema(
  {
    name: { type: String, required: true },
    purchasePriceBRL: { type: Number, required: true, min: 0 },
    lifespanHours: { type: Number, required: true, min: 1 },
    ipAddress: { type: String },
    accessCode: { type: String },
    serialNumber: { type: String },
    mqttEnabled: { type: Boolean, default: false },
    amsTraySlots: { type: [amsTraySlotSchema], default: defaultAmsTraySlots },
  },
  { timestamps: true }
);

export const PrinterAssetModel = model('PrinterAsset', printerAssetSchema, 'printerAssets');
```

- [ ] **Step 4: Estender a rota**

Substitua o conteúdo de `apps/api/src/routes/printerAssets.ts` por:

```ts
import { Router } from 'express';
import { z } from 'zod';
import { PrinterAssetModel } from '../models/PrinterAsset';
import { AppError } from '../errors/AppError';

const amsTraySlotInput = z.object({
  slotIndex: z.number().int().min(0).max(3),
  filamentTypeId: z.string().nullable(),
});

const printerAssetInput = z.object({
  name: z.string().min(1),
  purchasePriceBRL: z.number().nonnegative(),
  lifespanHours: z.number().positive(),
  ipAddress: z.string().optional(),
  accessCode: z.string().optional(),
  serialNumber: z.string().optional(),
  mqttEnabled: z.boolean().optional(),
  amsTraySlots: z.array(amsTraySlotInput).length(4).optional(),
});

export const printerAssetsRouter = Router();

printerAssetsRouter.get('/', async (_req, res) => {
  const items = await PrinterAssetModel.find().sort({ name: 1 });
  res.json(items);
});

printerAssetsRouter.post('/', async (req, res) => {
  const data = printerAssetInput.parse(req.body);
  const created = await PrinterAssetModel.create(data);
  res.status(201).json(created);
});

printerAssetsRouter.patch('/:id', async (req, res) => {
  const data = printerAssetInput.partial().parse(req.body);
  const updated = await PrinterAssetModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'PrinterAsset não encontrado');
  res.json(updated);
});

printerAssetsRouter.delete('/:id', async (req, res) => {
  const deleted = await PrinterAssetModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'PrinterAsset não encontrado');
  res.status(204).send();
});
```

- [ ] **Step 5: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- printerAssets`
Expected: PASS (todos os testes do arquivo, incluindo os dois novos e os pré-existentes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/models/PrinterAsset.ts apps/api/src/routes/printerAssets.ts apps/api/tests/printerAssets.test.ts
git commit -m "feat(api): add MQTT connectivity fields and amsTraySlots to PrinterAsset"
```

---

### Task 2: `printJobs` — status de revisão, confirmação e descarte

**Files:**
- Modify: `apps/api/src/models/PrintJob.ts`
- Modify: `apps/api/src/routes/printJobs.ts`
- Test: `apps/api/tests/printJobs.test.ts`

**Interfaces:**
- Consumes: nada de tasks anteriores.
- Produces: `PrintJobModel` com `modelId` agora opcional, `status: 'pending_review' | 'confirmed'` (default `'confirmed'`), `inferredFilamentUsages: { filamentTypeId: ObjectId | null; grams: number; materialGuess?: string; colorGuess?: string }[]`, `inferenceUncertain: boolean`, `sourceFileName?: string`. Rotas novas: `GET /api/print-jobs?status=...`, `PATCH /api/print-jobs/:id/confirm`, `DELETE /api/print-jobs/:id`. Consumido pelas Tasks 4, 6, 7, 9, 10.

- [ ] **Step 1: Escrever os testes que falham**

Adicione ao final de `apps/api/tests/printJobs.test.ts` (fora do `describe('getFailureRatePercent', ...)`, como novos blocos `describe` no mesmo arquivo):

```ts
describe('fila de confirmação (status pending_review)', () => {
  it('cria jobs pendentes diretamente no model e filtra por status na listagem', async () => {
    const app = getTestApp();
    await PrintJobModel.create({
      source: 'upload',
      status: 'pending_review',
      actualPrintTimeMinutes: 90,
      success: true,
      sourceFileName: 'peca.3mf',
    });
    await request(app).post('/api/print-jobs').send({
      modelId: new mongoose.Types.ObjectId().toString(),
      actualPrintTimeMinutes: 100,
      success: true,
    });

    const pendingRes = await request(app).get('/api/print-jobs?status=pending_review');
    expect(pendingRes.status).toBe(200);
    expect(pendingRes.body).toHaveLength(1);
    expect(pendingRes.body[0].sourceFileName).toBe('peca.3mf');

    const confirmedRes = await request(app).get('/api/print-jobs?status=confirmed');
    expect(confirmedRes.body).toHaveLength(1);
  });

  it('confirma um job pendente associando um modelId e ajustando os valores', async () => {
    const app = getTestApp();
    const job = await PrintJobModel.create({
      source: 'mqtt',
      status: 'pending_review',
      actualPrintTimeMinutes: 90,
      success: true,
      inferredFilamentUsages: [{ grams: 12.5 }],
    });
    const modelId = new mongoose.Types.ObjectId().toString();
    const filamentTypeId = new mongoose.Types.ObjectId().toString();

    const res = await request(app)
      .patch(`/api/print-jobs/${job._id}/confirm`)
      .send({
        modelId,
        actualFilamentUsages: [{ filamentTypeId, grams: 13 }],
        actualPrintTimeMinutes: 95,
      });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('confirmed');
    expect(res.body.modelId).toBe(modelId);
    expect(res.body.actualFilamentUsages).toEqual([{ filamentTypeId, grams: 13 }]);
    expect(res.body.actualPrintTimeMinutes).toBe(95);
  });

  it('permite corrigir success/failureReason ao confirmar', async () => {
    const app = getTestApp();
    const job = await PrintJobModel.create({
      source: 'mqtt',
      status: 'pending_review',
      actualPrintTimeMinutes: 90,
      success: true,
    });
    const res = await request(app)
      .patch(`/api/print-jobs/${job._id}/confirm`)
      .send({ modelId: new mongoose.Types.ObjectId().toString(), success: false, failureReason: 'spaghetti' });
    expect(res.body.success).toBe(false);
    expect(res.body.failureReason).toBe('spaghetti');
  });

  it('retorna 404 ao confirmar um id inexistente', async () => {
    const app = getTestApp();
    const res = await request(app)
      .patch(`/api/print-jobs/${new mongoose.Types.ObjectId()}/confirm`)
      .send({ modelId: new mongoose.Types.ObjectId().toString() });
    expect(res.status).toBe(404);
  });

  it('descarta um job pendente', async () => {
    const app = getTestApp();
    const job = await PrintJobModel.create({
      source: 'upload',
      status: 'pending_review',
      actualPrintTimeMinutes: 90,
      success: true,
    });
    const deleteRes = await request(app).delete(`/api/print-jobs/${job._id}`);
    expect(deleteRes.status).toBe(204);

    const listRes = await request(app).get('/api/print-jobs?status=pending_review');
    expect(listRes.body).toHaveLength(0);
  });

  it('getFailureRatePercent ignora jobs pending_review mesmo que tenham modelId preenchido', async () => {
    const modelId = new mongoose.Types.ObjectId();
    await PrintJobModel.create([
      { modelId, source: 'manual', status: 'confirmed', actualPrintTimeMinutes: 180, success: true, date: new Date() },
      { modelId, source: 'mqtt', status: 'pending_review', actualPrintTimeMinutes: 180, success: false, date: new Date() },
    ]);
    const rate = await getFailureRatePercent(modelId.toString());
    expect(rate).toBe(0);
  });
});
```

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- printJobs`
Expected: FAIL — `status` não existe no schema, `PATCH /:id/confirm` e o filtro `?status=` não existem (404/undefined).

- [ ] **Step 3: Estender o model**

Substitua o conteúdo de `apps/api/src/models/PrintJob.ts` por:

```ts
import { Schema, model, Types } from 'mongoose';

const filamentUsageSchema = new Schema(
  { filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType' }, grams: { type: Number, min: 0 } },
  { _id: false }
);

const inferredFilamentUsageSchema = new Schema(
  {
    filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType', default: null },
    grams: { type: Number, min: 0, required: true },
    materialGuess: { type: String },
    colorGuess: { type: String },
  },
  { _id: false }
);

const printJobSchema = new Schema({
  modelId: { type: Types.ObjectId, ref: 'PrintableModel' },
  source: { type: String, enum: ['manual', 'upload', 'mqtt'], default: 'manual' },
  status: { type: String, enum: ['pending_review', 'confirmed'], default: 'confirmed' },
  actualPrintTimeMinutes: { type: Number, required: true, min: 0 },
  actualFilamentUsages: { type: [filamentUsageSchema], default: [] },
  inferredFilamentUsages: { type: [inferredFilamentUsageSchema], default: [] },
  inferenceUncertain: { type: Boolean, default: false },
  sourceFileName: { type: String },
  success: { type: Boolean, required: true },
  failureReason: { type: String },
  date: { type: Date, default: Date.now },
});

export const PrintJobModel = model('PrintJob', printJobSchema, 'printJobs');
```

- [ ] **Step 4: Estender a rota**

Substitua o conteúdo de `apps/api/src/routes/printJobs.ts` por:

```ts
import { Router } from 'express';
import { z } from 'zod';
import { PrintJobModel } from '../models/PrintJob';
import { AppError } from '../errors/AppError';

const printJobInput = z.object({
  modelId: z.string(),
  source: z.enum(['manual', 'upload', 'mqtt']).optional(),
  actualPrintTimeMinutes: z.number().nonnegative(),
  actualFilamentUsages: z.array(z.object({ filamentTypeId: z.string(), grams: z.number().nonnegative() })).optional(),
  success: z.boolean(),
  failureReason: z.string().optional(),
  date: z.coerce.date().optional(),
});

const confirmInput = z.object({
  modelId: z.string(),
  actualFilamentUsages: z.array(z.object({ filamentTypeId: z.string(), grams: z.number().nonnegative() })).optional(),
  actualPrintTimeMinutes: z.number().nonnegative().optional(),
  success: z.boolean().optional(),
  failureReason: z.string().optional(),
});

export const printJobsRouter = Router();

printJobsRouter.get('/', async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.query.modelId) filter.modelId = req.query.modelId;
  if (req.query.status) filter.status = req.query.status;
  const items = await PrintJobModel.find(filter).sort({ date: -1 });
  res.json(items);
});

printJobsRouter.post('/', async (req, res) => {
  const data = printJobInput.parse(req.body);
  const created = await PrintJobModel.create({ ...data, source: data.source ?? 'manual', status: 'confirmed' });
  res.status(201).json(created);
});

printJobsRouter.patch('/:id/confirm', async (req, res) => {
  const data = confirmInput.parse(req.body);
  // Chaves ausentes (undefined) no objeto de update são descartadas pelo driver do
  // Mongo na serialização BSON — não sobrescrevem os valores já salvos no documento.
  const updated = await PrintJobModel.findByIdAndUpdate(req.params.id, { ...data, status: 'confirmed' }, { new: true });
  if (!updated) throw new AppError(404, 'PrintJob não encontrado');
  res.json(updated);
});

printJobsRouter.delete('/:id', async (req, res) => {
  const deleted = await PrintJobModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'PrintJob não encontrado');
  res.status(204).send();
});

export async function getFailureRatePercent(modelId: string): Promise<number> {
  const jobs = await PrintJobModel.find({ modelId, status: 'confirmed' });
  if (jobs.length === 0) return 0;
  const failures = jobs.filter((j) => !j.success).length;
  const rawRate = failures / jobs.length;
  // Nunca confiar em mais de 50% de taxa de falha vinda de uma amostra pequena
  // (ex.: 1 impressão registrada e ela falhou = 100%, o que faria o core rejeitar
  // a cotação permanentemente). Isto é um teto pragmático de segurança, não uma
  // afirmação estatística.
  return Math.min(rawRate, 0.5);
}
```

- [ ] **Step 5: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- printJobs`
Expected: PASS (todos os testes do arquivo, novos e pré-existentes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/models/PrintJob.ts apps/api/src/routes/printJobs.ts apps/api/tests/printJobs.test.ts
git commit -m "feat(api): add pending_review queue, confirm and discard endpoints to printJobs"
```

---

### Task 3: `sliceFileParser.ts` — parser puro de `.3mf`/`.gcode`

**Files:**
- Create: `apps/api/src/services/sliceFileParser.ts`
- Test: `apps/api/tests/sliceFileParser.test.ts`
- Modify: `apps/api/package.json` (dependência `adm-zip`)

**Interfaces:**
- Consumes: nada.
- Produces: `parseSliceFile(buffer: Buffer, filename: string): ParsedSliceFile` onde `ParsedSliceFile = { filamentUsages: { materialGuess?: string; colorGuess?: string; grams: number }[]; printTimeMinutes: number }`. Lança `Error` com mensagem legível em caso de falha. Consumido pela Task 4.

- [ ] **Step 1: Adicionar a dependência**

Em `apps/api/package.json`, adicione `"adm-zip": "^0.5.10"` ao objeto `dependencies` (ordem alfabética, ao lado de `cors`/`dotenv`) e `"@types/adm-zip": "^0.5.5"` a `devDependencies`. Rode:

```bash
pnpm install
```

Se o build do TypeScript reclamar que `@types/adm-zip` não existe mais ou está desatualizado para a versão instalada de `adm-zip`, verifique a versão compatível em npm e ajuste — o importante é que `tsc`/`ts-jest` consigam resolver os tipos do módulo sem erro.

- [ ] **Step 2: Escrever o teste que falha**

Crie `apps/api/tests/sliceFileParser.test.ts`:

```ts
import AdmZip from 'adm-zip';
import { parseSliceFile } from '../src/services/sliceFileParser';

const sampleSliceInfoXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="index" value="1"/>
    <metadata key="prediction" value="3045"/>
    <filament id="1" type="PLA" color="#FFFFFFFF" used_m="3.5" used_g="12.50"/>
    <filament id="2" type="PLA" color="#000000FF" used_m="1.2" used_g="4.30"/>
  </plate>
</config>`;

function build3mfBuffer(xml: string): Buffer {
  const zip = new AdmZip();
  zip.addFile('Metadata/slice_info.config', Buffer.from(xml, 'utf-8'));
  return zip.toBuffer();
}

describe('parseSliceFile - .3mf', () => {
  it('extrai gramas por cor e tempo estimado em minutos a partir de slice_info.config', () => {
    const buffer = build3mfBuffer(sampleSliceInfoXml);
    const result = parseSliceFile(buffer, 'peca.3mf');
    expect(result.printTimeMinutes).toBe(51);
    expect(result.filamentUsages).toEqual([
      { materialGuess: 'PLA', colorGuess: '#FFFFFFFF', grams: 12.5 },
      { materialGuess: 'PLA', colorGuess: '#000000FF', grams: 4.3 },
    ]);
  });

  it('lança erro quando o .3mf não tem Metadata/slice_info.config', () => {
    const zip = new AdmZip();
    zip.addFile('Metadata/outro.config', Buffer.from('x'));
    expect(() => parseSliceFile(zip.toBuffer(), 'peca.3mf')).toThrow('slice_info.config');
  });
});

const sampleGcodeHeader = `; HEADER_BLOCK_START
; BambuStudio 01.09.00.65
; model printing time: 1h 45m 23s
; filament used [g] : 12.50, 4.30
; filament_type = PLA;PLA
; filament_colour = #FFFFFFFF;#000000FF
; HEADER_BLOCK_END
`;

describe('parseSliceFile - .gcode (fallback)', () => {
  it('extrai gramas por cor e tempo estimado do cabeçalho de comentários', () => {
    const buffer = Buffer.from(sampleGcodeHeader, 'utf-8');
    const result = parseSliceFile(buffer, 'peca.gcode');
    expect(result.printTimeMinutes).toBe(105);
    expect(result.filamentUsages).toEqual([
      { materialGuess: 'PLA', colorGuess: '#FFFFFFFF', grams: 12.5 },
      { materialGuess: 'PLA', colorGuess: '#000000FF', grams: 4.3 },
    ]);
  });

  it('lança erro quando não encontra consumo de filamento no cabeçalho', () => {
    const buffer = Buffer.from('; sem dados relevantes\n', 'utf-8');
    expect(() => parseSliceFile(buffer, 'peca.gcode')).toThrow();
  });
});

describe('parseSliceFile - extensão não suportada', () => {
  it('lança erro para extensões desconhecidas', () => {
    expect(() => parseSliceFile(Buffer.from('x'), 'peca.stl')).toThrow('não suportado');
  });
});
```

- [ ] **Step 3: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- sliceFileParser`
Expected: FAIL com "Cannot find module '../src/services/sliceFileParser'".

- [ ] **Step 4: Implementar o parser**

Crie `apps/api/src/services/sliceFileParser.ts`:

```ts
import AdmZip from 'adm-zip';

export interface ParsedFilamentUsage {
  materialGuess?: string;
  colorGuess?: string;
  grams: number;
}

export interface ParsedSliceFile {
  filamentUsages: ParsedFilamentUsage[];
  printTimeMinutes: number;
}

export function parseSliceFile(buffer: Buffer, filename: string): ParsedSliceFile {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.3mf')) return parse3mf(buffer);
  if (lower.endsWith('.gcode')) return parseGcode(buffer);
  throw new Error('Formato de arquivo não suportado — use .3mf ou .gcode');
}

function parse3mf(buffer: Buffer): ParsedSliceFile {
  const zip = new AdmZip(buffer);
  const entry = zip.getEntry('Metadata/slice_info.config');
  if (!entry) throw new Error('Arquivo .3mf não contém Metadata/slice_info.config');
  const xml = entry.getData().toString('utf-8');

  const predictionMatch = xml.match(/<metadata\s+key="prediction"\s+value="(\d+(?:\.\d+)?)"/);
  const printTimeMinutes = predictionMatch ? Math.round(Number(predictionMatch[1]) / 60) : 0;

  const filamentUsages: ParsedFilamentUsage[] = [];
  const tags = xml.match(/<filament\b[^>]*\/>/g) ?? [];
  for (const tag of tags) {
    const typeMatch = tag.match(/\btype="([^"]*)"/);
    const colorMatch = tag.match(/\bcolor="([^"]*)"/);
    const usedGMatch = tag.match(/\bused_g="([^"]*)"/);
    if (!usedGMatch) continue;
    filamentUsages.push({
      materialGuess: typeMatch?.[1],
      colorGuess: colorMatch?.[1],
      grams: Number(usedGMatch[1]),
    });
  }

  if (filamentUsages.length === 0) throw new Error('Nenhum uso de filamento encontrado no .3mf');
  return { filamentUsages, printTimeMinutes };
}

function parseGcode(buffer: Buffer): ParsedSliceFile {
  const header = buffer.subarray(0, 2000).toString('utf-8');

  const timeMatch = header.match(/;\s*(?:model printing time|total estimated time)[^:]*:\s*([^\n;]+)/i);
  const printTimeMinutes = timeMatch ? parseDurationToMinutes(timeMatch[1]) : 0;

  const usedGMatch = header.match(/;\s*filament used \[g\]\s*:\s*([^\n]+)/i);
  const typesMatch = header.match(/;\s*filament_type\s*=\s*([^\n]+)/i);
  const colorsMatch = header.match(/;\s*filament_colour\s*=\s*([^\n]+)/i);

  if (!usedGMatch) {
    throw new Error('Não foi possível extrair consumo de filamento do cabeçalho do .gcode');
  }

  const grams = usedGMatch[1].split(',').map((v) => Number(v.trim()));
  const types = typesMatch ? typesMatch[1].split(';').map((v) => v.trim()) : [];
  const colors = colorsMatch ? colorsMatch[1].split(';').map((v) => v.trim()) : [];

  const filamentUsages: ParsedFilamentUsage[] = grams.map((g, i) => ({
    materialGuess: types[i],
    colorGuess: colors[i],
    grams: g,
  }));

  return { filamentUsages, printTimeMinutes };
}

function parseDurationToMinutes(text: string): number {
  const hoursMatch = text.match(/(\d+)h/);
  const minutesMatch = text.match(/(\d+)m/);
  const hours = hoursMatch ? Number(hoursMatch[1]) : 0;
  const minutes = minutesMatch ? Number(minutesMatch[1]) : 0;
  return hours * 60 + minutes;
}
```

**Nota para quem implementar:** os nomes de campo do cabeçalho `.gcode` (`parseGcode`) são uma reconstrução best-effort do formato documentado publicamente do Bambu Studio — não havia um arquivo real disponível para validar no momento desta spec. Se você tiver acesso a um `.gcode` real exportado do Bambu Studio, valide os regex contra ele e ajuste se os nomes de campo exatos diferirem; documente no commit quais campos foram confirmados. O `.3mf` é a fonte primária e confiável (formato de zip+XML bem estabelecido); o `.gcode` é o fallback.

- [ ] **Step 5: Rodar o teste para confirmar que passa**

Run: `pnpm --filter @fatia-certa/api test -- sliceFileParser`
Expected: PASS (6 testes).

- [ ] **Step 6: Commit**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/src/services/sliceFileParser.ts apps/api/tests/sliceFileParser.test.ts
git commit -m "feat(api): add pure .3mf/.gcode slice file parser"
```

---

### Task 4: `POST /api/print-jobs/import` — upload de arquivo

**Files:**
- Modify: `apps/api/src/routes/printJobs.ts`
- Modify: `apps/api/src/errors/errorHandler.ts`
- Modify: `apps/api/package.json` (dependências `multer`, `@types/multer`)
- Test: `apps/api/tests/printJobs.test.ts`

**Interfaces:**
- Consumes: `parseSliceFile` (Task 3), `PrintJobModel` com `status`/`inferredFilamentUsages`/`sourceFileName` (Task 2).
- Produces: rota `POST /api/print-jobs/import` (multipart, campo `file`), cria `PrintJob` com `status: 'pending_review'`, `source: 'upload'`. Consumido pela Task 9 (hook do frontend).

- [ ] **Step 1: Adicionar as dependências**

Em `apps/api/package.json`, adicione `"multer": "^1.4.5-lts.1"` em `dependencies` e `"@types/multer": "^1.4.11"` em `devDependencies`. Rode:

```bash
pnpm install
```

- [ ] **Step 2: Escrever os testes que falham**

Adicione ao topo de `apps/api/tests/printJobs.test.ts`, junto aos outros imports:

```ts
import AdmZip from 'adm-zip';
import { FilamentTypeModel } from '../src/models/FilamentType';
```

E adicione este novo bloco `describe` ao final do arquivo:

```ts
const sampleSliceInfoXml = `<?xml version="1.0" encoding="UTF-8"?>
<config>
  <plate>
    <metadata key="prediction" value="3045"/>
    <filament id="1" type="PLA" color="#FFFFFFFF" used_m="3.5" used_g="12.50"/>
    <filament id="2" type="PLA" color="#000000FF" used_m="1.2" used_g="4.30"/>
  </plate>
</config>`;

describe('POST /api/print-jobs/import', () => {
  it('importa um .3mf e cria um printJob pendente com os dados extraídos', async () => {
    const app = getTestApp();
    const zip = new AdmZip();
    zip.addFile('Metadata/slice_info.config', Buffer.from(sampleSliceInfoXml, 'utf-8'));

    const res = await request(app)
      .post('/api/print-jobs/import')
      .attach('file', zip.toBuffer(), 'peca.3mf');

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('pending_review');
    expect(res.body.source).toBe('upload');
    expect(res.body.sourceFileName).toBe('peca.3mf');
    expect(res.body.inferredFilamentUsages).toHaveLength(2);
    expect(res.body.inferredFilamentUsages[0].grams).toBe(12.5);
    expect(res.body.actualPrintTimeMinutes).toBe(51);
  });

  it('retorna 400 para um .3mf sem Metadata/slice_info.config', async () => {
    const app = getTestApp();
    const zip = new AdmZip();
    zip.addFile('Metadata/outro.config', Buffer.from('x'));
    const res = await request(app).post('/api/print-jobs/import').attach('file', zip.toBuffer(), 'peca.3mf');
    expect(res.status).toBe(400);
  });

  it('retorna 400 para uma extensão não suportada', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/print-jobs/import').attach('file', Buffer.from('x'), 'peca.stl');
    expect(res.status).toBe(400);
  });

  it('retorna 400 quando nenhum arquivo é enviado', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/print-jobs/import');
    expect(res.status).toBe(400);
  });

  it('sugere automaticamente um FilamentType quando material e cor batem exatamente com um cadastrado', async () => {
    const app = getTestApp();
    const filamentType = await FilamentTypeModel.create({
      name: 'PLA Branco Teste',
      material: 'PLA',
      brand: 'Bambu Lab',
      color: '#FFFFFFFF',
      replacementPricePerKg: 120,
    });
    const zip = new AdmZip();
    zip.addFile('Metadata/slice_info.config', Buffer.from(sampleSliceInfoXml, 'utf-8'));

    const res = await request(app).post('/api/print-jobs/import').attach('file', zip.toBuffer(), 'peca.3mf');
    expect(res.body.inferredFilamentUsages[0].filamentTypeId).toBe(filamentType._id.toString());
    expect(res.body.inferredFilamentUsages[1].filamentTypeId).toBeNull();
  });
});
```

- [ ] **Step 3: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/api test -- printJobs`
Expected: FAIL — rota `/import` não existe (404).

- [ ] **Step 4: Implementar a rota**

No topo de `apps/api/src/routes/printJobs.ts`, adicione os imports:

```ts
import multer from 'multer';
import { parseSliceFile } from '../services/sliceFileParser';
import { FilamentTypeModel } from '../models/FilamentType';
```

Depois da declaração de `export const printJobsRouter = Router();`, adicione:

```ts
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const lower = file.originalname.toLowerCase();
    if (lower.endsWith('.3mf') || lower.endsWith('.gcode')) {
      cb(null, true);
    } else {
      cb(new AppError(400, 'Formato de arquivo não suportado — use .3mf ou .gcode'));
    }
  },
});

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function guessFilamentTypeId(materialGuess?: string, colorGuess?: string) {
  if (!materialGuess || !colorGuess) return null;
  const match = await FilamentTypeModel.findOne({
    material: new RegExp(`^${escapeRegex(materialGuess)}$`, 'i'),
    color: new RegExp(`^${escapeRegex(colorGuess)}$`, 'i'),
  });
  return match ? match._id : null;
}
```

Adicione a rota (antes de `export async function getFailureRatePercent`):

```ts
printJobsRouter.post('/import', upload.single('file'), async (req, res) => {
  if (!req.file) throw new AppError(400, 'Nenhum arquivo enviado');

  let parsed;
  try {
    parsed = parseSliceFile(req.file.buffer, req.file.originalname);
  } catch (err) {
    throw new AppError(400, err instanceof Error ? err.message : 'Falha ao interpretar o arquivo');
  }

  const inferredFilamentUsages = await Promise.all(
    parsed.filamentUsages.map(async (usage) => ({
      filamentTypeId: await guessFilamentTypeId(usage.materialGuess, usage.colorGuess),
      grams: usage.grams,
      materialGuess: usage.materialGuess,
      colorGuess: usage.colorGuess,
    }))
  );

  const created = await PrintJobModel.create({
    source: 'upload',
    status: 'pending_review',
    actualPrintTimeMinutes: parsed.printTimeMinutes,
    inferredFilamentUsages,
    sourceFileName: req.file.originalname,
    success: true,
  });
  res.status(201).json(created);
});
```

Em `apps/api/src/errors/errorHandler.ts`, adicione um branch para erros de tamanho/formato do `multer` (que chegam como `err.name === 'MulterError'`, distintos de `AppError`). Insira antes do branch genérico `console.error`:

```ts
  if (err && err.name === 'MulterError') {
    res.status(400).json({ error: 'ValidationError', message: err.message });
    return;
  }
```

- [ ] **Step 5: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test -- printJobs`
Expected: PASS (todos os testes do arquivo).

- [ ] **Step 6: Commit**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/src/routes/printJobs.ts apps/api/src/errors/errorHandler.ts apps/api/tests/printJobs.test.ts
git commit -m "feat(api): add POST /print-jobs/import endpoint for .3mf/.gcode upload"
```

---

### Task 5: `reportParser.ts` — interpretação pura do payload MQTT

**Files:**
- Create: `apps/api/src/integrations/bambuMqtt/reportParser.ts`
- Test: `apps/api/tests/bambuMqttReportParser.test.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `parseReport(raw: unknown): ParsedReport | null` onde `ParsedReport = { gcodeState: 'IDLE'|'RUNNING'|'PAUSE'|'FINISH'|'FAILED'; percent: number | null; remainingMinutes: number | null; fileName: string | null; trays: { slotIndex: number; remain: number }[] }`. Consumido pelas Tasks 6 e 7.

- [ ] **Step 1: Escrever o teste que falha**

Crie `apps/api/tests/bambuMqttReportParser.test.ts`:

```ts
import { parseReport } from '../src/integrations/bambuMqtt/reportParser';

describe('parseReport', () => {
  it('interpreta um report válido com estado RUNNING e trays do AMS', () => {
    const raw = {
      print: {
        gcode_state: 'RUNNING',
        mc_percent: 42,
        mc_remaining_time: 37,
        subtask_name: 'peca.gcode',
        ams: { ams: [{ tray: [{ remain: 80 }, { remain: 55 }] }] },
      },
    };
    const result = parseReport(raw);
    expect(result).toEqual({
      gcodeState: 'RUNNING',
      percent: 42,
      remainingMinutes: 37,
      fileName: 'peca.gcode',
      trays: [
        { slotIndex: 0, remain: 80 },
        { slotIndex: 1, remain: 55 },
      ],
    });
  });

  it('usa gcode_file quando subtask_name não está presente', () => {
    const result = parseReport({ print: { gcode_state: 'IDLE', gcode_file: 'outro.gcode' } });
    expect(result?.fileName).toBe('outro.gcode');
  });

  it('retorna null para payload sem print.gcode_state reconhecido', () => {
    expect(parseReport({ print: {} })).toBeNull();
    expect(parseReport({ print: { gcode_state: 'UNKNOWN_STATE' } })).toBeNull();
  });

  it('retorna null para payload que não é um objeto com print', () => {
    expect(parseReport('não é json')).toBeNull();
    expect(parseReport(null)).toBeNull();
    expect(parseReport({})).toBeNull();
  });

  it('trata remain ausente como -1 (desconhecido) e soma slots de múltiplas unidades de AMS', () => {
    const raw = {
      print: {
        gcode_state: 'FINISH',
        ams: { ams: [{ tray: [{}] }, { tray: [{ remain: 90 }] }] },
      },
    };
    const result = parseReport(raw);
    expect(result?.trays).toEqual([
      { slotIndex: 0, remain: -1 },
      { slotIndex: 1, remain: 90 },
    ]);
  });

  it('retorna percent/remainingMinutes/fileName como null quando ausentes', () => {
    const result = parseReport({ print: { gcode_state: 'PAUSE' } });
    expect(result).toEqual({ gcodeState: 'PAUSE', percent: null, remainingMinutes: null, fileName: null, trays: [] });
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- bambuMqttReportParser`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/api/src/integrations/bambuMqtt/reportParser.ts`:

```ts
export type GcodeState = 'IDLE' | 'RUNNING' | 'PAUSE' | 'FINISH' | 'FAILED';

export interface ParsedTray {
  slotIndex: number;
  remain: number;
}

export interface ParsedReport {
  gcodeState: GcodeState;
  percent: number | null;
  remainingMinutes: number | null;
  fileName: string | null;
  trays: ParsedTray[];
}

const VALID_STATES: GcodeState[] = ['IDLE', 'RUNNING', 'PAUSE', 'FINISH', 'FAILED'];

export function parseReport(raw: unknown): ParsedReport | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const print = (raw as Record<string, unknown>).print;
  if (typeof print !== 'object' || print === null) return null;
  const p = print as Record<string, unknown>;

  const gcodeState =
    typeof p.gcode_state === 'string' && VALID_STATES.includes(p.gcode_state as GcodeState)
      ? (p.gcode_state as GcodeState)
      : null;
  if (!gcodeState) return null;

  const percent = typeof p.mc_percent === 'number' ? p.mc_percent : null;
  const remainingMinutes = typeof p.mc_remaining_time === 'number' ? p.mc_remaining_time : null;
  const fileName =
    typeof p.subtask_name === 'string' ? p.subtask_name : typeof p.gcode_file === 'string' ? p.gcode_file : null;

  const trays: ParsedTray[] = [];
  const ams = p.ams as Record<string, unknown> | undefined;
  const amsUnits = Array.isArray(ams?.ams) ? (ams!.ams as Record<string, unknown>[]) : [];
  let slotIndex = 0;
  for (const unit of amsUnits) {
    const unitTrays = Array.isArray(unit.tray) ? (unit.tray as Record<string, unknown>[]) : [];
    for (const tray of unitTrays) {
      const remain = typeof tray.remain === 'number' ? tray.remain : -1;
      trays.push({ slotIndex, remain });
      slotIndex += 1;
    }
  }

  return { gcodeState, percent, remainingMinutes, fileName, trays };
}
```

- [ ] **Step 4: Rodar o teste para confirmar que passa**

Run: `pnpm --filter @fatia-certa/api test -- bambuMqttReportParser`
Expected: PASS (6 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/integrations/bambuMqtt/reportParser.ts apps/api/tests/bambuMqttReportParser.test.ts
git commit -m "feat(api): add pure parser for Bambu MQTT report payloads"
```

---

### Task 6: `jobTracker.ts` — máquina de estados e inferência de gramas

**Files:**
- Create: `apps/api/src/integrations/bambuMqtt/jobTracker.ts`
- Test: `apps/api/tests/bambuMqttJobTracker.test.ts`

**Interfaces:**
- Consumes: `ParsedReport` (Task 5).
- Produces: `createJobTracker(deps: JobTrackerDeps)` retornando `{ handleReport(report: ParsedReport, now?: Date): Promise<PrintJobDraft | null> }`, onde `PrintJobDraft = { actualPrintTimeMinutes: number; success: boolean; failureReason?: string; sourceFileName: string | null; inferredFilamentUsages: { filamentTypeId: string | null; grams: number }[]; inferenceUncertain: boolean }`. Consumido pela Task 7.

- [ ] **Step 1: Escrever o teste que falha**

Crie `apps/api/tests/bambuMqttJobTracker.test.ts`:

```ts
import { createJobTracker } from '../src/integrations/bambuMqtt/jobTracker';
import { ParsedReport } from '../src/integrations/bambuMqtt/reportParser';

function report(partial: Partial<ParsedReport>): ParsedReport {
  return { gcodeState: 'IDLE', percent: null, remainingMinutes: null, fileName: null, trays: [], ...partial };
}

describe('jobTracker', () => {
  it('não cria job ao receber apenas RUNNING, sem transição de volta para FINISH/FAILED', async () => {
    const tracker = createJobTracker({ getAmsTraySlots: async () => [], getReferenceSpool: async () => null });
    const result = await tracker.handleReport(
      report({ gcodeState: 'RUNNING', fileName: 'peca.gcode', trays: [{ slotIndex: 0, remain: 80 }] })
    );
    expect(result).toBeNull();
  });

  it('cria um draft com gramas inferidas ao transitar RUNNING -> FINISH', async () => {
    const tracker = createJobTracker({
      getAmsTraySlots: async () => [{ slotIndex: 0, filamentTypeId: 'tipo-1' }],
      getReferenceSpool: async () => ({ weightBoughtG: 1000 }),
    });

    await tracker.handleReport(
      report({ gcodeState: 'RUNNING', fileName: 'peca.gcode', trays: [{ slotIndex: 0, remain: 80 }] }),
      new Date('2026-11-23T10:00:00Z')
    );
    const draft = await tracker.handleReport(
      report({ gcodeState: 'FINISH', trays: [{ slotIndex: 0, remain: 65 }] }),
      new Date('2026-11-23T11:30:00Z')
    );

    expect(draft).toEqual({
      actualPrintTimeMinutes: 90,
      success: true,
      failureReason: undefined,
      sourceFileName: 'peca.gcode',
      inferredFilamentUsages: [{ filamentTypeId: 'tipo-1', grams: 150 }],
      inferenceUncertain: false,
    });
  });

  it('marca inferenceUncertain e omite o slot quando ele não tem filamento mapeado', async () => {
    const tracker = createJobTracker({
      getAmsTraySlots: async () => [{ slotIndex: 0, filamentTypeId: null }],
      getReferenceSpool: async () => null,
    });

    await tracker.handleReport(report({ gcodeState: 'RUNNING', trays: [{ slotIndex: 0, remain: 80 }] }), new Date('2026-11-23T10:00:00Z'));
    const draft = await tracker.handleReport(
      report({ gcodeState: 'FINISH', trays: [{ slotIndex: 0, remain: 65 }] }),
      new Date('2026-11-23T10:30:00Z')
    );

    expect(draft?.inferenceUncertain).toBe(true);
    expect(draft?.inferredFilamentUsages).toEqual([]);
  });

  it('marca inferenceUncertain quando não há FilamentSpool de referência com estoque', async () => {
    const tracker = createJobTracker({
      getAmsTraySlots: async () => [{ slotIndex: 0, filamentTypeId: 'tipo-1' }],
      getReferenceSpool: async () => null,
    });

    await tracker.handleReport(report({ gcodeState: 'RUNNING', trays: [{ slotIndex: 0, remain: 80 }] }), new Date('2026-11-23T10:00:00Z'));
    const draft = await tracker.handleReport(
      report({ gcodeState: 'FINISH', trays: [{ slotIndex: 0, remain: 65 }] }),
      new Date('2026-11-23T10:30:00Z')
    );

    expect(draft?.inferenceUncertain).toBe(true);
    expect(draft?.inferredFilamentUsages).toEqual([]);
  });

  it('marca success:false e failureReason "mqtt" ao transitar RUNNING -> FAILED', async () => {
    const tracker = createJobTracker({ getAmsTraySlots: async () => [], getReferenceSpool: async () => null });
    await tracker.handleReport(report({ gcodeState: 'RUNNING' }), new Date('2026-11-23T10:00:00Z'));
    const draft = await tracker.handleReport(report({ gcodeState: 'FAILED' }), new Date('2026-11-23T10:05:00Z'));
    expect(draft?.success).toBe(false);
    expect(draft?.failureReason).toBe('mqtt');
  });

  it('ignora FINISH/FAILED sem um job aberto correspondente (ex.: reinício no meio da impressão)', async () => {
    const tracker = createJobTracker({ getAmsTraySlots: async () => [], getReferenceSpool: async () => null });
    const draft = await tracker.handleReport(report({ gcodeState: 'FINISH' }));
    expect(draft).toBeNull();
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- bambuMqttJobTracker`
Expected: FAIL com "Cannot find module".

- [ ] **Step 3: Implementar**

Crie `apps/api/src/integrations/bambuMqtt/jobTracker.ts`:

```ts
import { ParsedReport } from './reportParser';

export interface AmsTraySlotMapping {
  slotIndex: number;
  filamentTypeId: string | null;
}

export interface ReferenceSpool {
  weightBoughtG: number;
}

export interface JobTrackerDeps {
  getAmsTraySlots: () => Promise<AmsTraySlotMapping[]>;
  getReferenceSpool: (filamentTypeId: string) => Promise<ReferenceSpool | null>;
}

export interface InferredUsage {
  filamentTypeId: string | null;
  grams: number;
}

export interface PrintJobDraft {
  actualPrintTimeMinutes: number;
  success: boolean;
  failureReason?: string;
  sourceFileName: string | null;
  inferredFilamentUsages: InferredUsage[];
  inferenceUncertain: boolean;
}

interface OpenJob {
  startedAt: number;
  fileName: string | null;
  trayRemainStart: Record<number, number>;
}

export function createJobTracker(deps: JobTrackerDeps) {
  let openJob: OpenJob | null = null;
  let lastState: string | null = null;

  return {
    async handleReport(report: ParsedReport, now: Date = new Date()): Promise<PrintJobDraft | null> {
      const previousState = lastState;
      lastState = report.gcodeState;

      if (report.gcodeState === 'RUNNING' && previousState !== 'RUNNING') {
        const trayRemainStart: Record<number, number> = {};
        for (const tray of report.trays) trayRemainStart[tray.slotIndex] = tray.remain;
        openJob = { startedAt: now.getTime(), fileName: report.fileName, trayRemainStart };
        return null;
      }

      if ((report.gcodeState === 'FINISH' || report.gcodeState === 'FAILED') && openJob) {
        const job = openJob;
        openJob = null;

        const actualPrintTimeMinutes = Math.max(0, Math.round((now.getTime() - job.startedAt) / 60000));
        const amsTraySlots = await deps.getAmsTraySlots();
        const mappingBySlot = new Map(amsTraySlots.map((s) => [s.slotIndex, s.filamentTypeId]));

        const inferredFilamentUsages: InferredUsage[] = [];
        let inferenceUncertain = false;

        for (const tray of report.trays) {
          const remainStart = job.trayRemainStart[tray.slotIndex];
          const filamentTypeId = mappingBySlot.get(tray.slotIndex) ?? null;

          if (remainStart === undefined || remainStart < 0 || tray.remain < 0 || !filamentTypeId) {
            inferenceUncertain = true;
            continue;
          }

          const referenceSpool = await deps.getReferenceSpool(filamentTypeId);
          if (!referenceSpool) {
            inferenceUncertain = true;
            continue;
          }

          const deltaPercent = remainStart - tray.remain;
          if (deltaPercent <= 0) {
            inferenceUncertain = true;
            continue;
          }

          inferredFilamentUsages.push({ filamentTypeId, grams: (deltaPercent / 100) * referenceSpool.weightBoughtG });
        }

        return {
          actualPrintTimeMinutes,
          success: report.gcodeState === 'FINISH',
          failureReason: report.gcodeState === 'FAILED' ? 'mqtt' : undefined,
          sourceFileName: job.fileName,
          inferredFilamentUsages,
          inferenceUncertain,
        };
      }

      return null;
    },
  };
}
```

- [ ] **Step 4: Rodar o teste para confirmar que passa**

Run: `pnpm --filter @fatia-certa/api test -- bambuMqttJobTracker`
Expected: PASS (6 testes).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/integrations/bambuMqtt/jobTracker.ts apps/api/tests/bambuMqttJobTracker.test.ts
git commit -m "feat(api): add Bambu MQTT job state machine with gram inference"
```

---

### Task 7: Cliente MQTT, status store, endpoint de status e wiring

**Files:**
- Create: `apps/api/src/integrations/bambuMqtt/statusStore.ts`
- Create: `apps/api/src/integrations/bambuMqtt/client.ts`
- Create: `apps/api/src/routes/printerStatus.ts`
- Modify: `apps/api/src/app.ts`
- Modify: `apps/api/src/server.ts`
- Modify: `apps/api/package.json` (dependência `mqtt`)
- Test: `apps/api/tests/printerStatus.test.ts`, `apps/api/tests/bambuMqttClient.test.ts`

**Interfaces:**
- Consumes: `parseReport` (Task 5), `createJobTracker`/`JobTrackerDeps` (Task 6), `PrinterAssetModel.amsTraySlots`/`ipAddress`/`accessCode`/`serialNumber`/`mqttEnabled` (Task 1), `PrintJobModel` com `status`/`inferredFilamentUsages` (Task 2), `FilamentSpoolModel` (já existente, campo `weightBoughtG`/`remainingG`/`purchaseDate`).
- Produces: `startBambuMqttIfConfigured(): Promise<MqttClient | null>`, `getStatus()/setStatus()`, rota `GET /api/printer/status`. Consumido pela Task 9 (hook `usePrinterStatus`).

- [ ] **Step 1: Adicionar a dependência**

Em `apps/api/package.json`, adicione `"mqtt": "^5.10.1"` a `dependencies`. Rode:

```bash
pnpm install
```

- [ ] **Step 2: Escrever o teste do status store/rota que falha**

Crie `apps/api/tests/printerStatus.test.ts`:

```ts
import request from 'supertest';
import { getTestApp } from './helpers/testApp';
import { setStatus } from '../src/integrations/bambuMqtt/statusStore';

describe('GET /api/printer/status', () => {
  it('retorna connected:false quando nunca conectou', async () => {
    setStatus({ connected: false });
    const app = getTestApp();
    const res = await request(app).get('/api/printer/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ connected: false });
  });

  it('retorna o último status conhecido', async () => {
    setStatus({ connected: true, gcodeState: 'RUNNING', percent: 50, remainingMinutes: 12, currentFileName: 'peca.gcode' });
    const app = getTestApp();
    const res = await request(app).get('/api/printer/status');
    expect(res.body).toEqual({
      connected: true,
      gcodeState: 'RUNNING',
      percent: 50,
      remainingMinutes: 12,
      currentFileName: 'peca.gcode',
    });
  });
});
```

- [ ] **Step 3: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- printerStatus`
Expected: FAIL com "Cannot find module".

- [ ] **Step 4: Implementar o status store e a rota**

Crie `apps/api/src/integrations/bambuMqtt/statusStore.ts`:

```ts
export interface PrinterStatus {
  connected: boolean;
  gcodeState?: string;
  percent?: number;
  remainingMinutes?: number;
  currentFileName?: string;
}

let current: PrinterStatus = { connected: false };

export function getStatus(): PrinterStatus {
  return current;
}

export function setStatus(status: PrinterStatus): void {
  current = status;
}
```

Crie `apps/api/src/routes/printerStatus.ts`:

```ts
import { Router } from 'express';
import { getStatus } from '../integrations/bambuMqtt/statusStore';

export const printerStatusRouter = Router();

printerStatusRouter.get('/', (_req, res) => {
  res.json(getStatus());
});
```

Em `apps/api/src/app.ts`, adicione o import `import { printerStatusRouter } from './routes/printerStatus';` junto aos demais, e a linha `app.use('/api/printer/status', printerStatusRouter);` junto às demais rotas de domínio (antes de `app.use(errorHandler)`).

- [ ] **Step 5: Rodar o teste da rota para confirmar que passa**

Run: `pnpm --filter @fatia-certa/api test -- printerStatus`
Expected: PASS (2 testes).

- [ ] **Step 6: Escrever o teste do cliente MQTT que falha**

Crie `apps/api/tests/bambuMqttClient.test.ts`:

```ts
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
```

- [ ] **Step 7: Rodar o teste do cliente para confirmar que falha**

Run: `pnpm --filter @fatia-certa/api test -- bambuMqttClient`
Expected: FAIL com "Cannot find module '../src/integrations/bambuMqtt/client'".

- [ ] **Step 8: Implementar o cliente**

Crie `apps/api/src/integrations/bambuMqtt/client.ts`:

```ts
import mqtt, { MqttClient } from 'mqtt';
import { PrinterAssetModel } from '../../models/PrinterAsset';
import { FilamentSpoolModel } from '../../models/FilamentSpool';
import { PrintJobModel } from '../../models/PrintJob';
import { parseReport } from './reportParser';
import { createJobTracker, JobTrackerDeps } from './jobTracker';
import { setStatus } from './statusStore';

const MAX_BACKOFF_MS = 60000;

export async function startBambuMqttIfConfigured(): Promise<MqttClient | null> {
  const printerAsset = await PrinterAssetModel.findOne();
  if (!printerAsset?.mqttEnabled || !printerAsset.ipAddress || !printerAsset.accessCode || !printerAsset.serialNumber) {
    return null;
  }

  const { ipAddress, accessCode, serialNumber } = printerAsset;
  let backoffMs = 1000;

  const deps: JobTrackerDeps = {
    getAmsTraySlots: async () => {
      const asset = await PrinterAssetModel.findOne();
      return (asset?.amsTraySlots ?? []).map((s) => ({
        slotIndex: s.slotIndex,
        filamentTypeId: s.filamentTypeId ? s.filamentTypeId.toString() : null,
      }));
    },
    getReferenceSpool: async (filamentTypeId: string) => {
      const spool = await FilamentSpoolModel.findOne({ filamentTypeId, remainingG: { $gt: 0 } }).sort({ purchaseDate: -1 });
      return spool ? { weightBoughtG: spool.weightBoughtG } : null;
    },
  };
  const tracker = createJobTracker(deps);

  function connect(): MqttClient {
    const client = mqtt.connect(`mqtts://${ipAddress}:8883`, {
      username: 'bblp',
      password: accessCode,
      rejectUnauthorized: false,
      reconnectPeriod: 0,
    });

    client.on('connect', () => {
      backoffMs = 1000;
      client.subscribe(`device/${serialNumber}/report`);
      client.publish(`device/${serialNumber}/request`, JSON.stringify({ pushing: { sequence_id: '0', command: 'pushall' } }));
    });

    client.on('message', async (_topic, payload) => {
      try {
        const raw = JSON.parse(payload.toString('utf-8'));
        const report = parseReport(raw);
        if (!report) return;

        setStatus({
          connected: true,
          gcodeState: report.gcodeState,
          percent: report.percent ?? undefined,
          remainingMinutes: report.remainingMinutes ?? undefined,
          currentFileName: report.fileName ?? undefined,
        });

        const draft = await tracker.handleReport(report);
        if (draft) {
          await PrintJobModel.create({
            source: 'mqtt',
            status: 'pending_review',
            actualPrintTimeMinutes: draft.actualPrintTimeMinutes,
            success: draft.success,
            failureReason: draft.failureReason,
            sourceFileName: draft.sourceFileName ?? undefined,
            inferredFilamentUsages: draft.inferredFilamentUsages,
            inferenceUncertain: draft.inferenceUncertain,
          });
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error('Falha ao processar mensagem MQTT da impressora:', err);
      }
    });

    client.on('error', (err) => {
      // eslint-disable-next-line no-console
      console.error('Erro de conexão MQTT com a impressora:', err);
    });

    client.on('close', () => {
      setStatus({ connected: false });
      setTimeout(() => {
        backoffMs = Math.min(backoffMs * 2, MAX_BACKOFF_MS);
        connect();
      }, backoffMs);
    });

    return client;
  }

  return connect();
}
```

Em `apps/api/src/server.ts`, importe e chame a função após conectar ao banco e antes de `app.listen`:

```ts
import 'dotenv/config';
import { createApp } from './app';
import { connectDb } from './db';
import { startBambuMqttIfConfigured } from './integrations/bambuMqtt/client';

const PORT = Number(process.env.PORT ?? 4000);
const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/fatia-certa';

async function main() {
  await connectDb(MONGO_URI);
  await startBambuMqttIfConfigured();
  const app = createApp();
  app.listen(PORT, '0.0.0.0', () => {
    // eslint-disable-next-line no-console
    console.log(`Fatia Certa API ouvindo na porta ${PORT}`);
  });
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Falha ao iniciar a API:', err);
  process.exit(1);
});
```

(`server.ts` só roda via `pnpm start`/`pnpm dev` — os testes chamam `createApp()` diretamente através de `tests/helpers/testApp.ts` e nunca importam `server.ts`, então nenhum teste tenta abrir uma conexão MQTT real.)

- [ ] **Step 9: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/api test`
Expected: PASS — toda a suíte do `apps/api` (incluindo os arquivos das Tasks 1-7).

- [ ] **Step 10: Commit**

```bash
git add apps/api/package.json pnpm-lock.yaml apps/api/src/integrations/bambuMqtt/statusStore.ts apps/api/src/integrations/bambuMqtt/client.ts apps/api/src/routes/printerStatus.ts apps/api/src/app.ts apps/api/src/server.ts apps/api/tests/printerStatus.test.ts apps/api/tests/bambuMqttClient.test.ts
git commit -m "feat(api): add Bambu MQTT client, status endpoint and startup wiring"
```

---

### Task 8: Frontend — campo `ams-slot-list` e `PrinterAssetsPage` atualizada

**Files:**
- Modify: `apps/web/src/components/ResourceCrudPage/types.ts`
- Modify: `apps/web/src/components/FormField.tsx`
- Modify: `apps/web/src/api/printerAssets.ts`
- Modify: `apps/web/src/pages/PrinterAssetsPage.tsx`
- Test: `apps/web/tests/FormField.test.tsx`, `apps/web/tests/PrinterAssetsPage.test.tsx`

**Interfaces:**
- Consumes: `useFilamentTypes` (já existente em `apps/web/src/api/filamentTypes.ts`).
- Produces: tipo `AmsSlotListFieldConfig<T>` em `FormFieldConfig<T>`; `RelationSelectField` agora recebe e aplica `id` (correção necessária para que `getByLabelText` funcione — usada pela Task 10). `PrinterAsset` com os campos novos. Consumido pela Task 10.

- [ ] **Step 1: Escrever os testes que falham**

Adicione ao final de `apps/web/tests/FormField.test.tsx`, dentro do `describe('FormField', ...)`:

```tsx
  it('associa o <select> de relation-select ao label (getByLabelText funciona)', () => {
    render(
      <FormField
        field={{
          key: 'filamentTypeId',
          label: 'Tipo de Filamento',
          type: 'relation-select',
          useOptions: () => ({ data: [{ _id: 't1', label: 'PLA Preto' }] }),
        }}
        value=""
        onChange={() => {}}
      />
    );
    expect(screen.getByLabelText('Tipo de Filamento')).toBeInTheDocument();
  });

  it('renderiza 4 selects fixos para o campo ams-slot-list', () => {
    render(
      <FormField
        field={{
          key: 'amsTraySlots',
          label: 'Filamento em cada slot do AMS',
          type: 'ams-slot-list',
          useFilamentTypeOptions: () => ({ data: [{ _id: 't1', label: 'PLA Preto' }] }),
        }}
        value={undefined}
        onChange={() => {}}
      />
    );
    expect(screen.getAllByRole('combobox')).toHaveLength(4);
    expect(screen.getByText('Slot 0')).toBeInTheDocument();
    expect(screen.getByText('Slot 3')).toBeInTheDocument();
  });
```

Adicione ao final de `apps/web/tests/PrinterAssetsPage.test.tsx`:

```tsx
  it('inclui os campos de conectividade MQTT e amsTraySlots no payload de criação', async () => {
    const postedBody = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/filament-types')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        }
        if (init?.method === 'POST') {
          postedBody(JSON.parse(String(init.body)));
          return Promise.resolve({ ok: true, status: 201, json: async () => ({ _id: '1' }) });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      })
    );
    renderWithClient(<PrinterAssetsPage />);
    await waitFor(() => expect(screen.getByText('Novo')).toBeInTheDocument());

    fireEvent.click(screen.getByText('Novo'));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Bambu Lab A1' } });
    fireEvent.change(screen.getByLabelText('IP da impressora'), { target: { value: '192.168.0.50' } });
    fireEvent.change(screen.getByLabelText('Código de acesso (LAN)'), { target: { value: '12345678' } });
    fireEvent.change(screen.getByLabelText('Número de série'), { target: { value: 'AC12345' } });
    fireEvent.click(screen.getByText('Salvar'));

    await waitFor(() =>
      expect(postedBody).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Bambu Lab A1',
          ipAddress: '192.168.0.50',
          accessCode: '12345678',
          serialNumber: 'AC12345',
        })
      )
    );
  });
```

No topo de `apps/web/tests/PrinterAssetsPage.test.tsx`, adicione `fireEvent` ao import existente de `@testing-library/react`.

- [ ] **Step 2: Rodar os testes para confirmar que falham**

Run: `pnpm --filter @fatia-certa/web test`
Expected: FAIL — tipo `'ams-slot-list'` não existe em `FormFieldConfig`, `getByLabelText('Tipo de Filamento')` não encontra o select (sem `id`), campos novos não existem em `PrinterAssetsPage`.

- [ ] **Step 3: Estender `types.ts`**

Em `apps/web/src/components/ResourceCrudPage/types.ts`, adicione (após `UsageListFieldConfig`):

```ts
export interface AmsTraySlotRow {
  slotIndex: number;
  filamentTypeId: string | null;
}

export type AmsSlotListFieldConfig<T> = {
  key: keyof T;
  label: string;
  type: 'ams-slot-list';
  useFilamentTypeOptions: () => { data: RelationOption[] | undefined };
};
```

E troque a união `FormFieldConfig<T>` para incluir o novo tipo:

```ts
export type FormFieldConfig<T> =
  | { key: keyof T; label: string; type: 'text' | 'number' | 'boolean' }
  | { key: keyof T; label: string; type: 'select'; options: SelectOption[] }
  | RelationSelectFieldConfig<T>
  | UsageListFieldConfig<T>
  | AmsSlotListFieldConfig<T>;
```

- [ ] **Step 4: Estender `FormField.tsx`**

Em `apps/web/src/components/FormField.tsx`, atualize o import do topo:

```tsx
import {
  FormFieldConfig,
  RelationSelectFieldConfig,
  UsageListFieldConfig,
  AmsSlotListFieldConfig,
  AmsTraySlotRow,
  FilamentUsageRow,
} from './ResourceCrudPage/types';
```

Atualize `RelationSelectField` para receber e aplicar `inputId`:

```tsx
function RelationSelectField<T>({
  field,
  value,
  onChange,
  inputId,
}: {
  field: RelationSelectFieldConfig<T>;
  value: unknown;
  onChange: (value: unknown) => void;
  inputId: string;
}) {
  const { data } = field.useOptions();
  return (
    <select
      id={inputId}
      value={String(value ?? '')}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded border border-gray-300 p-2"
    >
      <option value="">Selecione...</option>
      {(data ?? []).map((opt) => (
        <option key={opt._id} value={opt._id}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
```

Adicione, após `UsageListField`, o novo sub-componente:

```tsx
function AmsSlotListField<T>({
  field,
  value,
  onChange,
}: {
  field: AmsSlotListFieldConfig<T>;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const { data: options } = field.useFilamentTypeOptions();
  const slots = (value as AmsTraySlotRow[] | undefined) ?? [0, 1, 2, 3].map((slotIndex) => ({ slotIndex, filamentTypeId: null }));

  function updateSlot(slotIndex: number, filamentTypeId: string) {
    onChange(slots.map((s) => (s.slotIndex === slotIndex ? { ...s, filamentTypeId: filamentTypeId || null } : s)));
  }

  return (
    <div>
      {slots.map((slot) => (
        <div key={slot.slotIndex} className="flex items-center gap-2 mb-2">
          <span className="w-16 text-sm">Slot {slot.slotIndex}</span>
          <select
            value={slot.filamentTypeId ?? ''}
            onChange={(e) => updateSlot(slot.slotIndex, e.target.value)}
            className="flex-1 rounded border border-gray-300 p-2"
          >
            <option value="">Vazio</option>
            {(options ?? []).map((opt) => (
              <option key={opt._id} value={opt._id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}
```

No componente `FormField`, atualize a chamada de `RelationSelectField` para passar `inputId` e adicione o branch de `ams-slot-list` (antes do branch `usage-list` ou depois, tanto faz, mantendo a cadeia de `? :`):

```tsx
      ) : field.type === 'relation-select' ? (
        <RelationSelectField field={field} value={value} onChange={onChange} inputId={inputId} />
      ) : field.type === 'usage-list' ? (
        <UsageListField field={field} value={value} onChange={onChange} />
      ) : field.type === 'ams-slot-list' ? (
        <AmsSlotListField field={field} value={value} onChange={onChange} />
      ) : field.type === 'select' ? (
```

- [ ] **Step 5: Rodar o teste de `FormField` para confirmar que passa**

Run: `pnpm --filter @fatia-certa/web test -- FormField`
Expected: PASS (5 testes).

- [ ] **Step 6: Estender `api/printerAssets.ts`**

Em `apps/web/src/api/printerAssets.ts`, substitua a interface `PrinterAsset` por:

```ts
export interface AmsTraySlot {
  slotIndex: number;
  filamentTypeId: string | null;
}

export interface PrinterAsset {
  _id: string;
  name: string;
  purchasePriceBRL: number;
  lifespanHours: number;
  ipAddress?: string;
  accessCode?: string;
  serialNumber?: string;
  mqttEnabled?: boolean;
  amsTraySlots?: AmsTraySlot[];
}
```

(Os hooks `usePrinterAssets`/`useCreatePrinterAsset`/`useUpdatePrinterAsset`/`useDeletePrinterAsset` não mudam — já operam sobre `Partial<PrinterAsset>`.)

- [ ] **Step 7: Estender `PrinterAssetsPage.tsx`**

Substitua o conteúdo de `apps/web/src/pages/PrinterAssetsPage.tsx` por:

```tsx
import { ResourceCrudPage } from '../components/ResourceCrudPage/ResourceCrudPage';
import { useFilamentTypes } from '../api/filamentTypes';
import {
  PrinterAsset,
  usePrinterAssets,
  useCreatePrinterAsset,
  useUpdatePrinterAsset,
  useDeletePrinterAsset,
} from '../api/printerAssets';

export default function PrinterAssetsPage() {
  return (
    <ResourceCrudPage<PrinterAsset>
      resourceName="Ativo de Impressora"
      useList={usePrinterAssets}
      useCreate={useCreatePrinterAsset}
      useUpdate={useUpdatePrinterAsset}
      useDelete={useDeletePrinterAsset}
      columns={[
        { key: 'name', label: 'Nome' },
        { key: 'purchasePriceBRL', label: 'Preço de compra', format: (v) => `R$ ${Number(v).toFixed(2)}` },
        { key: 'lifespanHours', label: 'Vida útil (h)' },
        { key: 'mqttEnabled', label: 'MQTT', format: (v) => (v ? 'Ativado' : 'Desativado') },
      ]}
      formFields={[
        { key: 'name', label: 'Nome', type: 'text' },
        { key: 'purchasePriceBRL', label: 'Preço de compra (R$)', type: 'number' },
        { key: 'lifespanHours', label: 'Vida útil (horas)', type: 'number' },
        { key: 'ipAddress', label: 'IP da impressora', type: 'text' },
        { key: 'accessCode', label: 'Código de acesso (LAN)', type: 'text' },
        { key: 'serialNumber', label: 'Número de série', type: 'text' },
        { key: 'mqttEnabled', label: 'Ativar integração MQTT', type: 'boolean' },
        {
          key: 'amsTraySlots',
          label: 'Filamento em cada slot do AMS',
          type: 'ams-slot-list',
          useFilamentTypeOptions: () => {
            const { data } = useFilamentTypes();
            return { data: data?.map((t) => ({ _id: t._id, label: `${t.name} (${t.brand})` })) };
          },
        },
      ]}
    />
  );
}
```

- [ ] **Step 8: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/web test`
Expected: PASS — toda a suíte do `apps/web`.

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/components/ResourceCrudPage/types.ts apps/web/src/components/FormField.tsx apps/web/src/api/printerAssets.ts apps/web/src/pages/PrinterAssetsPage.tsx apps/web/tests/FormField.test.tsx apps/web/tests/PrinterAssetsPage.test.tsx
git commit -m "feat(web): add ams-slot-list field type and MQTT connectivity fields to PrinterAssetsPage"
```

---

### Task 9: Frontend — `apiFetch` com suporte a `FormData` e hooks de `printJobs`/status

**Files:**
- Modify: `apps/web/src/api/client.ts`
- Create: `apps/web/src/api/printJobs.ts`
- Create: `apps/web/src/api/printerStatus.ts`
- Test: `apps/web/tests/client.test.ts`

**Interfaces:**
- Consumes: nada de código novo (usa `FilamentUsageRow` já existente).
- Produces: `apiFetch` aceita `body: FormData` sem forçar `Content-Type: application/json`; `usePendingPrintJobs`, `useConfirmedPrintJobs`, `useImportPrintJob`, `useConfirmPrintJob`, `useDiscardPrintJob`, `useCreatePrintJob`, `usePrinterStatus`. Consumido pela Task 10.

- [ ] **Step 1: Escrever o teste que falha**

Adicione ao final de `apps/web/tests/client.test.ts`, dentro do `describe('apiFetch', ...)`:

```ts
  it('não força Content-Type application/json quando o body é FormData', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) });
    vi.stubGlobal('fetch', fetchMock);

    const formData = new FormData();
    formData.append('file', new Blob(['conteudo']), 'peca.3mf');
    await apiFetch('/print-jobs/import', { method: 'POST', body: formData });

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers).toBeUndefined();
    expect(init.body).toBe(formData);
  });
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/web test -- client`
Expected: FAIL — `init.headers` contém `{ 'Content-Type': 'application/json' }` mesmo com `FormData`.

- [ ] **Step 3: Ajustar `apiFetch`**

Em `apps/web/src/api/client.ts`, troque o corpo de `apiFetch` para:

```ts
export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = init?.body instanceof FormData;
  const res = await fetch(`${BASE_URL}${path}`, {
    ...init,
    headers: isFormData ? init?.headers : { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });

  if (!res.ok) {
```

(o restante da função não muda.)

- [ ] **Step 4: Rodar o teste para confirmar que passa**

Run: `pnpm --filter @fatia-certa/web test -- client`
Expected: PASS (5 testes).

- [ ] **Step 5: Criar `api/printerStatus.ts`**

```ts
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';

export interface PrinterStatus {
  connected: boolean;
  gcodeState?: string;
  percent?: number;
  remainingMinutes?: number;
  currentFileName?: string;
}

export function usePrinterStatus() {
  return useQuery({
    queryKey: ['printerStatus'],
    queryFn: () => apiFetch<PrinterStatus>('/printer/status'),
    refetchInterval: 5000,
  });
}
```

- [ ] **Step 6: Criar `api/printJobs.ts`**

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiFetch } from './client';
import { FilamentUsageRow } from '../components/ResourceCrudPage/types';

export interface InferredFilamentUsage {
  filamentTypeId: string | null;
  grams: number;
  materialGuess?: string;
  colorGuess?: string;
}

export interface PrintJob {
  _id: string;
  modelId?: string;
  source: 'manual' | 'upload' | 'mqtt';
  status: 'pending_review' | 'confirmed';
  actualPrintTimeMinutes: number;
  actualFilamentUsages: FilamentUsageRow[];
  inferredFilamentUsages: InferredFilamentUsage[];
  inferenceUncertain: boolean;
  sourceFileName?: string;
  success: boolean;
  failureReason?: string;
  date: string;
}

function invalidatePrintJobs(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ['printJobs'] });
}

export function usePendingPrintJobs() {
  return useQuery({
    queryKey: ['printJobs', 'pending_review'],
    queryFn: () => apiFetch<PrintJob[]>('/print-jobs?status=pending_review'),
  });
}

export function useConfirmedPrintJobs() {
  return useQuery({
    queryKey: ['printJobs', 'confirmed'],
    queryFn: () => apiFetch<PrintJob[]>('/print-jobs?status=confirmed'),
  });
}

export function useImportPrintJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => {
      const formData = new FormData();
      formData.append('file', file);
      return apiFetch<PrintJob>('/print-jobs/import', { method: 'POST', body: formData });
    },
    onSuccess: () => invalidatePrintJobs(queryClient),
  });
}

export interface ConfirmPrintJobInput {
  id: string;
  modelId: string;
  actualFilamentUsages?: FilamentUsageRow[];
  actualPrintTimeMinutes?: number;
  success?: boolean;
  failureReason?: string;
}

export function useConfirmPrintJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...data }: ConfirmPrintJobInput) =>
      apiFetch<PrintJob>(`/print-jobs/${id}/confirm`, { method: 'PATCH', body: JSON.stringify(data) }),
    onSuccess: () => invalidatePrintJobs(queryClient),
  });
}

export function useDiscardPrintJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/print-jobs/${id}`, { method: 'DELETE' }),
    onSuccess: () => invalidatePrintJobs(queryClient),
  });
}

export function useCreatePrintJob() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<PrintJob>) =>
      apiFetch<PrintJob>('/print-jobs', { method: 'POST', body: JSON.stringify(data) }),
    onSuccess: () => invalidatePrintJobs(queryClient),
  });
}
```

**Nota:** estes dois arquivos não ganham testes próprios nesta task — são wrappers finos sobre `apiFetch` no mesmo formato de todos os outros arquivos de `apps/web/src/api/*.ts` do projeto (nenhum deles tem teste isolado; são exercitados através da página que os consome). A Task 10 exercita todos eles via `PrintJobsPage`.

- [ ] **Step 7: Rodar a suíte completa do `web` para confirmar que nada quebrou**

Run: `pnpm --filter @fatia-certa/web test`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/api/client.ts apps/web/src/api/printJobs.ts apps/web/src/api/printerStatus.ts apps/web/tests/client.test.ts
git commit -m "feat(web): support FormData uploads in apiFetch, add printJobs and printerStatus hooks"
```

---

### Task 10: Frontend — `PrintJobsPage` (fila de confirmação, status ao vivo, histórico, registro manual)

**Files:**
- Create: `apps/web/src/pages/PrintJobsPage.tsx`
- Modify: `apps/web/src/App.tsx`
- Modify: `apps/web/src/components/layout/Sidebar.tsx`
- Test: `apps/web/tests/PrintJobsPage.test.tsx`

**Interfaces:**
- Consumes: `usePendingPrintJobs`, `useConfirmedPrintJobs`, `useImportPrintJob`, `useConfirmPrintJob`, `useDiscardPrintJob`, `useCreatePrintJob` (Task 9), `usePrinterStatus` (Task 9), `FormField` com `relation-select`/`usage-list`/`ams-slot-list` incluindo `id` em `relation-select` (Task 8), `usePrintableModels` (já existente), `useFilamentTypes` (já existente).
- Produces: rota `/impressoes`, item de menu "Impressões".

- [ ] **Step 1: Escrever o teste que falha**

Crie `apps/web/tests/PrintJobsPage.test.tsx`:

```tsx
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import PrintJobsPage from '../src/pages/PrintJobsPage';

const pendingJob = {
  _id: 'job-1',
  source: 'upload',
  status: 'pending_review',
  actualPrintTimeMinutes: 90,
  actualFilamentUsages: [],
  inferredFilamentUsages: [{ filamentTypeId: 'ft-1', grams: 12.5 }],
  inferenceUncertain: false,
  sourceFileName: 'peca.3mf',
  success: true,
  date: '2026-11-23T10:00:00.000Z',
};

function stubFetch(overrides: { onConfirm?: (body: unknown) => void; onDiscard?: (url: string) => void } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/printer/status')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ connected: false }) });
      }
      if (url.includes('status=pending_review')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [pendingJob] });
      }
      if (url.includes('status=confirmed')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }
      if (url.includes('/printable-models')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [{ _id: 'model-1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 60, postProcessingMinutes: 0 }],
        });
      }
      if (url.includes('/filament-types')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }
      if (url.includes('/confirm') && init?.method === 'PATCH') {
        overrides.onConfirm?.(JSON.parse(String(init.body)));
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ...pendingJob, status: 'confirmed' }) });
      }
      if (init?.method === 'DELETE') {
        overrides.onDiscard?.(url);
        return Promise.resolve({ ok: true, status: 204 });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    })
  );
}

describe('PrintJobsPage', () => {
  it('mostra a impressora offline quando não conectada', async () => {
    stubFetch();
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText('Impressora offline ou MQTT não configurado.')).toBeInTheDocument());
  });

  it('lista um job pendente e exige selecionar o modelo antes de confirmar', async () => {
    stubFetch();
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/peca\.3mf/)).toBeInTheDocument());
    expect(screen.getByText('Confirmar')).toBeDisabled();
  });

  it('confirma um job pendente enviando o modelId escolhido', async () => {
    const onConfirm = vi.fn();
    stubFetch({ onConfirm });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/peca\.3mf/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'model-1' } });
    fireEvent.click(screen.getByText('Confirmar'));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ modelId: 'model-1' })));
  });

  it('permite editar as gramas inferidas antes de confirmar', async () => {
    const onConfirm = vi.fn();
    stubFetch({ onConfirm });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/peca\.3mf/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'model-1' } });
    fireEvent.change(screen.getByPlaceholderText('Gramas'), { target: { value: '20' } });
    fireEvent.click(screen.getByText('Confirmar'));

    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ actualFilamentUsages: [{ filamentTypeId: 'ft-1', grams: 20 }] })
      )
    );
  });

  it('descarta um job pendente', async () => {
    const onDiscard = vi.fn();
    stubFetch({ onDiscard });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/peca\.3mf/)).toBeInTheDocument());

    fireEvent.click(screen.getByText('Descartar'));

    await waitFor(() => expect(onDiscard).toHaveBeenCalledWith(expect.stringContaining('job-1')));
  });

  it('abre o modal de registro manual e envia os dados preenchidos', async () => {
    const createCalls: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/printer/status')) return Promise.resolve({ ok: true, status: 200, json: async () => ({ connected: false }) });
        if (url.includes('status=pending_review')) return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        if (url.includes('status=confirmed')) return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        if (url.includes('/printable-models')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => [{ _id: 'model-1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 60, postProcessingMinutes: 0 }],
          });
        }
        if (url.includes('/filament-types')) return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        if (url.endsWith('/print-jobs') && init?.method === 'POST') {
          createCalls.push(JSON.parse(String(init.body)));
          return Promise.resolve({ ok: true, status: 201, json: async () => ({}) });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      })
    );
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText('Registrar manualmente')).toBeInTheDocument());

    fireEvent.click(screen.getByText('Registrar manualmente'));
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'model-1' } });
    fireEvent.change(screen.getByLabelText('Tempo de impressão (min)'), { target: { value: '120' } });
    fireEvent.click(screen.getByText('Salvar'));

    await waitFor(() =>
      expect(createCalls).toContainEqual(expect.objectContaining({ modelId: 'model-1', actualPrintTimeMinutes: 120, success: true }))
    );
  });
});
```

- [ ] **Step 2: Rodar o teste para confirmar que falha**

Run: `pnpm --filter @fatia-certa/web test -- PrintJobsPage`
Expected: FAIL com "Cannot find module '../src/pages/PrintJobsPage'".

- [ ] **Step 3: Implementar `PrintJobsPage.tsx`**

Crie `apps/web/src/pages/PrintJobsPage.tsx`:

```tsx
import { useState } from 'react';
import { FormField } from '../components/FormField';
import { RelationOption, FilamentUsageRow } from '../components/ResourceCrudPage/types';
import { usePrintableModels } from '../api/printableModels';
import { useFilamentTypes } from '../api/filamentTypes';
import { usePrinterStatus } from '../api/printerStatus';
import {
  PrintJob,
  usePendingPrintJobs,
  useConfirmedPrintJobs,
  useConfirmPrintJob,
  useDiscardPrintJob,
  useImportPrintJob,
  useCreatePrintJob,
} from '../api/printJobs';

function useModelOptions(): { data: RelationOption[] | undefined } {
  const { data } = usePrintableModels();
  return { data: data?.map((m) => ({ _id: m._id, label: m.name })) };
}

function useFilamentTypeOptions(): { data: RelationOption[] | undefined } {
  const { data } = useFilamentTypes();
  return { data: data?.map((t) => ({ _id: t._id, label: `${t.name} (${t.brand})` })) };
}

function StatusCard() {
  const { data: status } = usePrinterStatus();
  if (!status?.connected) {
    return <p className="p-3 mb-4 rounded bg-gray-100 text-sm text-gray-600">Impressora offline ou MQTT não configurado.</p>;
  }
  return (
    <div className="p-3 mb-4 rounded bg-blue-50 text-sm">
      <p>
        <strong>Imprimindo:</strong> {status.currentFileName ?? '—'}
      </p>
      <p>
        <strong>Status:</strong> {status.gcodeState} — {status.percent ?? 0}% — faltam {status.remainingMinutes ?? '?'} min
      </p>
    </div>
  );
}

function PendingJobCard({ job }: { job: PrintJob }) {
  const [modelId, setModelId] = useState('');
  const [usages, setUsages] = useState<FilamentUsageRow[]>(
    job.inferredFilamentUsages
      .filter((u): u is typeof u & { filamentTypeId: string } => Boolean(u.filamentTypeId))
      .map((u) => ({ filamentTypeId: u.filamentTypeId, grams: u.grams }))
  );
  const [printTimeMinutes, setPrintTimeMinutes] = useState(job.actualPrintTimeMinutes);
  const confirmMutation = useConfirmPrintJob();
  const discardMutation = useDiscardPrintJob();

  function handleConfirm() {
    confirmMutation.mutate({
      id: job._id,
      modelId,
      actualFilamentUsages: usages,
      actualPrintTimeMinutes: printTimeMinutes,
    });
  }

  return (
    <div className="border rounded p-3 mb-3">
      <p className="text-sm text-gray-500 mb-2">
        {job.sourceFileName ?? '(sem nome de arquivo)'} — origem: {job.source}
      </p>
      {job.inferenceUncertain && (
        <p className="text-sm text-amber-600 mb-2">Não foi possível estimar o consumo com confiança — confira os valores abaixo.</p>
      )}
      <FormField
        field={{ key: 'modelId', label: 'Modelo', type: 'relation-select', useOptions: useModelOptions }}
        value={modelId}
        onChange={(v) => setModelId(v as string)}
      />
      <FormField
        field={{ key: 'actualPrintTimeMinutes', label: 'Tempo de impressão (min)', type: 'number' }}
        value={printTimeMinutes}
        onChange={(v) => setPrintTimeMinutes(v as number)}
      />
      <FormField
        field={{ key: 'actualFilamentUsages', label: 'Consumo de filamento', type: 'usage-list', useFilamentTypeOptions }}
        value={usages}
        onChange={(v) => setUsages(v as FilamentUsageRow[])}
      />
      <div className="flex gap-2 mt-2">
        <button
          onClick={handleConfirm}
          disabled={!modelId || confirmMutation.isPending}
          className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm"
        >
          Confirmar
        </button>
        <button
          onClick={() => discardMutation.mutate(job._id)}
          disabled={discardMutation.isPending}
          className="rounded px-3 py-1.5 text-sm text-red-600"
        >
          Descartar
        </button>
      </div>
    </div>
  );
}

function ManualEntryModal({ onClose }: { onClose: () => void }) {
  const [modelId, setModelId] = useState('');
  const [actualPrintTimeMinutes, setActualPrintTimeMinutes] = useState(0);
  const [actualFilamentUsages, setActualFilamentUsages] = useState<FilamentUsageRow[]>([]);
  const [success, setSuccess] = useState(true);
  const [failureReason, setFailureReason] = useState('');
  const createMutation = useCreatePrintJob();

  function handleSubmit() {
    createMutation.mutate(
      { modelId, actualPrintTimeMinutes, actualFilamentUsages, success, failureReason: success ? undefined : failureReason },
      { onSuccess: onClose }
    );
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center">
      <div className="bg-white rounded p-4 w-96">
        <h3 className="font-semibold mb-3">Registrar impressão manualmente</h3>
        <FormField
          field={{ key: 'modelId', label: 'Modelo', type: 'relation-select', useOptions: useModelOptions }}
          value={modelId}
          onChange={(v) => setModelId(v as string)}
        />
        <FormField
          field={{ key: 'actualPrintTimeMinutes', label: 'Tempo de impressão (min)', type: 'number' }}
          value={actualPrintTimeMinutes}
          onChange={(v) => setActualPrintTimeMinutes(v as number)}
        />
        <FormField
          field={{ key: 'actualFilamentUsages', label: 'Consumo de filamento', type: 'usage-list', useFilamentTypeOptions }}
          value={actualFilamentUsages}
          onChange={(v) => setActualFilamentUsages(v as FilamentUsageRow[])}
        />
        <FormField field={{ key: 'success', label: 'Sucesso?', type: 'boolean' }} value={success} onChange={(v) => setSuccess(v as boolean)} />
        {!success && (
          <FormField
            field={{ key: 'failureReason', label: 'Motivo da falha', type: 'text' }}
            value={failureReason}
            onChange={(v) => setFailureReason(v as string)}
          />
        )}
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 text-sm">
            Cancelar
          </button>
          <button
            onClick={handleSubmit}
            disabled={!modelId || createMutation.isPending}
            className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm"
          >
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PrintJobsPage() {
  const { data: pending } = usePendingPrintJobs();
  const { data: confirmed } = useConfirmedPrintJobs();
  const importMutation = useImportPrintJob();
  const [manualModalOpen, setManualModalOpen] = useState(false);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) importMutation.mutate(file);
    e.target.value = '';
  }

  return (
    <div className="p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">Impressões</h2>
        <div className="flex gap-2">
          <label className="rounded bg-gray-200 px-3 py-1.5 text-sm cursor-pointer">
            Importar arquivo (.3mf/.gcode)
            <input type="file" accept=".3mf,.gcode" onChange={handleFileChange} className="hidden" />
          </label>
          <button onClick={() => setManualModalOpen(true)} className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm">
            Registrar manualmente
          </button>
        </div>
      </div>

      <StatusCard />

      <h3 className="font-semibold mb-2">Pendentes de confirmação</h3>
      {(pending ?? []).length === 0 && <p className="text-sm text-gray-500 mb-4">Nenhuma impressão pendente.</p>}
      {(pending ?? []).map((job) => (
        <PendingJobCard key={job._id} job={job} />
      ))}

      <h3 className="font-semibold mt-6 mb-2">Histórico</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left border-b">
              <th className="p-2">Data</th>
              <th className="p-2">Sucesso</th>
              <th className="p-2">Tempo (min)</th>
              <th className="p-2">Origem</th>
            </tr>
          </thead>
          <tbody>
            {(confirmed ?? []).map((job) => (
              <tr key={job._id} className="border-b">
                <td className="p-2">{new Date(job.date).toLocaleDateString('pt-BR')}</td>
                <td className="p-2">{job.success ? 'Sim' : 'Não'}</td>
                <td className="p-2">{job.actualPrintTimeMinutes}</td>
                <td className="p-2">{job.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {manualModalOpen && <ManualEntryModal onClose={() => setManualModalOpen(false)} />}
    </div>
  );
}
```

- [ ] **Step 4: Montar a rota e o item de menu**

Em `apps/web/src/App.tsx`, adicione o import `import PrintJobsPage from './pages/PrintJobsPage';` e a rota `<Route path="/impressoes" element={<PrintJobsPage />} />` (sugestão: logo após a rota `/modelos`).

Em `apps/web/src/components/layout/Sidebar.tsx`, adicione ao array `navItems`, logo após o item `Modelos`:

```ts
  { to: '/impressoes', label: 'Impressões' },
```

- [ ] **Step 5: Rodar os testes para confirmar que passam**

Run: `pnpm --filter @fatia-certa/web test`
Expected: PASS — toda a suíte do `apps/web`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/pages/PrintJobsPage.tsx apps/web/src/App.tsx apps/web/src/components/layout/Sidebar.tsx apps/web/tests/PrintJobsPage.test.tsx
git commit -m "feat(web): add PrintJobsPage with confirmation queue, live status and manual entry"
```

---

## Verificação final (antes da revisão de branch)

Depois da Task 10, rode a suíte completa do monorepo para garantir que nada regrediu entre tasks:

```bash
pnpm --filter @fatia-certa/core build
pnpm --filter @fatia-certa/core test
pnpm --filter @fatia-certa/api test
pnpm --filter @fatia-certa/api build
pnpm --filter @fatia-certa/web test
pnpm --filter @fatia-certa/web build
```

Todos devem passar/compilar limpo antes de prosseguir para a revisão final de branch (whole-branch review) do processo `subagent-driven-development`.
