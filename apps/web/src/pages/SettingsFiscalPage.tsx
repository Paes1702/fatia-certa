import { useEffect, useState } from 'react';
import { useFiscalConfig, useUpdateFiscalConfig, FiscalConfig } from '../api/fiscalConfig';
import { Tooltip } from '../components/Tooltip';
import { tooltipTexts, fiscalDisclaimer } from '../constants/tooltipTexts';

export default function SettingsFiscalPage() {
  const { data } = useFiscalConfig();
  const updateMutation = useUpdateFiscalConfig();
  const [form, setForm] = useState<FiscalConfig | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (data && !form) setForm(data);
  }, [data, form]);

  if (!form) return <p className="p-4">Carregando...</p>;

  function updateBracket(index: number, patch: Partial<{ revenueUpToBRL: number | null; effectiveRatePercent: number }>) {
    const brackets = form!.simples.brackets.map((b, i) => (i === index ? { ...b, ...patch } : b));
    setForm({ ...form!, simples: { ...form!.simples, brackets } });
  }

  function addBracket() {
    setForm({
      ...form!,
      simples: { ...form!.simples, brackets: [...form!.simples.brackets, { revenueUpToBRL: 0, effectiveRatePercent: 0 }] },
    });
  }

  function removeBracket(index: number) {
    setForm({ ...form!, simples: { ...form!.simples, brackets: form!.simples.brackets.filter((_, i) => i !== index) } });
  }

  function handleSave() {
    updateMutation.mutate(form as FiscalConfig, {
      onSuccess: () => setMessage('Configuração salva.'),
      onError: (e) => setMessage(e instanceof Error ? e.message : 'Erro ao salvar.'),
    });
  }

  return (
    <div>
      <h3 className="font-semibold mb-3">Fiscal</h3>
      <p className="text-xs text-gray-500 italic mb-3">{fiscalDisclaimer}</p>
      <div className="max-w-md space-y-3 mb-4">
        <div>
          <div className="flex items-center mb-1">
            <label htmlFor="das-input" className="block text-sm font-medium">
              DAS mensal (R$)
            </label>
            <Tooltip text={tooltipTexts.das} />
          </div>
          <input
            id="das-input"
            type="number"
            value={form.mei.dasMonthlyBRL}
            onChange={(e) => setForm({ ...form, mei: { ...form.mei, dasMonthlyBRL: Number(e.target.value) } })}
            className="w-full rounded border p-2"
          />
        </div>
        <div>
          <div className="flex items-center mb-1">
            <label htmlFor="limit-input" className="block text-sm font-medium">
              Limite anual MEI (R$)
            </label>
            <Tooltip text={tooltipTexts.limiteMei} />
          </div>
          <input
            id="limit-input"
            type="number"
            value={form.mei.annualRevenueLimitBRL}
            onChange={(e) => setForm({ ...form, mei: { ...form.mei, annualRevenueLimitBRL: Number(e.target.value) } })}
            className="w-full rounded border p-2"
          />
        </div>
      </div>
      <h4 className="font-medium mb-2">
        Faixas do Simples Nacional <Tooltip text={tooltipTexts.simplesAnexo} />
      </h4>
      {form.simples.brackets.map((bracket, index) => (
        <div key={index} className="flex gap-2 mb-2 items-center">
          <input
            type="number"
            placeholder="Faturamento até (R$)"
            value={bracket.revenueUpToBRL ?? ''}
            disabled={bracket.revenueUpToBRL === null}
            onChange={(e) => updateBracket(index, { revenueUpToBRL: Number(e.target.value) })}
            className="w-40 rounded border p-2"
          />
          <label className="text-xs flex items-center gap-1">
            <input
              type="checkbox"
              checked={bracket.revenueUpToBRL === null}
              onChange={(e) => updateBracket(index, { revenueUpToBRL: e.target.checked ? null : 0 })}
            />
            Sem limite
          </label>
          <input
            type="number"
            placeholder="Alíquota (fração)"
            value={bracket.effectiveRatePercent}
            onChange={(e) => updateBracket(index, { effectiveRatePercent: Number(e.target.value) })}
            className="w-32 rounded border p-2"
          />
          <button onClick={() => removeBracket(index)} className="text-red-600 px-2">
            Remover
          </button>
        </div>
      ))}
      <button onClick={addBracket} className="text-blue-600 text-sm mb-4">
        + Adicionar faixa
      </button>
      <div>
        <button
          onClick={handleSave}
          disabled={updateMutation.isPending}
          className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm"
        >
          Salvar
        </button>
        {message && <p className="text-sm text-blue-700 mt-2">{message}</p>}
      </div>
    </div>
  );
}
