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
      brackets: doc.simples.brackets
        .map((b) => ({
          revenueUpToBRL: b.revenueUpToBRL === null ? Infinity : b.revenueUpToBRL,
          effectiveRatePercent: b.effectiveRatePercent,
        }))
        // `resolveSimplesBracket` (packages/core) depende da ordem crescente de
        // revenueUpToBRL, com a faixa "sem limite" (Infinity) por último. Isto não
        // é garantido pela ordem de entrada do usuário, então ordenamos aqui.
        .sort((a, b) => a.revenueUpToBRL - b.revenueUpToBRL),
    },
  };
}
