import { chromium } from 'playwright';

const SEARCH_BASE_URL = 'https://lista.mercadolivre.com.br/';

export function buildSearchUrl(term: string): string {
  const slug = term.trim().toLowerCase().replace(/\s+/g, '-');
  return `${SEARCH_BASE_URL}${encodeURIComponent(slug)}`;
}

export interface MercadoLivreSession {
  fetchSearchPage(term: string): Promise<{ html: string; finalUrl: string }>;
  close(): Promise<void>;
}

/**
 * Abre um Chromium headless que não se anuncia como headless. Em 2026-11-24 o Mercado Livre servia
 * uma página de erro falsa para o UA padrão "HeadlessChrome" e a tela de login para fetch simples;
 * com UA de Chrome comum + flag de automação desligada a busca pública renderiza normalmente.
 * Nunca faz login nem carrega cookies: cada sessão é um contexto novo e anônimo.
 */
export async function openMercadoLivreSession(): Promise<MercadoLivreSession> {
  const browser = await chromium.launch({
    headless: true,
    args: ['--disable-blink-features=AutomationControlled'],
  });
  try {
    const context = await browser.newContext({
      locale: 'pt-BR',
      viewport: { width: 1366, height: 768 },
      userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version()} Safari/537.36`,
    });

    return {
      async fetchSearchPage(term: string) {
        const page = await context.newPage();
        try {
          await page.goto(buildSearchUrl(term), { waitUntil: 'domcontentloaded', timeout: 30000 });
          try {
            await page.waitForSelector('script:has-text("_n.ctx.r"), .poly-card', { state: 'attached', timeout: 10000 });
          } catch {
            // segue mesmo assim — o parser decide se é resultado, vazio ou bloqueio
          }
          return { html: await page.content(), finalUrl: page.url() };
        } finally {
          await page.close();
        }
      },
      async close() {
        await browser.close();
      },
    };
  } catch (err) {
    await browser.close();
    throw err;
  }
}
