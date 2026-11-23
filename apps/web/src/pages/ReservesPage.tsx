import { useState } from 'react';
import { useReserveBalance, useWithdrawReserve } from '../api/reserves';

export default function ReservesPage() {
  const { data, isLoading } = useReserveBalance();
  const withdrawMutation = useWithdrawReserve();

  const [reserveType, setReserveType] = useState<'filament' | 'maintenance'>('filament');
  const [amountBRL, setAmountBRL] = useState(0);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  function handleWithdraw() {
    withdrawMutation.mutate(
      { reserveType, amountBRL, note },
      {
        onSuccess: () => {
          setMessage('Retirada registrada.');
          setAmountBRL(0);
          setNote('');
        },
        onError: (e) => setMessage(e instanceof Error ? e.message : 'Erro ao registrar retirada.'),
      }
    );
  }

  if (isLoading) return <p className="p-4">Carregando...</p>;

  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold mb-4">Reservas</h2>
      <div className="grid grid-cols-2 gap-4 max-w-md mb-6">
        <div className="border rounded p-3">
          <p className="text-sm text-gray-600">Filamento</p>
          <p className="text-xl font-bold">R$ {data?.filamentBalanceBRL.toFixed(2)}</p>
        </div>
        <div className="border rounded p-3">
          <p className="text-sm text-gray-600">Manutenção</p>
          <p className="text-xl font-bold">R$ {data?.maintenanceBalanceBRL.toFixed(2)}</p>
        </div>
      </div>

      <h3 className="font-semibold mb-2">Retirada manual</h3>
      <div className="max-w-md space-y-3">
        <div>
          <label htmlFor="withdraw-type" className="block text-sm font-medium mb-1">
            Reserva
          </label>
          <select
            id="withdraw-type"
            value={reserveType}
            onChange={(e) => setReserveType(e.target.value as 'filament' | 'maintenance')}
            className="w-full rounded border p-2"
          >
            <option value="filament">Filamento</option>
            <option value="maintenance">Manutenção</option>
          </select>
        </div>
        <div>
          <label htmlFor="withdraw-amount" className="block text-sm font-medium mb-1">
            Valor (R$)
          </label>
          <input
            id="withdraw-amount"
            type="number"
            value={amountBRL}
            onChange={(e) => setAmountBRL(Number(e.target.value))}
            className="w-full rounded border p-2"
          />
        </div>
        <div>
          <label htmlFor="withdraw-note" className="block text-sm font-medium mb-1">
            Nota
          </label>
          <input
            id="withdraw-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded border p-2"
          />
        </div>
        <button
          onClick={handleWithdraw}
          disabled={withdrawMutation.isPending}
          className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm"
        >
          Registrar retirada
        </button>
        {message && <p className="text-sm text-blue-700">{message}</p>}
      </div>
    </div>
  );
}
