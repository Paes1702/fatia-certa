import { readFileSync } from 'fs';
import { join } from 'path';

jest.mock('../src/integrations/modelDiscovery/mercadoLivreBrowser', () => ({
  ...jest.requireActual('../src/integrations/modelDiscovery/mercadoLivreBrowser'),
  openMercadoLivreSession: jest.fn(),
}));

import { buildSearchUrl, openMercadoLivreSession } from '../src/integrations/modelDiscovery/mercadoLivreBrowser';
import { mercadoLivreAdapter } from '../src/integrations/modelDiscovery/mercadoLivre';
import { SourceBlockedError } from '../src/integrations/modelDiscovery/types';

function fixture(name: string): string {
  return readFileSync(join(__dirname, 'fixtures', 'mercadoLivre', name), 'utf8');
}

function fakeSession(html: string, finalUrl = 'https://lista.mercadolivre.com.br/x') {
  return {
    fetchSearchPage: jest.fn().mockResolvedValue({ html, finalUrl }),
    close: jest.fn().mockResolvedValue(undefined),
  };
}

const openMock = openMercadoLivreSession as jest.Mock;

afterEach(async () => {
  await mercadoLivreAdapter.endSession?.();
  openMock.mockReset();
});

describe('buildSearchUrl', () => {
  it('troca espaços por hífen', () => {
    expect(buildSearchUrl('porta controle ps5')).toBe('https://lista.mercadolivre.com.br/porta-controle-ps5');
  });

  it('normaliza caixa, espaços extras e codifica acentos', () => {
    expect(buildSearchUrl('  Suporte de  Câmera ')).toBe('https://lista.mercadolivre.com.br/suporte-de-c%C3%A2mera');
  });
});

describe('mercadoLivreAdapter', () => {
  it('isConfigured() é sempre true (fonte pública, sem credencial)', async () => {
    expect(await mercadoLivreAdapter.isConfigured()).toBe(true);
  });

  it('reaproveita uma única sessão de navegador entre termos e fecha uma vez só', async () => {
    const session = fakeSession(fixture('search-with-state.html'));
    openMock.mockResolvedValue(session);

    await mercadoLivreAdapter.startSession!();
    await mercadoLivreAdapter.search('suporte headset');
    await mercadoLivreAdapter.search('porta controle');
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(session.fetchSearchPage).toHaveBeenCalledTimes(2);

    await mercadoLivreAdapter.endSession!();
    await mercadoLivreAdapter.endSession!();
    expect(session.close).toHaveBeenCalledTimes(1);
  });

  it('search() sem startSession abre e fecha uma sessão própria', async () => {
    const session = fakeSession(fixture('search-with-state.html'));
    openMock.mockResolvedValue(session);

    await mercadoLivreAdapter.search('suporte headset');
    expect(openMock).toHaveBeenCalledTimes(1);
    expect(session.close).toHaveBeenCalledTimes(1);
  });

  it('search() devolve as listagens extraídas da página', async () => {
    openMock.mockResolvedValue(fakeSession(fixture('search-with-state.html')));

    const listings = await mercadoLivreAdapter.search('suporte headset');
    expect(listings).toHaveLength(5);
    expect(listings[0]).toMatchObject({ source: 'mercadoLivre', searchTerm: 'suporte headset' });
  });

  it('search() rejeita com SourceBlockedError na tela de verificação de conta', async () => {
    openMock.mockResolvedValue(
      fakeSession(
        fixture('blocked-account-verification.html'),
        'https://www.mercadolivre.com.br/gz/account-verification?go=x'
      )
    );

    await expect(mercadoLivreAdapter.search('suporte headset')).rejects.toBeInstanceOf(SourceBlockedError);
  });

  it('delayBeforeSearchMs() fica entre 4 e 9 segundos', () => {
    for (let i = 0; i < 50; i++) {
      const delay = mercadoLivreAdapter.delayBeforeSearchMs!();
      expect(Number.isInteger(delay)).toBe(true);
      expect(delay).toBeGreaterThanOrEqual(4000);
      expect(delay).toBeLessThanOrEqual(9000);
    }
  });
});
