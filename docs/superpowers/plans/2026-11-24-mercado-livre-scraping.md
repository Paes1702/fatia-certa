# Mercado Livre via scraping — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Mercado Livre OAuth-API discovery adapter with a headless-browser scraper of the public search page, stop politely on the first block, and delete the dead OAuth plumbing.

**Architecture:** A pure parser (`mercadoLivreParser.ts`) turns rendered search HTML into `RawListing[]`, reading the embedded `_n.ctx.r` state first and falling back to the `.poly-card` DOM. It throws `SourceBlockedError` on block pages. A browser session module (`mercadoLivreBrowser.ts`) owns one Playwright Chromium per discovery run, configured to not look headless. The orchestrator gains optional per-adapter session hooks, a per-adapter politeness delay, and handling for blocks: stop the source for the run, mark it `blocked`, and skip it for 6 h.

**Tech Stack:** TypeScript, Express, Mongoose, Playwright (already a dependency), cheerio (already a dependency), Jest + ts-jest (api), Vitest + Testing Library (web).

**Spec:** `docs/superpowers/specs/2026-11-24-mercado-livre-scraping-design.md`

## Global Constraints

- The scraper never logs in and never sends cookies or credentials of the user. Each session uses a fresh browser context.
- Chromium launch: `headless: true`, `args: ['--disable-blink-features=AutomationControlled']`. Context: `locale: 'pt-BR'`, `viewport: { width: 1366, height: 768 }`, `userAgent: \`Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${browser.version()} Safari/537.36\`` (never containing `Headless`).
- Search URL: `https://lista.mercadolivre.com.br/<termo>`, with the term lowercased, trimmed, whitespace runs replaced by `-`, then `encodeURIComponent`. First page only.
- Delay between ML terms: random integer in [4000, 9000] ms. Other adapters keep `RATE_LIMIT_MS = 1000`.
- Block cooldown: 6 h (`6 * 60 * 60 * 1000`), in memory.
- Listing URL is always `https://produto.mercadolivre.com.br/MLB-<digits>`, never the `click1.mercadolivre.com.br` tracking URL.
- Image URL from picture id: `https://http2.mlstatic.com/D_NQ_NP_<pictureId>-O.webp`.
- Paid ads (`PAD`) are included, deduplicated by item id (first occurrence wins).
- UI copy for the new status: `bloqueou a busca — tente mais tarde`.
- Do not change `htmlFetcher.ts` (MakerWorld/Printables still use it).
- Do not add `playwright-extra` / `puppeteer-extra` (plan B, out of scope).

## Review Focus

1. **ML changes markup and the state blob is missing but cards exist.** Expect the DOM fallback to return listings, not a "blocked" error. Pinned in Task 1 (`search-dom-only.html` test).
2. **Block page served with HTTP 200 mid-run, on the 2nd of 5 terms.** Expect no requests for terms 3 to 5, status `blocked`, and the 1st term's results kept. Pinned in Task 3.
3. **User clicks "Buscar" again right after a block.** Expect ML to be skipped with status `blocked`, without launching a browser. Pinned in Task 3 (cooldown test).
4. **Browser launch itself fails** (e.g. Chromium missing in the image). Expect the source to be `unavailable` (not a crash), and the remaining sources still run. Pinned in Task 3.
5. **Term with accents/spaces ("porta controle ps5", "suporte de câmera").** Expect a correct slug URL. Pinned in Task 2.

---

### Task 1: Parser + block detection

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/mercadoLivreParser.ts`
- Modify: `apps/api/src/integrations/modelDiscovery/types.ts` (add `SourceBlockedError`)
- Test: `apps/api/tests/modelDiscoveryMercadoLivreParser.test.ts`
- Fixtures (already committed with this plan, trimmed from a real page on 2026-11-24): `apps/api/tests/fixtures/mercadoLivre/{search-with-state,search-dom-only,blocked-account-verification,blocked-error-page}.html`

**Interfaces:**
- Produces:
  - `export class SourceBlockedError extends Error` in `types.ts` (`name = 'SourceBlockedError'`, constructor `(source: SourceName, reason: string)`, public readonly `source`).
  - `export function parseMercadoLivreSearch(html: string, finalUrl: string, term: string): RawListing[]` that throws `SourceBlockedError('mercadoLivre', …)` when blocked.

**Facts about the real structure (verified on the fixture):**
- State: the JSON object literal right after `_n.ctx.r=` in a `<script>`, terminated by `;_n.ctx.r.assets`. Parse it with `JSON.parse`; `/` escapes are valid JSON.
- `state.appProps.pageProps.initialState.results[]`: each has `polycard.metadata.id` (`"MLB5560009233"`), `polycard.pictures.pictures[0].id`, and `polycard.components[]`. In that array, `type: 'title'` holds `title.text`, and `type: 'price'` holds `price.current_price.value` and `.currency`.
- `initialState.melidata_track.event_data.printed_result[]`: `item_id`, `type` (`PAD`|`ORGANIC`), `sold_quantity` (may be absent).
- DOM fallback: `li.ui-search-layout__item` / `.poly-card`. Title and link come from `a.poly-component__title`, and the id from `/MLB-?(\d+)/` on that href (it appears as `wid=MLB…` or `item_id%3AMLB…` in ad links). Price comes from `.poly-price__current .andes-money-amount__fraction` (`.` is the thousands separator) plus the optional `.andes-money-amount__cents`. Image comes from `img.poly-component__picture` `src`. No sold count in the DOM, so `demandSignalRaw` is undefined.
- Block signals: `finalUrl` or html contains `account-verification`; html contains `Hubo un error accediendo a esta pagina`; html contains `captcha` (case-insensitive) and no results. A page with neither state results nor cards is also treated as blocked. A legit empty search page renders the state with `results: []`, so state present plus zero results returns `[]`.

- [ ] **Step 1: Write the failing tests**

```ts
describe('parseMercadoLivreSearch', () => {
  it('lê o estado embutido: 5 anúncios únicos, com link canônico, foto, preço BRL e vendidos', () => {
    const out = parseMercadoLivreSearch(fixture('search-with-state.html'), 'https://lista.mercadolivre.com.br/suporte-headset', 'suporte headset');
    expect(out).toHaveLength(5); // fixture has 6 results, MLB5221090989 duplicated
    expect(out[0]).toEqual({
      source: 'mercadoLivre', searchTerm: 'suporte headset',
      sourceUrl: 'https://produto.mercadolivre.com.br/MLB-5560009233',
      title: 'Suporte Para Headset Gamer Aranha Com Capuz 26cm Mesa',
      imageUrl: 'https://http2.mlstatic.com/D_NQ_NP_696600-MLB121535207255_112026-O.webp',
      observedPrice: 84.49, observedPriceCurrency: 'BRL', demandSignalRaw: undefined,
    });
    expect(out.find((l) => l.sourceUrl.endsWith('MLB-3759497725'))?.demandSignalRaw).toBe(10000);
    expect(out.find((l) => l.sourceUrl.endsWith('MLB-5062908991'))).toMatchObject({ observedPrice: 19, demandSignalRaw: 50 });
  });
  it('sem estado embutido, cai para o DOM .poly-card', () => {
    const out = parseMercadoLivreSearch(fixture('search-dom-only.html'), 'https://lista.mercadolivre.com.br/suporte-headset', 'suporte headset');
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({ sourceUrl: 'https://produto.mercadolivre.com.br/MLB-5560009233', observedPrice: 84.49, observedPriceCurrency: 'BRL' });
    expect(out[0].title.length).toBeGreaterThan(0);
  });
  it('estado com results vazio → [] (0 resultados legítimo, não bloqueio)', () => { /* inline html with _n.ctx.r={"appProps":{"pageProps":{"initialState":{"results":[]}}}};_n.ctx.r.assets={} */ });
  it('tela de account-verification → SourceBlockedError', () => {
    expect(() => parseMercadoLivreSearch(fixture('blocked-account-verification.html'), 'https://www.mercadolivre.com.br/gz/account-verification?go=x', 't')).toThrow(SourceBlockedError);
  });
  it('página "Hubo un error" (headless detectado) → SourceBlockedError', () => { /* blocked-error-page.html */ });
  it('página sem estado e sem cards → SourceBlockedError', () => { /* '<html><body>oi</body></html>' */ });
});
```

The `fixture()` helper reads from `tests/fixtures/mercadoLivre/`. Before asserting, confirm the expected prices and ids in the DOM fixture by reading it. They come from the same real page, so the 1st card is `MLB5560009233` at R$ 84,49.

- [ ] **Step 2: Run and see it fail.** Run `pnpm --filter @fatia-certa/api test -- modelDiscoveryMercadoLivreParser`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `SourceBlockedError` and `parseMercadoLivreSearch`.** Extract the state with a balanced-brace scan (string/escape aware) from `_n.ctx.r=`, not with a regex. Any parse failure falls through to the DOM path. Price from state is used only when `currency === 'BRL'`.
- [ ] **Step 4: Run and see it pass.** Same command. Expected: PASS (6 tests).
- [ ] **Step 5: Commit.** `feat(api): Mercado Livre search parser with block detection`

---

### Task 2: Browser session + adapter rewrite

**Files:**
- Create: `apps/api/src/integrations/modelDiscovery/mercadoLivreBrowser.ts`
- Rewrite: `apps/api/src/integrations/modelDiscovery/mercadoLivre.ts`
- Modify: `apps/api/src/integrations/modelDiscovery/types.ts` (optional adapter hooks)
- Rewrite test: `apps/api/tests/modelDiscoveryMercadoLivre.test.ts` (drop all OAuth/Mongo setup)

**Interfaces:**
- Consumes: `parseMercadoLivreSearch`, `SourceBlockedError` (Task 1).
- Produces:
  - `types.ts` `SourceAdapter` gains optional members: `startSession?(): Promise<void>`, `endSession?(): Promise<void>`, `delayBeforeSearchMs?(): number`.
  - `mercadoLivreBrowser.ts`: `export function buildSearchUrl(term: string): string`; `export interface MercadoLivreSession { fetchSearchPage(term: string): Promise<{ html: string; finalUrl: string }>; close(): Promise<void> }`; `export async function openMercadoLivreSession(): Promise<MercadoLivreSession>`.
  - `mercadoLivreAdapter`: `isConfigured()` always `true`. `startSession` opens the session. `search(term)` uses the open session, or opens a one-off session and closes it afterwards if none is open. It parses with Task 1 and lets `SourceBlockedError` propagate. `endSession` closes the session and is idempotent. `delayBeforeSearchMs()` returns a random int in [4000, 9000].

- [ ] **Step 1: Write the failing tests** (`jest.mock('../src/integrations/modelDiscovery/mercadoLivreBrowser')`, keeping the real `buildSearchUrl` via `jest.requireActual`):
  - `buildSearchUrl('porta controle ps5')` → `'https://lista.mercadolivre.com.br/porta-controle-ps5'`; `buildSearchUrl('  Suporte de  Câmera ')` → `'https://lista.mercadolivre.com.br/suporte-de-c%C3%A2mera'`.
  - `isConfigured()` resolves `true` with no DB/credentials.
  - after `startSession()`, two `search()` calls reuse one `openMercadoLivreSession` call. `endSession()` calls `close` once, and a second `endSession()` is a no-op.
  - `search()` without `startSession()` opens and closes its own session.
  - `search()` returns the parsed listings of the `search-with-state.html` fixture (length 5) when `fetchSearchPage` resolves it.
  - `search()` rejects with `SourceBlockedError` when `fetchSearchPage` resolves the account-verification fixture.
  - `delayBeforeSearchMs()` is within [4000, 9000] across 50 calls.
- [ ] **Step 2: Run and see it fail.** Run `pnpm --filter @fatia-certa/api test -- modelDiscoveryMercadoLivre.test`. Expected: FAIL.
- [ ] **Step 3: Implement `mercadoLivreBrowser.ts`.** Use the exact launch and context settings from Global Constraints. `fetchSearchPage` opens a new page in the shared context, runs `goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 })`, waits for `script:has-text("_n.ctx.r")` or `.poly-card` with a 10000 ms timeout (on timeout, continue: the parser decides), returns `{ html: await page.content(), finalUrl: page.url() }`, and closes the page. `close()` closes the browser.
- [ ] **Step 4: Rewrite `mercadoLivre.ts` per Interfaces.** Delete its import of `mercadoLivreAuth`.
- [ ] **Step 5: Run and see it pass.** Expected: PASS.
- [ ] **Step 6: Live smoke check (manual, one request, from the dev machine).** Run `pnpm --filter @fatia-certa/api exec playwright install chromium` once, then a throwaway `ts-node`/`tsx` one-liner calling `mercadoLivreAdapter.search('suporte headset')` and printing the length and the first item. Expected: ≥ 20 listings, the 1st with a `produto.mercadolivre.com.br/MLB-` URL. Paste the output into the task report. If it is blocked with bundled Chromium, report back: do **not** add stealth plugins.
- [ ] **Step 7: Commit.** `feat(api): scrape Mercado Livre search with a headless browser session`

---

### Task 3: Orchestrator — session hooks, per-adapter delay, block handling + cooldown

**Files:**
- Modify: `apps/api/src/integrations/modelDiscovery/orchestrator.ts`
- Modify: `apps/api/src/integrations/modelDiscovery/discoveryProgressStore.ts` (add `'blocked'` to `SourceProgress['status']`)
- Test: `apps/api/tests/discoveryOrchestrator.test.ts` (update the ML mock: it no longer needs to be "unconfigured" to exercise the unconfigured path; use etsy's mock for that)

**Interfaces:**
- Consumes: optional hooks from Task 2, `SourceBlockedError` from Task 1.
- Produces: `SourceProgress['status']` now includes `'blocked'`, and `export function __resetBlockCooldownsForTests(): void` from `orchestrator.ts`.

**Behavior:**
- Before any term for an adapter: if `blockedUntil[adapter.name] > Date.now()`, set status `blocked` and skip it (no `startSession`, no `search`).
- Otherwise call `startSession?.()`. If it throws, log, set `unavailable`, and continue to the next adapter.
- For each non-cached term: `await sleep(adapter.delayBeforeSearchMs?.() ?? RATE_LIMIT_MS)` and then search.
- When a term's `search` throws `SourceBlockedError`: set `blockedUntil = now + 6h`, set status `blocked`, and stop that adapter's remaining terms. Results already saved for earlier terms stay.
- `endSession?.()` always runs in a `finally` for that adapter, swallowing and logging its errors.
- Other errors keep today's per-term isolation and the `done`/`unavailable` rule.

- [ ] **Step 1: Write the failing tests** (use fake delays: mock adapters return `delayBeforeSearchMs: () => 0`; ML mock gets `startSession`/`endSession` jest.fns; call `__resetBlockCooldownsForTests()` in `afterEach`):
  - `'para a fonte no primeiro bloqueio, mantém os termos anteriores e marca blocked'`: 3 terms; ML `search` resolves listings for term 1, then rejects `new SourceBlockedError('mercadoLivre','x')` on term 2. Assert `search` was called 2 times, status `blocked`, `DiscoveredModelModel.countDocuments({ source: 'mercadoLivre', searchTerm: <term1> }) > 0`, `endSession` called once, and the other sources still `done`.
  - `'não tenta o Mercado Livre de novo durante a pausa de 6h'`: after a blocked run, a 2nd `runDiscovery()` leaves `search` and `startSession` call counts unchanged and the status `blocked`. Then, with `jest.spyOn(Date, 'now')` returning +6h+1ms, a 3rd run calls `search` again.
  - `'startSession que falha marca unavailable e segue para as outras fontes'`.
  - `'usa delayBeforeSearchMs do adapter quando existe'`: spy via a mock returning `0` and assert it was called once per non-cached term.
- [ ] **Step 2: Run and see it fail.** Run `pnpm --filter @fatia-certa/api test -- discoveryOrchestrator`. Expected: FAIL.
- [ ] **Step 3: Implement the behavior above in `runDiscovery`.**
- [ ] **Step 4: Run the whole api suite.** Run `pnpm --filter @fatia-certa/api test`. Expected: all pass except tests owned by Task 4 (OAuth). Note which ones.
- [ ] **Step 5: Commit.** `feat(api): stop a source on block and pause it for 6h; per-adapter session and delay hooks`

---

### Task 4: Remove the OAuth plumbing (API)

**Files:**
- Delete: `apps/api/src/integrations/modelDiscovery/mercadoLivreAuth.ts`, `apps/api/src/routes/mercadoLivreAuth.ts`, `apps/api/tests/mercadoLivreAuth.test.ts`
- Modify: `apps/api/src/app.ts` (remove the import and the `app.use('/api/auth/mercado-livre', …)` mount), `apps/api/src/models/SourceCredentials.ts` (remove the `mercadoLivre` subdocument), `apps/api/src/routes/sourceCredentials.ts` (remove the `mercadoLivre` Zod key and its update loop)
- Test: `apps/api/tests/sourceCredentials.test.ts`

**Interfaces:** Produces: `GET/PUT /api/source-credentials` no longer accept or return `mercadoLivre`.

- [ ] **Step 1: Update the test.** In `sourceCredentials.test.ts`, replace the ML assertions with: `PUT` with `{ mercadoLivre: { clientId: 'x' }, etsy: { apiKey: 'k' } }`, then `GET`, gives `res.body.mercadoLivre` undefined and `etsy.apiKey === 'k'`. This holds whether Zod strips the key or the route ignores it, so confirm which behavior the current schema has (`.strict()` → 400; then assert 400 instead). Add a test: `GET /api/auth/mercado-livre/start` → 404.
- [ ] **Step 2: Run and see it fail.** Run `pnpm --filter @fatia-certa/api test -- sourceCredentials`. Expected: the 404 test fails.
- [ ] **Step 3: Delete and modify the files listed above.** Run `grep -rn "mercadoLivreAuth\|ensureFreshAccessToken\|API_PUBLIC_URL\|WEB_PUBLIC_URL" apps/api/src`. Expected: no output.
- [ ] **Step 4: Typecheck and run the full api suite.** Run `pnpm --filter @fatia-certa/api exec tsc --noEmit && pnpm --filter @fatia-certa/api test`. Expected: 0 errors, all green.
- [ ] **Step 5: Commit.** `refactor(api): remove unused Mercado Livre OAuth flow`

---

### Task 5: Web — remove ML credentials UI, show "blocked"

**Files:**
- Modify: `apps/web/src/pages/SettingsSourcesPage.tsx` (remove the ML section, the `mercadoLivreConectado` success-message logic, and the `mercadoLivre` key from the save payload), `apps/web/src/pages/SettingsPage.tsx` (remove the `mercadoLivreConectado` → initial tab logic), `apps/web/src/api/sourceCredentials.ts` (remove the `mercadoLivre` type), `apps/web/src/api/discovery.ts` (add `'blocked'` to the status union), `apps/web/src/pages/DiscoveredModelsPage.tsx` (`statusLabels.blocked = () => 'bloqueou a busca — tente mais tarde'`)
- Test: `apps/web/tests/SettingsSourcesPage.test.tsx`, `apps/web/tests/DiscoveredModelsPage.test.tsx`

- [ ] **Step 1: Update and add the tests.**
  - SettingsSourcesPage: `screen.queryByText(/Conectar Mercado Livre/)` is null; `screen.queryByLabelText(/Client ID/i)` is null. Saving sends a body without a `mercadoLivre` key (assert on the mocked fetch body). Remove the old OAuth success-message test.
  - DiscoveredModelsPage: with the status mock `{ running: false, sources: { mercadoLivre: { status: 'blocked' }, … } }`, the text `Mercado Livre: bloqueou a busca — tente mais tarde` is shown.
- [ ] **Step 2: Run and see it fail.** Run `pnpm --filter @fatia-certa/web test`. Expected: the new assertions fail.
- [ ] **Step 3: Implement the changes listed in Files.**
- [ ] **Step 4: Typecheck and run the full web suite.** Run `pnpm --filter @fatia-certa/web exec tsc --noEmit && pnpm --filter @fatia-certa/web test`. Expected: all green.
- [ ] **Step 5: Commit.** `feat(web): drop Mercado Livre OAuth settings, show blocked source status`

---

### Task 6: Docs + validation inside Docker

**Files:**
- Modify: `README.md` (Fase 4 section: ML needs no credential, scraped via headless browser with a 4–9 s pace, stops and pauses 6 h on block, never logs in; remove any OAuth or `*_PUBLIC_URL` instructions if present)

- [ ] **Step 1: Update the README.**
- [ ] **Step 2: Build and run in Docker.** Run `docker compose up -d --build`, then inside the api container run one real search through the compiled adapter: `docker compose exec api node -e "require('./dist/integrations/modelDiscovery/mercadoLivre').mercadoLivreAdapter.search('suporte headset').then(r=>console.log(r.length, r[0]))"` (adjust the path to the image's working dir). Expected: ≥ 20 and a `produto.mercadolivre.com.br/MLB-` URL. Record the output. **If blocked, stop and report.** Plan B (stealth plugin) is a new decision for the user.
- [ ] **Step 3: Run the full monorepo suite.** Run `pnpm -r test`. Expected: core, api and web all green. Record the counts.
- [ ] **Step 4: Commit.** `docs: Mercado Livre is now scraped, no credentials needed`
