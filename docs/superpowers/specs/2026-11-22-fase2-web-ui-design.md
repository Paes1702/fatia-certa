# Fatia Certa — Fase 2: Interface Web — Design

**Data:** 2026-11-22
**Status:** Aprovado para planejamento de implementação

## 1. Propósito

Construir a interface web que consome a API da Fase 1 (já implementada e mesclada no `master`): uma SPA React responsiva, acessível também pelo celular na rede local, que permite ao usuário cadastrar seus dados (filamentos, canais, modelos, configurações), ver a cotação de preço recalculada em tempo real com explicações dos termos fiscais, registrar vendas, e acompanhar o saldo das duas reservas. Esta fase não adiciona nenhuma lógica de negócio nova — toda a regra de custo/preço já existe em `packages/core`/`apps/api`; a Fase 2 é a camada de apresentação e interação sobre a API existente.

## 2. Arquitetura e stack

Novo pacote no mesmo monorepo pnpm:

```
apps/web/
  package.json          → React 18, Vite, TypeScript, Tailwind CSS, TanStack Query, React Router, Zod (reaproveitado do lado do cliente para validação de formulário)
  vite.config.ts
  tailwind.config.js
  tsconfig.json
  Dockerfile             → build multi-stage (node para `vite build` → nginx servindo os estáticos)
  nginx.conf              → serve os arquivos estáticos; `/api/*` tem proxy_pass para o serviço `api` do compose
  src/
    main.tsx              → bootstrap: QueryClientProvider + BrowserRouter
    App.tsx                → layout raiz com a Sidebar e as rotas
    api/
      client.ts            → wrapper de `fetch` tipado, lê a base URL de uma env var, lança erro tipado em resposta não-2xx
      <resource>.ts         → um arquivo por recurso (ex. `filamentTypes.ts`) com os hooks TanStack Query (`useFilamentTypes`, `useCreateFilamentType`, etc.) chamando `client.ts`
    components/
      layout/Sidebar.tsx
      Tooltip.tsx           → ícone `?` com texto explicativo ao passar o mouse/tocar
      ResourceCrudPage/     → componente genérico: tabela + modal de formulário, parametrizado por config de recurso (ver seção 4)
      FormField.tsx         → input/label/erro de validação padronizado, usado pelo `ResourceCrudPage` e pela tela de cotação
    pages/
      PricingQuotePage.tsx  → tela de cotação (seção 5)
      SalesHistoryPage.tsx  → histórico de vendas
      ReservesPage.tsx      → saldo das duas reservas + retirada manual
      FilamentTypesPage.tsx, FilamentSpoolsPage.tsx, MaintenanceItemsPage.tsx, PrinterAssetsPage.tsx, ChannelsPage.tsx, PrintableModelsPage.tsx → cada um só declara a config de recurso e renderiza `<ResourceCrudPage config={...} />`
      SettingsPage.tsx      → configurações de energia + fiscal (seção 6)
  tests/                   → Vitest + Testing Library, focado na lógica reativa da tela de cotação e no componente genérico de CRUD
```

`docker-compose.yml` (já existente, da Fase 1) ganha um terceiro serviço `web`, construído a partir de `apps/web/Dockerfile`, escutando em `0.0.0.0:5173`.

## 3. Navegação

Sidebar fixa (colapsável em telas pequenas) com React Router, uma rota por seção:

- **Cotação** (`/`) — tela inicial, a calculadora reativa.
- **Filamentos** (`/filamentos`) — sub-abas para Tipos e Rolos.
- **Manutenção & Ativos** (`/manutencao`) — itens de desgaste e ativos da impressora.
- **Canais** (`/canais`).
- **Modelos** (`/modelos`).
- **Configurações** (`/configuracoes`) — energia e fiscal, cada uma em sua sub-aba.
- **Reservas** (`/reservas`) — saldo + retirada manual.
- **Vendas** (`/vendas`) — histórico.

## 4. Componente genérico de CRUD (`ResourceCrudPage`)

Usado por Tipos de Filamento, Rolos, Itens de Manutenção, Ativos de Impressora, Canais e Modelos — os seis recursos cuja interação é "ver lista em tabela, criar/editar em formulário modal, excluir com confirmação".

```ts
interface ResourceCrudConfig<T> {
  resourceName: string;          // label em português, ex. "Tipo de Filamento"
  queryHooks: {
    useList: () => UseQueryResult<T[]>;
    useCreate: () => UseMutationResult<T, unknown, Partial<T>>;
    useUpdate: () => UseMutationResult<T, unknown, { id: string; data: Partial<T> }>;
    useDelete: () => UseMutationResult<void, unknown, string>;
  };
  columns: { key: keyof T; label: string; format?: (value: unknown) => string }[];
  formFields: FormFieldConfig<T>[];  // tipo de campo (texto/número/select/booleano), label, validação Zod
}
```

`ResourceCrudPage<T>` renderiza a tabela a partir de `columns`, um botão "Novo", e um modal com os `formFields` tanto para criar quanto para editar (reaproveita o mesmo formulário, populado ou vazio). Exclusão pede confirmação antes de chamar `useDelete`. Erros de validação do Zod aparecem inline por campo; erros de rede/API (400/404/500 vindos do `errorHandler` da Fase 1) aparecem como um alerta no topo do modal.

Cada página de recurso (`FilamentTypesPage.tsx` etc.) é só a declaração de um `ResourceCrudConfig` — nenhuma lógica de tabela/formulário é duplicada entre os seis recursos.

`FilamentSpoolsPage` e `PrintableModelsPage` têm uma particularidade: `FilamentSpoolsPage` precisa de um `<select>` de Tipo de Filamento (busca `useFilamentTypes` para popular as opções) e `PrintableModelsPage` precisa de um editor de lista (`filamentUsages[]`, adicionar/remover linhas de `{filamentTypeId, grams}`) em vez de um campo simples — ambos ainda cabem no `ResourceCrudPage` através de um tipo de campo adicional `"relation-select"` e `"usage-list"` no `FormFieldConfig`, sem precisar de uma tela totalmente bespoke.

## 5. Tela de Cotação (`PricingQuotePage`)

A tela central do produto. Formulário com: seletor de Modelo, seletor de Canal, e os campos numéricos que a Fase 1 exige por chamada (`desiredProfitBRL`, `laborCostPerHourBRL`, `packagingCostBRL`, `estimatedSalesPerMonth`).

A cada mudança de qualquer campo, um debounce de 400ms dispara `POST /api/pricing/quote` via um hook `usePricingQuote(input)` do TanStack Query — a `queryKey` é o próprio objeto `input` serializado, então TanStack Query deduplica automaticamente chamadas repetidas com os mesmos valores (ex. o usuário digita e depois desfaz) e mantém o resultado anterior visível (`keepPreviousData`) enquanto a nova chamada está em voo, evitando a tela "piscar" vazia a cada tecla.

Resultado renderizado em duas partes:
- **Breakdown de custo**: cada campo de `costBreakdown` com seu rótulo em português (ex. "Custo de filamento (reposição)", "Energia", "Desgaste de manutenção", "Depreciação", "Mão de obra", "Embalagem", "Sobrecusto por falha").
- **Comparação fiscal**: três colunas (Pessoa Física / MEI / Simples) lado a lado, cada uma com o preço resultante e a margem. Cada termo técnico (DAS, bandeira tarifária, alíquota efetiva, limite MEI, Simples/Anexo) tem um ícone `?` com o texto explicativo definido na seção 7.

Um botão "Registrar venda" por coluna fiscal chama `POST /api/sales` com o regime daquela coluna e a `quantity` escolhida num campo ao lado (default 1), depois mostra uma confirmação e invalida a query do histórico de vendas e do saldo de reservas (TanStack Query `invalidateQueries`).

## 6. Tela de Configurações (`SettingsPage`)

Duas sub-abas, cada uma um formulário de edição direta (não uma lista — `energyConfig` e `fiscalConfig` são singletons na API):

- **Energia**: tarifa por kWh, bandeira tarifária atual (select com as 4 opções), valores de acréscimo por bandeira, consumo médio da impressora. Se `tariffPerKwhBRL === 0.85` (o valor de fábrica da Fase 1, nunca confirmado pelo usuário), mostra um aviso visualmente destacado: "Esta é uma tarifa de referência — confirme o valor da sua conta de luz." O mesmo aviso, numa versão mais discreta, aparece como banner no topo da tela de Cotação enquanto essa condição for verdadeira.
- **Fiscal**: valor do DAS mensal, limite anual do MEI, e a lista de faixas do Simples (editor de lista similar ao `filamentUsages`, cada linha com faturamento-limite e alíquota). Mesmo tooltip explicativo de cada termo da seção 7.

## 7. Conteúdo dos tooltips (`Tooltip`)

Textos fixos em português simples, um por termo técnico, usados em qualquer tela que exiba o termo:

- **DAS**: "Documento de Arrecadação do Simples — o valor fixo mensal que um MEI paga, independente de quanto vendeu."
- **Bandeira tarifária**: "Um acréscimo que a ANEEL aplica na conta de luz conforme as condições de geração de energia no mês. Verde = sem acréscimo; Amarela, Vermelha 1 e Vermelha 2 aumentam progressivamente."
- **Alíquota efetiva (Simples)**: "O percentual de imposto que realmente incide sobre a venda, considerando a faixa do seu faturamento acumulado nos últimos 12 meses."
- **Limite MEI**: "O teto de faturamento anual permitido pra continuar como MEI. Passar desse valor obriga a migrar de regime."
- **Simples / Anexo**: "Uma tabela de alíquotas que varia pela faixa de faturamento — faturar mais, dentro da mesma faixa, não aumenta a alíquota; só muda quando cruza pra próxima faixa."
- **NF (Nota Fiscal)**: "Documento fiscal da venda. Obrigatório para empresas (MEI/Simples) e para a maioria das vendas B2B; dispensável em vendas pessoais informais."

Disclaimer fixo na tela de Cotação e na sub-aba Fiscal de Configurações, reaproveitando a frase já definida na Fase 1: *"Estimativa educativa — não substitui orientação de um contador."*

## 8. Tratamento de erro

O `client.ts` interpreta o corpo de erro padrão do `errorHandler` da Fase 1 (`{ error: string, message?: string, issues?: ... }`) e lança um erro tipado `ApiError` com `status` e `message`. `ResourceCrudPage` e `PricingQuotePage` mostram esse `message` num alerta; nenhuma tela trata uma resposta de erro como sucesso silencioso.

## 9. Docker

`apps/web/Dockerfile`: estágio 1 roda `pnpm install` + `pnpm --filter @fatia-certa/web build` (gera estáticos em `dist/`); estágio 2 copia `dist/` para uma imagem `nginx:alpine` com um `nginx.conf` que serve os estáticos e faz proxy de `/api/*` para `http://api:4000` (evita problema de CORS/URL-base — o frontend sempre chama `/api/...` relativo, nunca precisa saber o host da API). `docker-compose.yml` ganha o serviço `web`, dependente de `api`, exposto em `0.0.0.0:5173:80`.

## 10. Fora de escopo (YAGNI explícito)

- Autenticação/login — segue o princípio de uso local único da Fase 1.
- Upload de `.3mf`/`.gcode` e integração MQTT — Fase 3.
- Buscador de modelos com potencial comercial — Fase 4.
- Qualquer gráfico/dashboard analítico além do saldo simples das duas reservas e da lista de vendas.
- Edição em lote ou importação/exportação de dados.
