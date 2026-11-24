jest.mock('../src/integrations/modelDiscovery/htmlFetcher');

import { fetchHtml } from '../src/integrations/modelDiscovery/htmlFetcher';
import { makerWorldAdapter, looksLikeRenderedSearchPage } from '../src/integrations/modelDiscovery/makerWorld';

const sampleHtml = `
<div class="model-card">
  <a class="model-card__link" href="https://makerworld.com/en/models/123">
    <img class="model-card__image" src="https://img.makerworld.com/1.jpg" />
    <span class="model-card__title">Organizador modular</span>
  </a>
  <span class="model-card__likes">87</span>
  <span class="model-card__print-time">3h 20m</span>
</div>
`;

describe('makerWorldAdapter', () => {
  it('isConfigured() é sempre true (fonte pública, sem credencial)', async () => {
    expect(await makerWorldAdapter.isConfigured()).toBe(true);
  });

  it('search() extrai título, link, curtidas e tempo de impressão do HTML', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue(sampleHtml);

    const results = await makerWorldAdapter.search('organizador');
    expect(results).toEqual([
      {
        source: 'makerWorld',
        searchTerm: 'organizador',
        sourceUrl: 'https://makerworld.com/en/models/123',
        title: 'Organizador modular',
        imageUrl: 'https://img.makerworld.com/1.jpg',
        demandSignalRaw: 87,
        printTimeMinutes: 200,
      },
    ]);
  });

  it('search() retorna lista vazia quando não há cartões de resultado (0 resultados legítimo)', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue('<div id="app"><p>Nenhum resultado</p></div>');
    const results = await makerWorldAdapter.search('termo-inexistente-xyz');
    expect(results).toEqual([]);
  });

  it('search() propaga o erro quando fetchHtml falha (indisponível, não 0 resultados)', async () => {
    (fetchHtml as jest.Mock).mockRejectedValue(new Error('timeout'));
    await expect(makerWorldAdapter.search('termo')).rejects.toThrow();
  });

  it('search() resolve para [] quando a página renderiza um estado vazio sem nenhum .model-card', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue(
      '<div id="app"><p>No models found for this search.</p></div>'
    );
    const results = await makerWorldAdapter.search('termo-inexistente-xyz');
    expect(results).toEqual([]);
  });
});

describe('looksLikeRenderedSearchPage', () => {
  it('retorna true quando o HTML contém um .model-card', () => {
    expect(
      looksLikeRenderedSearchPage('<div class="model-card">Organizador modular</div>')
    ).toBe(true);
  });

  it('retorna true quando o HTML contém um indicador de estado vazio plausível', () => {
    expect(
      looksLikeRenderedSearchPage('<div id="app"><p>No models found for this search.</p></div>')
    ).toBe(true);
    expect(looksLikeRenderedSearchPage('<div id="app"><p>No results</p></div>')).toBe(true);
    expect(looksLikeRenderedSearchPage('<div id="app"><p>Nenhum resultado</p></div>')).toBe(true);
  });

  it('retorna false para um shell vazio/não relacionado sem cartões nem indicador de estado vazio', () => {
    expect(looksLikeRenderedSearchPage('<div id="app"></div>')).toBe(false);
  });
});
