import { useEffect, useState } from 'react';
import { useEnergyConfig, useUpdateEnergyConfig, EnergyConfig, TariffFlag } from '../api/energyConfig';

const flagLabels: Record<TariffFlag, string> = {
  verde: 'Verde',
  amarela: 'Amarela',
  vermelha1: 'Vermelha Patamar 1',
  vermelha2: 'Vermelha Patamar 2',
};

export default function SettingsEnergyPage() {
  const { data } = useEnergyConfig();
  const updateMutation = useUpdateEnergyConfig();
  const [form, setForm] = useState<EnergyConfig | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (data && !form) setForm(data);
  }, [data, form]);

  if (!form) return <p className="p-4">Carregando...</p>;

  function handleSave() {
    updateMutation.mutate(form as EnergyConfig, {
      onSuccess: () => setMessage('Configuração salva.'),
      onError: (e) => setMessage(e instanceof Error ? e.message : 'Erro ao salvar.'),
    });
  }

  return (
    <div>
      <h3 className="font-semibold mb-3">Energia</h3>
      {form.tariffPerKwhBRL === 0.85 && (
        <p className="mb-3 rounded bg-yellow-100 p-2 text-sm text-yellow-800">
          Esta é uma tarifa de referência — confirme o valor da sua conta de luz.
        </p>
      )}
      <div className="max-w-md space-y-3">
        <div>
          <label htmlFor="tariff-input" className="block text-sm font-medium mb-1">
            Tarifa (R$/kWh)
          </label>
          <input
            id="tariff-input"
            type="number"
            value={form.tariffPerKwhBRL}
            onChange={(e) => setForm({ ...form, tariffPerKwhBRL: Number(e.target.value) })}
            className="w-full rounded border p-2"
          />
        </div>
        <div>
          <label htmlFor="flag-select" className="block text-sm font-medium mb-1">
            Bandeira tarifária atual
          </label>
          <select
            id="flag-select"
            value={form.currentFlag}
            onChange={(e) => setForm({ ...form, currentFlag: e.target.value as TariffFlag })}
            className="w-full rounded border p-2"
          >
            {(Object.keys(flagLabels) as TariffFlag[]).map((flag) => (
              <option key={flag} value={flag}>
                {flagLabels[flag]}
              </option>
            ))}
          </select>
        </div>
        {(Object.keys(flagLabels) as TariffFlag[]).map((flag) => (
          <div key={flag}>
            <label htmlFor={`surcharge-${flag}`} className="block text-sm font-medium mb-1">
              Acréscimo bandeira {flagLabels[flag]} (R$/100kWh)
            </label>
            <input
              id={`surcharge-${flag}`}
              type="number"
              value={form.flagSurchargePer100KwhBRL[flag]}
              onChange={(e) =>
                setForm({
                  ...form,
                  flagSurchargePer100KwhBRL: { ...form.flagSurchargePer100KwhBRL, [flag]: Number(e.target.value) },
                })
              }
              className="w-full rounded border p-2"
            />
          </div>
        ))}
        <div>
          <label htmlFor="power-input" className="block text-sm font-medium mb-1">
            Consumo médio da impressora (W)
          </label>
          <input
            id="power-input"
            type="number"
            value={form.printerAveragePowerW}
            onChange={(e) => setForm({ ...form, printerAveragePowerW: Number(e.target.value) })}
            className="w-full rounded border p-2"
          />
        </div>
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
