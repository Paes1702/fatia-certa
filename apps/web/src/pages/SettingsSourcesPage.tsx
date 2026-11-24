import { useEffect, useState } from 'react';
import { useSourceCredentials, useUpdateSourceCredentials, SourceCredentials } from '../api/sourceCredentials';
import { useFilamentTypes } from '../api/filamentTypes';

export default function SettingsSourcesPage() {
  const { data } = useSourceCredentials();
  const { data: filamentTypes } = useFilamentTypes();
  const updateMutation = useUpdateSourceCredentials();
  const [form, setForm] = useState<SourceCredentials | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Reused message pattern, but kept separate from `message` (tied to the Save button below) so
  // the OAuth success notice shows near the top of the page where the user lands after the
  // Mercado Livre callback redirect, not buried after the whole form.
  const [oauthMessage] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('mercadoLivreConectado')
      ? 'Mercado Livre conectado com sucesso.'
      : null
  );

  useEffect(() => {
    if (data && !form) setForm(data);
  }, [data, form]);

  if (!form) return <p className="p-4">Carregando...</p>;

  function handleSave() {
    updateMutation.mutate(
      {
        mercadoLivre: { clientId: form!.mercadoLivre?.clientId, clientSecret: form!.mercadoLivre?.clientSecret },
        etsy: { apiKey: form!.etsy?.apiKey },
        thingiverse: { apiToken: form!.thingiverse?.apiToken },
        defaultFilamentTypeId: form!.defaultFilamentTypeId,
      },
      {
        onSuccess: () => setMessage('Configuração salva.'),
        onError: (e) => setMessage(e instanceof Error ? e.message : 'Erro ao salvar.'),
      }
    );
  }

  const mercadoLivreConnected = Boolean(form.mercadoLivre?.accessToken);

  return (
    <div className="max-w-md space-y-4">
      {oauthMessage && <p className="text-sm text-green-700">{oauthMessage}</p>}
      <div>
        <h4 className="font-medium mb-1">Mercado Livre</h4>
        <label htmlFor="ml-client-id" className="block text-sm font-medium mb-1">
          Client ID
        </label>
        <input
          id="ml-client-id"
          value={form.mercadoLivre?.clientId ?? ''}
          onChange={(e) => setForm({ ...form, mercadoLivre: { ...form.mercadoLivre, clientId: e.target.value } })}
          className="w-full rounded border p-2 mb-2"
        />
        <label htmlFor="ml-client-secret" className="block text-sm font-medium mb-1">
          Client Secret
        </label>
        <input
          id="ml-client-secret"
          type="password"
          value={form.mercadoLivre?.clientSecret ?? ''}
          onChange={(e) => setForm({ ...form, mercadoLivre: { ...form.mercadoLivre, clientSecret: e.target.value } })}
          className="w-full rounded border p-2 mb-2"
        />
        <p className="text-sm mb-1">{mercadoLivreConnected ? 'Conectado.' : 'Não conectado.'}</p>
        <a href="/api/auth/mercado-livre/start" className="text-blue-600 text-sm">
          Conectar Mercado Livre
        </a>
      </div>

      <div>
        <label htmlFor="etsy-key" className="block text-sm font-medium mb-1">
          Etsy — API Key
        </label>
        <input
          id="etsy-key"
          value={form.etsy?.apiKey ?? ''}
          onChange={(e) => setForm({ ...form, etsy: { apiKey: e.target.value } })}
          className="w-full rounded border p-2"
        />
      </div>

      <div>
        <label htmlFor="thingiverse-token" className="block text-sm font-medium mb-1">
          Thingiverse — API Token
        </label>
        <input
          id="thingiverse-token"
          value={form.thingiverse?.apiToken ?? ''}
          onChange={(e) => setForm({ ...form, thingiverse: { apiToken: e.target.value } })}
          className="w-full rounded border p-2"
        />
      </div>

      <div>
        <label htmlFor="default-filament" className="block text-sm font-medium mb-1">
          Filamento de referência para estimativas de margem
        </label>
        <select
          id="default-filament"
          value={form.defaultFilamentTypeId ?? ''}
          onChange={(e) => setForm({ ...form, defaultFilamentTypeId: e.target.value })}
          className="w-full rounded border p-2"
        >
          <option value="">Selecione...</option>
          {(filamentTypes ?? []).map((ft) => (
            <option key={ft._id} value={ft._id}>
              {ft.name} ({ft.brand})
            </option>
          ))}
        </select>
        <p className="text-xs text-gray-500 mt-1">
          Usado apenas quando uma fonte futura fornecer o peso estimado do modelo na busca — nenhuma fonte atual
          fornece esse dado, então esta estimativa ainda não é calculada.
        </p>
      </div>

      <button onClick={handleSave} disabled={updateMutation.isPending} className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm">
        Salvar
      </button>
      {message && <p className="text-sm text-blue-700 mt-2">{message}</p>}
    </div>
  );
}
