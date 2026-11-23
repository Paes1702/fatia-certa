# Fatia Certa

Calculadora de custos e preços para quem imprime e vende peças em 3D (Bambu Lab A1 + AMS Lite, de fábrica). Calcula o custo real de cada peça (filamento, energia, desgaste/manutenção, depreciação da impressora, mão de obra, embalagem e sobrecusto de falha), resolve o preço de venda "de trás para frente" considerando as taxas do canal e o regime fiscal (Pessoa Física / MEI / Simples Nacional), e separa automaticamente a cada venda quanto deve ser guardado em dois "cofres" rastreáveis: reposição de filamento e manutenção da impressora.

Esta é a Fase 1 (`packages/core` + `apps/api`): o motor de cálculo e a API REST, usável hoje via curl/Postman. A interface web vem em uma fase futura.

## Como rodar

```bash
docker compose up --build
```

A API sobe em `http://localhost:4000` (MongoDB sobe junto, em `mongo:27017` dentro da rede do compose). Teste com:

```bash
curl http://localhost:4000/health
```

## Fluxo de exemplo (curl)

Crie um tipo de filamento, um rolo comprado, uma impressora, um canal de venda e um modelo — depois cote um preço, registre a venda e confira o saldo das reservas. Troque `<ID>` pelo `_id` retornado em cada etapa anterior.

```bash
# 1. Tipo de filamento
curl -X POST localhost:4000/api/filament-types -H "Content-Type: application/json" -d \
  '{"name":"PLA Basic Preto","material":"PLA","brand":"Bambu Lab","color":"Preto","replacementPricePerKg":120}'

# 2. Rolo comprado (filamentTypeId do passo 1)
curl -X POST localhost:4000/api/filament-spools -H "Content-Type: application/json" -d \
  '{"filamentTypeId":"<ID_FILAMENT_TYPE>","weightBoughtG":1000,"priceBoughtBRL":100,"purchaseDate":"2026-11-01"}'

# 3. Ativo de impressora (A1 + AMS Lite)
curl -X POST localhost:4000/api/printer-assets -H "Content-Type: application/json" -d \
  '{"name":"Bambu Lab A1 + AMS Lite","purchasePriceBRL":4000,"lifespanHours":4000}'

# 4. Canal de venda
curl -X POST localhost:4000/api/channels -H "Content-Type: application/json" -d \
  '{"name":"Mercado Livre","type":"marketplace","feePercent":0.1,"fixedFeeBRL":1.5,"paymentFeePercent":0.05,"requiresInvoice":true}'

# 5. Modelo (filamentTypeId do passo 1)
curl -X POST localhost:4000/api/printable-models -H "Content-Type: application/json" -d \
  '{"name":"Vaso","filamentUsages":[{"filamentTypeId":"<ID_FILAMENT_TYPE>","grams":50}],"printTimeMinutes":120,"postProcessingMinutes":30}'

# 6. Cotação de preço (modelId do passo 5, channelId do passo 4)
curl -X POST localhost:4000/api/pricing/quote -H "Content-Type: application/json" -d \
  '{"modelId":"<ID_MODEL>","channelId":"<ID_CHANNEL>","desiredProfitBRL":10,"laborCostPerHourBRL":20,"packagingCostBRL":2,"estimatedSalesPerMonth":15}'

# 7. Registrar a venda (credita as reservas de filamento e manutenção)
curl -X POST localhost:4000/api/sales -H "Content-Type: application/json" -d \
  '{"modelId":"<ID_MODEL>","channelId":"<ID_CHANNEL>","quantity":1,"fiscalRegime":"pf","desiredProfitBRL":10,"laborCostPerHourBRL":20,"packagingCostBRL":2,"estimatedSalesPerMonth":15}'

# 8. Saldo das reservas
curl localhost:4000/api/reserves/balance
```

Demais recursos (`maintenance-items`, `energy-config`, `fiscal-config`, `print-jobs`) seguem o mesmo padrão REST e têm valores padrão pré-carregados na primeira leitura (`GET`).

## Fase 3 — parser .3mf/.gcode e integração MQTT (Bambu Lab A1)

- **Rota web `/impressoes`**: tela de confirmação de impressões (`apps/web/src/pages/PrintJobsPage.tsx`). Mostra o status ao vivo da impressora (quando MQTT está habilitado), a fila de impressões pendentes de confirmação (vindas de upload ou do MQTT) e o histórico de impressões já confirmadas.
- **`POST /api/print-jobs/import`**: recebe um arquivo `.3mf` ou `.gcode` (multipart, campo `file`), extrai tempo de impressão e consumo de filamento por cor, tenta casar automaticamente cada uso com um `FilamentType` cadastrado e cria um `PrintJob` com `status: 'pending_review'` para confirmação manual na tela `/impressoes`.
- **Campos MQTT em `PrinterAsset`**: `ipAddress`, `accessCode`, `serialNumber`, `mqttEnabled` e `amsTraySlots` (mapeamento de cada slot do AMS para um `FilamentType`). Quando `mqttEnabled` está ativo e os três campos de conectividade estão preenchidos, a API se conecta ao broker MQTT local da impressora (porta 8883, usuário `bblp`) para acompanhar o progresso da impressão em tempo real e inferir o consumo de filamento ao final de cada trabalho.
- **Importante**: alterações nos campos de MQTT de um `PrinterAsset` (IP, código de acesso, número de série, habilitar/desabilitar) só têm efeito depois de **reiniciar a API** — não há reconexão automática do cliente MQTT em tempo real nesta fase. O formulário de Ativos de Impressora (aba dentro de "Manutenção") lembra disso no rótulo do campo "Ativar integração MQTT".
