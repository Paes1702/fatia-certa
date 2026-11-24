jest.mock('../src/integrations/modelDiscovery/htmlFetcher');

import { fetchHtml } from '../src/integrations/modelDiscovery/htmlFetcher';
import { printablesAdapter } from '../src/integrations/modelDiscovery/printables';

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
});
