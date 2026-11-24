# Mercado Livre via scraping — design (mudança pequena)

## Por quê

A API oficial do Mercado Livre (OAuth + `GET /sites/MLB/search`) só acessa os produtos da própria loja do vendedor autenticado. Ela não serve para pesquisa de mercado. O usuário já viu isso na prática num projeto anterior. O adapter da Fase 4 foi construído em cima dessa API e, por isso, não funciona. Esta mudança troca o adapter por scraping da página pública de busca e remove o OAuth que ficaria sem uso.

## Objetivos / não-objetivos / anti-objetivos

- **Objetivo:** para cada termo salvo, trazer título, link, foto, preço (BRL) e sinal de demanda (`sold_quantity`) dos anúncios do ML, como o adapter antigo fazia.
- **Não-objetivo:** abrir a página de detalhe de cada anúncio (peso, dimensões). Margem e Encaixe A1 continuam N/D, como nas outras fontes.
- **Anti-objetivo (prioridade do usuário):** nada que coloque a conta do ML em risco. O scraper **nunca faz login** e não usa cookies nem credenciais do usuário. O risco que sobra é o ML desconfiar do IP residencial e pedir captcha. O design para no primeiro sinal de bloqueio em vez de insistir.

## Reconhecimento feito (2026-11-24, no IP residencial do usuário)

| Tentativa | Resultado |
|---|---|
| `fetch`/curl, UA de bot ou de Chrome | redireciona para `/gz/account-verification` (HTTP 200 com tela de login) |
| Chrome headless padrão (UA contém `HeadlessChrome`) | página "Hubo un error accediendo a esta pagina", ~2,5 KB, 0 anúncios |
| Chrome headed | ✅ 60 anúncios |
| Chrome headless + UA de Chrome normal + `--disable-blink-features=AutomationControlled` + `locale: pt-BR` | ✅ 60 anúncios |

O HTML renderizado traz o estado da página em `_n.ctx.r={...}`. Lá cada resultado aparece como um objeto `polycard` (`metadata.id`, título, preço, foto), e o array `printed_result` traz `item_id`, `type` (`PAD` = anúncio pago, `ORGANIC`), `price`, `price_currency` e `sold_quantity` em faixas (50, 100, 1000, 10000). Nos anúncios pagos, `metadata.url` é um link de rastreamento de clique.

## Abordagens consideradas

1. **Playwright headless "disfarçado" + leitura do JSON embutido (escolhida).** Funcionou no teste e não precisa de dependência nova nem de custo. O JSON é mais estável do que classes CSS.
2. **`playwright-extra`/`puppeteer-extra` com o plugin stealth.** Esconde mais sinais de automação. Fica como **plano B**, citado pelo usuário: usar só se a abordagem 1 começar a ser bloqueada. Não entra agora.
3. **API paga de scraping (Apify, Bright Data).** É a mais robusta, mas custa dinheiro e exige credencial. É exagero para uso pessoal com poucos termos.

## Design

- **Fetcher próprio do ML (só navegador).** O HTTP simples sempre falha no ML, então ele não é tentado; o `htmlFetcher` genérico continua igual para MakerWorld e Printables. Configuração: Chromium do Playwright, headless, `--disable-blink-features=AutomationControlled`, User-Agent de Chrome desktop montado a partir de `browser.version()` (sem `Headless`), `locale: 'pt-BR'`, viewport 1366×768, `waitUntil: 'domcontentloaded'` e espera curta pelo resultado.
- **Um navegador por varredura**, reutilizado entre os termos do ML e fechado no fim, em vez de abrir e fechar um Chromium a cada termo.
- **Ritmo educado:** pausa aleatória de 4 a 9 s entre termos do ML (os outros adapters continuam com o `RATE_LIMIT_MS` atual). O cache de 24 h por (fonte, termo) já evita buscas repetidas. Só a 1ª página de resultados.
- **Extração:** primeiro o JSON de `_n.ctx.r` (polycards + `printed_result` cruzados por id). Se o JSON não for encontrado ou não fizer parse, cai para o DOM (`.poly-card` / `li.ui-search-layout__item`). O link do anúncio é montado a partir do id (`https://produto.mercadolivre.com.br/MLB-<número>`), e não da URL de rastreamento. **Anúncios pagos (`PAD`) entram**, deduplicados por id. *Decisão minha:* eles também são demanda real e o usuário não falou deles. Se preferir só orgânicos, é um filtro de uma linha.
- **Detecção de bloqueio:** URL contendo `account-verification`, texto "Hubo un error", captcha ou página sem estado nem cards. Nesses casos o adapter lança um `SourceBlockedError` próprio. Ao recebê-lo, o orquestrador **para de tentar os termos restantes daquela fonte na varredura** e marca o status `blocked` (novo valor no progresso, mostrado na UI como "Mercado Livre bloqueou a busca — tente mais tarde"). Uma pausa em memória de 6 h impede que o ML seja tentado de novo antes disso. "0 resultados" legítimo continua diferente de bloqueio.
- **Configuração:** o ML vira fonte pública, com `isConfigured()` sempre `true`.
- **Remoção do OAuth:** `mercadoLivreAuth.ts`, `routes/mercadoLivreAuth.ts` e o mount em `app.ts`, o bloco `mercadoLivre` do schema `SourceCredentials` e da validação Zod de `routes/sourceCredentials.ts`, `tests/mercadoLivreAuth.test.ts`, os campos Client ID/Secret e o botão "Conectar" em `SettingsSourcesPage`, o redirecionamento `?mercadoLivreConectado` em `SettingsPage` e a parte do ML em `web/src/api/sourceCredentials.ts`. Os docs antigos no Mongo ficam com campos órfãos, que são inofensivos e não precisam de migração. README e `docker-compose.yml` (`WEB_PUBLIC_URL`/`API_PUBLIC_URL` existiam por causa do callback OAuth, conferir se ainda têm outro uso) atualizados.
- **Testes:** parser testado com fixture HTML real salva do teste (reduzida); casos de bloqueio (account-verification, "Hubo un error") → `SourceBlockedError`; orquestrador para a fonte após o bloqueio e respeita a pausa. Sem rede nos testes.
- **Validação obrigatória antes de dar como pronto:** rodar uma busca real **dentro do container Docker**, porque lá roda o Chromium do Playwright e não o Chrome do Windows usado no teste. Se o container for bloqueado, aí entra o plano B (plugin stealth).

## Fica para quem implementar

Nomes exatos de funções e arquivos, o caminho do JSON dentro de `_n.ctx.r` (confirmar na fixture), o tamanho da fixture e o texto exato da UI.
