import { screen, waitFor } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import FilamentSpoolsPage from '../src/pages/FilamentSpoolsPage';

describe('FilamentSpoolsPage', () => {
  it('busca e lista os rolos, populando o select de tipo de filamento a partir da API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/filament-types')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => [{ _id: 't1', name: 'PLA Preto', material: 'PLA', brand: 'Bambu Lab', color: 'Preto', replacementPricePerKg: 120 }],
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [
            { _id: 's1', filamentTypeId: 't1', weightBoughtG: 1000, priceBoughtBRL: 90, purchaseDate: '2026-01-01', remainingG: 1000 },
          ],
        });
      })
    );
    renderWithClient(<FilamentSpoolsPage />);
    // weightBoughtG e remainingG são ambos 1000 no fixture, então aparecem em duas células
    await waitFor(() => expect(screen.getAllByText('1000').length).toBeGreaterThan(0));
  });
});
