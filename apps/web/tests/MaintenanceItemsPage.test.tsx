import { screen, waitFor } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import MaintenanceItemsPage from '../src/pages/MaintenanceItemsPage';

describe('MaintenanceItemsPage', () => {
  it('busca e lista os itens de manutenção da API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [
          { _id: '1', name: 'Bico (nozzle) 0.4mm', category: 'printer', replacementCostBRL: 25, lifespanHours: 250 },
        ],
      })
    );
    renderWithClient(<MaintenanceItemsPage />);
    await waitFor(() => expect(screen.getByText('Bico (nozzle) 0.4mm')).toBeInTheDocument());
  });
});
