import {
  FormFieldConfig,
  RelationSelectFieldConfig,
  UsageListFieldConfig,
  AmsSlotListFieldConfig,
  FilamentUsageRow,
  AmsTraySlotRow,
} from './ResourceCrudPage/types';

interface FormFieldProps<T> {
  field: FormFieldConfig<T>;
  value: unknown;
  error?: string;
  onChange: (value: unknown) => void;
  // Optional per-instance scope for the generated DOM id. Without this, two FormFields
  // for the same `field.key` rendered at once (e.g. one PendingJobCard per pending job)
  // produce duplicate ids/labels, so a label click or getByLabelText in a test targets
  // the FIRST card's input regardless of which card the label belongs to.
  idPrefix?: string;
}

function RelationSelectField<T>({
  field,
  value,
  onChange,
  inputId,
}: {
  field: RelationSelectFieldConfig<T>;
  value: unknown;
  onChange: (value: unknown) => void;
  inputId: string;
}) {
  const { data } = field.useOptions();
  return (
    <select
      id={inputId}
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

function AmsSlotListField<T>({
  field,
  value,
  onChange,
}: {
  field: AmsSlotListFieldConfig<T>;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const { data: options } = field.useFilamentTypeOptions();
  const slots = (value as AmsTraySlotRow[] | undefined) ?? [0, 1, 2, 3].map((slotIndex) => ({ slotIndex, filamentTypeId: null }));

  function updateSlot(slotIndex: number, filamentTypeId: string) {
    onChange(slots.map((s) => (s.slotIndex === slotIndex ? { ...s, filamentTypeId: filamentTypeId || null } : s)));
  }

  return (
    <div>
      {slots.map((slot) => (
        <div key={slot.slotIndex} className="flex items-center gap-2 mb-2">
          <span className="w-16 text-sm">Slot {slot.slotIndex}</span>
          <select
            value={slot.filamentTypeId ?? ''}
            onChange={(e) => updateSlot(slot.slotIndex, e.target.value)}
            className="flex-1 rounded border border-gray-300 p-2"
          >
            <option value="">Vazio</option>
            {(options ?? []).map((opt) => (
              <option key={opt._id} value={opt._id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      ))}
    </div>
  );
}

export function FormField<T>({ field, value, error, onChange, idPrefix = '' }: FormFieldProps<T>) {
  const inputId = `field-${idPrefix}${String(field.key)}`;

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
        <RelationSelectField field={field} value={value} onChange={onChange} inputId={inputId} />
      ) : field.type === 'usage-list' ? (
        <UsageListField field={field} value={value} onChange={onChange} />
      ) : field.type === 'ams-slot-list' ? (
        <AmsSlotListField field={field} value={value} onChange={onChange} />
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
