import { useMemo, useState } from 'react';
import { usePrintableModels } from '../api/printableModels';
import { useChannels } from '../api/channels';
import { useEnergyConfig } from '../api/energyConfig';
import { usePricingQuote, PricingQuoteInput } from '../api/pricing';
import { useCreateSale } from '../api/sales';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { Tooltip } from '../components/Tooltip';
import { tooltipTexts, fiscalDisclaimer } from '../constants/tooltipTexts';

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

function FiscalColumn({
  title,
  priceBRL,
  netReceivedBRL,
  tooltipTerms,
  onRegister,
  disabled,
}: {
  title: string;
  priceBRL: number;
  netReceivedBRL: number;
  tooltipTerms: { label: string; text: string; value?: string }[];
  onRegister: () => void;
  disabled: boolean;
}) {
  return (
    <div className="border rounded p-3">
      <h4 className="font-semibold mb-2">{title}</h4>
      <p className="text-xl font-bold">R$ {priceBRL.toFixed(2)}</p>
      <p className="text-sm text-gray-600 mb-2">Você recebe: R$ {netReceivedBRL.toFixed(2)}</p>
      {tooltipTerms.map((term) => (
        <p key={term.label} className="text-xs text-gray-500">
          {term.label}
          {term.value ? `: ${term.value}` : ''}
          <Tooltip text={term.text} />
        </p>
      ))}
      <button
        onClick={onRegister}
        disabled={disabled}
        className="mt-2 w-full rounded bg-green-600 px-2 py-1 text-sm text-white disabled:opacity-50"
      >
        Registrar venda
      </button>
    </div>
  );
}

export default function PricingQuotePage() {
  const { data: models } = usePrintableModels();
  const { data: channels } = useChannels();
  const { data: energyConfig } = useEnergyConfig();

  const [modelId, setModelId] = useState('');
  const [channelId, setChannelId] = useState('');
  const [desiredProfitBRL, setDesiredProfitBRL] = useState(10);
  const [laborCostPerHourBRL, setLaborCostPerHourBRL] = useState(20);
  const [packagingCostBRL, setPackagingCostBRL] = useState(2);
  const [estimatedSalesPerMonth, setEstimatedSalesPerMonth] = useState(15);
  const [quantity, setQuantity] = useState(1);

  const rawInput: PricingQuoteInput | null = useMemo(
    () =>
      modelId && channelId
        ? { modelId, channelId, desiredProfitBRL, laborCostPerHourBRL, packagingCostBRL, estimatedSalesPerMonth }
        : null,
    [modelId, channelId, desiredProfitBRL, laborCostPerHourBRL, packagingCostBRL, estimatedSalesPerMonth]
  );
  const debouncedInput = useDebouncedValue(rawInput, 400);

  const { data, isLoading, error, isFetching } = usePricingQuote(debouncedInput);

  const createSale = useCreateSale();
  const [saleMessage, setSaleMessage] = useState<string | null>(null);

  const saleButtonsDisabled = createSale.isPending || isFetching;

  function handleRegisterSale(regime: 'pf' | 'mei' | 'simples') {
    if (!rawInput) return;
    createSale.mutate(
      { ...rawInput, fiscalRegime: regime, quantity },
      {
        onSuccess: () => setSaleMessage('Venda registrada com sucesso.'),
        onError: (e) => setSaleMessage(e instanceof Error ? e.message : 'Erro ao registrar venda.'),
      }
    );
  }

  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold mb-4">Cotação de Preço</h2>
      {energyConfig?.tariffPerKwhBRL === 0.85 && (
        <p className="mb-4 rounded bg-yellow-100 p-2 text-sm text-yellow-800">
          Confirme a tarifa de energia da sua distribuidora nas Configurações antes de confiar nesta cotação.
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6 max-w-xl">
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
        <div>
          <label htmlFor="quantity-input" className="block text-sm font-medium mb-1">
            Quantidade
          </label>
          <input
            id="quantity-input"
            type="number"
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            className="w-full rounded border p-2"
          />
        </div>
      </div>

      {!rawInput && <p className="text-gray-500">Selecione um modelo e um canal para ver a cotação.</p>}
      {isLoading && <p>Calculando...</p>}
      {error && <p className="text-red-600">{error instanceof Error ? error.message : 'Erro ao calcular a cotação.'}</p>}

      {data && (
        <div className="mb-6">
          <h3 className="font-semibold mb-2">
            Custo de produção
            {isFetching && <span className="ml-2 text-xs font-normal text-gray-500">Atualizando...</span>}
          </h3>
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

      {data && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-w-3xl mb-4">
          <FiscalColumn
            title="Pessoa Física"
            priceBRL={data.fiscalCompare.pf.priceBRL}
            netReceivedBRL={data.fiscalCompare.pf.netReceivedBRL}
            tooltipTerms={[{ label: 'Nota Fiscal', text: tooltipTexts.nf }]}
            onRegister={() => handleRegisterSale('pf')}
            disabled={saleButtonsDisabled}
          />
          <FiscalColumn
            title="MEI"
            priceBRL={data.fiscalCompare.mei.priceBRL}
            netReceivedBRL={data.fiscalCompare.mei.netReceivedBRL}
            onRegister={() => handleRegisterSale('mei')}
            disabled={saleButtonsDisabled}
            tooltipTerms={[
              {
                label: 'DAS por venda',
                value: `R$ ${data.fiscalCompare.mei.dasAllocatedPerSaleBRL.toFixed(2)}`,
                text: tooltipTexts.das,
              },
              {
                label: 'Limite anual',
                value: data.fiscalCompare.mei.overAnnualLimit ? 'EXCEDIDO' : 'dentro do limite',
                text: tooltipTexts.limiteMei,
              },
            ]}
          />
          <FiscalColumn
            title="Simples Nacional"
            priceBRL={data.fiscalCompare.simples.priceBRL}
            netReceivedBRL={data.fiscalCompare.simples.netReceivedBRL}
            onRegister={() => handleRegisterSale('simples')}
            disabled={saleButtonsDisabled}
            tooltipTerms={[
              {
                label: 'Alíquota efetiva',
                value: `${(data.fiscalCompare.simples.effectiveRatePercent * 100).toFixed(1)}%`,
                text: tooltipTexts.aliquota,
              },
            ]}
          />
        </div>
      )}
      {data && <p className="text-xs text-gray-500 italic">{fiscalDisclaimer}</p>}
      {saleMessage && <p className="mt-2 text-sm text-blue-700">{saleMessage}</p>}
    </div>
  );
}
