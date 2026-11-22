import { ResourceCrudPage } from '../components/ResourceCrudPage/ResourceCrudPage';
import {
  FilamentType,
  useFilamentTypes,
  useCreateFilamentType,
  useUpdateFilamentType,
  useDeleteFilamentType,
} from '../api/filamentTypes';

export default function FilamentTypesPage() {
  return (
    <ResourceCrudPage<FilamentType>
      resourceName="Tipo de Filamento"
      useList={useFilamentTypes}
      useCreate={useCreateFilamentType}
      useUpdate={useUpdateFilamentType}
      useDelete={useDeleteFilamentType}
      columns={[
        { key: 'name', label: 'Nome' },
        { key: 'material', label: 'Material' },
        { key: 'brand', label: 'Marca' },
        { key: 'color', label: 'Cor' },
        { key: 'replacementPricePerKg', label: 'Preço/kg (reposição)', format: (v) => `R$ ${Number(v).toFixed(2)}` },
      ]}
      formFields={[
        { key: 'name', label: 'Nome', type: 'text' },
        { key: 'material', label: 'Material', type: 'text' },
        { key: 'brand', label: 'Marca', type: 'text' },
        { key: 'color', label: 'Cor', type: 'text' },
        { key: 'replacementPricePerKg', label: 'Preço/kg (reposição)', type: 'number' },
      ]}
    />
  );
}
