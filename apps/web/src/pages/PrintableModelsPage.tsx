import { ResourceCrudPage } from '../components/ResourceCrudPage/ResourceCrudPage';
import { useFilamentTypes } from '../api/filamentTypes';
import {
  PrintableModel,
  usePrintableModels,
  useCreatePrintableModel,
  useUpdatePrintableModel,
  useDeletePrintableModel,
} from '../api/printableModels';

export default function PrintableModelsPage() {
  return (
    <ResourceCrudPage<PrintableModel>
      resourceName="Modelo Impresso"
      useList={usePrintableModels}
      useCreate={useCreatePrintableModel}
      useUpdate={useUpdatePrintableModel}
      useDelete={useDeletePrintableModel}
      columns={[
        { key: 'name', label: 'Nome' },
        { key: 'printTimeMinutes', label: 'Tempo de impressão (min)' },
        { key: 'postProcessingMinutes', label: 'Pós-processamento (min)' },
        { key: 'category', label: 'Categoria' },
      ]}
      formFields={[
        { key: 'name', label: 'Nome', type: 'text' },
        { key: 'sourceUrl', label: 'Link de origem', type: 'text' },
        {
          key: 'filamentUsages',
          label: 'Uso de filamento',
          type: 'usage-list',
          useFilamentTypeOptions: () => {
            const { data } = useFilamentTypes();
            return { data: data?.map((t) => ({ _id: t._id, label: `${t.name} (${t.brand})` })) };
          },
        },
        { key: 'printTimeMinutes', label: 'Tempo de impressão (min)', type: 'number' },
        { key: 'postProcessingMinutes', label: 'Pós-processamento (min)', type: 'number' },
        { key: 'category', label: 'Categoria', type: 'text' },
      ]}
    />
  );
}
