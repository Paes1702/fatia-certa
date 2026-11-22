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
});
