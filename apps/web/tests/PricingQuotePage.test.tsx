import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import PricingQuotePage from '../src/pages/PricingQuotePage';

function stubFetch() {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url.includes('/printable-models')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => [{ _id: 'm1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 120, postProcessingMinutes: 10 }],
      });
    }
    if (url.includes('/channels')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => [
          { _id: 'c1', name: 'Mercado Livre', type: 'marketplace', feePercent: 0.1, fixedFeeBRL: 1.5, paymentFeePercent: 0.05, requiresInvoice: true },
        ],
      });
    }
    if (url.includes('/pricing/quote') && init?.method === 'POST') {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          costBreakdown: {
            filamentCostReplacementBRL: 6,
            energyCostBRL: 0.24,
            wearCostBRL: 0.64,
            depreciationCostBRL: 2,
            laborCostBRL: 10,
            packagingCostBRL: 2,
            failureSurchargeBRL: 0,
            totalCostReplacementBRL: 20.88,
          },
          fiscalCompare: {
            pf: { priceBRL: 38.09, netReceivedBRL: 30.88 },
            mei: { priceBRL: 0, netReceivedBRL: 0, dasAllocatedPerSaleBRL: 0, overAnnualLimit: false },
            simples: { priceBRL: 0, netReceivedBRL: 0, effectiveRatePercent: 0 },
          },
        }),
      });
    }
    return Promise.reject(new Error(`unexpected fetch: ${url}`));
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

describe('PricingQuotePage', () => {
  it('mostra o breakdown de custo depois de selecionar modelo e canal', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubFetch();
    renderWithClient(<PricingQuotePage />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Vaso' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'c1' } });

    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText('R$ 20.88')).toBeInTheDocument());
  });

  it('não refaz a chamada à API quando nada muda, mesmo com o tempo passando', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = stubFetch();
    renderWithClient(<PricingQuotePage />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Vaso' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'c1' } });

    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText('R$ 20.88')).toBeInTheDocument());

    const callsAfterSettling = fetchMock.mock.calls.length;

    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.advanceTimersByTime(1000);
    vi.useRealTimers();

    await waitFor(() => expect(fetchMock.mock.calls.length).toBe(callsAfterSettling));
  });

  it('mostra as três colunas fiscais e o disclaimer', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    stubFetch();
    renderWithClient(<PricingQuotePage />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Vaso' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'c1' } });

    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText('R$ 38.09')).toBeInTheDocument());
    expect(screen.getByText('Pessoa Física')).toBeInTheDocument();
    expect(screen.getByText('MEI')).toBeInTheDocument();
    expect(screen.getByText('Simples Nacional')).toBeInTheDocument();
    expect(screen.getByText('Estimativa educativa — não substitui orientação de um contador.')).toBeInTheDocument();
  });
});
