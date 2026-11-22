export interface SelectOption {
  value: string;
  label: string;
}

export interface RelationOption {
  _id: string;
  label: string;
}

export type RelationSelectFieldConfig<T> = {
  key: keyof T;
  label: string;
  type: 'relation-select';
  useOptions: () => { data: RelationOption[] | undefined };
};

export type FormFieldConfig<T> =
  | { key: keyof T; label: string; type: 'text' | 'number' | 'boolean' }
  | { key: keyof T; label: string; type: 'select'; options: SelectOption[] }
  | RelationSelectFieldConfig<T>;

export interface ColumnConfig<T> {
  key: keyof T;
  label: string;
  format?: (value: T[keyof T]) => string;
}
