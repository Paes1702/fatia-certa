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

  it('mostra o link "Conectar Mercado Livre" apontando pra rota de start do OAuth', async () => {
    stubFetch();
    renderWithClient(<SettingsSourcesPage />);
    await waitFor(() => expect(screen.getByText('Conectar Mercado Livre')).toBeInTheDocument());
    expect(screen.getByText('Conectar Mercado Livre').closest('a')).toHaveAttribute('href', '/api/auth/mercado-livre/start');
  });

  it('mostra mensagem de sucesso quando a URL tem ?mercadoLivreConectado=1', async () => {
    const originalLocation = window.location.href;
    window.history.pushState({}, '', '/configuracoes?mercadoLivreConectado=1');

    stubFetch();
    renderWithClient(<SettingsSourcesPage />);

    await waitFor(() => expect(screen.getByText('Mercado Livre conectado com sucesso.')).toBeInTheDocument());

    window.history.pushState({}, '', originalLocation);
  });

  it('não mostra a mensagem de sucesso do Mercado Livre sem o parâmetro na URL', async () => {
    stubFetch();
    renderWithClient(<SettingsSourcesPage />);

    await waitFor(() => expect(screen.getByLabelText('Etsy — API Key')).toBeInTheDocument());
    expect(screen.queryByText('Mercado Livre conectado com sucesso.')).not.toBeInTheDocument();
  });
});
