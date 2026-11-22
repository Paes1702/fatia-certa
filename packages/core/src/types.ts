export interface FilamentUsage {
  filamentTypeId: string;
  grams: number;
}

export interface FilamentTypeCostInfo {
  replacementPricePerKg: number;
  weightedAvgPricePaidPerKg: number;
}
