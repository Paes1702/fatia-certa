import { useSales } from '../api/sales';

const regimeLabels: Record<string, string> = { pf: 'Pessoa Física', mei: 'MEI', simples: 'Simples Nacional' };

export default function SalesHistoryPage() {
  const { data, isLoading, error } = useSales();

  if (isLoading) return <p className="p-4">Carregando...</p>;
  if (error) return <p className="p-4 text-red-600">Erro ao carregar vendas.</p>;

  return (
    <div className="p-4">
      <h2 className="text-lg font-semibold mb-4">Histórico de Vendas</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left border-b">
              <th className="p-2">Data</th>
              <th className="p-2">Quantidade</th>
              <th className="p-2">Preço</th>
              <th className="p-2">Regime</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((sale) => (
              <tr key={sale._id} className="border-b">
                <td className="p-2">{new Date(sale.saleDate).toLocaleDateString('pt-BR')}</td>
                <td className="p-2">{sale.quantity}</td>
                <td className="p-2">R$ {sale.priceBRL.toFixed(2)}</td>
                <td className="p-2">{regimeLabels[sale.fiscalRegimeAtSale]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
