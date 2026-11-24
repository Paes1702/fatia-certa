import * as cheerio from 'cheerio';
import { SourceAdapter, RawListing } from './types';
import { fetchHtml } from './htmlFetcher';

function parsePrintTimeToMinutes(text: string): number | undefined {
  const hoursMatch = text.match(/(\d+)\s*h/);
  const minutesMatch = text.match(/(\d+)\s*m/);
  const hours = hoursMatch ? Number(hoursMatch[1]) : 0;
  const minutes = minutesMatch ? Number(minutesMatch[1]) : 0;
  if (!hoursMatch && !minutesMatch) return undefined;
  return hours * 60 + minutes;
}

// Verifica se a página foi renderizada com sucesso — aceita tanto "achou cartões de
// resultado" quanto "renderizou um estado de 'sem resultados' explícito", para não
// confundir uma busca legitimamente vazia com uma falha de carregamento/bloqueio.
// O texto exato do estado vazio é um palpite best-effort, mesma categoria de incerteza
// dos seletores CSS em si — ainda não validado contra o site real.
export function looksLikeRenderedSearchPage(html: string): boolean {
  const lower = html.toLowerCase();
  return (
    html.includes('print-card') ||
    lower.includes('no results') ||
    lower.includes('no models found') ||
    lower.includes('nenhum resultado')
  );
}

export const printablesAdapter: SourceAdapter = {
  name: 'printables',

  async isConfigured() {
    return true; // fonte pública, sem credencial
  },

  async search(term: string): Promise<RawListing[]> {
    const url = `https://www.printables.com/search/models?q=${encodeURIComponent(term)}`;
    const html = await fetchHtml(url, looksLikeRenderedSearchPage);

    const $ = cheerio.load(html);
    const listings: RawListing[] = [];

    $('.print-card').each((_, element) => {
      const card = $(element);
      const link = card.find('.print-card__link').attr('href');
      const title = card.find('.print-card__title').first().text().trim();
      if (!link || !title) return;

      const imageUrl = card.find('.print-card__image').attr('src');
      const likesText = card.find('.print-card__likes').first().text().trim();
      const printTimeText = card.find('.print-card__print-time').first().text().trim();

      listings.push({
        source: 'printables',
        searchTerm: term,
        sourceUrl: link,
        title,
        imageUrl,
        demandSignalRaw: likesText ? Number(likesText) : undefined,
        printTimeMinutes: printTimeText ? parsePrintTimeToMinutes(printTimeText) : undefined,
      });
    });

    return listings;
  },
};
