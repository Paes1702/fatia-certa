import { roundCurrency } from '../src/money';

describe('roundCurrency', () => {
  it('rounds to 2 decimal places, half-up', () => {
    expect(roundCurrency(12.3456)).toBe(12.35);
    expect(roundCurrency(0.246)).toBe(0.25);
    expect(roundCurrency(10)).toBe(10);
  });
});
