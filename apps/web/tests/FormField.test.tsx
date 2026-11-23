import { render, screen, fireEvent } from '@testing-library/react';
import { FormField } from '../src/components/FormField';

describe('FormField', () => {
  it('chama onChange com número ao editar um campo do tipo number', () => {
    const onChange = vi.fn();
    render(
      <FormField
        field={{ key: 'price', label: 'Preço', type: 'number' }}
        value={10}
        onChange={onChange}
      />
    );
    fireEvent.change(screen.getByLabelText('Preço'), { target: { value: '25' } });
    expect(onChange).toHaveBeenCalledWith(25);
  });

  it('mostra a mensagem de erro quando fornecida', () => {
    render(
      <FormField
        field={{ key: 'name', label: 'Nome', type: 'text' }}
        value=""
        error="Campo obrigatório"
        onChange={() => {}}
      />
    );
    expect(screen.getByText('Campo obrigatório')).toBeInTheDocument();
  });

  it('renderiza um select com as opções configuradas', () => {
    render(
      <FormField
        field={{ key: 'type', label: 'Tipo', type: 'select', options: [{ value: 'a', label: 'Opção A' }] }}
        value=""
        onChange={() => {}}
      />
    );
    expect(screen.getByRole('option', { name: 'Opção A' })).toBeInTheDocument();
  });

  it('associa o <select> de relation-select ao label (getByLabelText funciona)', () => {
    render(
      <FormField
        field={{
          key: 'filamentTypeId',
          label: 'Tipo de Filamento',
          type: 'relation-select',
          useOptions: () => ({ data: [{ _id: 't1', label: 'PLA Preto' }] }),
        }}
        value=""
        onChange={() => {}}
      />
    );
    expect(screen.getByLabelText('Tipo de Filamento')).toBeInTheDocument();
  });

  it('renderiza 4 selects fixos para o campo ams-slot-list', () => {
    render(
      <FormField
        field={{
          key: 'amsTraySlots',
          label: 'Filamento em cada slot do AMS',
          type: 'ams-slot-list',
          useFilamentTypeOptions: () => ({ data: [{ _id: 't1', label: 'PLA Preto' }] }),
        }}
        value={undefined}
        onChange={() => {}}
      />
    );
    expect(screen.getAllByRole('combobox')).toHaveLength(4);
    expect(screen.getByText('Slot 0')).toBeInTheDocument();
    expect(screen.getByText('Slot 3')).toBeInTheDocument();
  });
});
