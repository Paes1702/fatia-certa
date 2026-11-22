import { calculateEffectiveTariffPerKwh, calculateEnergyCost } from '../src/energyCost';
import { EnergyConfig } from '../src/types';

const config: EnergyConfig = {
  tariffPerKwhBRL: 0.8,
  currentFlag: 'amarela',
  flagSurchargePer100KwhBRL: { verde: 0, amarela: 2.0, vermelha1: 4.5, vermelha2: 7.9 },
  printerAveragePowerW: 150,
};

describe('energyCost', () => {
  it('calcula a tarifa efetiva somando a bandeira', () => {
    expect(calculateEffectiveTariffPerKwh(config)).toBe(0.82);
  });

  it('bandeira verde não tem acréscimo', () => {
    expect(calculateEffectiveTariffPerKwh({ ...config, currentFlag: 'verde' })).toBe(0.8);
  });

  it('calcula o custo de energia para um tempo de impressão', () => {
    expect(calculateEnergyCost(120, config)).toBe(0.25);
  });
});
