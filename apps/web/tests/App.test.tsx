import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import App from '../src/App';

function renderApp(initialPath: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialPath]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('App', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [] }));
  });

  it('mostra o título "Fatia Certa" na sidebar', () => {
    renderApp('/filamentos');
    expect(screen.getByText('Fatia Certa')).toBeInTheDocument();
  });

  it('navega para Canais e renderiza a página de Canais', async () => {
    renderApp('/canais');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Canal de Venda' })).toBeInTheDocument());
  });

  it('a seção Filamentos mostra as sub-abas Tipos e Rolos', async () => {
    renderApp('/filamentos');
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Tipo de Filamento' })).toBeInTheDocument());
    screen.getByText('Rolos').click();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Rolo de Filamento' })).toBeInTheDocument());
  });
});
