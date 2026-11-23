import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import PrintJobsPage from '../src/pages/PrintJobsPage';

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

function stubFetch(overrides: { onConfirm?: (body: unknown) => void; onDiscard?: (url: string) => void } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/printer/status')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ connected: false }) });
      }
      if (url.includes('status=pending_review')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [pendingJob] });
      }
      if (url.includes('status=confirmed')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }
      if (url.includes('/printable-models')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [{ _id: 'model-1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 60, postProcessingMinutes: 0 }],
        });
      }
      if (url.includes('/filament-types')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      }
      if (url.includes('/confirm') && init?.method === 'PATCH') {
        overrides.onConfirm?.(JSON.parse(String(init.body)));
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ...pendingJob, status: 'confirmed' }) });
      }
      if (init?.method === 'DELETE') {
        overrides.onDiscard?.(url);
        return Promise.resolve({ ok: true, status: 204 });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    })
  );
}

describe('PrintJobsPage', () => {
  it('mostra a impressora offline quando não conectada', async () => {
    stubFetch();
    renderWithClient(<PrintJobsPage />);
    await waitFor(() => expect(screen.getByText('Impressora offline ou MQTT não configurado.')).toBeInTheDocument());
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

    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ modelId: 'model-1' })));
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
        expect.objectContaining({ actualFilamentUsages: [{ filamentTypeId: 'ft-1', grams: 20 }] })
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

  it('abre o modal de registro manual e envia os dados preenchidos', async () => {
    const createCalls: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/printer/status')) return Promise.resolve({ ok: true, status: 200, json: async () => ({ connected: false }) });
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
