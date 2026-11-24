import * as cheerio from 'cheerio';
import { RawListing, SourceBlockedError } from './types';

const STATE_MARKER = '_n.ctx.r=';

interface PolycardComponent {
  type?: string;
  title?: { text?: string };
  price?: { current_price?: { value?: number; currency?: string } };
}

interface StateResult {
  polycard?: {
    metadata?: { id?: string };
    pictures?: { pictures?: { id?: string }[] };
    components?: PolycardComponent[];
  };
}

interface PrintedResult {
  item_id?: string;
  sold_quantity?: number;
}

interface SearchState {
  results: StateResult[];
  printedResults: PrintedResult[];
}

function canonicalUrl(digits: string): string {
  return `https://produto.mercadolivre.com.br/MLB-${digits}`;
}

function imageUrlFromPictureId(pictureId: string): string {
  return `https://http2.mlstatic.com/D_NQ_NP_${pictureId}-O.webp`;
}

/** Recorta o objeto JSON que começa em `start` contando chaves, respeitando strings e escapes. */
function sliceBalancedObject(text: string, start: number): string | null {
  if (text[start] !== '{') return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function extractState(html: string): SearchState | null {
  const markerIndex = html.indexOf(STATE_MARKER);
  if (markerIndex === -1) return null;
  const json = sliceBalancedObject(html, markerIndex + STATE_MARKER.length);
  if (!json) return null;
  try {
    const parsed = JSON.parse(json);
    const initialState = parsed?.appProps?.pageProps?.initialState;
    if (!initialState || !Array.isArray(initialState.results)) return null;
    const printed = initialState.melidata_track?.event_data?.printed_result;
    return { results: initialState.results, printedResults: Array.isArray(printed) ? printed : [] };
  } catch {
    return null;
  }
}

function listingsFromState(state: SearchState, term: string): RawListing[] {
  const soldById = new Map<string, number>();
  for (const printed of state.printedResults) {
    if (printed.item_id && typeof printed.sold_quantity === 'number') {
      soldById.set(printed.item_id, printed.sold_quantity);
    }
  }

  const seen = new Set<string>();
  const listings: RawListing[] = [];
  for (const result of state.results) {
    const card = result.polycard;
    const id = card?.metadata?.id;
    const digits = id?.match(/^MLB(\d+)$/)?.[1];
    const title = card?.components?.find((c) => c.type === 'title')?.title?.text?.trim();
    if (!id || !digits || !title || seen.has(id)) continue;
    seen.add(id);

    const currentPrice = card?.components?.find((c) => c.type === 'price')?.price?.current_price;
    const hasBrlPrice = currentPrice?.currency === 'BRL' && typeof currentPrice.value === 'number';
    const pictureId = card?.pictures?.pictures?.[0]?.id;

    listings.push({
      source: 'mercadoLivre',
      searchTerm: term,
      sourceUrl: canonicalUrl(digits),
      title,
      imageUrl: pictureId ? imageUrlFromPictureId(pictureId) : undefined,
      observedPrice: hasBrlPrice ? currentPrice!.value : undefined,
      observedPriceCurrency: hasBrlPrice ? 'BRL' : undefined,
      demandSignalRaw: soldById.get(id),
    });
  }
  return listings;
}

function parseBrlAmount(fraction: string, cents: string): number | undefined {
  const integerPart = fraction.replace(/\./g, '').trim();
  if (!/^\d+$/.test(integerPart)) return undefined;
  const centsPart = /^\d{1,2}$/.test(cents.trim()) ? cents.trim().padEnd(2, '0') : '00';
  return Number(`${integerPart}.${centsPart}`);
}

function listingsFromDom(html: string, term: string): RawListing[] {
  const $ = cheerio.load(html);
  const seen = new Set<string>();
  const listings: RawListing[] = [];

  $('.poly-card').each((_, element) => {
    const card = $(element);
    const link = card.find('a.poly-component__title').first();
    const href = link.attr('href') ?? '';
    const digits = href.match(/MLB-?(\d+)/)?.[1];
    const title = link.text().trim();
    if (!digits || !title || seen.has(digits)) return;
    seen.add(digits);

    const current = card.find('.poly-price__current').first();
    const price = parseBrlAmount(
      current.find('.andes-money-amount__fraction').first().text(),
      current.find('.andes-money-amount__cents').first().text()
    );

    listings.push({
      source: 'mercadoLivre',
      searchTerm: term,
      sourceUrl: canonicalUrl(digits),
      title,
      imageUrl: card.find('img.poly-component__picture').first().attr('src'),
      observedPrice: price,
      observedPriceCurrency: price !== undefined ? 'BRL' : undefined,
      demandSignalRaw: undefined,
    });
  });

  return listings;
}

/**
 * Converte o HTML renderizado da busca do Mercado Livre em listagens. Lê primeiro o estado embutido
 * em `_n.ctx.r` (traz `sold_quantity`) e cai para os cards `.poly-card` do DOM. Lança
 * SourceBlockedError quando a página é uma tela de bloqueio em vez de resultados.
 */
export function parseMercadoLivreSearch(html: string, finalUrl: string, term: string): RawListing[] {
  if (finalUrl.includes('account-verification') || html.includes('/gz/account-verification')) {
    throw new SourceBlockedError('mercadoLivre', 'redirecionou para verificação de conta');
  }
  if (html.includes('Hubo un error accediendo a esta pagina')) {
    throw new SourceBlockedError('mercadoLivre', 'página de erro servida no lugar dos resultados');
  }

  const state = extractState(html);
  if (state) {
    const stateListings = listingsFromState(state, term);
    // Estado com results mas nada aproveitável = o ML mudou o formato do estado; tenta o DOM em
    // vez de registrar "0 resultados" por 24h.
    if (stateListings.length > 0 || state.results.length === 0) return stateListings;
  }

  const domListings = listingsFromDom(html, term);
  if (domListings.length > 0) return domListings;

  const reason = /captcha/i.test(html) ? 'captcha' : 'página sem resultados nem estado de busca';
  throw new SourceBlockedError('mercadoLivre', reason);
}
