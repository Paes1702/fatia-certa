jest.mock('../src/integrations/modelDiscovery/htmlFetcher');

import { fetchHtml } from '../src/integrations/modelDiscovery/htmlFetcher';
import { printablesAdapter, looksLikeRenderedSearchPage } from '../src/integrations/modelDiscovery/printables';

const sampleHtml = `
<div class="print-card">
  <a class="print-card__link" href="https://www.printables.com/model/456">
    <img class="print-card__image" src="https://img.printables.com/1.jpg" />
    <span class="print-card__title">Suporte de celular</span>
  </a>
  <span class="print-card__likes">212</span>
  <span class="print-card__print-time">1h 45m</span>
</div>
`;

describe('printablesAdapter', () => {
  it('isConfigured() é sempre true (fonte pública, sem credencial)', async () => {
    expect(await printablesAdapter.isConfigured()).toBe(true);
  });

  it('search() extrai título, link, curtidas e tempo de impressão do HTML', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue(sampleHtml);

    const results = await printablesAdapter.search('suporte de celular');
    expect(results).toEqual([
      {
        source: 'printables',
        searchTerm: 'suporte de celular',
        sourceUrl: 'https://www.printables.com/model/456',
        title: 'Suporte de celular',
        imageUrl: 'https://img.printables.com/1.jpg',
        demandSignalRaw: 212,
        printTimeMinutes: 105,
      },
    ]);
  });

  it('search() retorna lista vazia quando não há cartões de resultado', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue('<div id="app"><p>Nenhum resultado</p></div>');
    const results = await printablesAdapter.search('termo-inexistente-xyz');
    expect(results).toEqual([]);
  });

  it('search() propaga o erro quando fetchHtml falha', async () => {
    (fetchHtml as jest.Mock).mockRejectedValue(new Error('timeout'));
    await expect(printablesAdapter.search('termo')).rejects.toThrow();
  });

  it('search() resolve para [] quando a página renderiza um estado vazio sem nenhum .print-card', async () => {
    (fetchHtml as jest.Mock).mockResolvedValue(
      '<div id="app"><p>No models found for this search.</p></div>'
    );
    const results = await printablesAdapter.search('termo-inexistente-xyz');
    expect(results).toEqual([]);
  });
});

describe('looksLikeRenderedSearchPage', () => {
  it('retorna true quando o HTML contém um .print-card', () => {
    expect(
      looksLikeRenderedSearchPage('<div class="print-card">Suporte de celular</div>')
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
