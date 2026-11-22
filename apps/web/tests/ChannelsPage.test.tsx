import { screen, waitFor } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import ChannelsPage from '../src/pages/ChannelsPage';

describe('ChannelsPage', () => {
  it('busca e lista os canais de venda da API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [
          { _id: '1', name: 'Mercado Livre', type: 'marketplace', feePercent: 0.12, fixedFeeBRL: 5, paymentFeePercent: 0.03, requiresInvoice: true },
        ],
      })
    );
    renderWithClient(<ChannelsPage />);
    await waitFor(() => expect(screen.getByText('Mercado Livre')).toBeInTheDocument());
  });
});
