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
