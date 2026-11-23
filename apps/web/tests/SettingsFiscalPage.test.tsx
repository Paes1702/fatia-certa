import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import SettingsFiscalPage from '../src/pages/SettingsFiscalPage';

describe('SettingsFiscalPage', () => {
  it('carrega a configuração fiscal e envia o PUT ao salvar', async () => {
    const putBody = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          putBody(JSON.parse(String(init.body)));
          return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            _id: 'singleton',
            mei: { dasMonthlyBRL: 76, annualRevenueLimitBRL: 81000 },
            simples: {
              brackets: [
                { revenueUpToBRL: 180000, effectiveRatePercent: 0.06 },
                { revenueUpToBRL: null, effectiveRatePercent: 0.135 },
              ],
            },
            atualizadoEm: '2026-11-22',
          }),
        });
      })
    );
    renderWithClient(<SettingsFiscalPage />);
    await waitFor(() => expect(screen.getByLabelText(/DAS mensal/)).toHaveValue(76));
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() =>
      expect(putBody).toHaveBeenCalledWith(expect.objectContaining({ mei: expect.objectContaining({ dasMonthlyBRL: 76 }) }))
    );
    await waitFor(() => expect(screen.getByText('Configuração salva.')).toBeInTheDocument());
  });

  it('mostra mensagem de erro quando o PUT falha (ex.: regra de faixas violada)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          return Promise.resolve({
            ok: false,
            status: 400,
            json: async () => ({
              error: 'ValidationError',
              issues: [{ path: ['simples', 'brackets'], message: 'Deve haver exatamente uma faixa sem limite' }],
            }),
          });
        }
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            _id: 'singleton',
            mei: { dasMonthlyBRL: 76, annualRevenueLimitBRL: 81000 },
            simples: {
              brackets: [
                { revenueUpToBRL: 180000, effectiveRatePercent: 0.06 },
                { revenueUpToBRL: null, effectiveRatePercent: 0.135 },
              ],
            },
            atualizadoEm: '2026-11-22',
          }),
        });
      })
    );
    renderWithClient(<SettingsFiscalPage />);
    await waitFor(() => expect(screen.getByLabelText(/DAS mensal/)).toHaveValue(76));
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() =>
      expect(screen.getByText('simples.brackets: Deve haver exatamente uma faixa sem limite')).toBeInTheDocument()
    );
  });
});
