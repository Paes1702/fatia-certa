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
