import { screen, waitFor } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import SalesHistoryPage from '../src/pages/SalesHistoryPage';

describe('SalesHistoryPage', () => {
  it('lista as vendas registradas', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [
          { _id: 's1', modelId: 'm1', channelId: 'c1', quantity: 2, priceBRL: 38.09, saleDate: '2026-11-22T10:00:00Z', fiscalRegimeAtSale: 'pf' },
        ],
      })
    );
    renderWithClient(<SalesHistoryPage />);
    await waitFor(() => expect(screen.getByText('R$ 38.09')).toBeInTheDocument());
    expect(screen.getByText('Pessoa Física')).toBeInTheDocument();
  });
});
