export function roundCurrency(value: number): number {
  return Math.round(Number(`${value.toFixed(10)}e2`)) / 100;
}
