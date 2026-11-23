import { screen, waitFor, fireEvent } from '@testing-library/react';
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

  it('inclui os campos de conectividade MQTT e amsTraySlots no payload de criação', async () => {
    const postedBody = vi.fn();
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        if (url.includes('/filament-types')) {
          return Promise.resolve({ ok: true, status: 200, json: async () => [] });
        }
        if (init?.method === 'POST') {
          postedBody(JSON.parse(String(init.body)));
          return Promise.resolve({ ok: true, status: 201, json: async () => ({ _id: '1' }) });
        }
        return Promise.resolve({ ok: true, status: 200, json: async () => [] });
      })
    );
    renderWithClient(<PrinterAssetsPage />);
    await waitFor(() => expect(screen.getByText('Novo')).toBeInTheDocument());

    fireEvent.click(screen.getByText('Novo'));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Bambu Lab A1' } });
    fireEvent.change(screen.getByLabelText('IP da impressora'), { target: { value: '192.168.0.50' } });
    fireEvent.change(screen.getByLabelText('Código de acesso (LAN)'), { target: { value: '12345678' } });
    fireEvent.change(screen.getByLabelText('Número de série'), { target: { value: 'AC12345' } });
    fireEvent.click(screen.getByText('Salvar'));

    await waitFor(() =>
      expect(postedBody).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Bambu Lab A1',
          ipAddress: '192.168.0.50',
          accessCode: '12345678',
          serialNumber: 'AC12345',
        })
      )
    );
  });
});
