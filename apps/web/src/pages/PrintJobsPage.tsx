import { useState } from 'react';
import { FormField } from '../components/FormField';
import { RelationOption, FilamentUsageRow } from '../components/ResourceCrudPage/types';
import { usePrintableModels } from '../api/printableModels';
import { useFilamentTypes } from '../api/filamentTypes';
import { usePrinterStatus } from '../api/printerStatus';
import { usePrinterAssets } from '../api/printerAssets';
import {
  PrintJob,
  usePendingPrintJobs,
  useConfirmedPrintJobs,
  useConfirmPrintJob,
  useDiscardPrintJob,
  useImportPrintJob,
  useCreatePrintJob,
} from '../api/printJobs';

function useModelOptions(): { data: RelationOption[] | undefined } {
  const { data } = usePrintableModels();
  return { data: data?.map((m) => ({ _id: m._id, label: m.name })) };
}

function useFilamentTypeOptions(): { data: RelationOption[] | undefined } {
  const { data } = useFilamentTypes();
  return { data: data?.map((t) => ({ _id: t._id, label: `${t.name} (${t.brand})` })) };
}

function StatusCard() {
  const { data: status } = usePrinterStatus();
  if (!status?.connected) {
    return <p className="p-3 mb-4 rounded bg-gray-100 text-sm text-gray-600">Impressora offline ou MQTT não configurado.</p>;
  }
  return (
    <div className="p-3 mb-4 rounded bg-blue-50 text-sm">
      <p>
        <strong>Imprimindo:</strong> {status.currentFileName ?? '—'}
      </p>
      <p>
        <strong>Status:</strong> {status.gcodeState} — {status.percent ?? 0}% — faltam {status.remainingMinutes ?? '?'} min
      </p>
    </div>
  );
}

function PendingJobCard({ job }: { job: PrintJob }) {
  const [modelId, setModelId] = useState('');
  // Linhas sem filamentTypeId resolvido automaticamente NÃO são descartadas — isso é o
  // caso NORMAL para um upload (a cor do .3mf é um hex cru que raramente bate com o
  // rótulo humano do FilamentType). Mapeamos para '' para que o usuário escolha
  // manualmente no dropdown (UsageListField já renderiza '' como "Selecione...").
  const [usages, setUsages] = useState<FilamentUsageRow[]>(
    job.inferredFilamentUsages.map((u) => ({ filamentTypeId: u.filamentTypeId ?? '', grams: u.grams }))
  );
  const [printTimeMinutes, setPrintTimeMinutes] = useState(job.actualPrintTimeMinutes);
  const confirmMutation = useConfirmPrintJob();
  const discardMutation = useDiscardPrintJob();
  const hasUnresolvedUsage = usages.some((u) => !u.filamentTypeId);

  function handleConfirm() {
    confirmMutation.mutate({
      id: job._id,
      modelId,
      actualFilamentUsages: usages,
      actualPrintTimeMinutes: printTimeMinutes,
    });
  }

  return (
    <div className="border rounded p-3 mb-3">
      <p className="text-sm text-gray-500 mb-2">
        {job.sourceFileName ?? '(sem nome de arquivo)'} — origem: {job.source}
      </p>
      {job.inferenceUncertain && (
        <p className="text-sm text-amber-600 mb-2">Não foi possível estimar o consumo com confiança — confira os valores abaixo.</p>
      )}
      <FormField
        field={{ key: 'modelId', label: 'Modelo', type: 'relation-select', useOptions: useModelOptions }}
        value={modelId}
        onChange={(v) => setModelId(v as string)}
        idPrefix={`${job._id}-`}
      />
      <FormField
        field={{ key: 'actualPrintTimeMinutes', label: 'Tempo de impressão (min)', type: 'number' }}
        value={printTimeMinutes}
        onChange={(v) => setPrintTimeMinutes(v as number)}
        idPrefix={`${job._id}-`}
      />
      <FormField
        field={{ key: 'actualFilamentUsages', label: 'Consumo de filamento', type: 'usage-list', useFilamentTypeOptions }}
        value={usages}
        onChange={(v) => setUsages(v as FilamentUsageRow[])}
        idPrefix={`${job._id}-`}
      />
      <div className="flex gap-2 mt-2">
        <button
          onClick={handleConfirm}
          disabled={!modelId || hasUnresolvedUsage || confirmMutation.isPending}
          className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm"
        >
          Confirmar
        </button>
        <button
          onClick={() => discardMutation.mutate(job._id)}
          disabled={discardMutation.isPending}
          className="rounded px-3 py-1.5 text-sm text-red-600"
        >
          Descartar
        </button>
      </div>
    </div>
  );
}

function ManualEntryModal({ onClose }: { onClose: () => void }) {
  const [modelId, setModelId] = useState('');
  const [actualPrintTimeMinutes, setActualPrintTimeMinutes] = useState(0);
  const [actualFilamentUsages, setActualFilamentUsages] = useState<FilamentUsageRow[]>([]);
  const [success, setSuccess] = useState(true);
  const [failureReason, setFailureReason] = useState('');
  const createMutation = useCreatePrintJob();

  function handleSubmit() {
    createMutation.mutate(
      { modelId, actualPrintTimeMinutes, actualFilamentUsages, success, failureReason: success ? undefined : failureReason },
      { onSuccess: onClose }
    );
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center">
      <div className="bg-white rounded p-4 w-96">
        <h3 className="font-semibold mb-3">Registrar impressão manualmente</h3>
        <FormField
          field={{ key: 'modelId', label: 'Modelo', type: 'relation-select', useOptions: useModelOptions }}
          value={modelId}
          onChange={(v) => setModelId(v as string)}
        />
        <FormField
          field={{ key: 'actualPrintTimeMinutes', label: 'Tempo de impressão (min)', type: 'number' }}
          value={actualPrintTimeMinutes}
          onChange={(v) => setActualPrintTimeMinutes(v as number)}
        />
        <FormField
          field={{ key: 'actualFilamentUsages', label: 'Consumo de filamento', type: 'usage-list', useFilamentTypeOptions }}
          value={actualFilamentUsages}
          onChange={(v) => setActualFilamentUsages(v as FilamentUsageRow[])}
        />
        <FormField field={{ key: 'success', label: 'Sucesso?', type: 'boolean' }} value={success} onChange={(v) => setSuccess(v as boolean)} />
        {!success && (
          <FormField
            field={{ key: 'failureReason', label: 'Motivo da falha', type: 'text' }}
            value={failureReason}
            onChange={(v) => setFailureReason(v as string)}
          />
        )}
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 text-sm">
            Cancelar
          </button>
          <button
            onClick={handleSubmit}
            disabled={!modelId || createMutation.isPending}
            className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm"
          >
            Salvar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function PrintJobsPage() {
  // Warm the printable-models/filament-types caches up-front (same query keys as
  // useModelOptions/useFilamentTypeOptions) so the relation-select options are
  // already available by the time a PendingJobCard or the manual entry modal
  // mounts, instead of racing the pending-jobs fetch.
  const { data: printableModels } = usePrintableModels();
  const { data: filamentTypes } = useFilamentTypes();
  const { data: pending } = usePendingPrintJobs();
  const { data: confirmed } = useConfirmedPrintJobs();
  const { data: printerAssets } = usePrinterAssets();
  const importMutation = useImportPrintJob();
  const [manualModalOpen, setManualModalOpen] = useState(false);

  // Spec §5.1: o StatusCard (status ao vivo da impressora via MQTT) só faz sentido para
  // quem de fato habilitou a integração — para quem nunca configurou MQTT ele só mostra
  // um "offline" permanentemente confuso.
  const mqttEnabled = printerAssets?.some((p) => p.mqttEnabled) ?? false;

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) importMutation.mutate(file);
    e.target.value = '';
  }

  function modelName(modelId?: string): string {
    if (!modelId) return '—';
    return printableModels?.find((m) => m._id === modelId)?.name ?? modelId;
  }

  function filamentSummary(job: PrintJob): string {
    if (!job.actualFilamentUsages || job.actualFilamentUsages.length === 0) return '—';
    return job.actualFilamentUsages
      .map((u) => {
        const type = filamentTypes?.find((t) => t._id === u.filamentTypeId);
        const label = type ? `${type.name} (${type.brand})` : u.filamentTypeId;
        return `${label}: ${u.grams}g`;
      })
      .join(', ');
  }

  return (
    <div className="p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">Impressões</h2>
        <div className="flex gap-2">
          <label className="rounded bg-gray-200 px-3 py-1.5 text-sm cursor-pointer">
            Importar arquivo (.3mf/.gcode)
            <input type="file" accept=".3mf,.gcode" onChange={handleFileChange} className="hidden" />
          </label>
          <button onClick={() => setManualModalOpen(true)} className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm">
            Registrar manualmente
          </button>
        </div>
      </div>

      {importMutation.isError && (
        <p className="text-sm text-red-600 mb-2">{(importMutation.error as Error).message}</p>
      )}

      {mqttEnabled && <StatusCard />}

      <h3 className="font-semibold mb-2">Pendentes de confirmação</h3>
      {(pending ?? []).length === 0 && <p className="text-sm text-gray-500 mb-4">Nenhuma impressão pendente.</p>}
      {(pending ?? []).map((job) => (
        <PendingJobCard key={job._id} job={job} />
      ))}

      <h3 className="font-semibold mt-6 mb-2">Histórico</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left border-b">
              <th className="p-2">Data</th>
              <th className="p-2">Modelo</th>
              <th className="p-2">Sucesso</th>
              <th className="p-2">Tempo (min)</th>
              <th className="p-2">Filamento</th>
              <th className="p-2">Origem</th>
            </tr>
          </thead>
          <tbody>
            {(confirmed ?? []).map((job) => (
              <tr key={job._id} className="border-b">
                <td className="p-2">{new Date(job.date).toLocaleDateString('pt-BR')}</td>
                <td className="p-2">{modelName(job.modelId)}</td>
                <td className="p-2">{job.success ? 'Sim' : 'Não'}</td>
                <td className="p-2">{job.actualPrintTimeMinutes}</td>
                <td className="p-2">{filamentSummary(job)}</td>
                <td className="p-2">{job.source}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {manualModalOpen && <ManualEntryModal onClose={() => setManualModalOpen(false)} />}
    </div>
  );
}
