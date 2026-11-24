import { SourceAdapter, RawListing } from './types';
import { ensureFreshAccessToken } from './mercadoLivreAuth';

interface MercadoLivreSearchResult {
  permalink: string;
  title: string;
  thumbnail?: string;
  price?: number;
  sold_quantity?: number;
}

export const mercadoLivreAdapter: SourceAdapter = {
  name: 'mercadoLivre',

  async isConfigured() {
    const token = await ensureFreshAccessToken();
    return token !== null;
  },

  async search(term: string): Promise<RawListing[]> {
    const token = await ensureFreshAccessToken();
    if (!token) throw new Error('Mercado Livre não configurado ou token inválido');

    const url = `https://api.mercadolibre.com/sites/MLB/search?q=${encodeURIComponent(term)}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) throw new Error(`Mercado Livre respondeu ${res.status}`);

    const data = (await res.json()) as { results?: MercadoLivreSearchResult[] };
    return (data.results ?? []).map((item): RawListing => ({
      source: 'mercadoLivre',
      searchTerm: term,
      sourceUrl: item.permalink,
      title: item.title,
      imageUrl: item.thumbnail,
      observedPrice: item.price,
      observedPriceCurrency: item.price !== undefined ? 'BRL' : undefined,
      demandSignalRaw: item.sold_quantity,
    }));
  },
};
