import { useState } from 'react';
import { FormField } from '../FormField';
import { ColumnConfig, FormFieldConfig } from './types';

interface ResourceCrudPageProps<T extends { _id: string }> {
  resourceName: string;
  useList: () => { data: T[] | undefined; isLoading: boolean; error: unknown };
  useCreate: () => {
    mutate: (data: Partial<T>, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => void;
    isPending: boolean;
  };
  columns: ColumnConfig<T>[];
  formFields: FormFieldConfig<T>[];
}

export function ResourceCrudPage<T extends { _id: string }>({
  resourceName,
  useList,
  useCreate,
  columns,
  formFields,
}: ResourceCrudPageProps<T>) {
  const { data, isLoading, error } = useList();
  const createMutation = useCreate();
  const [modalOpen, setModalOpen] = useState(false);
  const [formValues, setFormValues] = useState<Record<string, unknown>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function openCreateModal() {
    setFormValues({});
    setFormError(null);
    setModalOpen(true);
  }

  function handleSubmit() {
    createMutation.mutate(formValues as Partial<T>, {
      onSuccess: () => setModalOpen(false),
      onError: (e) => setFormError(e instanceof Error ? e.message : 'Erro ao salvar'),
    });
  }

  if (isLoading) return <p className="p-4">Carregando...</p>;
  if (error) return <p className="p-4 text-red-600">Erro ao carregar {resourceName}.</p>;

  return (
    <div className="p-4">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">{resourceName}</h2>
        <button onClick={openCreateModal} className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm">
          Novo
        </button>
      </div>
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="text-left border-b">
            {columns.map((col) => (
              <th key={String(col.key)} className="p-2">
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(data ?? []).map((item) => (
            <tr key={item._id} className="border-b">
              {columns.map((col) => (
                <td key={String(col.key)} className="p-2">
                  {col.format ? col.format(item[col.key]) : String(item[col.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {modalOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center">
          <div className="bg-white rounded p-4 w-96">
            <h3 className="font-semibold mb-3">Novo {resourceName}</h3>
            {formError && <p className="mb-2 text-sm text-red-600">{formError}</p>}
            {formFields.map((field) => (
              <FormField
                key={String(field.key)}
                field={field}
                value={formValues[String(field.key)]}
                onChange={(v) => setFormValues((prev) => ({ ...prev, [String(field.key)]: v }))}
              />
            ))}
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setModalOpen(false)} className="px-3 py-1.5 text-sm">
                Cancelar
              </button>
              <button
                onClick={handleSubmit}
                disabled={createMutation.isPending}
                className="rounded bg-blue-600 px-3 py-1.5 text-white text-sm"
              >
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
