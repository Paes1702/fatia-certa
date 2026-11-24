import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import SettingsSourcesPage from '../src/pages/SettingsSourcesPage';

function stubFetch(overrides: { onSave?: (body: unknown) => void } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/source-credentials') && init?.method === 'PUT') {
        overrides.onSave?.(JSON.parse(String(init.body)));
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ _id: 'singleton' }) });
      }
      if (url.includes('/source-credentials')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ _id: 'singleton' }) });
      }
      if (url.includes('/filament-types')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'ft-1', name: 'PLA Preto', material: 'PLA', brand: 'Bambu Lab', color: 'Preto', replacementPricePerKg: 100 }] });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    })
  );
}

describe('SettingsSourcesPage', () => {
  it('salva a apiKey da Etsy', async () => {
    const onSave = vi.fn();
    stubFetch({ onSave });
    renderWithClient(<SettingsSourcesPage />);

    await waitFor(() => expect(screen.getByLabelText('Etsy — API Key')).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Etsy — API Key'), { target: { value: 'etsy-key-1' } });
    fireEvent.click(screen.getByText('Salvar'));

    await waitFor(() => expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ etsy: { apiKey: 'etsy-key-1' } })));
  });

  it('não pede mais credenciais nem conexão do Mercado Livre (fonte pública)', async () => {
    stubFetch();
    renderWithClient(<SettingsSourcesPage />);

    await waitFor(() => expect(screen.getByLabelText('Etsy — API Key')).toBeInTheDocument());
    expect(screen.queryByText(/Conectar Mercado Livre/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Client ID/i)).not.toBeInTheDocument();
  });

  it('salva sem enviar nada de Mercado Livre', async () => {
    const onSave = vi.fn();
    stubFetch({ onSave });
    renderWithClient(<SettingsSourcesPage />);

    await waitFor(() => expect(screen.getByLabelText('Etsy — API Key')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Salvar'));

    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(onSave.mock.calls[0][0]).not.toHaveProperty('mercadoLivre');
  });
});
