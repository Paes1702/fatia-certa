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
    if (url.includes('/energy-config')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          _id: 'singleton',
          tariffPerKwhBRL: 0.85,
          currentFlag: 'verde',
          flagSurchargePer100KwhBRL: { verde: 0, amarela: 2, vermelha1: 4.5, vermelha2: 7.9 },
          printerAveragePowerW: 150,
        }),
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

  it('registra a venda no regime PF ao clicar em "Registrar venda"', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const postedSale = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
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
        if (url.includes('/pricing/quote')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              costBreakdown: { filamentCostReplacementBRL: 6, energyCostBRL: 0.24, wearCostBRL: 0.64, depreciationCostBRL: 2, laborCostBRL: 10, packagingCostBRL: 2, failureSurchargeBRL: 0, totalCostReplacementBRL: 20.88 },
              fiscalCompare: {
                pf: { priceBRL: 38.09, netReceivedBRL: 30.88 },
                mei: { priceBRL: 0, netReceivedBRL: 0, dasAllocatedPerSaleBRL: 0, overAnnualLimit: false },
                simples: { priceBRL: 0, netReceivedBRL: 0, effectiveRatePercent: 0 },
              },
            }),
          });
        }
        if (url.includes('/sales') && init?.method === 'POST') {
          postedSale(JSON.parse(String(init.body)));
          return Promise.resolve({ ok: true, status: 201, json: async () => ({ _id: 's1', priceBRL: 38.09, fiscalRegimeAtSale: 'pf' }) });
        }
        return Promise.reject(new Error(`unexpected fetch: ${url}`));
      })
    );
    renderWithClient(<PricingQuotePage />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Vaso' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'c1' } });
    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText('R$ 38.09')).toBeInTheDocument());
    fireEvent.click(screen.getAllByText('Registrar venda')[0]);

    await waitFor(() =>
      expect(postedSale).toHaveBeenCalledWith(
        expect.objectContaining({ modelId: 'm1', channelId: 'c1', fiscalRegime: 'pf', quantity: 1 })
      )
    );
    await waitFor(() => expect(screen.getByText('Venda registrada com sucesso.')).toBeInTheDocument());
  });

  it('registra a venda no regime MEI ao clicar no botão da coluna MEI', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const postedSale = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/printable-models')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'm1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 120, postProcessingMinutes: 10 }] });
        }
        if (url.includes('/channels')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'c1', name: 'Mercado Livre', type: 'marketplace', feePercent: 0.1, fixedFeeBRL: 1.5, paymentFeePercent: 0.05, requiresInvoice: true }] });
        }
        if (url.includes('/pricing/quote')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              costBreakdown: { filamentCostReplacementBRL: 6, energyCostBRL: 0.24, wearCostBRL: 0.64, depreciationCostBRL: 2, laborCostBRL: 10, packagingCostBRL: 2, failureSurchargeBRL: 0, totalCostReplacementBRL: 20.88 },
              fiscalCompare: {
                pf: { priceBRL: 38.09, netReceivedBRL: 30.88 },
                mei: { priceBRL: 45.0, netReceivedBRL: 35.0, dasAllocatedPerSaleBRL: 3.8, overAnnualLimit: false },
                simples: { priceBRL: 43.0, netReceivedBRL: 33.0, effectiveRatePercent: 0.06 },
              },
            }),
          });
        }
        if (url.includes('/sales') && init?.method === 'POST') {
          postedSale(JSON.parse(String(init.body)));
          return Promise.resolve({ ok: true, status: 201, json: async () => ({ _id: 's2', priceBRL: 45.0, fiscalRegimeAtSale: 'mei' }) });
        }
        return Promise.reject(new Error(`unexpected fetch: ${url}`));
      })
    );
    renderWithClient(<PricingQuotePage />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Vaso' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'c1' } });
    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText('R$ 45.00')).toBeInTheDocument());
    fireEvent.click(screen.getAllByText('Registrar venda')[1]);

    await waitFor(() =>
      expect(postedSale).toHaveBeenCalledWith(
        expect.objectContaining({ modelId: 'm1', channelId: 'c1', fiscalRegime: 'mei', quantity: 1 })
      )
    );
  });

  it('registra a venda no regime Simples ao clicar no botão da coluna Simples', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const postedSale = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/printable-models')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'm1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 120, postProcessingMinutes: 10 }] });
        }
        if (url.includes('/channels')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'c1', name: 'Mercado Livre', type: 'marketplace', feePercent: 0.1, fixedFeeBRL: 1.5, paymentFeePercent: 0.05, requiresInvoice: true }] });
        }
        if (url.includes('/pricing/quote')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              costBreakdown: { filamentCostReplacementBRL: 6, energyCostBRL: 0.24, wearCostBRL: 0.64, depreciationCostBRL: 2, laborCostBRL: 10, packagingCostBRL: 2, failureSurchargeBRL: 0, totalCostReplacementBRL: 20.88 },
              fiscalCompare: {
                pf: { priceBRL: 38.09, netReceivedBRL: 30.88 },
                mei: { priceBRL: 45.0, netReceivedBRL: 35.0, dasAllocatedPerSaleBRL: 3.8, overAnnualLimit: false },
                simples: { priceBRL: 43.0, netReceivedBRL: 33.0, effectiveRatePercent: 0.06 },
              },
            }),
          });
        }
        if (url.includes('/sales') && init?.method === 'POST') {
          postedSale(JSON.parse(String(init.body)));
          return Promise.resolve({ ok: true, status: 201, json: async () => ({ _id: 's3', priceBRL: 43.0, fiscalRegimeAtSale: 'simples' }) });
        }
        return Promise.reject(new Error(`unexpected fetch: ${url}`));
      })
    );
    renderWithClient(<PricingQuotePage />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Vaso' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'c1' } });
    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText('R$ 43.00')).toBeInTheDocument());
    fireEvent.click(screen.getAllByText('Registrar venda')[2]);

    await waitFor(() =>
      expect(postedSale).toHaveBeenCalledWith(
        expect.objectContaining({ modelId: 'm1', channelId: 'c1', fiscalRegime: 'simples', quantity: 1 })
      )
    );
  });

  it('envia a quantidade escolhida ao registrar a venda', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const postedSale = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/printable-models')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'm1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 120, postProcessingMinutes: 10 }] });
        }
        if (url.includes('/channels')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'c1', name: 'Mercado Livre', type: 'marketplace', feePercent: 0.1, fixedFeeBRL: 1.5, paymentFeePercent: 0.05, requiresInvoice: true }] });
        }
        if (url.includes('/pricing/quote')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              costBreakdown: { filamentCostReplacementBRL: 6, energyCostBRL: 0.24, wearCostBRL: 0.64, depreciationCostBRL: 2, laborCostBRL: 10, packagingCostBRL: 2, failureSurchargeBRL: 0, totalCostReplacementBRL: 20.88 },
              fiscalCompare: {
                pf: { priceBRL: 38.09, netReceivedBRL: 30.88 },
                mei: { priceBRL: 0, netReceivedBRL: 0, dasAllocatedPerSaleBRL: 0, overAnnualLimit: false },
                simples: { priceBRL: 0, netReceivedBRL: 0, effectiveRatePercent: 0 },
              },
            }),
          });
        }
        if (url.includes('/sales') && init?.method === 'POST') {
          postedSale(JSON.parse(String(init.body)));
          return Promise.resolve({ ok: true, status: 201, json: async () => ({ _id: 's1', priceBRL: 38.09, fiscalRegimeAtSale: 'pf' }) });
        }
        return Promise.reject(new Error(`unexpected fetch: ${url}`));
      })
    );
    renderWithClient(<PricingQuotePage />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Vaso' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'c1' } });
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '3' } });
    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText('R$ 38.09')).toBeInTheDocument());
    fireEvent.click(screen.getAllByText('Registrar venda')[0]);

    await waitFor(() =>
      expect(postedSale).toHaveBeenCalledWith(expect.objectContaining({ quantity: 3 }))
    );
  });

  it('desabilita os botões de "Registrar venda" enquanto a venda está em andamento', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let resolveSalePost: (() => void) | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/printable-models')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'm1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 120, postProcessingMinutes: 10 }] });
        }
        if (url.includes('/channels')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'c1', name: 'Mercado Livre', type: 'marketplace', feePercent: 0.1, fixedFeeBRL: 1.5, paymentFeePercent: 0.05, requiresInvoice: true }] });
        }
        if (url.includes('/pricing/quote')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({
              costBreakdown: { filamentCostReplacementBRL: 6, energyCostBRL: 0.24, wearCostBRL: 0.64, depreciationCostBRL: 2, laborCostBRL: 10, packagingCostBRL: 2, failureSurchargeBRL: 0, totalCostReplacementBRL: 20.88 },
              fiscalCompare: {
                pf: { priceBRL: 38.09, netReceivedBRL: 30.88 },
                mei: { priceBRL: 0, netReceivedBRL: 0, dasAllocatedPerSaleBRL: 0, overAnnualLimit: false },
                simples: { priceBRL: 0, netReceivedBRL: 0, effectiveRatePercent: 0 },
              },
            }),
          });
        }
        if (url.includes('/sales') && init?.method === 'POST') {
          return new Promise((resolve) => {
            resolveSalePost = () =>
              resolve({ ok: true, status: 201, json: async () => ({ _id: 's1', priceBRL: 38.09, fiscalRegimeAtSale: 'pf' }) });
          });
        }
        return Promise.reject(new Error(`unexpected fetch: ${url}`));
      })
    );
    renderWithClient(<PricingQuotePage />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Vaso' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'c1' } });
    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText('R$ 38.09')).toBeInTheDocument());

    const button = screen.getAllByText('Registrar venda')[0];
    expect(button).not.toBeDisabled();
    fireEvent.click(button);

    await waitFor(() => expect(button).toBeDisabled());

    resolveSalePost?.();
    await waitFor(() => expect(button).not.toBeDisabled());
  });

  it('desabilita os botões de "Registrar venda" durante o refetch de fundo (isFetching)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let resolveSecondQuote: (() => void) | undefined;
    let quoteCallCount = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/printable-models')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'm1', name: 'Vaso', filamentUsages: [], printTimeMinutes: 120, postProcessingMinutes: 10 }] });
        }
        if (url.includes('/channels')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [{ _id: 'c1', name: 'Mercado Livre', type: 'marketplace', feePercent: 0.1, fixedFeeBRL: 1.5, paymentFeePercent: 0.05, requiresInvoice: true }] });
        }
        if (url.includes('/pricing/quote')) {
          quoteCallCount += 1;
          if (quoteCallCount === 1) {
            return Promise.resolve({
              ok: true,
              status: 200,
              json: async () => ({
                costBreakdown: { filamentCostReplacementBRL: 6, energyCostBRL: 0.24, wearCostBRL: 0.64, depreciationCostBRL: 2, laborCostBRL: 10, packagingCostBRL: 2, failureSurchargeBRL: 0, totalCostReplacementBRL: 20.88 },
                fiscalCompare: {
                  pf: { priceBRL: 38.09, netReceivedBRL: 30.88 },
                  mei: { priceBRL: 0, netReceivedBRL: 0, dasAllocatedPerSaleBRL: 0, overAnnualLimit: false },
                  simples: { priceBRL: 0, netReceivedBRL: 0, effectiveRatePercent: 0 },
                },
              }),
            });
          }
          return new Promise((resolve) => {
            resolveSecondQuote = () =>
              resolve({
                ok: true,
                status: 200,
                json: async () => ({
                  costBreakdown: { filamentCostReplacementBRL: 7, energyCostBRL: 0.24, wearCostBRL: 0.64, depreciationCostBRL: 2, laborCostBRL: 10, packagingCostBRL: 2, failureSurchargeBRL: 0, totalCostReplacementBRL: 21.88 },
                  fiscalCompare: {
                    pf: { priceBRL: 40.0, netReceivedBRL: 31.0 },
                    mei: { priceBRL: 0, netReceivedBRL: 0, dasAllocatedPerSaleBRL: 0, overAnnualLimit: false },
                    simples: { priceBRL: 0, netReceivedBRL: 0, effectiveRatePercent: 0 },
                  },
                }),
              });
          });
        }
        return Promise.reject(new Error(`unexpected fetch: ${url}`));
      })
    );
    renderWithClient(<PricingQuotePage />);

    await waitFor(() => expect(screen.getByRole('option', { name: 'Vaso' })).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText('Modelo'), { target: { value: 'm1' } });
    fireEvent.change(screen.getByLabelText('Canal'), { target: { value: 'c1' } });
    vi.advanceTimersByTime(400);

    await waitFor(() => expect(screen.getByText('R$ 38.09')).toBeInTheDocument());

    const button = screen.getAllByText('Registrar venda')[0];
    expect(button).not.toBeDisabled();

    // Change an input to trigger a debounced background refetch while old data stays on screen.
    fireEvent.change(screen.getByLabelText('Lucro desejado (R$)'), { target: { value: '99' } });
    vi.advanceTimersByTime(400);
    vi.useRealTimers();

    // Old price is still shown, but the button should be disabled while the new quote is in flight.
    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getByText('R$ 38.09')).toBeInTheDocument();

    resolveSecondQuote?.();
    await waitFor(() => expect(screen.getByText('R$ 40.00')).toBeInTheDocument());
    await waitFor(() => expect(button).not.toBeDisabled());
  });

  it('mostra o banner de tarifa não confirmada quando a energyConfig está no default', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/energy-config')) {
          return Promise.resolve({
            ok: true,
            status: 200,
            json: async () => ({ _id: 'singleton', tariffPerKwhBRL: 0.85, currentFlag: 'verde', flagSurchargePer100KwhBRL: { verde: 0, amarela: 2, vermelha1: 4.5, vermelha2: 7.9 }, printerAveragePowerW: 150 }),
          });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      })
    );
    renderWithClient(<PricingQuotePage />);
    await waitFor(() => expect(screen.getByText(/confirme a tarifa de energia/i)).toBeInTheDocument());
  });
});
