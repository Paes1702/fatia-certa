import { useState } from 'react';
import { FormField } from '../FormField';
import { ColumnConfig, FormFieldConfig } from './types';

function buildDefaultFormValues(fields: FormFieldConfig<unknown>[]): Record<string, unknown> {
  const defaults: Record<string, unknown> = {};
  for (const field of fields) {
    if (field.type === 'boolean') {
      defaults[String(field.key)] = false;
    }
  }
  return defaults;
}

interface MutationResult<TInput> {
  mutate: (data: TInput, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => void;
  isPending: boolean;
}

interface ResourceCrudPageProps<T extends { _id: string }> {
  resourceName: string;
  useList: () => { data: T[] | undefined; isLoading: boolean; error: unknown };
  useCreate: () => MutationResult<Partial<T>>;
  useUpdate: () => MutationResult<{ id: string; data: Partial<T> }>;
  useDelete: () => MutationResult<string>;
  columns: ColumnConfig<T>[];
  formFields: FormFieldConfig<T>[];
}

export function ResourceCrudPage<T extends { _id: string }>({
  resourceName,
  useList,
  useCreate,
  useUpdate,
  useDelete,
  columns,
  formFields,
}: ResourceCrudPageProps<T>) {
  const { data, isLoading, error } = useList();
  const createMutation = useCreate();
  const updateMutation = useUpdate();
  const deleteMutation = useDelete();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formValues, setFormValues] = useState<Record<string, unknown>>({});
  const [formError, setFormError] = useState<string | null>(null);

  function openCreateModal() {
    setEditingId(null);
    setFormValues(buildDefaultFormValues(formFields as FormFieldConfig<unknown>[]));
    setFormError(null);
    setModalOpen(true);
  }

  function openEditModal(item: T) {
    setEditingId(item._id);
    setFormValues({ ...item });
    setFormError(null);
    setModalOpen(true);
  }

  function handleSubmit() {
    const onSuccess = () => setModalOpen(false);
    const onError = (e: unknown) => setFormError(e instanceof Error ? e.message : 'Erro ao salvar');

    if (editingId) {
      updateMutation.mutate({ id: editingId, data: formValues as Partial<T> }, { onSuccess, onError });
    } else {
      createMutation.mutate(formValues as Partial<T>, { onSuccess, onError });
    }
  }

  function handleDelete(id: string) {
    if (!window.confirm('Tem certeza que deseja excluir?')) return;
    deleteMutation.mutate(id);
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
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="text-left border-b">
              {columns.map((col) => (
                <th key={String(col.key)} className="p-2">
                  {col.label}
                </th>
              ))}
              <th className="p-2">Ações</th>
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
                <td className="p-2">
                  <button onClick={() => openEditModal(item)} className="text-blue-600 mr-2">
                    Editar
                  </button>
                  <button onClick={() => handleDelete(item._id)} className="text-red-600">
                    Excluir
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center">
          <div className="bg-white rounded p-4 w-96">
            <h3 className="font-semibold mb-3">
              {editingId ? `Editar ${resourceName}` : `Novo ${resourceName}`}
            </h3>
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
                disabled={createMutation.isPending || updateMutation.isPending}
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
