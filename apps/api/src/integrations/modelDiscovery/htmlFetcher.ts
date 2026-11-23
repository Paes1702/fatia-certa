import { chromium } from 'playwright';

export async function fetchHtml(url: string, hasExpectedContent: (html: string) => boolean): Promise<string> {
  const res = await fetch(url, { headers: { 'User-Agent': 'FatiaCertaBot/1.0 (+uso pessoal, varredura leve e educada)' } });
  if (res.ok) {
    const html = await res.text();
    if (hasExpectedContent(html)) return html;
  }

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.goto(url, { timeout: 15000 });
    try {
      await page.waitForSelector('body', { timeout: 10000 });
    } catch {
      // segue mesmo assim — o conteúdo final é validado abaixo
    }
    const html = await page.content();
    if (!hasExpectedContent(html)) {
      throw new Error(`Conteúdo esperado não encontrado em ${url}, mesmo após renderização headless`);
    }
    return html;
  } finally {
    await browser.close();
  }
}
