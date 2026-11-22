import { ReactNode } from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePricingQuote } from '../src/api/pricing';

function wrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

describe('usePricingQuote', () => {
  it('chama POST /api/pricing/quote com o input e retorna o resultado', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ costBreakdown: { totalCostReplacementBRL: 20.88 }, fiscalCompare: {} }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const input = {
      modelId: 'm1',
      channelId: 'c1',
      desiredProfitBRL: 10,
      laborCostPerHourBRL: 20,
      packagingCostBRL: 2,
      estimatedSalesPerMonth: 15,
    };
    const { result } = renderHook(() => usePricingQuote(input), { wrapper });

    await waitFor(() => expect(result.current.data).toBeDefined());
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/pricing/quote',
      expect.objectContaining({ method: 'POST', body: JSON.stringify(input) })
    );
  });

  it('não chama a API quando o input é null', () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    renderHook(() => usePricingQuote(null), { wrapper });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
