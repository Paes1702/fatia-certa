import {
  FormFieldConfig,
  RelationSelectFieldConfig,
  UsageListFieldConfig,
  FilamentUsageRow,
} from './ResourceCrudPage/types';

interface FormFieldProps<T> {
  field: FormFieldConfig<T>;
  value: unknown;
  error?: string;
  onChange: (value: unknown) => void;
}

function RelationSelectField<T>({
  field,
  value,
  onChange,
}: {
  field: RelationSelectFieldConfig<T>;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const { data } = field.useOptions();
  return (
    <select
      value={String(value ?? '')}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded border border-gray-300 p-2"
    >
      <option value="">Selecione...</option>
      {(data ?? []).map((opt) => (
        <option key={opt._id} value={opt._id}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}

function UsageListField<T>({
  field,
  value,
  onChange,
}: {
  field: UsageListFieldConfig<T>;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const { data: options } = field.useFilamentTypeOptions();
  const rows = (value as FilamentUsageRow[] | undefined) ?? [];

  function updateRow(index: number, patch: Partial<FilamentUsageRow>) {
    onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function addRow() {
    onChange([...rows, { filamentTypeId: '', grams: 0 }]);
  }

  function removeRow(index: number) {
    onChange(rows.filter((_, i) => i !== index));
  }

  return (
    <div>
      {rows.map((row, index) => (
        <div key={index} className="flex gap-2 mb-2">
          <select
            value={row.filamentTypeId}
            onChange={(e) => updateRow(index, { filamentTypeId: e.target.value })}
            className="flex-1 rounded border border-gray-300 p-2"
          >
            <option value="">Selecione...</option>
            {(options ?? []).map((opt) => (
              <option key={opt._id} value={opt._id}>
                {opt.label}
              </option>
            ))}
          </select>
          <input
            type="number"
            value={row.grams}
            onChange={(e) => updateRow(index, { grams: Number(e.target.value) })}
            placeholder="Gramas"
            className="w-24 rounded border border-gray-300 p-2"
          />
          <button type="button" onClick={() => removeRow(index)} className="text-red-600 px-2">
            Remover
          </button>
        </div>
      ))}
      <button type="button" onClick={addRow} className="text-blue-600 text-sm">
        + Adicionar filamento
      </button>
    </div>
  );
}

export function FormField<T>({ field, value, error, onChange }: FormFieldProps<T>) {
  const inputId = `field-${String(field.key)}`;

  return (
    <div className="mb-3">
      <label htmlFor={inputId} className="block text-sm font-medium text-gray-700 mb-1">
        {field.label}
      </label>
      {field.type === 'boolean' ? (
        <input
          id={inputId}
          type="checkbox"
          checked={Boolean(value)}
          onChange={(e) => onChange(e.target.checked)}
        />
      ) : field.type === 'relation-select' ? (
        <RelationSelectField field={field} value={value} onChange={onChange} />
      ) : field.type === 'usage-list' ? (
        <UsageListField field={field} value={value} onChange={onChange} />
      ) : field.type === 'select' ? (
        <select
          id={inputId}
          value={String(value ?? '')}
          onChange={(e) => onChange(e.target.value)}
          className="w-full rounded border border-gray-300 p-2"
        >
          <option value="">Selecione...</option>
          {field.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={inputId}
          type={field.type === 'number' ? 'number' : 'text'}
          value={value === undefined || value === null ? '' : String(value)}
          onChange={(e) =>
            onChange(field.type === 'number' ? Number(e.target.value) : e.target.value)
          }
          className="w-full rounded border border-gray-300 p-2"
        />
      )}
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}
