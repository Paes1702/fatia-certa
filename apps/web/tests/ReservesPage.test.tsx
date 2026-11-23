import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import ReservesPage from '../src/pages/ReservesPage';

describe('ReservesPage', () => {
  it('mostra o saldo das duas reservas e registra uma retirada', async () => {
    const postedWithdraw = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/withdraw')) {
          postedWithdraw(JSON.parse(String(init?.body)));
          return Promise.resolve({ ok: true, status: 201, json: async () => ({}) });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ filamentBalanceBRL: 12, maintenanceBalanceBRL: 3 }) });
      })
    );
    renderWithClient(<ReservesPage />);
    await waitFor(() => expect(screen.getByText('R$ 12.00')).toBeInTheDocument());

    fireEvent.change(screen.getByLabelText('Valor (R$)'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Nota'), { target: { value: 'Comprei um rolo novo' } });
    fireEvent.click(screen.getByText('Registrar retirada'));

    await waitFor(() =>
      expect(postedWithdraw).toHaveBeenCalledWith({ reserveType: 'filament', amountBRL: 5, note: 'Comprei um rolo novo' })
    );
  });

  it('desabilita o botão "Registrar retirada" enquanto a retirada está em andamento', async () => {
    let resolveWithdraw: (() => void) | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url.includes('/withdraw')) {
          return new Promise((resolve) => {
            resolveWithdraw = () => resolve({ ok: true, status: 201, json: async () => ({}) });
          });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ filamentBalanceBRL: 12, maintenanceBalanceBRL: 3 }) });
      })
    );
    renderWithClient(<ReservesPage />);
    await waitFor(() => expect(screen.getByText('R$ 12.00')).toBeInTheDocument());

    const button = screen.getByText('Registrar retirada');
    expect(button).not.toBeDisabled();
    fireEvent.click(button);

    await waitFor(() => expect(button).toBeDisabled());

    resolveWithdraw?.();
    await waitFor(() => expect(button).not.toBeDisabled());
  });
});
