import { ResourceCrudPage } from '../components/ResourceCrudPage/ResourceCrudPage';
import { useFilamentTypes } from '../api/filamentTypes';
import {
  FilamentSpool,
  useFilamentSpools,
  useCreateFilamentSpool,
  useUpdateFilamentSpool,
  useDeleteFilamentSpool,
} from '../api/filamentSpools';

export default function FilamentSpoolsPage() {
  return (
    <ResourceCrudPage<FilamentSpool>
      resourceName="Rolo de Filamento"
      useList={useFilamentSpools}
      useCreate={useCreateFilamentSpool}
      useUpdate={useUpdateFilamentSpool}
      useDelete={useDeleteFilamentSpool}
      columns={[
        { key: 'weightBoughtG', label: 'Peso comprado (g)' },
        { key: 'priceBoughtBRL', label: 'Preço pago', format: (v) => `R$ ${Number(v).toFixed(2)}` },
        { key: 'remainingG', label: 'Restante (g)' },
        { key: 'purchaseDate', label: 'Data da compra' },
      ]}
      formFields={[
        {
          key: 'filamentTypeId',
          label: 'Tipo de Filamento',
          type: 'relation-select',
          useOptions: () => {
            const { data } = useFilamentTypes();
            return { data: data?.map((t) => ({ _id: t._id, label: `${t.name} (${t.brand})` })) };
          },
        },
        { key: 'weightBoughtG', label: 'Peso comprado (g)', type: 'number' },
        { key: 'priceBoughtBRL', label: 'Preço pago (R$)', type: 'number' },
        { key: 'purchaseDate', label: 'Data da compra', type: 'text' },
      ]}
    />
  );
}
