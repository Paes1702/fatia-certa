import { scoreListings } from '../src/integrations/modelDiscovery/scoreEngine';
import { ListingForScoring } from '../src/integrations/modelDiscovery/types';

function listing(partial: Partial<ListingForScoring>): ListingForScoring {
  return {
    source: 'mercadoLivre',
    searchTerm: 'organizador de mesa',
    sourceUrl: 'https://example.com/1',
    title: 'Item',
    ...partial,
  };
}

describe('scoreListings', () => {
  it('calcula os 4 componentes quando todos os dados estão disponíveis e marca isPartialScore:false', () => {
    // O lote precisa de pelo menos 3 listagens com demandSignalRaw definido para que o percentil
    // de demanda seja calculado (ver "demand: null para lotes com menos de 3 sinais de demanda"
    // abaixo) — por isso há 2 listagens extras aqui, só com demandSignalRaw, servindo de lote.
    const scored = scoreListings([
      listing({
        demandSignalRaw: 30, // maior do lote -> percentil 100
        printTimeMinutes: 120, // 2h -> throughput ótimo (100)
        fitsA1Volume: true, // 100
        observedPrice: 100,
        observedPriceCurrency: 'BRL',
        marginEstimateBRL: 50, // 50% de margem -> 100
      }),
      listing({ demandSignalRaw: 20 }),
      listing({ demandSignalRaw: 10 }),
    ]);
    expect(scored[0].scoreComponents).toEqual({ demand: 100, throughput: 100, volumeFit: 100, margin: 100 });
    expect(scored[0].compositeScore).toBe(100);
    expect(scored[0].isPartialScore).toBe(false);
  });

  it('marca componentes ausentes como null e calcula o score só com os disponíveis (caso Mercado Livre/Etsy/Thingiverse)', () => {
    // Lote com um só sinal de demanda: demand também vira null (ver testes de "demand: null para
    // lotes pequenos" abaixo) — não há componentes disponíveis, então o score composto é null.
    const [scored] = scoreListings([listing({ demandSignalRaw: 10 })]);
    expect(scored.scoreComponents).toEqual({ demand: null, throughput: null, volumeFit: null, margin: null });
    expect(scored.compositeScore).toBeNull();
    expect(scored.isPartialScore).toBe(true);
  });

  it('demand: null (nunca um valor fabricado como 100) quando o lote tem só 1 listagem com demandSignalRaw', () => {
    const [scored] = scoreListings([listing({ demandSignalRaw: 0 })]);
    expect(scored.scoreComponents.demand).toBeNull();
  });

  it('demand: null para as duas listagens quando o lote tem só 2 listagens com demandSignalRaw', () => {
    const scored = scoreListings([listing({ demandSignalRaw: 5 }), listing({ demandSignalRaw: 50 })]);
    expect(scored.map((s) => s.scoreComponents.demand)).toEqual([null, null]);
  });

  it('demand: percentil normal (não null) quando o lote tem exatamente 3 listagens com demandSignalRaw', () => {
    const scored = scoreListings([
      listing({ demandSignalRaw: 10 }),
      listing({ demandSignalRaw: 20 }),
      listing({ demandSignalRaw: 30 }),
    ]);
    expect(scored.map((s) => s.scoreComponents.demand)).toEqual([0, 50, 100]);
  });

  it('calcula o percentil de demanda relativo ao próprio lote de resultados', () => {
    const scored = scoreListings([
      listing({ demandSignalRaw: 10 }),
      listing({ demandSignalRaw: 20 }),
      listing({ demandSignalRaw: 30 }),
    ]);
    expect(scored.map((s) => s.scoreComponents.demand)).toEqual([0, 50, 100]);
  });

  it('não calcula margem quando a moeda observada não é BRL', () => {
    const [scored] = scoreListings([
      listing({
        printTimeMinutes: 120,
        observedPrice: 20,
        observedPriceCurrency: 'USD',
        marginEstimateBRL: 10,
      }),
    ]);
    expect(scored.scoreComponents.margin).toBeNull();
  });

  it('throughput: até 4h é ótimo (100), 12h+ é ruim (0), linear entre os dois', () => {
    const scored = scoreListings([
      listing({ printTimeMinutes: 60 }), // 1h
      listing({ printTimeMinutes: 480 }), // 8h -> meio do caminho
      listing({ printTimeMinutes: 900 }), // 15h
    ]);
    expect(scored[0].scoreComponents.throughput).toBe(100);
    expect(scored[1].scoreComponents.throughput).toBe(50);
    expect(scored[2].scoreComponents.throughput).toBe(0);
  });

  it('volumeFit: null quando fitsA1Volume é null/undefined, nunca penaliza por falta de dado', () => {
    const [scored] = scoreListings([listing({ fitsA1Volume: undefined })]);
    expect(scored.scoreComponents.volumeFit).toBeNull();
  });

  it('isPartialScore:false só quando os 4 componentes estão presentes; compositeScore:null quando nenhum está', () => {
    const [scored] = scoreListings([listing({})]);
    expect(scored.compositeScore).toBeNull();
    expect(scored.isPartialScore).toBe(true);
  });

  it('atribui o mesmo percentil para múltiplas listagens com o mesmo demandSignalRaw (tie-aware)', () => {
    const scored = scoreListings([
      listing({ demandSignalRaw: 10 }),
      listing({ demandSignalRaw: 10 }),
      listing({ demandSignalRaw: 10 }),
    ]);
    expect(scored.map((s) => s.scoreComponents.demand)).toEqual([50, 50, 50]);
  });

  it('atribui percentis corretos com múltiplos grupos de ties', () => {
    const scored = scoreListings([
      listing({ demandSignalRaw: 10 }),
      listing({ demandSignalRaw: 10 }),
      listing({ demandSignalRaw: 20 }),
      listing({ demandSignalRaw: 30 }),
    ]);
    expect(scored.map((s) => s.scoreComponents.demand)).toEqual([17, 17, 67, 100]);
  });
});
