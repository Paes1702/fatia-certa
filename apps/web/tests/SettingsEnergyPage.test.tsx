import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderWithClient } from './testUtils';
import SettingsEnergyPage from '../src/pages/SettingsEnergyPage';

describe('SettingsEnergyPage', () => {
  it('carrega a configuração e envia o PUT ao salvar', async () => {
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
            tariffPerKwhBRL: 0.85,
            currentFlag: 'verde',
            flagSurchargePer100KwhBRL: { verde: 0, amarela: 2, vermelha1: 4.5, vermelha2: 7.9 },
            printerAveragePowerW: 150,
          }),
        });
      })
    );
    renderWithClient(<SettingsEnergyPage />);
    await waitFor(() => expect(screen.getByLabelText('Tarifa (R$/kWh)')).toHaveValue(0.85));
    fireEvent.change(screen.getByLabelText('Tarifa (R$/kWh)'), { target: { value: '0.95' } });
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(putBody).toHaveBeenCalledWith(expect.objectContaining({ tariffPerKwhBRL: 0.95 })));
    await waitFor(() => expect(screen.getByText('Configuração salva.')).toBeInTheDocument());
  });

  it('mostra mensagem de erro quando o PUT falha', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        if (init?.method === 'PUT') {
          return Promise.resolve({
            ok: false,
            status: 400,
            json: async () => ({ error: 'ValidationError', issues: [{ path: ['tariffPerKwhBRL'], message: 'Required' }] }),
          });
        }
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
      })
    );
    renderWithClient(<SettingsEnergyPage />);
    await waitFor(() => expect(screen.getByLabelText('Tarifa (R$/kWh)')).toHaveValue(0.85));
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(screen.getByText('tariffPerKwhBRL: Required')).toBeInTheDocument());
  });

  it('mostra o aviso de tarifa não confirmada quando o valor é o default de fábrica (0.85)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          _id: 'singleton',
          tariffPerKwhBRL: 0.85,
          currentFlag: 'verde',
          flagSurchargePer100KwhBRL: { verde: 0, amarela: 2, vermelha1: 4.5, vermelha2: 7.9 },
          printerAveragePowerW: 150,
        }),
      })
    );
    renderWithClient(<SettingsEnergyPage />);
    await waitFor(() => expect(screen.getByText(/confirme o valor da sua conta de luz/i)).toBeInTheDocument());
  });
});
