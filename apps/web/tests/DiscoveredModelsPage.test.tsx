import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import DiscoveredModelsPage from '../src/pages/DiscoveredModelsPage';

const discoveredModel = {
  _id: 'dm-1',
  source: 'mercadoLivre',
  searchTerm: 'organizador de mesa',
  sourceUrl: 'https://produto.mercadolivre.com.br/1',
  title: 'Organizador de mesa',
  observedPrice: 49.9,
  observedPriceCurrency: 'BRL',
  demandSignalRaw: 120,
  scoreComponents: { demand: 100, throughput: null, volumeFit: null, margin: null },
  compositeScore: 100,
  isPartialScore: true,
  discoveredAt: '2026-11-23T10:00:00.000Z',
};

function stubFetch(overrides: { onCreateTerm?: (body: unknown) => void; onTrigger?: () => void } = {}) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url.includes('/search-terms') && init?.method === 'POST') {
        overrides.onCreateTerm?.(JSON.parse(String(init.body)));
        return Promise.resolve({ ok: true, status: 201, json: async () => ({ _id: 'term-1', term: 'organizador de mesa' }) });
      }
      if (url.includes('/search-terms')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'term-1', term: 'organizador de mesa' }] });
      }
      if (url.includes('/discovery/status')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            running: false,
            sources: {
              mercadoLivre: { status: 'done', resultCount: 1 },
              etsy: { status: 'unconfigured' },
              thingiverse: { status: 'unconfigured' },
              makerWorld: { status: 'unavailable' },
              printables: { status: 'pending' },
            },
          }),
        });
      }
      if (url.includes('/discovery/search') && init?.method === 'POST') {
        overrides.onTrigger?.();
        return Promise.resolve({ ok: true, status: 202, json: async () => ({ started: true }) });
      }
      if (url.includes('/discovered-models')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => [discoveredModel] });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => [] });
    })
  );
}

describe('DiscoveredModelsPage', () => {
  it('lista os termos de busca salvos e permite adicionar um novo', async () => {
    const onCreateTerm = vi.fn();
    stubFetch({ onCreateTerm });
    renderWithClient(<DiscoveredModelsPage />);

    await waitFor(() => expect(screen.getByText('organizador de mesa')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Novo termo de busca'), { target: { value: 'miniatura RPG' } });
    fireEvent.click(screen.getByText('Adicionar termo'));

    await waitFor(() => expect(onCreateTerm).toHaveBeenCalledWith({ term: 'miniatura RPG' }));
  });

  it('mostra o status de cada fonte durante/depois da varredura', async () => {
    stubFetch();
    renderWithClient(<DiscoveredModelsPage />);

    await waitFor(() => expect(screen.getByText('Etsy: não configurado')).toBeInTheDocument());
    expect(screen.getByText('MakerWorld: indisponível agora')).toBeInTheDocument();
  });

  it('dispara a varredura ao clicar em "Buscar agora"', async () => {
    const onTrigger = vi.fn();
    stubFetch({ onTrigger });
    renderWithClient(<DiscoveredModelsPage />);

    await waitFor(() => expect(screen.getByText('Buscar agora')).toBeInTheDocument());
    fireEvent.click(screen.getByText('Buscar agora'));

    await waitFor(() => expect(onTrigger).toHaveBeenCalled());
  });

  it('lista os resultados com score parcial indicado e componentes N/D', async () => {
    stubFetch();
    renderWithClient(<DiscoveredModelsPage />);

    await waitFor(() => expect(screen.getByText('Organizador de mesa')).toBeInTheDocument());
    expect(screen.getByText('Score parcial')).toBeInTheDocument();
    expect(screen.getAllByText('N/D').length).toBeGreaterThan(0);
  });
});
