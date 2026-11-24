import { readFileSync } from 'fs';
import { join } from 'path';
import { parseMercadoLivreSearch } from '../src/integrations/modelDiscovery/mercadoLivreParser';
import { SourceBlockedError } from '../src/integrations/modelDiscovery/types';

function fixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', 'mercadoLivre', name), 'utf8');
}

const SEARCH_URL = 'https://lista.mercadolivre.com.br/suporte-headset';

describe('parseMercadoLivreSearch', () => {
  it('lê o estado embutido: 5 anúncios únicos, com link canônico, foto, preço BRL e vendidos', () => {
    const out = parseMercadoLivreSearch(fixture('search-with-state.html'), SEARCH_URL, 'suporte headset');

    expect(out).toHaveLength(5); // a fixture tem 6 resultados, MLB5221090989 duplicado
    expect(out[0]).toEqual({
      source: 'mercadoLivre',
      searchTerm: 'suporte headset',
      sourceUrl: 'https://produto.mercadolivre.com.br/MLB-5560009233',
      title: 'Suporte Para Headset Gamer Aranha Com Capuz 26cm Mesa',
      imageUrl: 'https://http2.mlstatic.com/D_NQ_NP_696600-MLB121535207255_112026-O.webp',
      observedPrice: 84.49,
      observedPriceCurrency: 'BRL',
      demandSignalRaw: undefined,
    });
    expect(out.find((l) => l.sourceUrl.endsWith('MLB-3759497725'))?.demandSignalRaw).toBe(10000);
    expect(out.find((l) => l.sourceUrl.endsWith('MLB-5062908991'))).toMatchObject({
      observedPrice: 19,
      demandSignalRaw: 50,
    });
  });

  it('sem estado embutido, cai para o DOM .poly-card', () => {
    const out = parseMercadoLivreSearch(fixture('search-dom-only.html'), SEARCH_URL, 'suporte headset');

    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({
      source: 'mercadoLivre',
      sourceUrl: 'https://produto.mercadolivre.com.br/MLB-5560009233',
      observedPrice: 84.49,
      observedPriceCurrency: 'BRL',
      imageUrl: expect.stringContaining('696600-MLB121535207255_112026'),
    });
    expect(out[0].title).toBe('Suporte Para Headset Gamer Aranha Com Capuz 26cm Mesa');
    expect(out[0].demandSignalRaw).toBeUndefined();
  });

  it('estado com formato desconhecido (results sem polycard) cai para os cards do DOM', () => {
    const html = fixture('search-dom-only.html').replace(
      '</body>',
      '<script>_n.ctx.r={"appProps":{"pageProps":{"initialState":{"results":[{"novo_formato":{"id":"MLB1"}}]}}}};_n.ctx.r.assets={};</script></body>'
    );
    const out = parseMercadoLivreSearch(html, SEARCH_URL, 'suporte headset');
    expect(out).toHaveLength(3);
    expect(out[0].sourceUrl).toBe('https://produto.mercadolivre.com.br/MLB-5560009233');
  });

  it('estado com results vazio → [] (0 resultados legítimo, não bloqueio)', () => {
    const html =
      '<html><body><script>_n.ctx.r={"appProps":{"pageProps":{"initialState":{"results":[]}}}};_n.ctx.r.assets={};</script></body></html>';
    expect(parseMercadoLivreSearch(html, SEARCH_URL, 'xyz')).toEqual([]);
  });

  it('tela de account-verification → SourceBlockedError', () => {
    expect(() =>
      parseMercadoLivreSearch(
        fixture('blocked-account-verification.html'),
        'https://www.mercadolivre.com.br/gz/account-verification?go=x',
        't'
      )
    ).toThrow(SourceBlockedError);
  });

  it('página "Hubo un error" (headless detectado) → SourceBlockedError', () => {
    expect(() => parseMercadoLivreSearch(fixture('blocked-error-page.html'), SEARCH_URL, 't')).toThrow(
      SourceBlockedError
    );
  });

  it('página sem estado e sem cards → SourceBlockedError', () => {
    expect(() => parseMercadoLivreSearch('<html><body>oi</body></html>', SEARCH_URL, 't')).toThrow(
      SourceBlockedError
    );
  });
});
