import { useMemo, useState } from 'react';
import { usePrintableModels } from '../api/printableModels';
import { useChannels } from '../api/channels';
import { usePricingQuote, PricingQuoteInput } from '../api/pricing';
import { useDebouncedValue } from '../hooks/useDebouncedValue';

const costLabels: Record<string, string> = {
  filamentCostReplacementBRL: 'Custo de filamento (reposição)',
  energyCostBRL: 'Energia',
  wearCostBRL: 'Desgaste de manutenção',
  depreciationCostBRL: 'Depreciação',
  laborCostBRL: 'Mão de obra',
  packagingCostBRL: 'Embalagem',
  failureSurchargeBRL: 'Sobrecusto por falha',
  totalCostReplacementBRL: 'Total (reposição)',
};

export default function PricingQuotePage() {
  const { data: models } = usePrintableModels();
  const { data: channels } = useChannels();

  const [modelId, setModelId] = useState('');
  const [channelId, setChannelId] = useState('');
  const [desiredProfitBRL, setDesiredProfitBRL] = useState(10);
  const [laborCostPerHourBRL, setLaborCostPerHourBRL] = useState(20);
  const [packagingCostBRL, setPackagingCostBRL] = useState(2);
  const [estimatedSalesPerMonth, setEstimatedSalesPerMonth] = useState(15);

  const rawInput: PricingQuoteInput | null = useMemo(
    () =>
      modelId && channelId
        ? { modelId, channelId, desiredProfitBRL, laborCostPerHourBRL, packagingCostBRL, estimatedSalesPerMonth }
        : null,
    [modelId, channelId, desiredProfitBRL, laborCostPerHourBRL, packagingCostBRL, estimatedSalesPerMonth]
  );
  const debouncedInput = useDebouncedValue(rawInput, 400);

  const { data, isLoading, error } = usePricingQuote(debouncedInput);

  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold mb-4">Cotação de Preço</h2>

      <div className="grid grid-cols-2 gap-4 mb-6 max-w-xl">
        <div>
          <label htmlFor="model-select" className="block text-sm font-medium mb-1">
            Modelo
          </label>
          <select
            id="model-select"
            value={modelId}
            onChange={(e) => setModelId(e.target.value)}
            className="w-full rounded border p-2"
          >
            <option value="">Selecione...</option>
            {(models ?? []).map((m) => (
              <option key={m._id} value={m._id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="channel-select" className="block text-sm font-medium mb-1">
            Canal
          </label>
          <select
            id="channel-select"
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
            className="w-full rounded border p-2"
          >
            <option value="">Selecione...</option>
            {(channels ?? []).map((c) => (
              <option key={c._id} value={c._id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="profit-input" className="block text-sm font-medium mb-1">
            Lucro desejado (R$)
          </label>
          <input
            id="profit-input"
            type="number"
            value={desiredProfitBRL}
            onChange={(e) => setDesiredProfitBRL(Number(e.target.value))}
            className="w-full rounded border p-2"
          />
        </div>
        <div>
          <label htmlFor="labor-input" className="block text-sm font-medium mb-1">
            Mão de obra (R$/h)
          </label>
          <input
            id="labor-input"
            type="number"
            value={laborCostPerHourBRL}
            onChange={(e) => setLaborCostPerHourBRL(Number(e.target.value))}
            className="w-full rounded border p-2"
          />
        </div>
        <div>
          <label htmlFor="packaging-input" className="block text-sm font-medium mb-1">
            Embalagem (R$)
          </label>
          <input
            id="packaging-input"
            type="number"
            value={packagingCostBRL}
            onChange={(e) => setPackagingCostBRL(Number(e.target.value))}
            className="w-full rounded border p-2"
          />
        </div>
        <div>
          <label htmlFor="sales-input" className="block text-sm font-medium mb-1">
            Vendas estimadas/mês
          </label>
          <input
            id="sales-input"
            type="number"
            value={estimatedSalesPerMonth}
            onChange={(e) => setEstimatedSalesPerMonth(Number(e.target.value))}
            className="w-full rounded border p-2"
          />
        </div>
      </div>

      {!rawInput && <p className="text-gray-500">Selecione um modelo e um canal para ver a cotação.</p>}
      {isLoading && <p>Calculando...</p>}
      {error && <p className="text-red-600">{error instanceof Error ? error.message : 'Erro ao calcular a cotação.'}</p>}

      {data && (
        <div className="mb-6">
          <h3 className="font-semibold mb-2">Custo de produção</h3>
          <table className="text-sm">
            <tbody>
              {Object.entries(costLabels).map(([key, label]) => (
                <tr key={key}>
                  <td className="pr-4 py-0.5">{label}</td>
                  <td className="py-0.5 font-medium">
                    R$ {Number((data.costBreakdown as unknown as Record<string, number>)[key]).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
