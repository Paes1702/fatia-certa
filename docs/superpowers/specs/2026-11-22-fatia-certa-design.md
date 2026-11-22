# Fatia Certa — Design

**Data:** 2026-11-22
**Status:** Aprovado para planejamento de implementação

## 1. Propósito

Sistema web local para um vendedor individual de peças impressas em 3D (Bambu Lab A1 + AMS Lite, de fábrica/sem modificações) que:

1. Calcula o custo real de cada peça impressa.
2. Resolve o preço de venda "de trás para frente", considerando taxas de canal e cenário fiscal, para atingir uma margem desejada.
3. Separa automaticamente, a cada venda, quanto deve ser guardado para (a) comprar novo filamento e (b) futura manutenção/troca de peças da impressora — como dois "cofres" (ledgers) rastreáveis, não números soltos.
4. Suporta vender em marketplaces, para amigos/família, ou via contrato com loja (B2B), cada um com sua própria estrutura de taxas.
5. Ajuda a decidir em qual regime fiscal (Pessoa Física / MEI / Simples Nacional) operar, comparando os três lado a lado, com tooltips explicando os termos.
6. Varre fontes externas (Mercado Livre, Etsy, Thingiverse, MakerWorld, Printables) buscando modelos com sinal de demanda real e bom encaixe comercial para a A1.

Uso: local, um usuário só, via Docker, acessível também pelo celular na mesma rede (sem necessidade de login).

## 2. Arquitetura e stack

Monorepo `pnpm` com três pacotes:

```
packages/core/   → motor de custo e preço — TypeScript puro, zero I/O (sem Mongo, sem rede, sem Express)
apps/api/        → Express + TypeScript + Mongoose + Zod (mesmo padrão usado em sweetconnect-api)
apps/web/        → React + Vite + TypeScript
docker-compose.yml → mongo + api + web (nginx servindo o build), serviços escutando em 0.0.0.0
```

`core` concentra toda a regra de negócio de cálculo (custo, preço, reservas, comparação fiscal) como funções puras e testáveis sem infraestrutura. `api` e, no futuro, qualquer script/CLI importam `core` em vez de duplicar a lógica. Essa separação é o motivo de o motor de cálculo nunca quebrar por causa de um scraper externo ou de uma migração de banco.

Testes: Jest em `core` (unitário, sem mocks — é tudo função pura), Jest + Supertest + `mongodb-memory-server` em `api` (mesmo padrão de `sweetconnect-api`), testes de componente leves em `web` (Vitest + Testing Library) para a lógica de cálculo reativo da tela principal.

## 3. Modelo de dados (MongoDB)

- **`filamentTypes`** — combinação material+marca+cor (ex.: "PLA Basic Preto Bambu"). Campo chave: `replacementPricePerKg`, editável manualmente sempre que o preço de mercado mudar. É esse valor — não o que você pagou — que alimenta precificação e reserva.
- **`filamentSpools`** — cada rolo comprado de fato: `filamentTypeId`, peso bruto, **preço real pago**, data da compra, gramas restantes (decrementadas conforme consumo registrado). Alimenta o custo contábil real.
- **`maintenanceItems`** — peças de desgaste: nome, custo de reposição, vida útil estimada em horas, categoria (impressora/AMS). Pré-populado na migration inicial com os itens da A1 + AMS Lite (seção 8). Totalmente editável.
- **`printerAssets`** — a própria impressora e o AMS como itens de depreciação: preço de compra, vida útil estimada em horas.
- **`models`** — a peça/produto cadastrado: nome, origem (próprio ou link externo), lista de `{filamentTypeId, grams}` (suporta múltiplas cores via AMS), tempo de impressão estimado, tempo de pós-processamento, categoria, imagens.
- **`printJobs`** — histórico de impressões reais: `modelId`, origem do registro (manual / upload de `.3mf`/`.gcode` / MQTT), tempo real, consumo real por cor, sucesso/falha e motivo. Usado para calcular a taxa de falha real por modelo.
- **`channels`** — canal de venda: nome, tipo (`marketplace` / `pessoal` / `b2b`), `feePercent`, `fixedFee`, `paymentFeePercent`, se exige nota fiscal.
- **`sales`** — venda concluída: `modelId`, `channelId`, preço, quantidade, data, e o **breakdown de custo congelado** no momento da venda (para o histórico não mudar se os preços de filamento ou as configurações mudarem depois).
- **`reserveLedger`** — lançamentos append-only de crédito/débito nas reservas (`filament` / `maintenance`), cada um com valor, data, e referência à venda ou retirada que o gerou. Saldo é sempre uma soma agregada, nunca um campo mutável — evita dessincronia.
- **`discoveredModels`** — resultado da varredura de oportunidades (seção 6): fonte, link, sinal de demanda, score de encaixe comercial com seus componentes.
- **`fiscalConfig`** — tabela MEI (valor do DAS vigente, limite anual) e tabela Simples (Anexo e faixas de alíquota efetiva) do ano corrente, com campo `atualizadoEm` visível na UI e todos os valores editáveis manualmente (evita que a tabela fique presa a um ano fixo no código).
- **`energyConfig`** — configuração singleton de custo de energia, editável na tela de Configurações do site: `tariffPerKwhBRL` (tarifa da distribuidora local do usuário — varia por estado/concessionária, sem valor nacional único), `currentFlag` (bandeira tarifária vigente: verde/amarela/vermelha patamar 1/vermelha patamar 2), `flagSurchargePer100KwhBRL` (acréscimo em R$ por 100kWh de cada bandeira, pré-populado com referência ANEEL e editável, pois a ANEEL reajusta os valores periodicamente), `printerAveragePowerW` (consumo médio estimado da A1+AMS durante impressão, editável — calibrável com um medidor de consumo/tomada inteligente para maior precisão).

## 4. Motor de custo e preço

### 4.1 Dois custos de filamento, propósitos diferentes

- **Custo contábil** (`filamentCostPaid`): gramas usadas × preço médio ponderado realmente pago pelos rolos daquele tipo (`filamentSpools`). Mostra o lucro real de uma venda específica.
- **Custo de precificação/reserva** (`filamentCostReplacement`): gramas usadas × `replacementPricePerKg` **corrente** de `filamentTypes`. É esse valor que entra na fórmula de preço e é creditado na reserva de filamento — garante que o dinheiro guardado compre um rolo novo mesmo que o preço tenha subido desde a compra.

### 4.2 Fórmula de preço (resolvida de trás para frente)

```
preço = (custo_filamento_reposição + custo_energia + desgaste_manutenção + depreciação
         + mão_de_obra + embalagem + sobrecusto_falha + lucro_desejado + custo_fiscal_fixo)
        ÷ (1 − taxa_canal% − taxa_pagamento% − imposto_percentual%)
```

- **Custo de energia**: ver 4.5 — entra como custo, mas (assim como depreciação e mão de obra) não gera reserva própria, só as duas que o usuário pediu (filamento e manutenção).
- **Desgaste/manutenção**: soma de `custo ÷ vidaÚtilHoras` de cada item em `maintenanceItems` → R$/hora, multiplicado pelo tempo de impressão do job. É esse valor que é creditado na reserva de manutenção.
- **Depreciação**: `preçoCompra ÷ vidaÚtilHoras` de cada `printerAsset`, mesma lógica, somado ao custo mas não gerando reserva separada (fica dentro da margem/lucro).
- **Sobrecusto de falha**: percentual aplicado sobre o custo, calculado a partir da taxa de falha real do modelo em `printJobs` (fallback: valor manual configurável enquanto não há histórico).
- **Custo fiscal fixo**: usado apenas no regime MEI (DAS mensal ÷ estimativa de vendas/mês, editável) — ver 4.4.
- **Taxa de canal/pagamento**: vem de `channels`, pluga automaticamente conforme o canal escolhido.
- **Imposto percentual**: usado apenas no regime Simples (alíquota efetiva da faixa).

### 4.3 Relatório pós-venda: duas margens

Toda venda registrada mostra **margem sustentável** (receita − custos calculados com preço de reposição) e **margem de caixa** (receita − o que você realmente pagou pelo filamento usado). As duas aparecem lado a lado; divergência entre elas é informação útil (preço do filamento subiu ou caiu desde a compra), não um erro a esconder.

### 4.4 Custo de energia e bandeira tarifária

```
tarifaEfetivaPorKwh = tariffPerKwhBRL + (flagSurchargePer100KwhBRL[currentFlag] ÷ 100)
custo_energia = (printerAveragePowerW ÷ 1000) × tempo_impressão_horas × tarifaEfetivaPorKwh
```

A tarifa base (`tariffPerKwhBRL`) não é um valor nacional único — depende da distribuidora de cada estado/cidade, então é informada pelo próprio usuário. A bandeira tarifária (verde/amarela/vermelha 1/vermelha 2) é um acréscimo que a ANEEL define e revisa periodicamente conforme as condições de geração de energia no país; o sistema guarda os valores de referência mas o usuário pode e deve atualizá-los na tela de Configurações quando a bandeira do mês mudar — igual ele já checa na própria conta de luz.

### 4.5 Comparação fiscal (PF / MEI / Simples)

Toda tela de orçamento mostra as 3 colunas lado a lado para o mesmo produto:

- **Pessoa Física**: sem imposto sobre a venda, sem emissão de nota fiscal, com aviso sobre o limite de operação informal.
- **MEI**: valor do DAS (mensal, fixo) rateado por uma estimativa de vendas/mês (campo editável pelo usuário) e tratado como custo fixo por peça na fórmula. Monitoramento do limite de faturamento anual do MEI com alerta ao se aproximar do teto (`fiscalConfig`).
- **Simples Nacional**: alíquota efetiva aplicada conforme a faixa do faturamento acumulado dos últimos 12 meses (somado a partir de `sales`), usando a tabela de `fiscalConfig`.

Cada termo técnico (DAS, Simples/Anexo, NF, limite MEI, alíquota efetiva) tem um ícone `?` ao lado com tooltip explicando em linguagem simples o que é e por que está sendo calculado assim. Disclaimer fixo e visível em toda a tela fiscal: **"Estimativa educativa — não substitui orientação de um contador."**

## 5. Canais de venda

`channels` cobre três tipos:

- **Marketplace** (Mercado Livre, Shopee, Etsy, …): `feePercent` + `fixedFee` + `paymentFeePercent`, configuráveis por canal.
- **Pessoal** (amigo/família): sem taxas, opção de marcar a venda como cortesia/preço customizado, sem exigência de NF.
- **B2B** (loja parceira/contrato): preço de atacado ou percentual de desconto sobre o preço de varejo calculado, com exigência de NF.

Cada venda escolhe um canal e a fórmula da seção 4.2 usa automaticamente os parâmetros daquele canal.

## 6. Buscador de modelos com potencial comercial

Adaptadores isolados por fonte — a falha de um não compromete os outros, cada um expõe a mesma interface e lança um erro de "não configurado" quando falta credencial:

- **Mercado Livre** (API oficial, OAuth) e **Etsy** (Etsy Open API v3): sinal de demanda real (quantidade vendida/favoritos de anúncios públicos).
- **Thingiverse** (API oficial): curtidas, downloads, número de "makes".
- **MakerWorld** e **Printables** (sem API pública): coleta leve e educada de páginas de busca públicas, com cache agressivo (24h) e rate limit — módulo isolado, desligável sem afetar o resto do sistema.

O **score comercial** é transparente — mostra os componentes, não só o número final:

- sinal de demanda normalizado,
- tempo de impressão (proxy de throughput: peças/hora de máquina),
- encaixe no volume de impressão da A1 (256×256×256mm) sem exigir material exótico,
- margem estimada usando o motor de custo da seção 4 com um preço médio observado na fonte.

Resultado é guardado em `discoveredModels` e apresentado como sugestão para investigação manual, nunca como decisão automática.

## 7. Integrações

**No escopo da implementação inicial:**

- **MQTT local da Bambu A1** (LAN Mode, porta 8883/TLS, via código de acesso local da impressora): alimenta `printJobs` automaticamente — progresso, consumo por slot do AMS, falhas. Maior risco de engenharia do projeto porque não há biblioteca Node madura para o protocolo da Bambu; implementação própria de um parser dos tópicos/relatórios JSON relevantes, isolada num adaptador que falha de forma graciosa (a entrada manual sempre funciona como alternativa).
- **Parser de `.3mf`/`.gcode`**: `.3mf` é um zip contendo `Metadata/slice_info.config`; `.gcode` gerado pelo Bambu Studio traz os mesmos dados em comentário no cabeçalho. Extrai gramas por cor e tempo estimado, preenchendo `models`/`printJobs` sem digitação manual.

**Ideias para depois (fora do escopo desta implementação, documentadas para referência futura):**

- Bot no Telegram (reaproveitando o conhecimento já adquirido no projeto `promo-bot`) para avisar quando a reserva de manutenção atingir o valor de uma peça pendente de troca, ou quando um modelo com score comercial alto for descoberto.
- Integração com API de frete (Correios/Melhor Envio) para refletir o custo real de envio por venda.
- Uso do monitoramento por câmera/IA da própria A1 (detecção de "spaghetti"/falha) para alimentar automaticamente a taxa de falha via MQTT, em vez de só o relato manual.

## 8. Dados de seed (migration inicial)

`maintenanceItems` pré-populado para Bambu Lab A1 + AMS Lite de fábrica (valores de referência, editáveis):

| Item | Categoria | Vida útil estimada |
|---|---|---|
| Bico (nozzle) 0.4mm | Impressora | ~250h ou troca por desgaste visível |
| Hotend completo | Impressora | ~1000h |
| Tubo PTFE | Impressora | ~500h |
| Correias XY | Impressora | ~2000h |
| Chapa PEI | Impressora | ~300h ou perda de aderência |
| Rodas de alimentação (4x) | AMS Lite | ~1500h |
| Lubrificação dos trilhos | Impressora | manutenção periódica, não desgaste linear |

`printerAssets` pré-populado com um item "Bambu Lab A1 + AMS Lite" com preço de compra e vida útil estimada a serem informados pelo usuário no onboarding (não há valor padrão confiável de fábrica para isso).

`energyConfig` pré-populado com valores de referência, editáveis no onboarding e na tela de Configurações:

- `printerAveragePowerW`: ~150W (estimativa conservadora de consumo médio da A1+AMS Lite durante impressão — varia com o modelo impresso por conta dos ciclos de aquecimento da mesa/bico; recomendação de calibrar com um medidor de consumo próprio para precisão real).
- `currentFlag`: verde (padrão neutro — sem acréscimo).
- `flagSurchargePer100KwhBRL`: valores de referência ANEEL vigentes na criação deste projeto — amarela ~R$2,00, vermelha patamar 1 ~R$4,50, vermelha patamar 2 ~R$7,90 — com aviso na UI de que a ANEEL reajusta esses valores e o usuário deve confirmar o valor atual na própria conta de luz.
- `tariffPerKwhBRL`: sem valor padrão (depende da distribuidora local) — obrigatório no onboarding.

## 9. Fora de escopo (YAGNI explícito)

- Autenticação/múltiplos usuários — uso local único.
- Emissão real de nota fiscal (apenas indicação de quando ela é exigida).
- Event sourcing completo do negócio — apenas o `reserveLedger` é append-only; o resto do domínio usa CRUD normal.
- Scraping agressivo fora de Mercado Livre/Etsy/Thingiverse (API oficial) + MakerWorld/Printables (leve); nenhuma outra fonte.
- Qualquer automação de postagem/venda nos marketplaces — o sistema só lê sinais, não publica anúncios.
