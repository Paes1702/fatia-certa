# Fatia Certa — Fase 3: Parser de Arquivo + Integração MQTT — Design

**Data:** 2026-11-23
**Status:** Aprovado para planejamento de implementação

## 1. Propósito

Eliminar a digitação manual de dados de impressão sempre que possível, alimentando `printJobs` automaticamente a partir de duas fontes:

1. **Upload de `.3mf`/`.gcode`** gerado pelo Bambu Studio — extrai gramas por cor e tempo de impressão de um arquivo que o usuário já tem.
2. **MQTT local da Bambu A1** (LAN Mode) — detecta início/fim de impressão, sucesso/falha, tempo real e tenta inferir o consumo de filamento por cor a partir da telemetria do AMS, sem nenhuma ação do usuário durante a impressão.

Nenhuma das duas fontes decide sozinha a qual Modelo cadastrado (`PrintableModel`) um job pertence — ambas alimentam uma fila de confirmação que o usuário resolve com um clique. O registro manual (já existente desde a Fase 1) continua funcionando sem alteração, como alternativa sempre disponível caso o MQTT falhe ou não esteja configurado.

Esta fase não altera o motor de custo/preço (`packages/core`) nem a fórmula de precificação — só melhora a qualidade/automação dos dados que alimentam `printJobs` (consumidos pela Fase 1 para calcular a taxa de falha real por modelo).

## 2. Modelo de dados

### 2.1 `PrinterAsset` — campos novos (opcionais)

```
ipAddress?: string            // IP local da impressora
accessCode?: string           // código LAN (8 dígitos), texto puro — sistema local sem login
serialNumber?: string         // necessário para montar os tópicos MQTT
mqttEnabled: boolean           // default false — sem isso, o serviço MQTT fica ocioso
amsTraySlots: [                // 4 posições fixas (slot 0-3), mapeamento manual
  { slotIndex: 0-3, filamentTypeId: ObjectId | null }
]
```

Sem `ipAddress`/`accessCode`/`serialNumber`/`mqttEnabled: true`, nada de MQTT acontece — zero impacto em quem não quer usar essa parte.

`amsTraySlots` é atualizado manualmente pelo usuário sempre que troca um rolo físico no AMS. É o elo que permite traduzir "slot 2 perdeu 15% de filamento" em "15% de um rolo de PLA Preto Bambu" — sem esse mapeamento, a inferência de gramas não tem a quem atribuir o consumo.

### 2.2 `printJobs` — campos novos

```
status: 'pending_review' | 'confirmed'     // default 'confirmed' (compatibilidade com jobs manuais existentes)
inferredFilamentUsages: { filamentTypeId: ObjectId | null, grams: number }[]   // default []
inferenceUncertain: boolean                 // default false
sourceFileName?: string                     // nome do arquivo .3mf/.gcode ou do gcode em impressão via MQTT
```

- `modelId` passa a ser **opcional** enquanto `status === 'pending_review'` (hoje é obrigatório); a validação de "obrigatório" passa a ser condicional ao `status` na camada de Zod/rota, não no schema do Mongoose.
- Jobs criados via `POST /api/printJobs` (fluxo manual, já existente) continuam com `status: 'confirmed'` direto, sem passar pela fila — nenhuma mudança de comportamento para esse fluxo.
- Jobs criados via upload ou MQTT nascem com `status: 'pending_review'`, `source: 'upload'` ou `source: 'mqtt'` (enum `source` já existia desde a Fase 1).

## 3. Adaptador MQTT (backend)

**Localização:** `apps/api/src/integrations/bambuMqtt/` — módulo isolado (`client.ts`, `reportParser.ts`, `jobTracker.ts`). Falha de forma graciosa: qualquer erro de conexão/parsing é logado e isolado, nunca propaga para os endpoints REST nem derruba o processo da API.

### 3.1 Conexão (`client.ts`)

- Dependência nova: `mqtt` (npm).
- No boot da API, lê o `PrinterAsset` único; se `mqttEnabled && ipAddress && accessCode && serialNumber`, conecta em `mqtts://<ipAddress>:8883` com usuário `bblp`, senha = `accessCode`, `rejectUnauthorized: false` (a impressora usa certificado autoassinado — risco aceito, válido só em rede local confiável).
- Subscreve `device/<serialNumber>/report`. Ao conectar, publica em `device/<serialNumber>/request` o payload `{"pushing":{"sequence_id":"0","command":"pushall"}}` para forçar um snapshot completo inicial.
- Reconexão com backoff exponencial (1s → 2s → 4s... teto de 60s). Nunca derruba o processo.
- Se `PrinterAsset` for atualizado (IP/código/serial/`mqttEnabled` mudam via `PATCH`), o serviço desconecta e reconecta com a configuração nova.

### 3.2 Interpretação do report (`reportParser.ts`)

Payload relevante dentro de `report.print`:

```
gcode_state: 'IDLE' | 'RUNNING' | 'PAUSE' | 'FINISH' | 'FAILED'
mc_percent: number
mc_remaining_time: number        // minutos
subtask_name / gcode_file: string
ams.ams[].tray[]: { id, remain }  // remain: 0-100, -1 se desconhecido
```

`reportParser.ts` expõe uma função pura `parseReport(raw: unknown) → ParsedReport | null` (retorna `null` e loga se o payload não tiver o formato esperado — nunca lança).

### 3.3 Máquina de estados do job (`jobTracker.ts`)

- `IDLE/FINISH/FAILED → RUNNING`: abre um job em memória — snapshot de `remain` de cada slot em uso (via `amsTraySlots`) + `subtask_name`/`gcode_file` + timestamp de início.
- `RUNNING → FINISH`: `actualPrintTimeMinutes = agora − início`, `success: true`. Para cada slot em uso: `gramas = (remain_início − remain_fim) ÷ 100 × weightBoughtG` do `FilamentSpool` de referência daquele `filamentTypeId` (conforme `amsTraySlots`). Cria `printJob` (`source: 'mqtt'`, `status: 'pending_review'`, `inferredFilamentUsages`, `sourceFileName`).

  **Regra de seleção do spool de referência:** o sistema não rastreia qual rolo físico está fisicamente no AMS (isso exigiria uma feature própria, fora de escopo) — usa como aproximação o `FilamentSpool` mais recente (`purchaseDate` mais recente) daquele `filamentTypeId` com `remainingG > 0`. Se não houver nenhum spool com estoque positivo para o tipo mapeado naquele slot, o slot entra com `grams: 0` e o job é marcado `inferenceUncertain: true` (mesma regra do caso "sem mapeamento", abaixo).
- `RUNNING → FAILED`: mesma lógica, `success: false`, `failureReason: 'mqtt'`.
- Delta negativo, `remain: -1`, ou slot sem mapeamento em `amsTraySlots` → aquele slot entra com `grams: 0` em `inferredFilamentUsages` e o job inteiro é marcado `inferenceUncertain: true` (nunca bloqueia a criação do job).
- Reinício do processo da API no meio de uma impressão: o job em memória é perdido; o próximo `report` com `gcode_state: RUNNING` é tratado como um início novo. Limitação aceita.

### 3.4 Endpoint de status

`GET /api/printer/status` → `{ connected: boolean, gcodeState?, percent?, remainingMinutes?, currentFileName? }`. `connected: false` se nunca conectou ou está desconectado — nunca um erro HTTP.

## 4. Parser de arquivo (`.3mf`/`.gcode`)

**Localização:** `apps/api/src/services/sliceFileParser.ts` — função pura `parseSliceFile(buffer: Buffer, filename: string) → { filamentUsages: { materialGuess?: string, colorGuess?: string, grams: number }[], printTimeMinutes: number }`. Sem Mongo, sem Express — testável com arquivos fixture.

### 4.1 `.3mf` (zip)

- Dependência nova: `adm-zip`.
- Lê `Metadata/slice_info.config` (XML). Formato documentado do Bambu Studio: `<config><plate>` com `<metadata key="prediction" value="<segundos>"/>` e um `<filament id=".." type=".." color=".." used_g="..">` por cor usada.
- `used_g` de cada `<filament>` → uma entrada de `filamentUsages`. `materialGuess`/`colorGuess` vêm de `type`/`color`; a resolução para um `FilamentType.id` do catálogo acontece na tela de confirmação (sugestão automática se existir um `FilamentType` com material+cor exatamente iguais, mas sempre editável).

### 4.2 `.gcode` (fallback)

- Lê só os primeiros ~2000 bytes (cabeçalho de comentários do Bambu Studio) — nunca carrega o arquivo inteiro.
- Regex sobre linhas `; <chave> = <valor>` conhecidas (tempo total estimado, peso total por extrusor/cor).
- **Critério de aceite da task:** os nomes exatos de campo variam entre versões do Bambu Studio e não havia um arquivo real disponível no momento desta spec — o implementador deve, se tiver acesso a um arquivo real, validar e ajustar os regex; documentar no commit quais campos foram confirmados. O `.3mf` é a fonte primária e confiável; o `.gcode` é o fallback best-effort.

### 4.3 Endpoint de upload

`POST /api/printJobs/import` (multipart, campo `file`, `multer.memoryStorage()`, limite 50MB, `fileFilter` por extensão `.3mf`/`.gcode`) → roda `parseSliceFile`, cria `printJob` (`source: 'upload'`, `status: 'pending_review'`, `inferredFilamentUsages`, `sourceFileName`). Arquivo corrompido/formato inesperado → `400` com mensagem clara, nunca um 500.

## 5. Frontend: `PrintJobsPage` (`/impressoes`)

Primeira página de `printJobs` no `apps/web` — hoje não existe nenhuma. Nova entrada "Impressões" na Sidebar.

### 5.1 Status ao vivo

Card no topo, visível só se `PrinterAsset.mqttEnabled`. Hook `usePrinterStatus()` (TanStack Query, `refetchInterval: 5000`) consumindo `GET /api/printer/status`. Desconectado é um estado normal ("Impressora offline ou MQTT não configurado"), nunca um alerta de erro.

### 5.2 Fila de confirmação (`status: 'pending_review'`)

Lista de cards (MQTT e upload misturados, mais recentes primeiro), cada um com:
- Dados já extraídos: `sourceFileName`, `inferredFilamentUsages` (editável — reaproveita o `UsageListField` da Fase 2), `printTimeMinutes`/`actualPrintTimeMinutes` (editável), aviso visual se `inferenceUncertain`.
- `<select>` de `PrintableModel` (reaproveita o padrão `relation-select` da Fase 2) — obrigatório para confirmar.
- Botão **Confirmar** → `PATCH /api/printJobs/:id/confirm` com `modelId` + valores (possivelmente ajustados) → `status: 'confirmed'`, grava em `actualFilamentUsages`.
- Botão **Descartar** → `DELETE /api/printJobs/:id` (teste, falha sem valor, etc.).

### 5.3 Histórico (`status: 'confirmed'`)

Tabela somente leitura: modelo, data, sucesso/falha, tempo, gramas por cor, origem (ícone diferenciando manual/upload/mqtt).

### 5.4 Registro manual

A Fase 1 expôs `POST /api/print-jobs` para registro manual, mas a Fase 2 nunca construiu uma tela pra ele — não existe hoje nenhum formulário de `printJobs` no `apps/web`. Botão "Registrar manualmente" abre um modal novo (modelo via `relation-select`, tempo real, consumo via `usage-list`, sucesso/falha) que chama esse endpoint existente direto, criando com `status: 'confirmed'` — sem passar pela fila de confirmação.

### 5.5 Configuração da impressora

Campos novos de `PrinterAsset` (IP, código de acesso, serial, `mqttEnabled`, `amsTraySlots`) entram na `PrinterAssetsPage` já existente (`ResourceCrudPage` genérico). `amsTraySlots` usa um tipo de campo novo `"ams-slot-list"` no `FormFieldConfig` (4 linhas fixas, slot 0-3, cada uma com um `relation-select` de `FilamentType`).

## 6. Tratamento de erro

- MQTT indisponível/credenciais erradas: nunca propaga como erro HTTP — só reflete em `connected: false`.
- Upload inválido: `400` com mensagem clara.
- Confirmação sem `modelId`: `400` (Zod), mesmo padrão de erro já usado desde a Fase 1 (`{ error, message, issues? }`, consumido pelo `apiFetch`/`ApiError` da Fase 2).

## 7. Testes

- `reportParser.ts`/`jobTracker.ts`: unitários, payloads JSON fixture simulando `IDLE→RUNNING→FINISH` e `RUNNING→FAILED`, cobrindo slot não mapeado (`inferenceUncertain`). Sem MQTT real.
- `sliceFileParser.ts`: unitários com fixtures (`.3mf` construído com `adm-zip` no próprio teste; `.gcode` com cabeçalho documentado).
- `apps/api`: Supertest + `mongodb-memory-server` (padrão existente) para `/api/printJobs/import`, `/api/printJobs/:id/confirm`, `/api/printer/status` — sem MQTT real, exercitando os endpoints contra o estado gravado.
- `apps/web`: Vitest + Testing Library para a fila de confirmação (selecionar modelo, editar gramas, confirmar/descartar) e o card de status (conectado/desconectado).
- Sem teste de integração contra uma A1 física — fora do alcance de CI.

## 8. Docker e dependências

- `apps/api/package.json`: `mqtt`, `adm-zip`, `multer` + `@types/multer`.
- Sem mudança de serviço no `docker-compose.yml` — a API já tem acesso de rede ao LAN do host; a conexão MQTT sai do container `api` direto para o IP da impressora.
- Sem volume novo — uploads processados em memória e descartados após o parse.

## 9. Fora de escopo (YAGNI explícito)

- Múltiplas impressoras — continua existindo exatamente 1 `PrinterAsset`.
- Monitoramento por câmera/IA de falha (spaghetti detection) — ideia futura já documentada na Fase 1 (§7).
- Qualquer controle da impressora via MQTT (pausar/cancelar/iniciar remotamente) — só leitura de telemetria, nunca comando.
- Parsing de outros slicers (Cura, PrusaSlicer) — só Bambu Studio.
- Autenticação/múltiplos usuários — mantém o princípio de uso local único das Fases 1/2.
