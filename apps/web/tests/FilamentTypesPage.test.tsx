import { screen, waitFor } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import FilamentTypesPage from '../src/pages/FilamentTypesPage';

describe('FilamentTypesPage', () => {
  it('busca e lista os tipos de filamento da API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [
          { _id: '1', name: 'PLA Preto', material: 'PLA', brand: 'Bambu Lab', color: 'Preto', replacementPricePerKg: 120 },
        ],
      })
    );
    renderWithClient(<FilamentTypesPage />);
    await waitFor(() => expect(screen.getByText('PLA Preto')).toBeInTheDocument());
  });
});
