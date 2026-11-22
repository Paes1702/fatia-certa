import { screen, waitFor } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import PrinterAssetsPage from '../src/pages/PrinterAssetsPage';

describe('PrinterAssetsPage', () => {
  it('busca e lista os ativos de impressora da API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [{ _id: '1', name: 'Bambu Lab A1 + AMS Lite', purchasePriceBRL: 4000, lifespanHours: 4000 }],
      })
    );
    renderWithClient(<PrinterAssetsPage />);
    await waitFor(() => expect(screen.getByText('Bambu Lab A1 + AMS Lite')).toBeInTheDocument());
  });
});
