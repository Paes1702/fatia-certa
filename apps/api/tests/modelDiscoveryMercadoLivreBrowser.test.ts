jest.mock('playwright', () => ({
  chromium: { launch: jest.fn() },
}));

import { chromium } from 'playwright';
import { openMercadoLivreSession } from '../src/integrations/modelDiscovery/mercadoLivreBrowser';

function fakeBrowser() {
  const page = {
    goto: jest.fn().mockResolvedValue(undefined),
    waitForSelector: jest.fn().mockRejectedValue(new Error('timeout')),
    content: jest.fn().mockResolvedValue('<html>ok</html>'),
    url: jest.fn().mockReturnValue('https://lista.mercadolivre.com.br/suporte-headset'),
    close: jest.fn().mockResolvedValue(undefined),
  };
  const context = { newPage: jest.fn().mockResolvedValue(page) };
  const browser = {
    version: jest.fn().mockReturnValue('131.0.6778.33'),
    newContext: jest.fn().mockResolvedValue(context),
    close: jest.fn().mockResolvedValue(undefined),
  };
  return { browser, context, page };
}

describe('openMercadoLivreSession', () => {
  it('abre o Chromium sem cara de headless: flag de automação desligada, UA de Chrome comum, pt-BR', async () => {
    const { browser } = fakeBrowser();
    (chromium.launch as jest.Mock).mockResolvedValue(browser);

    const session = await openMercadoLivreSession();

    expect(chromium.launch).toHaveBeenCalledWith({
      headless: true,
      args: ['--disable-blink-features=AutomationControlled'],
    });
    const contextOptions = browser.newContext.mock.calls[0][0];
    expect(contextOptions).toMatchObject({ locale: 'pt-BR', viewport: { width: 1366, height: 768 } });
    expect(contextOptions.userAgent).toBe(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.33 Safari/537.36'
    );
    expect(contextOptions.userAgent).not.toMatch(/headless/i);

    await session.close();
    expect(browser.close).toHaveBeenCalledTimes(1);
  });

  it('fetchSearchPage segue mesmo se a espera pelo conteúdo estourar e devolve HTML + URL final', async () => {
    const { browser, page } = fakeBrowser();
    (chromium.launch as jest.Mock).mockResolvedValue(browser);

    const session = await openMercadoLivreSession();
    const result = await session.fetchSearchPage('suporte headset');

    expect(page.goto).toHaveBeenCalledWith('https://lista.mercadolivre.com.br/suporte-headset', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    expect(result).toEqual({ html: '<html>ok</html>', finalUrl: 'https://lista.mercadolivre.com.br/suporte-headset' });
    expect(page.close).toHaveBeenCalledTimes(1);
    await session.close();
  });
});
