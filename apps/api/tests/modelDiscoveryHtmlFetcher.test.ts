import { fetchHtml } from '../src/integrations/modelDiscovery/htmlFetcher';

jest.mock('playwright', () => ({
  chromium: { launch: jest.fn() },
}));

import { chromium } from 'playwright';

describe('fetchHtml', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('retorna o HTML do fetch simples quando já tem o conteúdo esperado', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      text: async () => '<div class="model-card">Vaso</div>',
    } as Response);

    const html = await fetchHtml('https://example.com/search?q=vaso', (h) => h.includes('model-card'));
    expect(html).toContain('model-card');
    expect(chromium.launch).not.toHaveBeenCalled();
  });

  it('cai para o navegador headless quando o fetch simples não tem o conteúdo esperado', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      text: async () => '<div id="app"></div>', // casca vazia, renderizada por JS
    } as Response);

    const mockPage = {
      goto: jest.fn(),
      waitForSelector: jest.fn(),
      content: jest.fn().mockResolvedValue('<div class="model-card">Vaso (renderizado)</div>'),
    };
    const mockBrowser = {
      newPage: jest.fn().mockResolvedValue(mockPage),
      close: jest.fn(),
    };
    (chromium.launch as jest.Mock).mockResolvedValue(mockBrowser);

    const html = await fetchHtml('https://example.com/search?q=vaso', (h) => h.includes('model-card'));
    expect(html).toContain('renderizado');
    expect(chromium.launch).toHaveBeenCalledTimes(1);
    expect(mockBrowser.close).toHaveBeenCalledTimes(1);
  });

  it('lança erro quando nem o fetch simples nem o headless têm o conteúdo esperado', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({ ok: true, text: async () => '<div id="app"></div>' } as Response);
    const mockPage = {
      goto: jest.fn(),
      waitForSelector: jest.fn().mockRejectedValue(new Error('timeout')),
      content: jest.fn().mockResolvedValue('<div id="app"></div>'),
    };
    const mockBrowser = { newPage: jest.fn().mockResolvedValue(mockPage), close: jest.fn() };
    (chromium.launch as jest.Mock).mockResolvedValue(mockBrowser);

    await expect(fetchHtml('https://example.com/search?q=vaso', (h) => h.includes('model-card'))).rejects.toThrow();
    expect(mockBrowser.close).toHaveBeenCalledTimes(1);
  });
});
