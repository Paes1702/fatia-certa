import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import PrintJobsPage from '../src/pages/PrintJobsPage';

function ok(body: unknown) {
  return Promise.resolve({ ok: true, status: 200, json: async () => body });
}

const printerAssetWithMqtt = { _id: 'printer-1', name: 'A1', purchasePriceBRL: 4000, lifespanHours: 4000, mqttEnabled: true };

const pendingJob = {
  _id: 'job-1',
  source: 'upload',
  status: 'pending_review',
  actualPrintTimeMinutes: 90,
  actualFilamentUsages: [],
  inferredFilamentUsages: [{ filamentTypeId: 'ft-1', grams: 12.5 }],
  inferenceUncertain: false,
  sourceFileName: 'peca.3mf',
  success: true,
  date: '2026-11-23T10:00:00.000Z',
};

const filamentTypeFixture = {
  _id: 'ft-1',
  name: 'PLA Branco',
  material: 'PLA',
  brand: 'Bambu Lab',
  color: '#FFFFFFFF',
  replacementPricePerKg: 120,
};

const modelFixture = { _id: 'model-1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 60, postProcessingMinutes: 0 };

function stubFetch(
  overrides: {
    onConfirm?: (body: unknown, url: string) => void;
    onDiscard?: (url: string) => void;
    printerAssets?: unknown[];
    pendingJobs?: unknown[];
    confirmedJobs?: unknown[];
    filamentTypes?: unknown[];
    printableModels?: unknown[];
  } = {}
) {
  const {
    printerAssets = [printerAssetWithMqtt],
    pendingJobs = [pendingJob],
    confirmedJobs = [],
    filamentTypes = [],
    printableModels = [modelFixture],
  } = overrides;

  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/printer/status')) {
        return ok({ connected: false });
      }
      if (url.includes('/printer-assets')) {
        return ok(printerAssets);
      }
      if (url.includes('status=pending_review')) {
        return ok(pendingJobs);
      }
      if (url.includes('status=confirmed')) {
        return ok(confirmedJobs);
      }
      if (url.includes('/printable-models')) {
        return ok(printableModels);
      }
      if (url.includes('/filament-types')) {
        return ok(filamentTypes);
      }
      if (url.includes('/confirm') && init?.method === 'PATCH') {
        overrides.onConfirm?.(JSON.parse(String(init.body)), url);
        return ok({ ...pendingJob, status: 'confirmed' });
      }
      if (init?.method === 'DELETE') {
        overrides.onDiscard?.(url);
        return Promise.resolve({ ok: true, status: 204 });
      }
      return ok([]);
    })
  );
}

describe('PrintJobsPage', () => {
  it('mostra a impressora offline quando não conectada (printer com MQTT habilitado)', async () => {
    stubFetch();
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText('Impressora offline ou MQTT não configurado.')).toBeInTheDocument());
  });

  it('não mostra o StatusCard quando nenhum PrinterAsset tem mqttEnabled: true', async () => {
    stubFetch({
      pendingJobs: [],
      printerAssets: [{ _id: 'printer-1', name: 'A1', purchasePriceBRL: 4000, lifespanHours: 4000, mqttEnabled: false }],
    });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText('Nenhuma impressão pendente.')).toBeInTheDocument());
    expect(screen.queryByText('Impressora offline ou MQTT não configurado.')).not.toBeInTheDocument();
  });

  it('não mostra o StatusCard quando não há nenhum PrinterAsset cadastrado', async () => {
    stubFetch({ pendingJobs: [], printerAssets: [] });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText('Nenhuma impressão pendente.')).toBeInTheDocument());
    expect(screen.queryByText('Impressora offline ou MQTT não configurado.')).not.toBeInTheDocument();
  });

  it('lista um job pendente e exige selecionar o modelo antes de confirmar', async () => {
    stubFetch();
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/peca\.3mf/)).toBeInTheDocument());
    expect(screen.getByText('Confirmar')).toBeDisabled();
  });

  it('confirma um job pendente enviando o modelId escolhido', async () => {
    const onConfirm = vi.fn();
    stubFetch({ onConfirm });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/peca\.3mf/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'model-1' } });
    fireEvent.click(screen.getByText('Confirmar'));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ modelId: 'model-1' }), expect.any(String)));
  });

  it('permite editar as gramas inferidas antes de confirmar', async () => {
    const onConfirm = vi.fn();
    stubFetch({ onConfirm });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/peca\.3mf/)).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'model-1' } });
    fireEvent.change(screen.getByPlaceholderText('Gramas'), { target: { value: '20' } });
    fireEvent.click(screen.getByText('Confirmar'));

    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith(
        expect.objectContaining({ actualFilamentUsages: [{ filamentTypeId: 'ft-1', grams: 20 }] }),
        expect.any(String)
      )
    );
  });

  it('descarta um job pendente', async () => {
    const onDiscard = vi.fn();
    stubFetch({ onDiscard });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/peca\.3mf/)).toBeInTheDocument());

    fireEvent.click(screen.getByText('Descartar'));

    await waitFor(() => expect(onDiscard).toHaveBeenCalledWith(expect.stringContaining('job-1')));
  });

  it('mantém uma linha vazia e selecionável quando o filamento não foi resolvido automaticamente, e bloqueia Confirmar até ela ser preenchida', async () => {
    const pendingJobUnresolved = {
      ...pendingJob,
      inferredFilamentUsages: [{ filamentTypeId: null, grams: 12.5 }],
    };
    stubFetch({ pendingJobs: [pendingJobUnresolved], filamentTypes: [filamentTypeFixture] });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/peca\.3mf/)).toBeInTheDocument());

    // A linha existe (gramas preservadas) mesmo sem filamentTypeId resolvido.
    const gramsInput = screen.getByPlaceholderText('Gramas') as HTMLInputElement;
    expect(gramsInput.value).toBe('12.5');

    const row = gramsInput.closest('div')!;
    const filamentSelect = within(row).getByRole('combobox') as HTMLSelectElement;
    expect(filamentSelect.value).toBe('');

    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'model-1' } });
    // Mesmo com modelo selecionado, ainda há uma linha de filamento não resolvida.
    expect(screen.getByText('Confirmar')).toBeDisabled();

    fireEvent.change(filamentSelect, { target: { value: 'ft-1' } });
    expect(screen.getByText('Confirmar')).not.toBeDisabled();
  });

  it('não colide ids entre múltiplos PendingJobCards renderizados ao mesmo tempo (idPrefix por job)', async () => {
    const onConfirm = vi.fn();
    const pendingJob2 = {
      ...pendingJob,
      _id: 'job-2',
      sourceFileName: 'outra.3mf',
      inferredFilamentUsages: [{ filamentTypeId: 'ft-1', grams: 5 }],
    };
    stubFetch({ onConfirm, pendingJobs: [pendingJob, pendingJob2], filamentTypes: [filamentTypeFixture] });
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText(/outra\.3mf/)).toBeInTheDocument());

    const modeloSelects = screen.getAllByLabelText('Modelo');
    expect(modeloSelects).toHaveLength(2);

    const firstCard = modeloSelects[0].closest('div.border') as HTMLElement;
    const secondCard = modeloSelects[1].closest('div.border') as HTMLElement;

    fireEvent.change(modeloSelects[1], { target: { value: 'model-1' } });
    fireEvent.click(within(secondCard).getByText('Confirmar'));

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ modelId: 'model-1' }), expect.stringContaining('job-2')));

    // O primeiro card não foi afetado: seu modelo segue vazio e Confirmar segue desabilitado.
    expect(within(firstCard).getByText('Confirmar')).toBeDisabled();
  });

  it('exibe modelo e consumo de filamento na tabela de histórico', async () => {
    const confirmedJob = {
      _id: 'job-c1',
      source: 'manual',
      status: 'confirmed',
      modelId: 'model-1',
      actualPrintTimeMinutes: 60,
      actualFilamentUsages: [{ filamentTypeId: 'ft-1', grams: 12.5 }],
      inferredFilamentUsages: [],
      inferenceUncertain: false,
      success: true,
      date: '2026-11-20T10:00:00.000Z',
    };
    stubFetch({ pendingJobs: [], confirmedJobs: [confirmedJob], filamentTypes: [filamentTypeFixture] });
    renderWithClient(<PrintJobsPage />);

    await waitFor(() => expect(screen.getByText('Vaso')).toBeInTheDocument());
    expect(screen.getByText(/PLA Branco \(Bambu Lab\): 12\.5g/)).toBeInTheDocument();
  });

  it('mostra a mensagem de erro da importação quando o upload falha', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/printer/status')) return ok({ connected: false });
        if (url.includes('/printer-assets')) return ok([]);
        if (url.includes('status=pending_review')) return ok([]);
        if (url.includes('status=confirmed')) return ok([]);
        if (url.includes('/printable-models')) return ok([]);
        if (url.includes('/filament-types')) return ok([]);
        if (url.includes('/print-jobs/import') && init?.method === 'POST') {
          return Promise.resolve({
            ok: false,
            status: 400,
            json: async () => ({ error: 'ValidationError', message: 'Formato de arquivo não suportado' }),
          });
        }
        return ok([]);
      })
    );
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText('Registrar manualmente')).toBeInTheDocument());

    const fileInput = screen.getByLabelText(/Importar arquivo/i) as HTMLInputElement;
    const file = new File(['conteudo'], 'peca.stl', { type: 'text/plain' });
    fireEvent.change(fileInput, { target: { files: [file] } });

    await waitFor(() => expect(screen.getByText('Formato de arquivo não suportado')).toBeInTheDocument());
  });

  it('abre o modal de registro manual e envia os dados preenchidos', async () => {
    const createCalls: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/printer/status')) return Promise.resolve({ ok: true, status: 200, json: async () => ({ connected: false }) });
        if (url.includes('/printer-assets')) return ok([]);
        if (url.includes('status=pending_review')) return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        if (url.includes('status=confirmed')) return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        if (url.includes('/printable-models')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => [{ _id: 'model-1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 60, postProcessingMinutes: 0 }],
          });
        }
        if (url.includes('/filament-types')) return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        if (url.endsWith('/print-jobs') && init?.method === 'POST') {
          createCalls.push(JSON.parse(String(init.body)));
          return Promise.resolve({ ok: true, status: 201, json: async () => ({}) });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      })
    );
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText('Registrar manualmente')).toBeInTheDocument());

    fireEvent.click(screen.getByText('Registrar manualmente'));
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'model-1' } });
    fireEvent.change(screen.getByLabelText('Tempo de impressão (min)'), { target: { value: '120' } });
    fireEvent.click(screen.getByText('Salvar'));

    await waitFor(() =>
      expect(createCalls).toContainEqual(expect.objectContaining({ modelId: 'model-1', actualPrintTimeMinutes: 120, success: true }))
    );
  });
});
