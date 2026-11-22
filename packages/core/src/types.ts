export interface FilamentUsage {
  filamentTypeId: string;
  grams: number;
}

export interface FilamentTypeCostInfo {
  replacementPricePerKg: number;
  weightedAvgPricePaidPerKg: number;
}

export type TariffFlag = 'verde' | 'amarela' | 'vermelha1' | 'vermelha2';

export interface EnergyConfig {
  tariffPerKwhBRL: number;
  currentFlag: TariffFlag;
  flagSurchargePer100KwhBRL: Record<TariffFlag, number>;
  printerAveragePowerW: number;
}

export interface MaintenanceItem {
  name: string;
  replacementCostBRL: number;
  lifespanHours: number;
}

export interface PrinterAsset {
  name: string;
  purchasePriceBRL: number;
  lifespanHours: number;
}

export interface ChannelFees {
  feePercent: number;
  fixedFeeBRL: number;
  paymentFeePercent: number;
}

export type FiscalRegime = 'pf' | 'mei' | 'simples';

export interface SimplesBracket {
  revenueUpToBRL: number;
  effectiveRatePercent: number;
}

export interface FiscalConfig {
  mei: {
    dasMonthlyBRL: number;
    annualRevenueLimitBRL: number;
  };
  simples: {
    brackets: SimplesBracket[];
  };
}
