import { SourceAdapter, RawListing } from './types';
import { getOrCreateSourceCredentials } from '../../services/sourceCredentialsService';

interface ThingiverseHit {
  public_url: string;
  name: string;
  thumbnail?: string;
  like_count?: number;
  download_count?: number;
}

export const thingiverseAdapter: SourceAdapter = {
  name: 'thingiverse',

  async isConfigured() {
    const credentials = await getOrCreateSourceCredentials();
    return Boolean(credentials.thingiverse?.apiToken);
  },

  async search(term: string): Promise<RawListing[]> {
    const credentials = await getOrCreateSourceCredentials();
    const apiToken = credentials.thingiverse?.apiToken;
    if (!apiToken) throw new Error('Thingiverse não configurado');

    const url = `https://api.thingiverse.com/search/${encodeURIComponent(term)}?access_token=${encodeURIComponent(apiToken)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Thingiverse respondeu ${res.status}`);

    const data = (await res.json()) as { hits?: ThingiverseHit[] };
    return (data.hits ?? []).map((item): RawListing => ({
      source: 'thingiverse',
      searchTerm: term,
      sourceUrl: item.public_url,
      title: item.name,
      imageUrl: item.thumbnail,
      demandSignalRaw: (item.like_count ?? 0) + (item.download_count ?? 0),
    }));
  },
};
