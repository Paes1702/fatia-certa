import { FormFieldConfig } from './ResourceCrudPage/types';

interface FormFieldProps<T> {
  field: FormFieldConfig<T>;
  value: unknown;
  error?: string;
  onChange: (value: unknown) => void;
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
