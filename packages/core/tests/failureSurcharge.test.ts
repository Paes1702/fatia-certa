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
