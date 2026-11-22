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
