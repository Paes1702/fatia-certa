import { ResourceCrudPage } from '../components/ResourceCrudPage/ResourceCrudPage';
import {
  MaintenanceItem,
  useMaintenanceItems,
  useCreateMaintenanceItem,
  useUpdateMaintenanceItem,
  useDeleteMaintenanceItem,
} from '../api/maintenanceItems';

export default function MaintenanceItemsPage() {
  return (
    <ResourceCrudPage<MaintenanceItem>
      resourceName="Item de Manutenção"
      useList={useMaintenanceItems}
      useCreate={useCreateMaintenanceItem}
      useUpdate={useUpdateMaintenanceItem}
      useDelete={useDeleteMaintenanceItem}
      columns={[
        { key: 'name', label: 'Nome' },
        { key: 'category', label: 'Categoria', format: (v) => (v === 'printer' ? 'Impressora' : 'AMS') },
        { key: 'replacementCostBRL', label: 'Custo de reposição', format: (v) => `R$ ${Number(v).toFixed(2)}` },
        { key: 'lifespanHours', label: 'Vida útil (h)' },
      ]}
      formFields={[
        { key: 'name', label: 'Nome', type: 'text' },
        {
          key: 'category',
          label: 'Categoria',
          type: 'select',
          options: [
            { value: 'printer', label: 'Impressora' },
            { value: 'ams', label: 'AMS' },
          ],
        },
        { key: 'replacementCostBRL', label: 'Custo de reposição (R$)', type: 'number' },
        { key: 'lifespanHours', label: 'Vida útil (horas)', type: 'number' },
      ]}
    />
  );
}
