# Fatia Certa — Fase 4: Buscador de Modelos com Potencial Comercial — Design

**Data:** 2026-11-23
**Status:** Aprovado para planejamento de implementação

## 1. Propósito

Ajudar o usuário a descobrir modelos 3D com sinal de demanda real e bom encaixe comercial para a Bambu A1, varrendo cinco fontes externas (Mercado Livre, Etsy, Thingiverse, MakerWorld, Printables) sob um termo de busca escolhido pelo usuário. O resultado é sempre uma **sugestão para investigação manual** — o sistema nunca cadastra um modelo no catálogo, nunca ajusta preço, nunca age em nome do usuário. Esta fase não altera o motor de custo/preço (`packages/core`); reaproveita-o apenas para estimar margem quando a fonte expõe dados suficientes.

Princípio central do score: **nunca inventar um número que a fonte não sustenta**. Fontes diferentes expõem dados diferentes — Mercado Livre/Etsy/Thingiverse dão sinal de demanda (vendas, curtidas, downloads) mas não dão tempo de impressão nem peso; MakerWorld/Printables dão tempo de impressão e peso estimados (por serem sites de arquivo fatiável) mas um sinal de demanda mais fraco (curtidas/downloads, não vendas reais). O score reflete essa assimetria de forma transparente, nunca a esconde.

## 2. Arquitetura e armazenamento

### 2.1 Backend

```
apps/api/src/integrations/modelDiscovery/
  types.ts              → interface comum SourceAdapter, RawListing
  mercadoLivre.ts        → API oficial, OAuth 2.0
  etsy.ts                → Etsy Open API v3, API key
  thingiverse.ts         → API oficial, API token
  makerWorld.ts           → scraping leve (HTTP + cheerio, fallback Playwright)
  printables.ts           → scraping leve (HTTP + cheerio, fallback Playwright)
  scoreEngine.ts          → cálculo dos 4 componentes + score composto
  orchestrator.ts         → roda todas as fontes configuradas contra todos os termos salvos, isola falhas por fonte
```

Todo adaptador implementa:
```ts
interface SourceAdapter {
  name: string;
  isConfigured(): Promise<boolean>;
  search(term: string): Promise<RawListing[]>;
}
```
Uma fonte sem credencial retorna `isConfigured(): false` e o orquestrador nunca chama `search` nela — aparece na UI como "não configurado", nunca como erro. Uma falha dentro de `search` (rede, rate limit, scraping sem resultado) é capturada pelo orquestrador e isolada: as outras fontes e termos continuam normalmente.

### 2.2 Dados novos (MongoDB)

- **`discoveredModels`** — um documento por `(fonte, termo, item)` encontrado: `source`, `searchTerm`, `sourceUrl`, `title`, `imageUrl?`, `observedPrice?` + `observedPriceCurrency?` (`'BRL' | 'USD'` — **preço na moeda nativa da fonte, nunca convertido**: Mercado Livre reporta em BRL; Etsy e, quando pago, MakerWorld/Printables normalmente em USD; Thingiverse não tem preço), `demandSignalRaw` (métrica nativa da fonte — vendas, curtidas, downloads), `printTimeMinutes?`, `weightGramsEstimate?`, `fitsA1Volume?` (boolean | null), `scoreComponents` ({demand, throughput, volumeFit, margin} — cada um `number | null`), `compositeScore`, `isPartialScore` (boolean — true quando algum componente é `null`), `discoveredAt`, `cachedUntil` (24h após `discoveredAt` — reaproveitado por `(source, searchTerm)` antes de bater na fonte de novo).
- **`searchTerms`** — lista editável: `{ term: string }`, um documento por termo salvo.
- **`sourceCredentials`** — singleton (mesmo padrão de `energyConfig`): `mercadoLivre: { clientId?, clientSecret?, accessToken?, refreshToken?, tokenExpiresAt? }`, `etsy: { apiKey? }`, `thingiverse: { apiToken? }`, `defaultFilamentTypeId?` (o `FilamentType` usado como referência pra estimar margem). MakerWorld/Printables não têm campos de credencial.

### 2.3 OAuth do Mercado Livre

- `GET /api/auth/mercado-livre/start` — redireciona para a tela de autorização do Mercado Livre com `client_id` (de `sourceCredentials`), `redirect_uri` apontando para o callback abaixo, e um `state` aleatório. O `state` é guardado em uma variável de módulo em memória (um `Map<string, { createdAt: Date }>`, expirando entradas com mais de 10 minutos) — suficiente para um processo Node único e uso local de uma pessoa só; nenhuma sessão HTTP/cookie é introduzida no projeto só para isso.
- `GET /api/auth/mercado-livre/callback` — recebe `code`+`state`, valida o `state`, troca o código por `access_token`+`refresh_token` junto à API do Mercado Livre, grava em `sourceCredentials`, redireciona de volta para a sub-aba "Fontes de Busca" das Configurações com uma mensagem de sucesso.
- Antes de cada chamada à API do Mercado Livre, o adaptador verifica `tokenExpiresAt`; se vencido, renova via `refresh_token` automaticamente e persiste o novo token. Só surge erro para o usuário se a própria renovação falhar — nesse caso, a UI pede para reconectar.

## 3. Adaptadores de scraping (MakerWorld / Printables)

Estratégia em duas camadas, por fonte:

1. **HTTP leve primeiro**: `fetch` na URL de busca pública + `cheerio` para extrair os cartões de resultado (título, link, tempo/peso estimado quando presente no HTML estático, contagem de curtidas/downloads). Timeout de 10s, `User-Agent` identificável e educado.
2. **Detecção de necessidade de JS**: se os seletores esperados não forem encontrados no HTML (sinal de "casca vazia" renderizada por JavaScript), cai para o passo 3.
3. **Fallback headless (Playwright)**: abre a página de busca em um Chromium headless, espera os cartões de resultado aparecerem (`waitForSelector`, timeout próprio), extrai o HTML renderizado e reaproveita o mesmo parser do `cheerio` do passo 1.

**Cache agressivo (24h)**: antes de buscar, o orquestrador verifica se já existe um `discoveredModels` com `cachedUntil` no futuro para aquele `(source, searchTerm)`; se sim, reaproveita os documentos existentes em vez de bater na fonte de novo.

**Rate limit**: uma fila simples com espaçamento mínimo (1 busca por segundo por fonte) entre requisições, consistente com o princípio de "coleta leve e educada" já estabelecido na Fase 1 §6.

**Resultado sem dados**: zero resultados do HTML/headless (termo legitimamente sem achados) é distinto de uma falha de rede/parsing — o primeiro aparece como "0 resultados", o segundo como "indisponível agora".

## 4. Motor de score comercial

Quatro componentes, cada um normalizado em 0–100, calculado **somente quando o dado existe** na fonte — ausência vira `null` (exibido como "N/D"), nunca um valor arbitrário como zero:

1. **Sinal de demanda** — normalizado por percentil dentro do próprio lote de resultados daquela busca (não entre fontes diferentes, já que "vendas no Mercado Livre" e "curtidas no Thingiverse" não são comparáveis em valor absoluto). Métrica nativa por fonte: Mercado Livre/Etsy → vendas ou favoritos do anúncio público; Thingiverse → curtidas + número de "makes"; MakerWorld/Printables → curtidas + downloads.
2. **Throughput de impressão** — só calculável quando a fonte expõe `printTimeMinutes` (MakerWorld/Printables). `peças/hora = 60 / printTimeMinutes`, normalizado contra uma faixa de referência (até 4h = ótimo, acima de 12h = ruim). `null` para Mercado Livre/Etsy/Thingiverse.
3. **Encaixe no volume da A1** — só calculável quando a fonte expõe dimensões (MakerWorld/Printables, quando disponível). Binário: cabe em 256×256×256mm sem suporte/corte = 100; não cabe = 0; dimensão desconhecida = `null` (nunca penalizado por falta de dado).
4. **Margem estimada** — só calculável quando há `printTimeMinutes`/`weightGramsEstimate` (MakerWorld/Printables) **e** um `observedPrice` com `observedPriceCurrency === 'BRL'`. O motor de custo do `packages/core` trabalha em reais; **não há conversão de câmbio nesta fase** (evita a imprecisão de uma taxa de câmbio que fica desatualizada) — um preço em USD simplesmente não gera o componente de margem, aparecendo como "N/D" mesmo que os outros três componentes estejam disponíveis. Na prática, nenhuma das cinco fontes desta fase expõe peso/dimensões estimados na própria página de busca (isso normalmente só existe na página de detalhe do modelo); por isso, nesta fase, os componentes "Encaixe A1" e "Margem estimada" nunca são calculados — aparecem sempre como N/D. A extração desses dados exigiria uma requisição extra por item (visitar a página de detalhe), o que fica para uma fase futura. O motor de cálculo (`marginEstimateService.ts`) já existe e está testado, pronto para ser alimentado quando essa extração existir. Quando calculável (em uma fase futura), roda as funções de custo de `packages/core` (mesmas da Fase 1) usando o `defaultFilamentTypeId` configurado em `sourceCredentials` e os parâmetros de energia/depreciação/manutenção já cadastrados, produzindo o lucro estimado se vendido àquele preço observado.

**Score composto**: média dos componentes **disponíveis** (não dos 4 fixos) — um item do Mercado Livre com só o componente de demanda calculado ainda recebe um score baseado nele, marcado com `isPartialScore: true` na UI para não ser confundido com um item com os 4 componentes calculados.

## 5. Frontend

### 5.1 `DiscoveredModelsPage` (`/modelos-descobertos`)

Nova entrada "Modelos Descobertos" na Sidebar. Três blocos:

- **Termos de busca salvos**: lista editável simples (adicionar/remover string), sem precisar do `ResourceCrudPage` genérico (é uma lista de valores únicos, não um recurso com formulário multi-campo).
- **Botão "Buscar agora"**: dispara `POST /api/discovery/search`, roda todas as fontes configuradas contra todos os termos salvos. Mostra progresso por fonte em tempo real (polling simples, reaproveitando o padrão de `refetchInterval` da Fase 3): "Mercado Livre: buscando...", "Etsy: não configurado", "MakerWorld: 12 resultados", "Printables: indisponível agora".
- **Resultados**: tabela/grade de `discoveredModels`, ordenável por `compositeScore`, cada item mostrando imagem (se houver), título, fonte, preço observado, os 4 componentes (com "N/D" quando `null`), score composto (com indicação visual de parcial), e um link para o anúncio/arquivo original. Filtros por fonte e por termo. **Nenhuma ação automática** — sem "adicionar ao catálogo", sem "ajustar preço"; cadastro de um modelo real continua manual, na tela de Modelos já existente.

### 5.2 `SettingsPage` — nova sub-aba "Fontes de Busca"

- Mercado Livre: campos de `clientId`/`clientSecret` + botão "Conectar Mercado Livre" (inicia o OAuth), com indicação visual de conectado/desconectado.
- Etsy: campo de API key.
- Thingiverse: campo de API token.
- Seletor de "Filamento de referência para estimativas de margem" (`relation-select` de `FilamentType`, reaproveitando o padrão já existente).

## 6. Tratamento de erro

- Fonte sem credencial: nunca tenta a chamada, aparece como "não configurado" — não é erro.
- Fonte configurada que falha na chamada: isolada àquela fonte ("indisponível agora"); as demais fontes/termos seguem normalmente, nunca um 500 na varredura inteira.
- Scraping sem resultado real (0 achados): distinto de falha de parsing/rede.
- Token OAuth expirado: renovação automática via refresh token; erro para o usuário só se a renovação falhar.

## 7. Testes

- Cada adaptador: testes unitários com fixtures de HTML/JSON, cliente HTTP mockado — sem bater em fontes reais.
- `scoreEngine.ts`: testes unitários puros cobrindo "todos os componentes disponíveis", "só demanda disponível" e o cálculo de margem reaproveitando o motor de custo existente.
- `apps/api`: testes de rota para `GET/POST /api/search-terms`, `POST /api/discovery/search`, `GET /api/discovered-models`, e o fluxo OAuth do Mercado Livre com o provedor mockado.
- `apps/web`: Vitest + Testing Library para `DiscoveredModelsPage` (progresso por fonte, tabela, filtros) e a sub-aba "Fontes de Busca".
- Sem teste de integração contra APIs/sites reais — fora do alcance de CI, mesmo princípio da Fase 3 para o MQTT.

## 8. Docker e dependências

- `apps/api/package.json`: `playwright` (inclui download do Chromium na instalação), `cheerio`. Sem dependência nova de OAuth — implementação direta com `fetch`/`crypto`.
- `apps/api/Dockerfile`: estágio de build instala as dependências de sistema do Chromium (`playwright install-deps` ou pacotes `apt` equivalentes), documentado com comentário explícito sobre o aumento de tamanho da imagem.
- Sem mudança de serviço no `docker-compose.yml` (continua `mongo` + `api` + `web`).

## 9. Fora de escopo (YAGNI explícito)

- Qualquer automação de cadastro/preço a partir de um modelo descoberto — sempre revisão e ação manual.
- Varredura agendada/automática — fica para o futuro (ver Fase 1 §7, ideia de bot no Telegram que poderia disparar isso).
- Fontes além das 5 já definidas (Fase 1 §9 já limitava isso).
- Histórico de variação de preço/demanda ao longo do tempo — cada varredura é um snapshot novo, sem série temporal.
- Qualquer login/autorização feito em nome do usuário — as credenciais de cada fonte são sempre do próprio app/conta do usuário nessas plataformas, nunca provisionadas pelo sistema.
