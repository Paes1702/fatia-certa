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

  it('marca overAnnualLimit como true quando o faturamento passa do limite do MEI', () => {
    const result = compareFiscalRegimes({
      totalCostReplacementBRL: 23.2,
      desiredProfitBRL: 10,
      channel,
      fiscalConfig,
      estimatedSalesPerMonth: 20,
      trailing12MonthRevenueBRL: 90000,
    });
    expect(result.mei.overAnnualLimit).toBe(true);
  });

  it('não marca overAnnualLimit no limite exato do MEI (comparação é estritamente maior que)', () => {
    const result = compareFiscalRegimes({
      totalCostReplacementBRL: 23.2,
      desiredProfitBRL: 10,
      channel,
      fiscalConfig,
      estimatedSalesPerMonth: 20,
      trailing12MonthRevenueBRL: fiscalConfig.mei.annualRevenueLimitBRL,
    });
    expect(result.mei.overAnnualLimit).toBe(false);
  });
});
