import { useState } from 'react';
import {
  useSearchTerms,
  useCreateSearchTerm,
  useDeleteSearchTerm,
} from '../api/searchTerms';
import { useDiscoveredModels, DiscoveredModel, SourceName } from '../api/discoveredModels';
import { useDiscoveryStatus, useTriggerDiscoverySearch, SourceProgress } from '../api/discovery';

const sourceLabels: Record<SourceName, string> = {
  mercadoLivre: 'Mercado Livre',
  etsy: 'Etsy',
  thingiverse: 'Thingiverse',
  makerWorld: 'MakerWorld',
  printables: 'Printables',
};

const statusLabels: Record<SourceProgress['status'], (count?: number) => string> = {
  pending: () => 'aguardando',
  searching: () => 'buscando...',
  done: (count) => `${count ?? 0} resultados`,
  unconfigured: () => 'não configurado',
  unavailable: () => 'indisponível agora',
};

function formatScore(value: number | null): string {
  return value === null ? 'N/D' : String(value);
}

function SearchTermsPanel() {
  const { data: terms } = useSearchTerms();
  const createMutation = useCreateSearchTerm();
  const deleteMutation = useDeleteSearchTerm();
  const [newTerm, setNewTerm] = useState('');

  function handleAdd() {
    if (!newTerm.trim()) return;
    createMutation.mutate(newTerm.trim(), { onSuccess: () => setNewTerm('') });
  }

  return (
    <div className="mb-4">
      <h3 className="font-semibold mb-2">Termos de busca salvos</h3>
      <ul className="mb-2">
        {(terms ?? []).map((term) => (
          <li key={term._id} className="flex items-center justify-between text-sm py-1">
            <span>{term.term}</span>
            <button onClick={() => deleteMutation.mutate(term._id)} className="text-red-600 text-xs">
              Remover
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <label htmlFor="new-term-input" className="sr-only">
          Novo termo de busca
        </label>
        <input
          id="new-term-input"
          aria-label="Novo termo de busca"
          value={newTerm}
          onChange={(e) => setNewTerm(e.target.value)}
          className="flex-1 rounded border p-2 text-sm"
          placeholder="ex.: organizador de mesa"
        />
        <button onClick={handleAdd} disabled={createMutation.isPending} className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm">
          Adicionar termo
        </button>
      </div>
    </div>
  );
}

function SourcesProgressPanel() {
  const { data: status } = useDiscoveryStatus({ pollWhileRunning: true });
  const triggerMutation = useTriggerDiscoverySearch();

  const sourceNames: SourceName[] = ['mercadoLivre', 'etsy', 'thingiverse', 'makerWorld', 'printables'];

  return (
    <div className="mb-4">
      <button
        onClick={() => triggerMutation.mutate()}
        disabled={triggerMutation.isPending || status?.running}
        className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm mb-2"
      >
        Buscar agora
      </button>
      {triggerMutation.isError && (
        <p className="text-sm text-red-600 mb-2">{(triggerMutation.error as Error).message}</p>
      )}
      <ul className="text-sm text-gray-600">
        {sourceNames.map((source) => {
          const progress = status?.sources[source];
          const statusText = progress ? statusLabels[progress.status](progress.resultCount) : 'aguardando';
          return (
            <li key={source}>
              {sourceLabels[source]}: {statusText}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ResultsTable() {
  const [sourceFilter, setSourceFilter] = useState<SourceName | ''>('');
  const [termFilter, setTermFilter] = useState('');
  const { data: results } = useDiscoveredModels({
    source: sourceFilter || undefined,
    searchTerm: termFilter || undefined,
  });

  return (
    <div>
      <h3 className="font-semibold mb-2">Resultados</h3>
      <div className="flex gap-2 mb-2">
        <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value as SourceName | '')} className="rounded border p-2 text-sm">
          <option value="">Todas as fontes</option>
          {(Object.keys(sourceLabels) as SourceName[]).map((source) => (
            <option key={source} value={source}>
              {sourceLabels[source]}
            </option>
          ))}
        </select>
        <input
          value={termFilter}
          onChange={(e) => setTermFilter(e.target.value)}
          placeholder="Filtrar por termo"
          className="rounded border p-2 text-sm"
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left border-b">
              <th className="p-2">Título</th>
              <th className="p-2">Fonte</th>
              <th className="p-2">Preço</th>
              <th className="p-2">Demanda</th>
              <th className="p-2">Throughput</th>
              <th className="p-2">Encaixe A1</th>
              <th className="p-2">Margem</th>
              <th className="p-2">Score</th>
            </tr>
          </thead>
          <tbody>
            {(results ?? []).map((item: DiscoveredModel) => (
              <tr key={item._id} className="border-b">
                <td className="p-2">
                  <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="text-blue-600">
                    {item.title}
                  </a>
                </td>
                <td className="p-2">{sourceLabels[item.source]}</td>
                <td className="p-2">
                  {item.observedPrice !== undefined ? `${item.observedPriceCurrency} ${item.observedPrice.toFixed(2)}` : 'N/D'}
                </td>
                <td className="p-2">{formatScore(item.scoreComponents.demand)}</td>
                <td className="p-2">{formatScore(item.scoreComponents.throughput)}</td>
                <td className="p-2">{formatScore(item.scoreComponents.volumeFit)}</td>
                <td className="p-2">{formatScore(item.scoreComponents.margin)}</td>
                <td className="p-2">
                  {item.compositeScore ?? 'N/D'}
                  {item.isPartialScore && <span className="ml-1 text-xs text-amber-600">Score parcial</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function DiscoveredModelsPage() {
  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold mb-4">Modelos Descobertos</h2>
      <SearchTermsPanel />
      <SourcesProgressPanel />
      <ResultsTable />
    </div>
  );
}
