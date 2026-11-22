# Fatia Certa — Fase 1: Motor de Custo + API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a working, testable backend (`packages/core` pricing engine + `apps/api` HTTP API, backed by MongoDB) that can already compute full cost breakdowns, reverse-solved prices, fiscal regime comparisons (PF/MEI/Simples), and reserve-ledger crediting — usable today via curl/Postman, before any web UI exists.

**Architecture:** `packages/core` is a dependency-free TypeScript package holding all pricing/cost/fiscal math as pure functions (no Mongo, no Express, no network). `apps/api` is an Express + Mongoose + Zod REST API that persists domain data and calls into `packages/core` to compute quotes and sales. Both live in one pnpm workspace monorepo.

**Tech Stack:** pnpm workspaces, TypeScript (strict), Express, Mongoose, Zod, Jest + ts-jest, Supertest + mongodb-memory-server, Docker + Docker Compose.

**Spec:** `docs/superpowers/specs/2026-11-22-fatia-certa-design.md`

## Global Constraints

- Moeda: BRL. Todo valor monetário é arredondado para 2 casas decimais via `roundCurrency` (half-up em centavos) antes de ser retornado ou persistido.
- Percentuais são sempre fração 0–1 no código (10% = `0.10`), nunca 0–100.
- `packages/core` nunca importa Mongoose, Express, nem faz I/O de rede/disco — só funções puras e tipos.
- Nomes de collection exatos (spec §3): `filamentTypes`, `filamentSpools`, `maintenanceItems`, `printerAssets`, `models` (arquivo/schema `PrintableModel`), `printJobs`, `channels`, `sales`, `reserveLedger` (arquivo/schema `ReserveLedgerEntry`), `energyConfig`, `fiscalConfig`.
- Chaves de bandeira tarifária exatas: `'verde' | 'amarela' | 'vermelha1' | 'vermelha2'` (spec §4.4).
- Chaves de regime fiscal exatas: `'pf' | 'mei' | 'simples'` (spec §4.5).
- A API escuta em `0.0.0.0` (spec §1: acesso também pelo celular na rede local).
- Dois cofres apenas — filamento e manutenção (spec §4.2/§4.5); energia, depreciação e mão de obra são custo, não geram reserva própria.
- Custo de filamento sempre calculado dos dois jeitos — pago (`filamentCostPaidBRL`) e reposição (`filamentCostReplacementBRL`) — nunca só um (spec §4.1).

---

## Task 1: Monorepo scaffold + utilitário de moeda

**Files:**
- Create: `pnpm-workspace.yaml`
- Create: `package.json` (raiz)
- Create: `.gitignore`
- Create: `packages/core/package.json`
- Create: `packages/core/tsconfig.json`
- Create: `packages/core/jest.config.js`
- Create: `packages/core/src/money.ts`
- Test: `packages/core/tests/money.test.ts`

**Interfaces:**
- Produces: `roundCurrency(value: number): number` — usada por toda a Fase 1, dos dois lados (core e api).

- [ ] **Step 1: Criar os arquivos de scaffold do monorepo**

`pnpm-workspace.yaml`:
```yaml
packages:
  - "packages/*"
  - "apps/*"
```

`package.json` (raiz):
```json
{
  "name": "fatia-certa",
  "private": true,
  "packageManager": "pnpm@9.12.0",
  "scripts": {
    "build": "pnpm -r build",
    "test": "pnpm -r test",
    "lint": "pnpm -r lint"
  }
}
```

`.gitignore`:
```
node_modules/
dist/
.env
*.log
```

- [ ] **Step 2: Criar o pacote `@fatia-certa/core`**

`packages/core/package.json`:
```json
{
  "name": "@fatia-certa/core",
  "version": "0.1.0",
  "private": true,
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "test": "jest"
  },
  "devDependencies": {
    "@types/jest": "^29.5.12",
    "jest": "^29.7.0",
    "ts-jest": "^29.1.4",
    "typescript": "^5.4.5"
  }
}
```

`packages/core/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "declaration": true,
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true
  },
  "include": ["src"]
}
```

`packages/core/jest.config.js`:
```js
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.ts'],
};
```

- [ ] **Step 3: Escrever o teste que falha para `roundCurrency`**

`packages/core/tests/money.test.ts`:
```ts
import { roundCurrency } from '../src/money';

describe('roundCurrency', () => {
  it('rounds to 2 decimal places, half-up', () => {
    expect(roundCurrency(12.3456)).toBe(12.35);
    expect(roundCurrency(0.246)).toBe(0.25);
    expect(roundCurrency(10)).toBe(10);
  });
});
```

- [ ] **Step 4: Instalar dependências e confirmar que o teste falha**

Run: `pnpm install` (na raiz do monorepo)
Run: `pnpm --filter @fatia-certa/core test`
Expected: FAIL — `Cannot find module '../src/money'`

- [ ] **Step 5: Implementar `roundCurrency`**

`packages/core/src/money.ts`:
```ts
export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
```

- [ ] **Step 6: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore: scaffold monorepo and add roundCurrency utility"
```

---

## Task 2: Custo de filamento (pago vs. reposição)

**Files:**
- Create: `packages/core/src/types.ts`
- Create: `packages/core/src/filamentCost.ts`
- Test: `packages/core/tests/filamentCost.test.ts`

**Interfaces:**
- Consumes: `roundCurrency` (Task 1).
- Produces: `FilamentUsage`, `FilamentTypeCostInfo` types; `calculateFilamentCost(usages, typesById): { paidCostBRL: number; replacementCostBRL: number }`.

- [ ] **Step 1: Criar os tipos iniciais**

`packages/core/src/types.ts`:
```ts
export interface FilamentUsage {
  filamentTypeId: string;
  grams: number;
}

export interface FilamentTypeCostInfo {
  replacementPricePerKg: number;
  weightedAvgPricePaidPerKg: number;
}
```

- [ ] **Step 2: Escrever o teste que falha**

`packages/core/tests/filamentCost.test.ts`:
```ts
import { calculateFilamentCost } from '../src/filamentCost';
import { FilamentTypeCostInfo } from '../src/types';

describe('calculateFilamentCost', () => {
  const typesById = new Map<string, FilamentTypeCostInfo>([
    ['t1', { replacementPricePerKg: 120, weightedAvgPricePaidPerKg: 100 }],
    ['t2', { replacementPricePerKg: 150, weightedAvgPricePaidPerKg: 150 }],
  ]);

  it('calcula custo pago e de reposição separadamente', () => {
    const result = calculateFilamentCost(
      [
        { filamentTypeId: 't1', grams: 50 },
        { filamentTypeId: 't2', grams: 20 },
      ],
      typesById
    );
    expect(result.paidCostBRL).toBe(8);
    expect(result.replacementCostBRL).toBe(9);
  });

  it('lança erro para filamentTypeId desconhecido', () => {
    expect(() =>
      calculateFilamentCost([{ filamentTypeId: 'ghost', grams: 10 }], typesById)
    ).toThrow('Unknown filamentTypeId: ghost');
  });
});
```

- [ ] **Step 3: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/core test -- filamentCost`
Expected: FAIL — `Cannot find module '../src/filamentCost'`

- [ ] **Step 4: Implementar `calculateFilamentCost`**

`packages/core/src/filamentCost.ts`:
```ts
import { FilamentUsage, FilamentTypeCostInfo } from './types';
import { roundCurrency } from './money';

export interface FilamentCostResult {
  paidCostBRL: number;
  replacementCostBRL: number;
}

export function calculateFilamentCost(
  usages: FilamentUsage[],
  typesById: Map<string, FilamentTypeCostInfo>
): FilamentCostResult {
  let paidCostBRL = 0;
  let replacementCostBRL = 0;

  for (const usage of usages) {
    const type = typesById.get(usage.filamentTypeId);
    if (!type) {
      throw new Error(`Unknown filamentTypeId: ${usage.filamentTypeId}`);
    }
    const kg = usage.grams / 1000;
    paidCostBRL += kg * type.weightedAvgPricePaidPerKg;
    replacementCostBRL += kg * type.replacementPricePerKg;
  }

  return {
    paidCostBRL: roundCurrency(paidCostBRL),
    replacementCostBRL: roundCurrency(replacementCostBRL),
  };
}
```

- [ ] **Step 5: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test -- filamentCost`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(core): add filament cost calculator (paid vs replacement)"
```

---

## Task 3: Custo de energia e bandeira tarifária

**Files:**
- Modify: `packages/core/src/types.ts`
- Create: `packages/core/src/energyCost.ts`
- Test: `packages/core/tests/energyCost.test.ts`

**Interfaces:**
- Consumes: `roundCurrency` (Task 1).
- Produces: `EnergyConfig` type; `calculateEffectiveTariffPerKwh(config): number`; `calculateEnergyCost(printTimeMinutes, config): number`.

- [ ] **Step 1: Adicionar o tipo `EnergyConfig`**

Append to `packages/core/src/types.ts`:
```ts
export type TariffFlag = 'verde' | 'amarela' | 'vermelha1' | 'vermelha2';

export interface EnergyConfig {
  tariffPerKwhBRL: number;
  currentFlag: TariffFlag;
  flagSurchargePer100KwhBRL: Record<TariffFlag, number>;
  printerAveragePowerW: number;
}
```

- [ ] **Step 2: Escrever o teste que falha**

`packages/core/tests/energyCost.test.ts`:
```ts
import { calculateEffectiveTariffPerKwh, calculateEnergyCost } from '../src/energyCost';
import { EnergyConfig } from '../src/types';

const config: EnergyConfig = {
  tariffPerKwhBRL: 0.8,
  currentFlag: 'amarela',
  flagSurchargePer100KwhBRL: { verde: 0, amarela: 2.0, vermelha1: 4.5, vermelha2: 7.9 },
  printerAveragePowerW: 150,
};

describe('energyCost', () => {
  it('calcula a tarifa efetiva somando a bandeira', () => {
    expect(calculateEffectiveTariffPerKwh(config)).toBe(0.82);
  });

  it('bandeira verde não tem acréscimo', () => {
    expect(calculateEffectiveTariffPerKwh({ ...config, currentFlag: 'verde' })).toBe(0.8);
  });

  it('calcula o custo de energia para um tempo de impressão', () => {
    expect(calculateEnergyCost(120, config)).toBe(0.25);
  });
});
```

- [ ] **Step 3: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/core test -- energyCost`
Expected: FAIL — `Cannot find module '../src/energyCost'`

- [ ] **Step 4: Implementar `energyCost.ts`**

`packages/core/src/energyCost.ts`:
```ts
import { EnergyConfig } from './types';
import { roundCurrency } from './money';

export function calculateEffectiveTariffPerKwh(config: EnergyConfig): number {
  const surcharge = config.flagSurchargePer100KwhBRL[config.currentFlag];
  return roundCurrency(config.tariffPerKwhBRL + surcharge / 100);
}

export function calculateEnergyCost(printTimeMinutes: number, config: EnergyConfig): number {
  const hours = printTimeMinutes / 60;
  const kw = config.printerAveragePowerW / 1000;
  const effectiveTariff = calculateEffectiveTariffPerKwh(config);
  return roundCurrency(kw * hours * effectiveTariff);
}
```

- [ ] **Step 5: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test -- energyCost`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(core): add energy cost calculator with tariff flag support"
```

---

## Task 4: Desgaste de manutenção (R$/hora)

**Files:**
- Modify: `packages/core/src/types.ts`
- Create: `packages/core/src/wearCost.ts`
- Test: `packages/core/tests/wearCost.test.ts`

**Interfaces:**
- Consumes: `roundCurrency` (Task 1).
- Produces: `MaintenanceItem` type; `calculateWearRatePerHour(items): number`; `calculateWearCost(printTimeMinutes, items): number`.

- [ ] **Step 1: Adicionar o tipo `MaintenanceItem`**

Append to `packages/core/src/types.ts`:
```ts
export interface MaintenanceItem {
  name: string;
  replacementCostBRL: number;
  lifespanHours: number;
}
```

- [ ] **Step 2: Escrever o teste que falha**

`packages/core/tests/wearCost.test.ts`:
```ts
import { calculateWearRatePerHour, calculateWearCost } from '../src/wearCost';
import { MaintenanceItem } from '../src/types';

const items: MaintenanceItem[] = [
  { name: 'Bico 0.4mm', replacementCostBRL: 60, lifespanHours: 250 },
  { name: 'Tubo PTFE', replacementCostBRL: 40, lifespanHours: 500 },
];

describe('wearCost', () => {
  it('soma o custo por hora de cada item', () => {
    expect(calculateWearRatePerHour(items)).toBe(0.32);
  });

  it('multiplica a taxa pelo tempo de impressão', () => {
    expect(calculateWearCost(180, items)).toBe(0.96);
  });

  it('lança erro para vida útil inválida', () => {
    expect(() =>
      calculateWearRatePerHour([{ name: 'X', replacementCostBRL: 10, lifespanHours: 0 }])
    ).toThrow('Invalid lifespanHours for maintenance item "X": must be > 0');
  });
});
```

- [ ] **Step 3: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/core test -- wearCost`
Expected: FAIL — `Cannot find module '../src/wearCost'`

- [ ] **Step 4: Implementar `wearCost.ts`**

`packages/core/src/wearCost.ts`:
```ts
import { MaintenanceItem } from './types';
import { roundCurrency } from './money';

export function calculateWearRatePerHour(items: MaintenanceItem[]): number {
  const rate = items.reduce((sum, item) => {
    if (item.lifespanHours <= 0) {
      throw new Error(`Invalid lifespanHours for maintenance item "${item.name}": must be > 0`);
    }
    return sum + item.replacementCostBRL / item.lifespanHours;
  }, 0);
  return roundCurrency(rate);
}

export function calculateWearCost(printTimeMinutes: number, items: MaintenanceItem[]): number {
  const hours = printTimeMinutes / 60;
  return roundCurrency(calculateWearRatePerHour(items) * hours);
}
```

- [ ] **Step 5: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test -- wearCost`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(core): add maintenance wear cost calculator"
```

---

## Task 5: Depreciação de ativos (impressora + AMS)

**Files:**
- Modify: `packages/core/src/types.ts`
- Create: `packages/core/src/depreciationCost.ts`
- Test: `packages/core/tests/depreciationCost.test.ts`

**Interfaces:**
- Consumes: `roundCurrency` (Task 1).
- Produces: `PrinterAsset` type; `calculateDepreciationRatePerHour(assets): number`; `calculateDepreciationCost(printTimeMinutes, assets): number`.

- [ ] **Step 1: Adicionar o tipo `PrinterAsset`**

Append to `packages/core/src/types.ts`:
```ts
export interface PrinterAsset {
  name: string;
  purchasePriceBRL: number;
  lifespanHours: number;
}
```

- [ ] **Step 2: Escrever o teste que falha**

`packages/core/tests/depreciationCost.test.ts`:
```ts
import { calculateDepreciationRatePerHour, calculateDepreciationCost } from '../src/depreciationCost';
import { PrinterAsset } from '../src/types';

const assets: PrinterAsset[] = [{ name: 'Bambu A1 + AMS Lite', purchasePriceBRL: 4000, lifespanHours: 4000 }];

describe('depreciationCost', () => {
  it('calcula a taxa de depreciação por hora', () => {
    expect(calculateDepreciationRatePerHour(assets)).toBe(1);
  });

  it('multiplica a taxa pelo tempo de impressão', () => {
    expect(calculateDepreciationCost(90, assets)).toBe(1.5);
  });

  it('lança erro para vida útil inválida', () => {
    expect(() =>
      calculateDepreciationRatePerHour([{ name: 'X', purchasePriceBRL: 10, lifespanHours: -1 }])
    ).toThrow('Invalid lifespanHours for asset "X": must be > 0');
  });
});
```

- [ ] **Step 3: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/core test -- depreciationCost`
Expected: FAIL — `Cannot find module '../src/depreciationCost'`

- [ ] **Step 4: Implementar `depreciationCost.ts`**

`packages/core/src/depreciationCost.ts`:
```ts
import { PrinterAsset } from './types';
import { roundCurrency } from './money';

export function calculateDepreciationRatePerHour(assets: PrinterAsset[]): number {
  const rate = assets.reduce((sum, asset) => {
    if (asset.lifespanHours <= 0) {
      throw new Error(`Invalid lifespanHours for asset "${asset.name}": must be > 0`);
    }
    return sum + asset.purchasePriceBRL / asset.lifespanHours;
  }, 0);
  return roundCurrency(rate);
}

export function calculateDepreciationCost(printTimeMinutes: number, assets: PrinterAsset[]): number {
  const hours = printTimeMinutes / 60;
  return roundCurrency(calculateDepreciationRatePerHour(assets) * hours);
}
```

- [ ] **Step 5: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test -- depreciationCost`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(core): add printer/AMS depreciation cost calculator"
```

---

## Task 6: Sobrecusto de taxa de falha

**Files:**
- Create: `packages/core/src/failureSurcharge.ts`
- Test: `packages/core/tests/failureSurcharge.test.ts`

**Interfaces:**
- Consumes: `roundCurrency` (Task 1).
- Produces: `calculateFailureSurcharge(baseCostBRL, failureRatePercent): number`.

- [ ] **Step 1: Escrever o teste que falha**

`packages/core/tests/failureSurcharge.test.ts`:
```ts
import { calculateFailureSurcharge } from '../src/failureSurcharge';

describe('calculateFailureSurcharge', () => {
  it('infla o custo base proporcionalmente à taxa de falha', () => {
    expect(calculateFailureSurcharge(90, 0.1)).toBe(10);
  });

  it('retorna zero quando não há falhas', () => {
    expect(calculateFailureSurcharge(90, 0)).toBe(0);
  });

  it('lança erro para taxa de falha fora de [0, 1)', () => {
    expect(() => calculateFailureSurcharge(90, 1)).toThrow('failureRatePercent must be in [0, 1)');
    expect(() => calculateFailureSurcharge(90, -0.1)).toThrow('failureRatePercent must be in [0, 1)');
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/core test -- failureSurcharge`
Expected: FAIL — `Cannot find module '../src/failureSurcharge'`

- [ ] **Step 3: Implementar `failureSurcharge.ts`**

`packages/core/src/failureSurcharge.ts`:
```ts
import { roundCurrency } from './money';

/**
 * Se failureRatePercent% das impressões falham, cada peça bem-sucedida
 * precisa absorver 1/(1-failureRatePercent) do custo base para que o
 * conjunto se pague.
 */
export function calculateFailureSurcharge(baseCostBRL: number, failureRatePercent: number): number {
  if (failureRatePercent < 0 || failureRatePercent >= 1) {
    throw new Error('failureRatePercent must be in [0, 1)');
  }
  const inflated = baseCostBRL / (1 - failureRatePercent);
  return roundCurrency(inflated - baseCostBRL);
}
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test -- failureSurcharge`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(core): add failure rate surcharge calculator"
```

---

## Task 7: Agregador de custo (CostBreakdown)

**Files:**
- Create: `packages/core/src/costBreakdown.ts`
- Test: `packages/core/tests/costBreakdown.test.ts`

**Interfaces:**
- Consumes: `calculateFilamentCost` (Task 2), `calculateEnergyCost` (Task 3), `calculateWearCost` (Task 4), `calculateDepreciationCost` (Task 5), `calculateFailureSurcharge` (Task 6), `roundCurrency` (Task 1).
- Produces: `CostBreakdown` type; `calculateCostBreakdown(input: CostBreakdownInput): CostBreakdown`. Campos de `CostBreakdown` usados pelas Tasks 10, 22 e 23: `filamentCostPaidBRL`, `filamentCostReplacementBRL`, `energyCostBRL`, `wearCostBRL`, `depreciationCostBRL`, `laborCostBRL`, `packagingCostBRL`, `failureSurchargeBRL`, `totalCostReplacementBRL`, `totalCostPaidBRL`.

- [ ] **Step 1: Escrever o teste que falha**

`packages/core/tests/costBreakdown.test.ts`:
```ts
import { calculateCostBreakdown, CostBreakdownInput } from '../src/costBreakdown';
import { FilamentTypeCostInfo } from '../src/types';

describe('calculateCostBreakdown', () => {
  it('combina todos os componentes de custo', () => {
    const typesById = new Map<string, FilamentTypeCostInfo>([
      ['t1', { replacementPricePerKg: 120, weightedAvgPricePaidPerKg: 100 }],
    ]);

    const input: CostBreakdownInput = {
      filamentUsages: [{ filamentTypeId: 't1', grams: 50 }],
      filamentTypesById: typesById,
      printTimeMinutes: 120,
      postProcessingMinutes: 30,
      laborCostPerHourBRL: 20,
      packagingCostBRL: 2,
      failureRatePercent: 0.1,
      energyConfig: {
        tariffPerKwhBRL: 0.8,
        currentFlag: 'verde',
        flagSurchargePer100KwhBRL: { verde: 0, amarela: 2.0, vermelha1: 4.5, vermelha2: 7.9 },
        printerAveragePowerW: 150,
      },
      maintenanceItems: [
        { name: 'Bico', replacementCostBRL: 60, lifespanHours: 250 },
        { name: 'PTFE', replacementCostBRL: 40, lifespanHours: 500 },
      ],
      printerAssets: [{ name: 'A1+AMS', purchasePriceBRL: 4000, lifespanHours: 4000 }],
    };

    const result = calculateCostBreakdown(input);

    expect(result.filamentCostPaidBRL).toBe(5);
    expect(result.filamentCostReplacementBRL).toBe(6);
    expect(result.energyCostBRL).toBe(0.24);
    expect(result.wearCostBRL).toBe(0.64);
    expect(result.depreciationCostBRL).toBe(2);
    expect(result.laborCostBRL).toBe(10);
    expect(result.packagingCostBRL).toBe(2);
    expect(result.failureSurchargeBRL).toBe(2.32);
    expect(result.totalCostReplacementBRL).toBe(23.2);
    expect(result.totalCostPaidBRL).toBe(22.2);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/core test -- costBreakdown`
Expected: FAIL — `Cannot find module '../src/costBreakdown'`

- [ ] **Step 3: Implementar `costBreakdown.ts`**

`packages/core/src/costBreakdown.ts`:
```ts
import { FilamentUsage, FilamentTypeCostInfo, EnergyConfig, MaintenanceItem, PrinterAsset } from './types';
import { calculateFilamentCost } from './filamentCost';
import { calculateEnergyCost } from './energyCost';
import { calculateWearCost } from './wearCost';
import { calculateDepreciationCost } from './depreciationCost';
import { calculateFailureSurcharge } from './failureSurcharge';
import { roundCurrency } from './money';

export interface CostBreakdownInput {
  filamentUsages: FilamentUsage[];
  filamentTypesById: Map<string, FilamentTypeCostInfo>;
  printTimeMinutes: number;
  postProcessingMinutes: number;
  laborCostPerHourBRL: number;
  packagingCostBRL: number;
  failureRatePercent: number;
  energyConfig: EnergyConfig;
  maintenanceItems: MaintenanceItem[];
  printerAssets: PrinterAsset[];
}

export interface CostBreakdown {
  filamentCostPaidBRL: number;
  filamentCostReplacementBRL: number;
  energyCostBRL: number;
  wearCostBRL: number;
  depreciationCostBRL: number;
  laborCostBRL: number;
  packagingCostBRL: number;
  failureSurchargeBRL: number;
  totalCostReplacementBRL: number;
  totalCostPaidBRL: number;
}

export function calculateCostBreakdown(input: CostBreakdownInput): CostBreakdown {
  const filament = calculateFilamentCost(input.filamentUsages, input.filamentTypesById);
  const energyCostBRL = calculateEnergyCost(input.printTimeMinutes, input.energyConfig);
  const wearCostBRL = calculateWearCost(input.printTimeMinutes, input.maintenanceItems);
  const depreciationCostBRL = calculateDepreciationCost(input.printTimeMinutes, input.printerAssets);
  const laborCostBRL = roundCurrency((input.postProcessingMinutes / 60) * input.laborCostPerHourBRL);

  const baseReplacementCost = roundCurrency(
    filament.replacementCostBRL +
      energyCostBRL +
      wearCostBRL +
      depreciationCostBRL +
      laborCostBRL +
      input.packagingCostBRL
  );
  const failureSurchargeBRL = calculateFailureSurcharge(baseReplacementCost, input.failureRatePercent);
  const totalCostReplacementBRL = roundCurrency(baseReplacementCost + failureSurchargeBRL);
  const totalCostPaidBRL = roundCurrency(
    filament.paidCostBRL +
      energyCostBRL +
      wearCostBRL +
      depreciationCostBRL +
      laborCostBRL +
      input.packagingCostBRL +
      failureSurchargeBRL
  );

  return {
    filamentCostPaidBRL: filament.paidCostBRL,
    filamentCostReplacementBRL: filament.replacementCostBRL,
    energyCostBRL,
    wearCostBRL,
    depreciationCostBRL,
    laborCostBRL,
    packagingCostBRL: input.packagingCostBRL,
    failureSurchargeBRL,
    totalCostReplacementBRL,
    totalCostPaidBRL,
  };
}
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test -- costBreakdown`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(core): add cost breakdown aggregator"
```

---

## Task 8: Resolução de preço (fórmula de trás para frente)

**Files:**
- Modify: `packages/core/src/types.ts`
- Create: `packages/core/src/priceSolver.ts`
- Test: `packages/core/tests/priceSolver.test.ts`

**Interfaces:**
- Consumes: `roundCurrency` (Task 1).
- Produces: `ChannelFees`, `FiscalRegime` types; `solvePrice(input: PriceSolverInput): PriceSolverResult` com `PriceSolverResult = { priceBRL: number; netReceivedBRL: number }`. Usado pela Task 9.

- [ ] **Step 1: Adicionar os tipos `ChannelFees` e `FiscalRegime`**

Append to `packages/core/src/types.ts`:
```ts
export interface ChannelFees {
  feePercent: number;
  fixedFeeBRL: number;
  paymentFeePercent: number;
}

export type FiscalRegime = 'pf' | 'mei' | 'simples';
```

- [ ] **Step 2: Escrever o teste que falha**

`packages/core/tests/priceSolver.test.ts`:
```ts
import { solvePrice } from '../src/priceSolver';

describe('solvePrice', () => {
  it('resolve o preço de trás para frente no regime PF', () => {
    const result = solvePrice({
      totalCostReplacementBRL: 23.2,
      desiredProfitBRL: 10,
      channel: { feePercent: 0.1, paymentFeePercent: 0.05, fixedFeeBRL: 1.5 },
      fiscalRegime: 'pf',
    });
    expect(result.priceBRL).toBe(40.82);
    expect(result.netReceivedBRL).toBe(33.2);
  });

  it('lança erro quando as deduções somam 100% ou mais', () => {
    expect(() =>
      solvePrice({
        totalCostReplacementBRL: 10,
        desiredProfitBRL: 5,
        channel: { feePercent: 0.6, paymentFeePercent: 0.4, fixedFeeBRL: 0 },
        fiscalRegime: 'pf',
      })
    ).toThrow('Combined channel/payment/tax percentages must be below 100%');
  });
});
```

- [ ] **Step 3: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/core test -- priceSolver`
Expected: FAIL — `Cannot find module '../src/priceSolver'`

- [ ] **Step 4: Implementar `priceSolver.ts`**

`packages/core/src/priceSolver.ts`:
```ts
import { ChannelFees, FiscalRegime } from './types';
import { roundCurrency } from './money';

export interface PriceSolverInput {
  totalCostReplacementBRL: number;
  desiredProfitBRL: number;
  channel: ChannelFees;
  fiscalRegime: FiscalRegime;
  /** Só usado quando fiscalRegime === 'mei': DAS mensal ÷ vendas estimadas/mês. */
  meiFixedCostPerSaleBRL?: number;
  /** Só usado quando fiscalRegime === 'simples': alíquota efetiva, 0-1. */
  simplesTaxPercent?: number;
}

export interface PriceSolverResult {
  priceBRL: number;
  netReceivedBRL: number;
}

export function solvePrice(input: PriceSolverInput): PriceSolverResult {
  const fiscalFixedCost = input.fiscalRegime === 'mei' ? (input.meiFixedCostPerSaleBRL ?? 0) : 0;
  const taxPercent = input.fiscalRegime === 'simples' ? (input.simplesTaxPercent ?? 0) : 0;

  const target = input.totalCostReplacementBRL + fiscalFixedCost + input.desiredProfitBRL;
  const percentDeductions = input.channel.feePercent + input.channel.paymentFeePercent + taxPercent;

  if (percentDeductions >= 1) {
    throw new Error('Combined channel/payment/tax percentages must be below 100%');
  }

  const priceBRL = roundCurrency((target + input.channel.fixedFeeBRL) / (1 - percentDeductions));
  const netReceivedBRL = roundCurrency(priceBRL - input.channel.fixedFeeBRL - priceBRL * percentDeductions);

  return { priceBRL, netReceivedBRL };
}
```

- [ ] **Step 5: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test -- priceSolver`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(core): add reverse price solver with channel fees"
```

---

## Task 9: Comparação fiscal (PF / MEI / Simples)

**Files:**
- Modify: `packages/core/src/types.ts`
- Create: `packages/core/src/fiscalCompare.ts`
- Test: `packages/core/tests/fiscalCompare.test.ts`

**Interfaces:**
- Consumes: `solvePrice` (Task 8).
- Produces: `FiscalConfig`, `SimplesBracket` types; `resolveSimplesBracket(config, trailing12MonthRevenueBRL): number`; `compareFiscalRegimes(input: FiscalCompareInput): FiscalCompareResult`. Usado pela Task 22 (`routes/pricing.ts`/`services/pricingService.ts`).

- [ ] **Step 1: Adicionar os tipos `FiscalConfig` e `SimplesBracket`**

Append to `packages/core/src/types.ts`:
```ts
export interface SimplesBracket {
  revenueUpToBRL: number;
  effectiveRatePercent: number;
}

export interface FiscalConfig {
  mei: {
    dasMonthlyBRL: number;
    annualRevenueLimitBRL: number;
  };
  simples: {
    brackets: SimplesBracket[];
  };
}
```

- [ ] **Step 2: Escrever o teste que falha**

`packages/core/tests/fiscalCompare.test.ts`:
```ts
import { compareFiscalRegimes, resolveSimplesBracket } from '../src/fiscalCompare';
import { ChannelFees, FiscalConfig } from '../src/types';

const channel: ChannelFees = { feePercent: 0.1, paymentFeePercent: 0.05, fixedFeeBRL: 1.5 };
const fiscalConfig: FiscalConfig = {
  mei: { dasMonthlyBRL: 76, annualRevenueLimitBRL: 81000 },
  simples: {
    brackets: [
      { revenueUpToBRL: 180000, effectiveRatePercent: 0.06 },
      { revenueUpToBRL: 360000, effectiveRatePercent: 0.112 },
      { revenueUpToBRL: Infinity, effectiveRatePercent: 0.135 },
    ],
  },
};

describe('resolveSimplesBracket', () => {
  it('escolhe a faixa correta no limite exato', () => {
    expect(resolveSimplesBracket(fiscalConfig, 180000)).toBe(0.06);
  });

  it('escolhe a próxima faixa logo acima do limite', () => {
    expect(resolveSimplesBracket(fiscalConfig, 180001)).toBe(0.112);
  });

  it('cai na última faixa (sem limite) para faturamento muito alto', () => {
    expect(resolveSimplesBracket(fiscalConfig, 10_000_000)).toBe(0.135);
  });
});

describe('compareFiscalRegimes', () => {
  it('compara PF, MEI e Simples lado a lado', () => {
    const result = compareFiscalRegimes({
      totalCostReplacementBRL: 23.2,
      desiredProfitBRL: 10,
      channel,
      fiscalConfig,
      estimatedSalesPerMonth: 20,
      trailing12MonthRevenueBRL: 50000,
    });

    expect(result.pf.priceBRL).toBe(40.82);
    expect(result.mei.dasAllocatedPerSaleBRL).toBe(3.8);
    expect(result.mei.priceBRL).toBe(45.29);
    expect(result.mei.overAnnualLimit).toBe(false);
    expect(result.simples.effectiveRatePercent).toBe(0.06);
    expect(result.simples.priceBRL).toBe(43.92);
  });

  it('lança erro quando a estimativa de vendas/mês é zero ou negativa', () => {
    expect(() =>
      compareFiscalRegimes({
        totalCostReplacementBRL: 23.2,
        desiredProfitBRL: 10,
        channel,
        fiscalConfig,
        estimatedSalesPerMonth: 0,
        trailing12MonthRevenueBRL: 0,
      })
    ).toThrow('estimatedSalesPerMonth must be > 0 to allocate the MEI DAS per sale');
  });
});
```

- [ ] **Step 3: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/core test -- fiscalCompare`
Expected: FAIL — `Cannot find module '../src/fiscalCompare'`

- [ ] **Step 4: Implementar `fiscalCompare.ts`**

`packages/core/src/fiscalCompare.ts`:
```ts
import { FiscalConfig, ChannelFees } from './types';
import { solvePrice, PriceSolverResult } from './priceSolver';
import { roundCurrency } from './money';

export interface FiscalCompareInput {
  totalCostReplacementBRL: number;
  desiredProfitBRL: number;
  channel: ChannelFees;
  fiscalConfig: FiscalConfig;
  estimatedSalesPerMonth: number;
  trailing12MonthRevenueBRL: number;
}

export interface FiscalCompareResult {
  pf: PriceSolverResult;
  mei: PriceSolverResult & { dasAllocatedPerSaleBRL: number; overAnnualLimit: boolean };
  simples: PriceSolverResult & { effectiveRatePercent: number };
}

export function resolveSimplesBracket(config: FiscalConfig, trailing12MonthRevenueBRL: number): number {
  const bracket = config.simples.brackets.find((b) => trailing12MonthRevenueBRL <= b.revenueUpToBRL);
  if (!bracket) {
    throw new Error(
      'No Simples bracket matches the given trailing revenue — check fiscalConfig.simples.brackets covers up to Infinity'
    );
  }
  return bracket.effectiveRatePercent;
}

export function compareFiscalRegimes(input: FiscalCompareInput): FiscalCompareResult {
  if (input.estimatedSalesPerMonth <= 0) {
    throw new Error('estimatedSalesPerMonth must be > 0 to allocate the MEI DAS per sale');
  }

  const pf = solvePrice({
    totalCostReplacementBRL: input.totalCostReplacementBRL,
    desiredProfitBRL: input.desiredProfitBRL,
    channel: input.channel,
    fiscalRegime: 'pf',
  });

  const dasAllocatedPerSaleBRL = roundCurrency(input.fiscalConfig.mei.dasMonthlyBRL / input.estimatedSalesPerMonth);
  const meiResult = solvePrice({
    totalCostReplacementBRL: input.totalCostReplacementBRL,
    desiredProfitBRL: input.desiredProfitBRL,
    channel: input.channel,
    fiscalRegime: 'mei',
    meiFixedCostPerSaleBRL: dasAllocatedPerSaleBRL,
  });
  const overAnnualLimit = input.trailing12MonthRevenueBRL > input.fiscalConfig.mei.annualRevenueLimitBRL;

  const effectiveRatePercent = resolveSimplesBracket(input.fiscalConfig, input.trailing12MonthRevenueBRL);
  const simplesResult = solvePrice({
    totalCostReplacementBRL: input.totalCostReplacementBRL,
    desiredProfitBRL: input.desiredProfitBRL,
    channel: input.channel,
    fiscalRegime: 'simples',
    simplesTaxPercent: effectiveRatePercent,
  });

  return {
    pf,
    mei: { ...meiResult, dasAllocatedPerSaleBRL, overAnnualLimit },
    simples: { ...simplesResult, effectiveRatePercent },
  };
}
```

- [ ] **Step 5: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test -- fiscalCompare`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "feat(core): add PF/MEI/Simples fiscal comparison"
```

---

## Task 10: Contribuição para as reservas

**Files:**
- Create: `packages/core/src/reserveContribution.ts`
- Test: `packages/core/tests/reserveContribution.test.ts`

**Interfaces:**
- Consumes: `roundCurrency` (Task 1).
- Produces: `ReserveContributions` type; `calculateReserveContributions(filamentCostReplacementBRL, wearCostBRL): ReserveContributions`. Usado pela Task 23 (`routes/sales.ts`).

- [ ] **Step 1: Escrever o teste que falha**

`packages/core/tests/reserveContribution.test.ts`:
```ts
import { calculateReserveContributions } from '../src/reserveContribution';

describe('calculateReserveContributions', () => {
  it('replica o custo de reposição do filamento e o desgaste de manutenção', () => {
    const result = calculateReserveContributions(6, 0.64);
    expect(result.filamentReserveBRL).toBe(6);
    expect(result.maintenanceReserveBRL).toBe(0.64);
  });

  it('arredonda os valores para 2 casas decimais', () => {
    const result = calculateReserveContributions(12.3456, 0.001);
    expect(result.filamentReserveBRL).toBe(12.35);
    expect(result.maintenanceReserveBRL).toBe(0);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/core test -- reserveContribution`
Expected: FAIL — `Cannot find module '../src/reserveContribution'`

- [ ] **Step 3: Implementar `reserveContribution.ts`**

`packages/core/src/reserveContribution.ts`:
```ts
import { roundCurrency } from './money';

export interface ReserveContributions {
  filamentReserveBRL: number;
  maintenanceReserveBRL: number;
}

/**
 * Valor creditado em cada cofre no momento de uma venda. Espelha
 * exatamente os componentes de custo baseados em reposição usados na
 * precificação (filamento e desgaste de manutenção) — nunca energia,
 * depreciação ou mão de obra, que não têm cofre próprio.
 */
export function calculateReserveContributions(
  filamentCostReplacementBRL: number,
  wearCostBRL: number
): ReserveContributions {
  return {
    filamentReserveBRL: roundCurrency(filamentCostReplacementBRL),
    maintenanceReserveBRL: roundCurrency(wearCostBRL),
  };
}
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/core test -- reserveContribution`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(core): add reserve contribution calculator"
```

---

## Task 11: Barrel export e build do `core`

**Files:**
- Create: `packages/core/src/index.ts`

**Interfaces:**
- Consumes: todos os módulos das Tasks 1–10.
- Produces: ponto único de importação `@fatia-certa/core`, usado por toda a `apps/api` a partir da Task 12.

- [ ] **Step 1: Criar o barrel export**

`packages/core/src/index.ts`:
```ts
export * from './types';
export * from './money';
export * from './filamentCost';
export * from './energyCost';
export * from './wearCost';
export * from './depreciationCost';
export * from './failureSurcharge';
export * from './costBreakdown';
export * from './priceSolver';
export * from './fiscalCompare';
export * from './reserveContribution';
```

- [ ] **Step 2: Build e suíte completa**

Run: `pnpm --filter @fatia-certa/core build`
Expected: compila sem erros, gera `packages/core/dist/`

Run: `pnpm --filter @fatia-certa/core test`
Expected: todas as suítes das Tasks 1–10 PASS

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(core): add barrel export for @fatia-certa/core"
```

---

## Task 12: Scaffold da API (Express + saúde)

**Files:**
- Create: `apps/api/package.json`
- Create: `apps/api/tsconfig.json`
- Create: `apps/api/jest.config.js`
- Create: `apps/api/src/app.ts`
- Create: `apps/api/src/db.ts`
- Create: `apps/api/src/server.ts`
- Create: `apps/api/src/errors/AppError.ts`
- Create: `apps/api/src/errors/errorHandler.ts`
- Create: `apps/api/tests/helpers/testApp.ts`
- Test: `apps/api/tests/health.test.ts`

**Interfaces:**
- Produces: `createApp(): Express` (sem rotas de domínio ainda); `AppError` class; `errorHandler` middleware; `getTestApp()`, `setupTestDb()`, `teardownTestDb()` helpers — usados por todas as Tasks 13–24.

- [ ] **Step 1: Criar o scaffold do pacote `@fatia-certa/api`**

`apps/api/package.json`:
```json
{
  "name": "@fatia-certa/api",
  "version": "0.1.0",
  "private": true,
  "main": "dist/server.js",
  "scripts": {
    "dev": "ts-node-dev --respawn --transpile-only src/server.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js",
    "test": "jest --runInBand"
  },
  "dependencies": {
    "@fatia-certa/core": "workspace:*",
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "express-async-errors": "^3.1.1",
    "mongoose": "^8.4.0",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@types/cors": "^2.8.17",
    "@types/express": "^4.17.21",
    "@types/jest": "^29.5.12",
    "@types/node": "^20.14.2",
    "@types/supertest": "^6.0.2",
    "jest": "^29.7.0",
    "mongodb-memory-server": "^9.2.0",
    "supertest": "^6.3.4",
    "ts-jest": "^29.1.4",
    "ts-node-dev": "^2.0.0",
    "typescript": "^5.4.5"
  }
}
```

`apps/api/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "commonjs",
    "outDir": "dist",
    "rootDir": "src",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "forceConsistentCasingInFileNames": true
  },
  "include": ["src"]
}
```

`apps/api/jest.config.js`:
```js
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.ts'],
  testTimeout: 30000,
};
```

- [ ] **Step 2: Criar erros e middleware**

`apps/api/src/errors/AppError.ts`:
```ts
export class AppError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
    this.name = 'AppError';
  }
}
```

`apps/api/src/errors/errorHandler.ts`:
```ts
import { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from './AppError';

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'ValidationError', issues: err.issues });
    return;
  }
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  // eslint-disable-next-line no-console
  console.error(err);
  res.status(500).json({ error: 'InternalServerError' });
};
```

- [ ] **Step 3: Escrever o teste de saúde que falha**

`apps/api/tests/helpers/testApp.ts`:
```ts
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createApp } from '../../src/app';

export async function setupTestDb(): Promise<MongoMemoryServer> {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  return mongod;
}

export async function teardownTestDb(mongod: MongoMemoryServer): Promise<void> {
  await mongoose.disconnect();
  await mongod.stop();
}

export function getTestApp() {
  return createApp();
}
```

`apps/api/tests/health.test.ts`:
```ts
import request from 'supertest';
import { getTestApp } from './helpers/testApp';

describe('GET /health', () => {
  it('retorna status ok', async () => {
    const app = getTestApp();
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});
```

- [ ] **Step 4: Instalar dependências e confirmar que o teste falha**

Run: `pnpm install` (na raiz)
Run: `pnpm --filter @fatia-certa/api test -- health`
Expected: FAIL — `Cannot find module '../../src/app'`

- [ ] **Step 5: Implementar `app.ts`, `db.ts` e `server.ts`**

`apps/api/src/app.ts`:
```ts
import express, { Express } from 'express';
import cors from 'cors';
import 'express-async-errors';
import { errorHandler } from './errors/errorHandler';

export function createApp(): Express {
  const app = express();
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Rotas de domínio são registradas aqui pelas Tasks 13-24, sempre antes do errorHandler.

  app.use(errorHandler);
  return app;
}
```

`apps/api/src/db.ts`:
```ts
import mongoose from 'mongoose';

export async function connectDb(uri: string): Promise<void> {
  await mongoose.connect(uri);
}
```

`apps/api/src/server.ts`:
```ts
import 'dotenv/config';
import { createApp } from './app';
import { connectDb } from './db';

const PORT = Number(process.env.PORT ?? 4000);
const MONGO_URI = process.env.MONGO_URI ?? 'mongodb://localhost:27017/fatia-certa';

async function main() {
  await connectDb(MONGO_URI);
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

- [ ] **Step 6: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- health`
Expected: PASS

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "chore(api): scaffold Express app with health check"
```

---

## Task 13: CRUD de `FilamentType`

**Files:**
- Create: `apps/api/src/models/FilamentType.ts`
- Create: `apps/api/src/routes/filamentTypes.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/filamentTypes.test.ts`

**Interfaces:**
- Consumes: `AppError`, `getTestApp`, `setupTestDb`, `teardownTestDb` (Task 12).
- Produces: `FilamentTypeModel` (Mongoose model, collection `filamentTypes`) — consumido pelas Tasks 14, 20 e 22.

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/filamentTypes.test.ts`:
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
  await mongoose.connection.db.dropDatabase();
});

describe('FilamentType CRUD', () => {
  it('cria e lista tipos de filamento', async () => {
    const app = getTestApp();
    const createRes = await request(app).post('/api/filament-types').send({
      name: 'PLA Basic Preto Bambu',
      material: 'PLA',
      brand: 'Bambu Lab',
      color: 'Preto',
      replacementPricePerKg: 120,
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.name).toBe('PLA Basic Preto Bambu');

    const listRes = await request(app).get('/api/filament-types');
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
  });

  it('rejeita preço de reposição negativo', async () => {
    const app = getTestApp();
    const res = await request(app)
      .post('/api/filament-types')
      .send({ name: 'X', material: 'PLA', brand: 'Y', color: 'Z', replacementPricePerKg: -5 });
    expect(res.status).toBe(400);
  });

  it('atualiza e remove um tipo de filamento', async () => {
    const app = getTestApp();
    const createRes = await request(app).post('/api/filament-types').send({
      name: 'PETG Transparente',
      material: 'PETG',
      brand: 'Bambu Lab',
      color: 'Transparente',
      replacementPricePerKg: 140,
    });
    const id = createRes.body._id;

    const patchRes = await request(app).patch(`/api/filament-types/${id}`).send({ replacementPricePerKg: 150 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.replacementPricePerKg).toBe(150);

    const deleteRes = await request(app).delete(`/api/filament-types/${id}`);
    expect(deleteRes.status).toBe(204);

    const getRes = await request(app).get(`/api/filament-types/${id}`);
    expect(getRes.status).toBe(404);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- filamentTypes`
Expected: FAIL — rota `/api/filament-types` retorna 404

- [ ] **Step 3: Implementar model e rota**

`apps/api/src/models/FilamentType.ts`:
```ts
import { Schema, model } from 'mongoose';

const filamentTypeSchema = new Schema(
  {
    name: { type: String, required: true },
    material: { type: String, required: true },
    brand: { type: String, required: true },
    color: { type: String, required: true },
    replacementPricePerKg: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);

export const FilamentTypeModel = model('FilamentType', filamentTypeSchema, 'filamentTypes');
```

`apps/api/src/routes/filamentTypes.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { FilamentTypeModel } from '../models/FilamentType';
import { AppError } from '../errors/AppError';

const filamentTypeInput = z.object({
  name: z.string().min(1),
  material: z.string().min(1),
  brand: z.string().min(1),
  color: z.string().min(1),
  replacementPricePerKg: z.number().nonnegative(),
});

export const filamentTypesRouter = Router();

filamentTypesRouter.get('/', async (_req, res) => {
  const items = await FilamentTypeModel.find().sort({ name: 1 });
  res.json(items);
});

filamentTypesRouter.post('/', async (req, res) => {
  const data = filamentTypeInput.parse(req.body);
  const created = await FilamentTypeModel.create(data);
  res.status(201).json(created);
});

filamentTypesRouter.get('/:id', async (req, res) => {
  const item = await FilamentTypeModel.findById(req.params.id);
  if (!item) throw new AppError(404, 'FilamentType não encontrado');
  res.json(item);
});

filamentTypesRouter.patch('/:id', async (req, res) => {
  const data = filamentTypeInput.partial().parse(req.body);
  const updated = await FilamentTypeModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'FilamentType não encontrado');
  res.json(updated);
});

filamentTypesRouter.delete('/:id', async (req, res) => {
  const deleted = await FilamentTypeModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'FilamentType não encontrado');
  res.status(204).send();
});
```

Modify `apps/api/src/app.ts` — adicionar logo após `import { errorHandler } from './errors/errorHandler';`:
```ts
import { filamentTypesRouter } from './routes/filamentTypes';
```
E, dentro de `createApp()`, substituir o comentário `// Rotas de domínio são registradas aqui...` por:
```ts
  app.use('/api/filament-types', filamentTypesRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- filamentTypes`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add FilamentType CRUD endpoints"
```

---

## Task 14: CRUD de `FilamentSpool` + preço médio pago

**Files:**
- Create: `apps/api/src/models/FilamentSpool.ts`
- Create: `apps/api/src/routes/filamentSpools.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/filamentSpools.test.ts`

**Interfaces:**
- Consumes: `FilamentTypeModel` (Task 13).
- Produces: `FilamentSpoolModel`; `getWeightedAvgPricePaidPerKg(filamentTypeId: string): Promise<number>` — usado pela Task 22 (`services/pricingService.ts`).

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/filamentSpools.test.ts`:
```ts
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { getWeightedAvgPricePaidPerKg } from '../src/routes/filamentSpools';
import { FilamentSpoolModel } from '../src/models/FilamentSpool';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb(mongod);
});

afterEach(async () => {
  await mongoose.connection.db.dropDatabase();
});

describe('FilamentSpool CRUD', () => {
  it('cria um rolo com remainingG padrão igual ao peso comprado', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/filament-spools').send({
      filamentTypeId: new mongoose.Types.ObjectId().toString(),
      weightBoughtG: 1000,
      priceBoughtBRL: 90,
      purchaseDate: '2026-11-01',
    });
    expect(res.status).toBe(201);
    expect(res.body.remainingG).toBe(1000);
  });
});

describe('getWeightedAvgPricePaidPerKg', () => {
  it('calcula a média ponderada pelo peso entre vários rolos', async () => {
    const filamentTypeId = new mongoose.Types.ObjectId();
    await FilamentSpoolModel.create([
      { filamentTypeId, weightBoughtG: 1000, priceBoughtBRL: 90, purchaseDate: new Date(), remainingG: 1000 },
      { filamentTypeId, weightBoughtG: 1000, priceBoughtBRL: 130, purchaseDate: new Date(), remainingG: 1000 },
    ]);
    const avg = await getWeightedAvgPricePaidPerKg(filamentTypeId.toString());
    expect(avg).toBe(110);
  });

  it('retorna zero quando não há rolos daquele tipo', async () => {
    const avg = await getWeightedAvgPricePaidPerKg(new mongoose.Types.ObjectId().toString());
    expect(avg).toBe(0);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- filamentSpools`
Expected: FAIL — módulo/rota inexistentes

- [ ] **Step 3: Implementar model e rota**

`apps/api/src/models/FilamentSpool.ts`:
```ts
import { Schema, model, Types } from 'mongoose';

const filamentSpoolSchema = new Schema(
  {
    filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType', required: true },
    weightBoughtG: { type: Number, required: true, min: 1 },
    priceBoughtBRL: { type: Number, required: true, min: 0 },
    purchaseDate: { type: Date, required: true },
    remainingG: { type: Number, required: true, min: 0 },
  },
  { timestamps: true }
);

export const FilamentSpoolModel = model('FilamentSpool', filamentSpoolSchema, 'filamentSpools');
```

`apps/api/src/routes/filamentSpools.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { FilamentSpoolModel } from '../models/FilamentSpool';
import { AppError } from '../errors/AppError';

const filamentSpoolInput = z.object({
  filamentTypeId: z.string(),
  weightBoughtG: z.number().positive(),
  priceBoughtBRL: z.number().nonnegative(),
  purchaseDate: z.coerce.date(),
  remainingG: z.number().nonnegative().optional(),
});

export const filamentSpoolsRouter = Router();

filamentSpoolsRouter.get('/', async (_req, res) => {
  const items = await FilamentSpoolModel.find().sort({ purchaseDate: -1 });
  res.json(items);
});

filamentSpoolsRouter.post('/', async (req, res) => {
  const data = filamentSpoolInput.parse(req.body);
  const created = await FilamentSpoolModel.create({
    ...data,
    remainingG: data.remainingG ?? data.weightBoughtG,
  });
  res.status(201).json(created);
});

filamentSpoolsRouter.get('/:id', async (req, res) => {
  const item = await FilamentSpoolModel.findById(req.params.id);
  if (!item) throw new AppError(404, 'FilamentSpool não encontrado');
  res.json(item);
});

filamentSpoolsRouter.patch('/:id', async (req, res) => {
  const data = filamentSpoolInput.partial().parse(req.body);
  const updated = await FilamentSpoolModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'FilamentSpool não encontrado');
  res.json(updated);
});

filamentSpoolsRouter.delete('/:id', async (req, res) => {
  const deleted = await FilamentSpoolModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'FilamentSpool não encontrado');
  res.status(204).send();
});

export async function getWeightedAvgPricePaidPerKg(filamentTypeId: string): Promise<number> {
  const spools = await FilamentSpoolModel.find({ filamentTypeId });
  if (spools.length === 0) return 0;
  const totalWeightG = spools.reduce((sum, s) => sum + s.weightBoughtG, 0);
  const totalPaidBRL = spools.reduce((sum, s) => sum + s.priceBoughtBRL, 0);
  if (totalWeightG === 0) return 0;
  return (totalPaidBRL / totalWeightG) * 1000;
}
```

Modify `apps/api/src/app.ts` — adicionar import `import { filamentSpoolsRouter } from './routes/filamentSpools';` e, abaixo da linha de `filament-types`:
```ts
  app.use('/api/filament-spools', filamentSpoolsRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- filamentSpools`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add FilamentSpool CRUD and weighted average price helper"
```

---

## Task 15: CRUD de `MaintenanceItem` com defaults da A1+AMS Lite

**Files:**
- Create: `apps/api/src/models/MaintenanceItem.ts`
- Create: `apps/api/src/routes/maintenanceItems.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/maintenanceItems.test.ts`

**Interfaces:**
- Produces: `MaintenanceItemModel` — consumido pela Task 22.

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/maintenanceItems.test.ts`:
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
  await mongoose.connection.db.dropDatabase();
});

describe('MaintenanceItem', () => {
  it('popula os defaults da A1 + AMS Lite na primeira listagem', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/maintenance-items');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(7);
    expect(res.body.map((i: { name: string }) => i.name)).toContain('Bico (nozzle) 0.4mm');
  });

  it('não duplica os defaults numa segunda listagem', async () => {
    const app = getTestApp();
    await request(app).get('/api/maintenance-items');
    const res = await request(app).get('/api/maintenance-items');
    expect(res.body).toHaveLength(7);
  });

  it('permite editar o custo e a vida útil de um item', async () => {
    const app = getTestApp();
    const listRes = await request(app).get('/api/maintenance-items');
    const id = listRes.body[0]._id;
    const patchRes = await request(app).patch(`/api/maintenance-items/${id}`).send({ lifespanHours: 999 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.lifespanHours).toBe(999);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- maintenanceItems`
Expected: FAIL — rota inexistente

- [ ] **Step 3: Implementar model e rota**

`apps/api/src/models/MaintenanceItem.ts`:
```ts
import { Schema, model } from 'mongoose';

const maintenanceItemSchema = new Schema(
  {
    name: { type: String, required: true },
    category: { type: String, enum: ['printer', 'ams'], required: true },
    replacementCostBRL: { type: Number, required: true, min: 0 },
    lifespanHours: { type: Number, required: true, min: 1 },
  },
  { timestamps: true }
);

export const MaintenanceItemModel = model('MaintenanceItem', maintenanceItemSchema, 'maintenanceItems');
```

`apps/api/src/routes/maintenanceItems.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { MaintenanceItemModel } from '../models/MaintenanceItem';
import { AppError } from '../errors/AppError';

// Valores de referência para a Bambu Lab A1 + AMS Lite de fábrica (spec §8) — editáveis.
const DEFAULT_MAINTENANCE_ITEMS = [
  { name: 'Bico (nozzle) 0.4mm', category: 'printer', replacementCostBRL: 25, lifespanHours: 250 },
  { name: 'Hotend completo', category: 'printer', replacementCostBRL: 180, lifespanHours: 1000 },
  { name: 'Tubo PTFE', category: 'printer', replacementCostBRL: 40, lifespanHours: 500 },
  { name: 'Correias XY', category: 'printer', replacementCostBRL: 60, lifespanHours: 2000 },
  { name: 'Chapa PEI', category: 'printer', replacementCostBRL: 150, lifespanHours: 300 },
  { name: 'Rodas de alimentação do AMS Lite (4x)', category: 'ams', replacementCostBRL: 90, lifespanHours: 1500 },
  { name: 'Lubrificação dos trilhos', category: 'printer', replacementCostBRL: 15, lifespanHours: 400 },
];

const maintenanceItemInput = z.object({
  name: z.string().min(1),
  category: z.enum(['printer', 'ams']),
  replacementCostBRL: z.number().nonnegative(),
  lifespanHours: z.number().positive(),
});

export const maintenanceItemsRouter = Router();

maintenanceItemsRouter.get('/', async (_req, res) => {
  const count = await MaintenanceItemModel.countDocuments();
  if (count === 0) {
    await MaintenanceItemModel.insertMany(DEFAULT_MAINTENANCE_ITEMS);
  }
  const items = await MaintenanceItemModel.find().sort({ name: 1 });
  res.json(items);
});

maintenanceItemsRouter.post('/', async (req, res) => {
  const data = maintenanceItemInput.parse(req.body);
  const created = await MaintenanceItemModel.create(data);
  res.status(201).json(created);
});

maintenanceItemsRouter.patch('/:id', async (req, res) => {
  const data = maintenanceItemInput.partial().parse(req.body);
  const updated = await MaintenanceItemModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'MaintenanceItem não encontrado');
  res.json(updated);
});

maintenanceItemsRouter.delete('/:id', async (req, res) => {
  const deleted = await MaintenanceItemModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'MaintenanceItem não encontrado');
  res.status(204).send();
});
```

Modify `apps/api/src/app.ts` — adicionar import e, abaixo das rotas anteriores:
```ts
  app.use('/api/maintenance-items', maintenanceItemsRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- maintenanceItems`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add MaintenanceItem CRUD with A1+AMS Lite defaults"
```

---

## Task 16: CRUD de `PrinterAsset`

**Files:**
- Create: `apps/api/src/models/PrinterAsset.ts`
- Create: `apps/api/src/routes/printerAssets.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/printerAssets.test.ts`

**Interfaces:**
- Produces: `PrinterAssetModel` — consumido pela Task 22.

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/printerAssets.test.ts`:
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
  await mongoose.connection.db.dropDatabase();
});

describe('PrinterAsset CRUD', () => {
  it('não tem defaults — lista vazia até o usuário cadastrar', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/printer-assets');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('cria um ativo de impressora', async () => {
    const app = getTestApp();
    const res = await request(app)
      .post('/api/printer-assets')
      .send({ name: 'Bambu Lab A1 + AMS Lite', purchasePriceBRL: 4000, lifespanHours: 4000 });
    expect(res.status).toBe(201);
    expect(res.body.name).toBe('Bambu Lab A1 + AMS Lite');
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- printerAssets`
Expected: FAIL — rota inexistente

- [ ] **Step 3: Implementar model e rota**

`apps/api/src/models/PrinterAsset.ts`:
```ts
import { Schema, model } from 'mongoose';

const printerAssetSchema = new Schema(
  {
    name: { type: String, required: true },
    purchasePriceBRL: { type: Number, required: true, min: 0 },
    lifespanHours: { type: Number, required: true, min: 1 },
  },
  { timestamps: true }
);

export const PrinterAssetModel = model('PrinterAsset', printerAssetSchema, 'printerAssets');
```

`apps/api/src/routes/printerAssets.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { PrinterAssetModel } from '../models/PrinterAsset';
import { AppError } from '../errors/AppError';

const printerAssetInput = z.object({
  name: z.string().min(1),
  purchasePriceBRL: z.number().nonnegative(),
  lifespanHours: z.number().positive(),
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

Modify `apps/api/src/app.ts` — adicionar import e:
```ts
  app.use('/api/printer-assets', printerAssetsRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- printerAssets`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add PrinterAsset CRUD endpoints"
```

---

## Task 17: `EnergyConfig` (singleton com defaults)

**Files:**
- Create: `apps/api/src/models/EnergyConfig.ts`
- Create: `apps/api/src/services/energyConfigService.ts`
- Create: `apps/api/src/routes/energyConfig.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/energyConfig.test.ts`

**Interfaces:**
- Produces: `EnergyConfigModel`; `getOrCreateEnergyConfig(): Promise<EnergyConfigDoc>` — usado pela Task 22 (`services/pricingService.ts`).

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/energyConfig.test.ts`:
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
  await mongoose.connection.db.dropDatabase();
});

describe('EnergyConfig', () => {
  it('cria valores default na primeira leitura', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/energy-config');
    expect(res.status).toBe(200);
    expect(res.body.currentFlag).toBe('verde');
    expect(res.body.printerAveragePowerW).toBe(150);
  });

  it('permite atualizar a tarifa e a bandeira', async () => {
    const app = getTestApp();
    await request(app).get('/api/energy-config');
    const putRes = await request(app)
      .put('/api/energy-config')
      .send({ tariffPerKwhBRL: 0.95, currentFlag: 'vermelha1' });
    expect(putRes.status).toBe(200);
    expect(putRes.body.tariffPerKwhBRL).toBe(0.95);
    expect(putRes.body.currentFlag).toBe('vermelha1');
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- energyConfig`
Expected: FAIL — rota inexistente

- [ ] **Step 3: Implementar model, serviço e rota**

`apps/api/src/models/EnergyConfig.ts`:
```ts
import { Schema, model } from 'mongoose';

const energyConfigSchema = new Schema({
  _id: { type: String, default: 'singleton' },
  tariffPerKwhBRL: { type: Number, required: true, min: 0 },
  currentFlag: { type: String, enum: ['verde', 'amarela', 'vermelha1', 'vermelha2'], required: true },
  flagSurchargePer100KwhBRL: {
    verde: { type: Number, required: true },
    amarela: { type: Number, required: true },
    vermelha1: { type: Number, required: true },
    vermelha2: { type: Number, required: true },
  },
  printerAveragePowerW: { type: Number, required: true, min: 1 },
});

export const EnergyConfigModel = model('EnergyConfig', energyConfigSchema, 'energyConfig');
```

`apps/api/src/services/energyConfigService.ts`:
```ts
import { EnergyConfigModel } from '../models/EnergyConfig';

// Valores de referência (spec §8) — o usuário deve confirmar a tarifa da
// própria distribuidora e a bandeira vigente na conta de luz do mês.
const DEFAULT_ENERGY_CONFIG = {
  _id: 'singleton',
  tariffPerKwhBRL: 0.85,
  currentFlag: 'verde' as const,
  flagSurchargePer100KwhBRL: { verde: 0, amarela: 2.0, vermelha1: 4.5, vermelha2: 7.9 },
  printerAveragePowerW: 150,
};

export async function getOrCreateEnergyConfig() {
  const existing = await EnergyConfigModel.findById('singleton');
  if (existing) return existing;
  return EnergyConfigModel.create(DEFAULT_ENERGY_CONFIG);
}
```

`apps/api/src/routes/energyConfig.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { EnergyConfigModel } from '../models/EnergyConfig';
import { getOrCreateEnergyConfig } from '../services/energyConfigService';

const energyConfigInput = z
  .object({
    tariffPerKwhBRL: z.number().nonnegative(),
    currentFlag: z.enum(['verde', 'amarela', 'vermelha1', 'vermelha2']),
    flagSurchargePer100KwhBRL: z.object({
      verde: z.number().nonnegative(),
      amarela: z.number().nonnegative(),
      vermelha1: z.number().nonnegative(),
      vermelha2: z.number().nonnegative(),
    }),
    printerAveragePowerW: z.number().positive(),
  })
  .partial();

export const energyConfigRouter = Router();

energyConfigRouter.get('/', async (_req, res) => {
  const config = await getOrCreateEnergyConfig();
  res.json(config);
});

energyConfigRouter.put('/', async (req, res) => {
  const data = energyConfigInput.parse(req.body);
  await getOrCreateEnergyConfig();
  const updated = await EnergyConfigModel.findByIdAndUpdate('singleton', data, { new: true });
  res.json(updated);
});
```

Modify `apps/api/src/app.ts` — adicionar import e:
```ts
  app.use('/api/energy-config', energyConfigRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- energyConfig`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add EnergyConfig singleton with tariff-flag defaults"
```

---

## Task 18: `FiscalConfig` (singleton com defaults)

**Files:**
- Create: `apps/api/src/models/FiscalConfig.ts`
- Create: `apps/api/src/services/fiscalConfigService.ts`
- Create: `apps/api/src/routes/fiscalConfig.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/fiscalConfig.test.ts`

**Interfaces:**
- Produces: `FiscalConfigModel`; `getOrCreateFiscalConfig(): Promise<FiscalConfigDoc>`; `toCoreFiscalConfig(doc): FiscalConfig` (converte `revenueUpToBRL: null` → `Infinity` para o `@fatia-certa/core`) — ambos usados pela Task 22.

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/fiscalConfig.test.ts`:
```ts
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { toCoreFiscalConfig } from '../src/services/fiscalConfigService';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb(mongod);
});

afterEach(async () => {
  await mongoose.connection.db.dropDatabase();
});

describe('FiscalConfig', () => {
  it('cria valores default na primeira leitura', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/fiscal-config');
    expect(res.status).toBe(200);
    expect(res.body.mei.dasMonthlyBRL).toBe(76);
    expect(res.body.simples.brackets).toHaveLength(3);
  });

  it('permite atualizar o valor do DAS', async () => {
    const app = getTestApp();
    await request(app).get('/api/fiscal-config');
    const putRes = await request(app).put('/api/fiscal-config').send({ mei: { dasMonthlyBRL: 80, annualRevenueLimitBRL: 81000 } });
    expect(putRes.status).toBe(200);
    expect(putRes.body.mei.dasMonthlyBRL).toBe(80);
  });
});

describe('toCoreFiscalConfig', () => {
  it('converte revenueUpToBRL nulo para Infinity', () => {
    const converted = toCoreFiscalConfig({
      mei: { dasMonthlyBRL: 76, annualRevenueLimitBRL: 81000 },
      simples: {
        brackets: [
          { revenueUpToBRL: 180000, effectiveRatePercent: 0.06 },
          { revenueUpToBRL: null, effectiveRatePercent: 0.135 },
        ],
      },
    } as never);
    expect(converted.simples.brackets[1].revenueUpToBRL).toBe(Infinity);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- fiscalConfig`
Expected: FAIL — rota/serviço inexistentes

- [ ] **Step 3: Implementar model, serviço e rota**

`apps/api/src/models/FiscalConfig.ts`:
```ts
import { Schema, model } from 'mongoose';

const simplesBracketSchema = new Schema(
  {
    revenueUpToBRL: { type: Number, default: null },
    effectiveRatePercent: { type: Number, required: true, min: 0, max: 1 },
  },
  { _id: false }
);

const fiscalConfigSchema = new Schema({
  _id: { type: String, default: 'singleton' },
  mei: {
    dasMonthlyBRL: { type: Number, required: true, min: 0 },
    annualRevenueLimitBRL: { type: Number, required: true, min: 0 },
  },
  simples: {
    brackets: { type: [simplesBracketSchema], required: true },
  },
  atualizadoEm: { type: Date, required: true },
});

export const FiscalConfigModel = model('FiscalConfig', fiscalConfigSchema, 'fiscalConfig');
```

`apps/api/src/services/fiscalConfigService.ts`:
```ts
import { FiscalConfig as CoreFiscalConfig } from '@fatia-certa/core';
import { FiscalConfigModel } from '../models/FiscalConfig';

// Valores de referência — o usuário deve confirmar com um contador antes de decidir o regime.
const DEFAULT_FISCAL_CONFIG = {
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
};

export async function getOrCreateFiscalConfig() {
  const existing = await FiscalConfigModel.findById('singleton');
  if (existing) return existing;
  return FiscalConfigModel.create(DEFAULT_FISCAL_CONFIG);
}

interface RawBracket {
  revenueUpToBRL: number | null;
  effectiveRatePercent: number;
}
interface RawFiscalConfig {
  mei: { dasMonthlyBRL: number; annualRevenueLimitBRL: number };
  simples: { brackets: RawBracket[] };
}

export function toCoreFiscalConfig(doc: RawFiscalConfig): CoreFiscalConfig {
  return {
    mei: doc.mei,
    simples: {
      brackets: doc.simples.brackets.map((b) => ({
        revenueUpToBRL: b.revenueUpToBRL === null ? Infinity : b.revenueUpToBRL,
        effectiveRatePercent: b.effectiveRatePercent,
      })),
    },
  };
}
```

`apps/api/src/routes/fiscalConfig.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { FiscalConfigModel } from '../models/FiscalConfig';
import { getOrCreateFiscalConfig } from '../services/fiscalConfigService';

const fiscalConfigInput = z
  .object({
    mei: z.object({
      dasMonthlyBRL: z.number().nonnegative(),
      annualRevenueLimitBRL: z.number().nonnegative(),
    }),
    simples: z.object({
      brackets: z.array(
        z.object({
          revenueUpToBRL: z.number().nullable(),
          effectiveRatePercent: z.number().min(0).max(1),
        })
      ),
    }),
  })
  .partial();

export const fiscalConfigRouter = Router();

fiscalConfigRouter.get('/', async (_req, res) => {
  const config = await getOrCreateFiscalConfig();
  res.json(config);
});

fiscalConfigRouter.put('/', async (req, res) => {
  const data = fiscalConfigInput.parse(req.body);
  await getOrCreateFiscalConfig();
  const updated = await FiscalConfigModel.findByIdAndUpdate('singleton', data, { new: true });
  res.json(updated);
});
```

Modify `apps/api/src/app.ts` — adicionar import e:
```ts
  app.use('/api/fiscal-config', fiscalConfigRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- fiscalConfig`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add FiscalConfig singleton with MEI/Simples defaults"
```

---

## Task 19: CRUD de `Channel`

**Files:**
- Create: `apps/api/src/models/Channel.ts`
- Create: `apps/api/src/routes/channels.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/channels.test.ts`

**Interfaces:**
- Produces: `ChannelModel` — consumido pela Task 22.

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/channels.test.ts`:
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
  await mongoose.connection.db.dropDatabase();
});

describe('Channel CRUD', () => {
  it('cria um canal de marketplace com taxas', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/channels').send({
      name: 'Mercado Livre',
      type: 'marketplace',
      feePercent: 0.12,
      fixedFeeBRL: 5,
      paymentFeePercent: 0.03,
      requiresInvoice: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.type).toBe('marketplace');
  });

  it('cria um canal pessoal sem taxas', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/channels').send({
      name: 'Amigo/Família',
      type: 'pessoal',
      feePercent: 0,
      fixedFeeBRL: 0,
      paymentFeePercent: 0,
      requiresInvoice: false,
    });
    expect(res.status).toBe(201);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- channels`
Expected: FAIL — rota inexistente

- [ ] **Step 3: Implementar model e rota**

`apps/api/src/models/Channel.ts`:
```ts
import { Schema, model } from 'mongoose';

const channelSchema = new Schema(
  {
    name: { type: String, required: true },
    type: { type: String, enum: ['marketplace', 'pessoal', 'b2b'], required: true },
    feePercent: { type: Number, required: true, min: 0, max: 1 },
    fixedFeeBRL: { type: Number, required: true, min: 0 },
    paymentFeePercent: { type: Number, required: true, min: 0, max: 1 },
    requiresInvoice: { type: Boolean, required: true },
  },
  { timestamps: true }
);

export const ChannelModel = model('Channel', channelSchema, 'channels');
```

`apps/api/src/routes/channels.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { ChannelModel } from '../models/Channel';
import { AppError } from '../errors/AppError';

const channelInput = z.object({
  name: z.string().min(1),
  type: z.enum(['marketplace', 'pessoal', 'b2b']),
  feePercent: z.number().min(0).max(1),
  fixedFeeBRL: z.number().nonnegative(),
  paymentFeePercent: z.number().min(0).max(1),
  requiresInvoice: z.boolean(),
});

export const channelsRouter = Router();

channelsRouter.get('/', async (_req, res) => {
  const items = await ChannelModel.find().sort({ name: 1 });
  res.json(items);
});

channelsRouter.post('/', async (req, res) => {
  const data = channelInput.parse(req.body);
  const created = await ChannelModel.create(data);
  res.status(201).json(created);
});

channelsRouter.patch('/:id', async (req, res) => {
  const data = channelInput.partial().parse(req.body);
  const updated = await ChannelModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'Channel não encontrado');
  res.json(updated);
});

channelsRouter.delete('/:id', async (req, res) => {
  const deleted = await ChannelModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'Channel não encontrado');
  res.status(204).send();
});
```

Modify `apps/api/src/app.ts` — adicionar import e:
```ts
  app.use('/api/channels', channelsRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- channels`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add Channel CRUD endpoints"
```

---

## Task 20: CRUD de `PrintableModel`

**Files:**
- Create: `apps/api/src/models/PrintableModel.ts`
- Create: `apps/api/src/routes/printableModels.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/printableModels.test.ts`

**Interfaces:**
- Consumes: `FilamentTypeModel` (Task 13, só como referência).
- Produces: `PrintableModelModel` (collection `models`) — consumido pelas Tasks 21 e 22.

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/printableModels.test.ts`:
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
  await mongoose.connection.db.dropDatabase();
});

describe('PrintableModel CRUD', () => {
  it('cria um modelo com uso de filamento multicolor', async () => {
    const app = getTestApp();
    const t1 = new mongoose.Types.ObjectId().toString();
    const t2 = new mongoose.Types.ObjectId().toString();
    const res = await request(app).post('/api/printable-models').send({
      name: 'Vaso geométrico',
      filamentUsages: [
        { filamentTypeId: t1, grams: 80 },
        { filamentTypeId: t2, grams: 20 },
      ],
      printTimeMinutes: 180,
      postProcessingMinutes: 10,
      category: 'decoração',
    });
    expect(res.status).toBe(201);
    expect(res.body.filamentUsages).toHaveLength(2);
  });

  it('rejeita um modelo sem nenhum uso de filamento', async () => {
    const app = getTestApp();
    const res = await request(app).post('/api/printable-models').send({
      name: 'Vazio',
      filamentUsages: [],
      printTimeMinutes: 60,
    });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- printableModels`
Expected: FAIL — rota inexistente

- [ ] **Step 3: Implementar model e rota**

`apps/api/src/models/PrintableModel.ts`:
```ts
import { Schema, model } from 'mongoose';

const filamentUsageSchema = new Schema(
  {
    filamentTypeId: { type: Schema.Types.ObjectId, ref: 'FilamentType', required: true },
    grams: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const printableModelSchema = new Schema(
  {
    name: { type: String, required: true },
    sourceUrl: { type: String },
    filamentUsages: { type: [filamentUsageSchema], required: true },
    printTimeMinutes: { type: Number, required: true, min: 1 },
    postProcessingMinutes: { type: Number, required: true, min: 0, default: 0 },
    category: { type: String },
  },
  { timestamps: true }
);

export const PrintableModelModel = model('PrintableModel', printableModelSchema, 'models');
```

`apps/api/src/routes/printableModels.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { PrintableModelModel } from '../models/PrintableModel';
import { AppError } from '../errors/AppError';

const printableModelInput = z.object({
  name: z.string().min(1),
  sourceUrl: z.string().optional(),
  filamentUsages: z
    .array(z.object({ filamentTypeId: z.string(), grams: z.number().nonnegative() }))
    .min(1, 'Informe ao menos um uso de filamento'),
  printTimeMinutes: z.number().positive(),
  postProcessingMinutes: z.number().nonnegative().optional(),
  category: z.string().optional(),
});

export const printableModelsRouter = Router();

printableModelsRouter.get('/', async (_req, res) => {
  const items = await PrintableModelModel.find().sort({ name: 1 });
  res.json(items);
});

printableModelsRouter.post('/', async (req, res) => {
  const data = printableModelInput.parse(req.body);
  const created = await PrintableModelModel.create(data);
  res.status(201).json(created);
});

printableModelsRouter.get('/:id', async (req, res) => {
  const item = await PrintableModelModel.findById(req.params.id);
  if (!item) throw new AppError(404, 'PrintableModel não encontrado');
  res.json(item);
});

printableModelsRouter.patch('/:id', async (req, res) => {
  const data = printableModelInput.partial().parse(req.body);
  const updated = await PrintableModelModel.findByIdAndUpdate(req.params.id, data, { new: true });
  if (!updated) throw new AppError(404, 'PrintableModel não encontrado');
  res.json(updated);
});

printableModelsRouter.delete('/:id', async (req, res) => {
  const deleted = await PrintableModelModel.findByIdAndDelete(req.params.id);
  if (!deleted) throw new AppError(404, 'PrintableModel não encontrado');
  res.status(204).send();
});
```

Modify `apps/api/src/app.ts` — adicionar import e:
```ts
  app.use('/api/printable-models', printableModelsRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- printableModels`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add PrintableModel CRUD endpoints"
```

---

## Task 21: CRUD de `PrintJob` (entrada manual) + taxa de falha real

**Files:**
- Create: `apps/api/src/models/PrintJob.ts`
- Create: `apps/api/src/routes/printJobs.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/printJobs.test.ts`

**Interfaces:**
- Consumes: `PrintableModelModel` (Task 20).
- Produces: `PrintJobModel`; `getFailureRatePercent(modelId: string): Promise<number>` — usado pela Task 22.

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/printJobs.test.ts`:
```ts
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { getFailureRatePercent } from '../src/routes/printJobs';
import { PrintJobModel } from '../src/models/PrintJob';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb(mongod);
});

afterEach(async () => {
  await mongoose.connection.db.dropDatabase();
});

describe('PrintJob', () => {
  it('registra uma impressão manual', async () => {
    const app = getTestApp();
    const modelId = new mongoose.Types.ObjectId().toString();
    const res = await request(app).post('/api/print-jobs').send({
      modelId,
      actualPrintTimeMinutes: 190,
      success: true,
    });
    expect(res.status).toBe(201);
    expect(res.body.source).toBe('manual');
  });
});

describe('getFailureRatePercent', () => {
  it('retorna 0 quando não há histórico', async () => {
    const rate = await getFailureRatePercent(new mongoose.Types.ObjectId().toString());
    expect(rate).toBe(0);
  });

  it('calcula a fração de falhas sobre o total de tentativas', async () => {
    const modelId = new mongoose.Types.ObjectId();
    await PrintJobModel.create([
      { modelId, source: 'manual', actualPrintTimeMinutes: 180, success: true, date: new Date() },
      { modelId, source: 'manual', actualPrintTimeMinutes: 180, success: false, failureReason: 'spaghetti', date: new Date() },
      { modelId, source: 'manual', actualPrintTimeMinutes: 180, success: true, date: new Date() },
      { modelId, source: 'manual', actualPrintTimeMinutes: 180, success: true, date: new Date() },
    ]);
    const rate = await getFailureRatePercent(modelId.toString());
    expect(rate).toBe(0.25);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- printJobs`
Expected: FAIL — rota/função inexistentes

- [ ] **Step 3: Implementar model e rota**

`apps/api/src/models/PrintJob.ts`:
```ts
import { Schema, model, Types } from 'mongoose';

const filamentUsageSchema = new Schema(
  { filamentTypeId: { type: Types.ObjectId, ref: 'FilamentType' }, grams: { type: Number, min: 0 } },
  { _id: false }
);

const printJobSchema = new Schema({
  modelId: { type: Types.ObjectId, ref: 'PrintableModel', required: true },
  source: { type: String, enum: ['manual', 'upload', 'mqtt'], default: 'manual' },
  actualPrintTimeMinutes: { type: Number, required: true, min: 0 },
  actualFilamentUsages: { type: [filamentUsageSchema], default: [] },
  success: { type: Boolean, required: true },
  failureReason: { type: String },
  date: { type: Date, default: Date.now },
});

export const PrintJobModel = model('PrintJob', printJobSchema, 'printJobs');
```

`apps/api/src/routes/printJobs.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { PrintJobModel } from '../models/PrintJob';

const printJobInput = z.object({
  modelId: z.string(),
  source: z.enum(['manual', 'upload', 'mqtt']).optional(),
  actualPrintTimeMinutes: z.number().nonnegative(),
  actualFilamentUsages: z.array(z.object({ filamentTypeId: z.string(), grams: z.number().nonnegative() })).optional(),
  success: z.boolean(),
  failureReason: z.string().optional(),
  date: z.coerce.date().optional(),
});

export const printJobsRouter = Router();

printJobsRouter.get('/', async (req, res) => {
  const filter = req.query.modelId ? { modelId: req.query.modelId } : {};
  const items = await PrintJobModel.find(filter).sort({ date: -1 });
  res.json(items);
});

printJobsRouter.post('/', async (req, res) => {
  const data = printJobInput.parse(req.body);
  const created = await PrintJobModel.create({ ...data, source: data.source ?? 'manual' });
  res.status(201).json(created);
});

export async function getFailureRatePercent(modelId: string): Promise<number> {
  const jobs = await PrintJobModel.find({ modelId });
  if (jobs.length === 0) return 0;
  const failures = jobs.filter((j) => !j.success).length;
  return failures / jobs.length;
}
```

Modify `apps/api/src/app.ts` — adicionar import e:
```ts
  app.use('/api/print-jobs', printJobsRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- printJobs`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add PrintJob manual entry and real failure rate calculation"
```

---

## Task 22: Endpoint de cotação de preço (`POST /api/pricing/quote`)

**Files:**
- Create: `apps/api/src/models/Sale.ts`
- Create: `apps/api/src/services/pricingService.ts`
- Create: `apps/api/src/routes/pricing.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/pricing.test.ts`

**Interfaces:**
- Consumes: `PrintableModelModel` (Task 20), `FilamentTypeModel` (Task 13), `getWeightedAvgPricePaidPerKg` (Task 14), `getOrCreateEnergyConfig` (Task 17), `getOrCreateFiscalConfig`/`toCoreFiscalConfig` (Task 18), `MaintenanceItemModel` (Task 15), `PrinterAssetModel` (Task 16), `ChannelModel` (Task 19), `getFailureRatePercent` (Task 21), `calculateCostBreakdown`/`compareFiscalRegimes` (Tasks 7, 9).
- Produces: `SaleModel`; `getTrailing12MonthRevenueBRL(): Promise<number>`; `buildCostBreakdownForModel(modelId: string): Promise<CostBreakdown>` — ambos usados pela Task 23.

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/pricing.test.ts`:
```ts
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
  await mongoose.connection.db.dropDatabase();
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
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- pricing`
Expected: FAIL — rota inexistente

- [ ] **Step 3: Implementar model `Sale`, serviço e rota**

`apps/api/src/models/Sale.ts`:
```ts
import { Schema, model, Types } from 'mongoose';

const saleSchema = new Schema({
  modelId: { type: Types.ObjectId, ref: 'PrintableModel', required: true },
  channelId: { type: Types.ObjectId, ref: 'Channel', required: true },
  quantity: { type: Number, required: true, min: 1 },
  priceBRL: { type: Number, required: true, min: 0 },
  saleDate: { type: Date, default: Date.now },
  fiscalRegimeAtSale: { type: String, enum: ['pf', 'mei', 'simples'], required: true },
  costBreakdown: { type: Schema.Types.Mixed, required: true },
  reserveContributions: {
    filamentReserveBRL: { type: Number, required: true },
    maintenanceReserveBRL: { type: Number, required: true },
  },
});

export const SaleModel = model('Sale', saleSchema, 'sales');

export async function getTrailing12MonthRevenueBRL(): Promise<number> {
  const since = new Date();
  since.setFullYear(since.getFullYear() - 1);
  const sales = await SaleModel.find({ saleDate: { $gte: since } });
  return sales.reduce((sum, s) => sum + s.priceBRL * s.quantity, 0);
}
```

`apps/api/src/services/pricingService.ts`:
```ts
import { calculateCostBreakdown, CostBreakdown, FilamentTypeCostInfo } from '@fatia-certa/core';
import { PrintableModelModel } from '../models/PrintableModel';
import { FilamentTypeModel } from '../models/FilamentType';
import { MaintenanceItemModel } from '../models/MaintenanceItem';
import { PrinterAssetModel } from '../models/PrinterAsset';
import { getWeightedAvgPricePaidPerKg } from '../routes/filamentSpools';
import { getOrCreateEnergyConfig } from './energyConfigService';
import { getFailureRatePercent } from '../routes/printJobs';
import { AppError } from '../errors/AppError';

export interface BuildCostBreakdownOptions {
  laborCostPerHourBRL: number;
  packagingCostBRL: number;
}

export async function buildCostBreakdownForModel(
  modelId: string,
  options: BuildCostBreakdownOptions
): Promise<CostBreakdown> {
  const printableModel = await PrintableModelModel.findById(modelId);
  if (!printableModel) throw new AppError(404, 'PrintableModel não encontrado');

  const printerAssets = await PrinterAssetModel.find();
  if (printerAssets.length === 0) {
    throw new AppError(
      400,
      'Configure ao menos um ativo de impressora (ex.: Bambu Lab A1 + AMS Lite) antes de cotar preços'
    );
  }

  const filamentTypesById = new Map<string, FilamentTypeCostInfo>();
  for (const usage of printableModel.filamentUsages) {
    const id = usage.filamentTypeId.toString();
    if (filamentTypesById.has(id)) continue;
    const filamentType = await FilamentTypeModel.findById(id);
    if (!filamentType) throw new AppError(404, `FilamentType ${id} não encontrado`);
    const weightedAvgPricePaidPerKg = await getWeightedAvgPricePaidPerKg(id);
    filamentTypesById.set(id, {
      replacementPricePerKg: filamentType.replacementPricePerKg,
      weightedAvgPricePaidPerKg,
    });
  }

  const energyConfig = await getOrCreateEnergyConfig();
  const maintenanceItems = await MaintenanceItemModel.find();
  const failureRatePercent = await getFailureRatePercent(modelId);

  return calculateCostBreakdown({
    filamentUsages: printableModel.filamentUsages.map((u) => ({
      filamentTypeId: u.filamentTypeId.toString(),
      grams: u.grams,
    })),
    filamentTypesById,
    printTimeMinutes: printableModel.printTimeMinutes,
    postProcessingMinutes: printableModel.postProcessingMinutes,
    laborCostPerHourBRL: options.laborCostPerHourBRL,
    packagingCostBRL: options.packagingCostBRL,
    failureRatePercent,
    energyConfig,
    maintenanceItems,
    printerAssets,
  });
}
```

`apps/api/src/routes/pricing.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { compareFiscalRegimes } from '@fatia-certa/core';
import { ChannelModel } from '../models/Channel';
import { getTrailing12MonthRevenueBRL } from '../models/Sale';
import { getOrCreateFiscalConfig, toCoreFiscalConfig } from '../services/fiscalConfigService';
import { buildCostBreakdownForModel } from '../services/pricingService';
import { AppError } from '../errors/AppError';

const pricingQuoteInput = z.object({
  modelId: z.string(),
  channelId: z.string(),
  desiredProfitBRL: z.number().nonnegative(),
  laborCostPerHourBRL: z.number().nonnegative(),
  packagingCostBRL: z.number().nonnegative(),
  estimatedSalesPerMonth: z.number().positive(),
});

export const pricingRouter = Router();

pricingRouter.post('/quote', async (req, res) => {
  const data = pricingQuoteInput.parse(req.body);

  const channel = await ChannelModel.findById(data.channelId);
  if (!channel) throw new AppError(404, 'Channel não encontrado');

  const costBreakdown = await buildCostBreakdownForModel(data.modelId, {
    laborCostPerHourBRL: data.laborCostPerHourBRL,
    packagingCostBRL: data.packagingCostBRL,
  });

  const fiscalConfigDoc = await getOrCreateFiscalConfig();
  const trailing12MonthRevenueBRL = await getTrailing12MonthRevenueBRL();

  const fiscalCompare = compareFiscalRegimes({
    totalCostReplacementBRL: costBreakdown.totalCostReplacementBRL,
    desiredProfitBRL: data.desiredProfitBRL,
    channel: {
      feePercent: channel.feePercent,
      fixedFeeBRL: channel.fixedFeeBRL,
      paymentFeePercent: channel.paymentFeePercent,
    },
    fiscalConfig: toCoreFiscalConfig(fiscalConfigDoc),
    estimatedSalesPerMonth: data.estimatedSalesPerMonth,
    trailing12MonthRevenueBRL,
  });

  res.json({ costBreakdown, fiscalCompare });
});
```

Modify `apps/api/src/app.ts` — adicionar import e:
```ts
  app.use('/api/pricing', pricingRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- pricing`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add pricing quote endpoint orchestrating core engine"
```

---

## Task 23: Endpoint de venda (`POST /api/sales`) + crédito nas reservas

**Files:**
- Create: `apps/api/src/models/ReserveLedgerEntry.ts`
- Create: `apps/api/src/routes/sales.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/sales.test.ts`

**Interfaces:**
- Consumes: `buildCostBreakdownForModel` (Task 22), `SaleModel`/`getTrailing12MonthRevenueBRL` (Task 22), `ChannelModel` (Task 19), `getOrCreateFiscalConfig`/`toCoreFiscalConfig` (Task 18), `solvePrice`/`calculateReserveContributions` (Tasks 8, 10).
- Produces: `ReserveLedgerEntryModel` — consumido pela Task 24.

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/sales.test.ts`:
```ts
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
  await mongoose.connection.db.dropDatabase();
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
      quantity: 1,
      fiscalRegime: 'pf',
      desiredProfitBRL: 10,
      laborCostPerHourBRL: 20,
      packagingCostBRL: 2,
      estimatedSalesPerMonth: 15,
    });

    expect(res.status).toBe(201);
    expect(res.body.priceBRL).toBeGreaterThan(0);
    expect(res.body.reserveContributions.filamentReserveBRL).toBe(6);
    expect(res.body.reserveContributions.maintenanceReserveBRL).toBe(0.64);

    const ledgerEntries = await ReserveLedgerEntryModel.find({ relatedSaleId: res.body._id });
    expect(ledgerEntries).toHaveLength(2);
    expect(ledgerEntries.map((e) => e.reserveType).sort()).toEqual(['filament', 'maintenance']);
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- sales`
Expected: FAIL — rota inexistente

- [ ] **Step 3: Implementar model `ReserveLedgerEntry` e rota de vendas**

`apps/api/src/models/ReserveLedgerEntry.ts`:
```ts
import { Schema, model, Types } from 'mongoose';

const reserveLedgerEntrySchema = new Schema({
  reserveType: { type: String, enum: ['filament', 'maintenance'], required: true },
  direction: { type: String, enum: ['credit', 'debit'], required: true },
  amountBRL: { type: Number, required: true, min: 0 },
  relatedSaleId: { type: Types.ObjectId, ref: 'Sale' },
  note: { type: String },
  date: { type: Date, default: Date.now },
});

export const ReserveLedgerEntryModel = model('ReserveLedgerEntry', reserveLedgerEntrySchema, 'reserveLedger');
```

`apps/api/src/routes/sales.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { solvePrice, calculateReserveContributions, compareFiscalRegimes } from '@fatia-certa/core';
import { ChannelModel } from '../models/Channel';
import { SaleModel, getTrailing12MonthRevenueBRL } from '../models/Sale';
import { ReserveLedgerEntryModel } from '../models/ReserveLedgerEntry';
import { getOrCreateFiscalConfig, toCoreFiscalConfig } from '../services/fiscalConfigService';
import { buildCostBreakdownForModel } from '../services/pricingService';
import { AppError } from '../errors/AppError';

const saleInput = z.object({
  modelId: z.string(),
  channelId: z.string(),
  quantity: z.number().int().positive(),
  fiscalRegime: z.enum(['pf', 'mei', 'simples']),
  desiredProfitBRL: z.number().nonnegative(),
  laborCostPerHourBRL: z.number().nonnegative(),
  packagingCostBRL: z.number().nonnegative(),
  estimatedSalesPerMonth: z.number().positive(),
});

export const salesRouter = Router();

salesRouter.get('/', async (_req, res) => {
  const items = await SaleModel.find().sort({ saleDate: -1 });
  res.json(items);
});

salesRouter.post('/', async (req, res) => {
  const data = saleInput.parse(req.body);

  const channel = await ChannelModel.findById(data.channelId);
  if (!channel) throw new AppError(404, 'Channel não encontrado');

  const costBreakdown = await buildCostBreakdownForModel(data.modelId, {
    laborCostPerHourBRL: data.laborCostPerHourBRL,
    packagingCostBRL: data.packagingCostBRL,
  });

  const channelFees = {
    feePercent: channel.feePercent,
    fixedFeeBRL: channel.fixedFeeBRL,
    paymentFeePercent: channel.paymentFeePercent,
  };

  let priceBRL: number;
  if (data.fiscalRegime === 'pf') {
    priceBRL = solvePrice({
      totalCostReplacementBRL: costBreakdown.totalCostReplacementBRL,
      desiredProfitBRL: data.desiredProfitBRL,
      channel: channelFees,
      fiscalRegime: 'pf',
    }).priceBRL;
  } else {
    const fiscalConfigDoc = await getOrCreateFiscalConfig();
    const trailing12MonthRevenueBRL = await getTrailing12MonthRevenueBRL();
    const fiscalCompare = compareFiscalRegimes({
      totalCostReplacementBRL: costBreakdown.totalCostReplacementBRL,
      desiredProfitBRL: data.desiredProfitBRL,
      channel: channelFees,
      fiscalConfig: toCoreFiscalConfig(fiscalConfigDoc),
      estimatedSalesPerMonth: data.estimatedSalesPerMonth,
      trailing12MonthRevenueBRL,
    });
    priceBRL = data.fiscalRegime === 'mei' ? fiscalCompare.mei.priceBRL : fiscalCompare.simples.priceBRL;
  }

  const reserveContributions = calculateReserveContributions(
    costBreakdown.filamentCostReplacementBRL,
    costBreakdown.wearCostBRL
  );

  const sale = await SaleModel.create({
    modelId: data.modelId,
    channelId: data.channelId,
    quantity: data.quantity,
    priceBRL,
    fiscalRegimeAtSale: data.fiscalRegime,
    costBreakdown,
    reserveContributions,
  });

  await ReserveLedgerEntryModel.create([
    {
      reserveType: 'filament',
      direction: 'credit',
      amountBRL: reserveContributions.filamentReserveBRL * data.quantity,
      relatedSaleId: sale._id,
      note: `Venda ${sale._id}`,
    },
    {
      reserveType: 'maintenance',
      direction: 'credit',
      amountBRL: reserveContributions.maintenanceReserveBRL * data.quantity,
      relatedSaleId: sale._id,
      note: `Venda ${sale._id}`,
    },
  ]);

  res.status(201).json(sale);
});
```

Modify `apps/api/src/app.ts` — adicionar import e:
```ts
  app.use('/api/sales', salesRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- sales`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add sales endpoint with automatic reserve crediting"
```

---

## Task 24: Saldo das reservas e retirada manual

**Files:**
- Create: `apps/api/src/routes/reserves.ts`
- Modify: `apps/api/src/app.ts`
- Test: `apps/api/tests/reserves.test.ts`

**Interfaces:**
- Consumes: `ReserveLedgerEntryModel` (Task 23), `roundCurrency` (Task 1, via `@fatia-certa/core`).
- Produces: `GET /api/reserves/balance`, `POST /api/reserves/withdraw` — consumidos pela futura web UI (Fase 2).

- [ ] **Step 1: Escrever o teste que falha**

`apps/api/tests/reserves.test.ts`:
```ts
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { getTestApp, setupTestDb, teardownTestDb } from './helpers/testApp';
import { ReserveLedgerEntryModel } from '../src/models/ReserveLedgerEntry';

let mongod: MongoMemoryServer;

beforeAll(async () => {
  mongod = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb(mongod);
});

afterEach(async () => {
  await mongoose.connection.db.dropDatabase();
});

describe('GET /api/reserves/balance', () => {
  it('soma créditos e débitos por tipo de reserva', async () => {
    const app = getTestApp();
    await ReserveLedgerEntryModel.create([
      { reserveType: 'filament', direction: 'credit', amountBRL: 10 },
      { reserveType: 'filament', direction: 'credit', amountBRL: 5 },
      { reserveType: 'filament', direction: 'debit', amountBRL: 8, note: 'Comprei um rolo novo' },
      { reserveType: 'maintenance', direction: 'credit', amountBRL: 3 },
    ]);

    const res = await request(app).get('/api/reserves/balance');
    expect(res.status).toBe(200);
    expect(res.body.filamentBalanceBRL).toBe(7);
    expect(res.body.maintenanceBalanceBRL).toBe(3);
  });

  it('retorna zero quando não há lançamentos', async () => {
    const app = getTestApp();
    const res = await request(app).get('/api/reserves/balance');
    expect(res.body).toEqual({ filamentBalanceBRL: 0, maintenanceBalanceBRL: 0 });
  });
});

describe('POST /api/reserves/withdraw', () => {
  it('registra uma retirada manual da reserva', async () => {
    const app = getTestApp();
    const res = await request(app)
      .post('/api/reserves/withdraw')
      .send({ reserveType: 'maintenance', amountBRL: 180, note: 'Troquei o hotend' });
    expect(res.status).toBe(201);
    expect(res.body.direction).toBe('debit');
  });
});
```

- [ ] **Step 2: Confirmar que o teste falha**

Run: `pnpm --filter @fatia-certa/api test -- reserves`
Expected: FAIL — rota inexistente

- [ ] **Step 3: Implementar a rota**

`apps/api/src/routes/reserves.ts`:
```ts
import { Router } from 'express';
import { z } from 'zod';
import { roundCurrency } from '@fatia-certa/core';
import { ReserveLedgerEntryModel } from '../models/ReserveLedgerEntry';

export const reservesRouter = Router();

reservesRouter.get('/balance', async (_req, res) => {
  const rows = await ReserveLedgerEntryModel.aggregate([
    { $group: { _id: { reserveType: '$reserveType', direction: '$direction' }, total: { $sum: '$amountBRL' } } },
  ]);

  const balances = { filament: 0, maintenance: 0 };
  for (const row of rows) {
    const sign = row._id.direction === 'credit' ? 1 : -1;
    const type = row._id.reserveType as 'filament' | 'maintenance';
    balances[type] += sign * row.total;
  }

  res.json({
    filamentBalanceBRL: roundCurrency(balances.filament),
    maintenanceBalanceBRL: roundCurrency(balances.maintenance),
  });
});

const withdrawInput = z.object({
  reserveType: z.enum(['filament', 'maintenance']),
  amountBRL: z.number().positive(),
  note: z.string().min(1),
});

reservesRouter.post('/withdraw', async (req, res) => {
  const data = withdrawInput.parse(req.body);
  const entry = await ReserveLedgerEntryModel.create({
    reserveType: data.reserveType,
    direction: 'debit',
    amountBRL: data.amountBRL,
    note: data.note,
  });
  res.status(201).json(entry);
});
```

Modify `apps/api/src/app.ts` — adicionar import e:
```ts
  app.use('/api/reserves', reservesRouter);
```

- [ ] **Step 4: Confirmar que o teste passa**

Run: `pnpm --filter @fatia-certa/api test -- reserves`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "feat(api): add reserve balance query and manual withdrawal endpoint"
```

---

## Task 25: Docker Compose (Mongo + API)

**Files:**
- Create: `apps/api/Dockerfile`
- Create: `docker-compose.yml`
- Modify: `.gitignore`

**Interfaces:**
- Consumes: todas as Tasks 1–24 (build completo do monorepo).
- Produces: stack Docker rodando localmente, acessível em `http://<ip-da-máquina>:4000` — base para a Fase 2 (web UI) adicionar seu próprio serviço no mesmo `docker-compose.yml`.

- [ ] **Step 1: Criar o Dockerfile da API (build context = raiz do monorepo)**

`apps/api/Dockerfile`:
```dockerfile
FROM node:20-alpine AS builder
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
COPY pnpm-workspace.yaml package.json ./
COPY packages/core/package.json packages/core/package.json
COPY apps/api/package.json apps/api/package.json
RUN pnpm install
COPY packages/core packages/core
COPY apps/api apps/api
RUN pnpm --filter @fatia-certa/core build
RUN pnpm --filter @fatia-certa/api build

FROM node:20-alpine
WORKDIR /repo
RUN corepack enable && corepack prepare pnpm@9.12.0 --activate
COPY --from=builder /repo ./
ENV NODE_ENV=production
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
```

- [ ] **Step 2: Criar o `docker-compose.yml`**

`docker-compose.yml` (raiz do monorepo):
```yaml
services:
  mongo:
    image: mongo:7
    restart: unless-stopped
    ports:
      - "27017:27017"
    volumes:
      - mongo-data:/data/db

  api:
    build:
      context: .
      dockerfile: apps/api/Dockerfile
    restart: unless-stopped
    depends_on:
      - mongo
    environment:
      MONGO_URI: mongodb://mongo:27017/fatia-certa
      PORT: "4000"
    ports:
      - "0.0.0.0:4000:4000"

volumes:
  mongo-data:
```

- [ ] **Step 3: Subir a stack e verificar manualmente**

Run: `docker compose up --build -d`
Expected: os dois serviços (`mongo`, `api`) ficam `running`

Run: `curl http://localhost:4000/health`
Expected: `{"status":"ok"}`

Run: `curl http://localhost:4000/api/maintenance-items`
Expected: array JSON com os 7 itens default da A1+AMS Lite

- [ ] **Step 4: Confirmar que o Mongo persiste dados entre reinícios**

Run: `docker compose restart api`
Run: `curl http://localhost:4000/api/maintenance-items`
Expected: ainda retorna os mesmos 7 itens (não duplicados, não perdidos — volume `mongo-data` preservou o estado)

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: add Dockerfile and docker-compose for mongo + api"
```

---

## Depois desta fase

- **Fase 2** (plano separado): interface web em React + Vite consumindo esta API — tela de cotação reativa com tooltips fiscais, cadastro de filamentos/canais/modelos, dashboard de reservas.
- **Fase 3** (plano separado): parser de `.3mf`/`.gcode` e integração MQTT local com a Bambu A1 (spec §7).
- **Fase 4** (plano separado): adaptadores de descoberta de modelos (Mercado Livre, Etsy, Thingiverse, MakerWorld, Printables) e o score comercial (spec §6).
