import { screen, waitFor } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import PrintableModelsPage from '../src/pages/PrintableModelsPage';

describe('PrintableModelsPage', () => {
  it('busca e lista os modelos impressos da API', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/filament-types')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => [
            { _id: '1', name: 'Vaso geométrico', filamentUsages: [{ filamentTypeId: 't1', grams: 50 }], printTimeMinutes: 120, postProcessingMinutes: 10 },
          ],
        });
      })
    );
    renderWithClient(<PrintableModelsPage />);
    await waitFor(() => expect(screen.getByText('Vaso geométrico')).toBeInTheDocument());
  });
});
