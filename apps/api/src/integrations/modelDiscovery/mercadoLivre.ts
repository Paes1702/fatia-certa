import { SourceAdapter, RawListing } from './types';
import { openMercadoLivreSession, MercadoLivreSession } from './mercadoLivreBrowser';
import { parseMercadoLivreSearch } from './mercadoLivreParser';

const MIN_DELAY_MS = 4000;
const MAX_DELAY_MS = 9000;

let activeSession: MercadoLivreSession | null = null;

async function searchWith(session: MercadoLivreSession, term: string): Promise<RawListing[]> {
  const { html, finalUrl } = await session.fetchSearchPage(term);
  return parseMercadoLivreSearch(html, finalUrl, term);
}

/**
 * Mercado Livre via scraping da busca pública (a API oficial só enxerga a própria loja do vendedor).
 * Fonte pública: sem credencial, sem login. Um bloqueio vira SourceBlockedError para o orquestrador.
 */
export const mercadoLivreAdapter: SourceAdapter = {
  name: 'mercadoLivre',

  async isConfigured() {
    return true;
  },

  async startSession() {
    if (!activeSession) activeSession = await openMercadoLivreSession();
  },

  async endSession() {
    const session = activeSession;
    activeSession = null;
    if (session) await session.close();
  },

  delayBeforeSearchMs() {
    return MIN_DELAY_MS + Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS + 1));
  },

  async search(term: string): Promise<RawListing[]> {
    if (activeSession) return searchWith(activeSession, term);

    const oneOff = await openMercadoLivreSession();
    try {
      return await searchWith(oneOff, term);
    } finally {
      await oneOff.close();
    }
  },
};
