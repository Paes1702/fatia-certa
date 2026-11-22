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
