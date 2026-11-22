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
