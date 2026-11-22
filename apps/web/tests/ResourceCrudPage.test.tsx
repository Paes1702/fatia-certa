import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ResourceCrudPage } from '../src/components/ResourceCrudPage/ResourceCrudPage';

interface Item {
  _id: string;
  name: string;
}

function makeHooks(items: Item[]) {
  const createFn = vi.fn((_data: unknown, opts?: { onSuccess?: () => void }) => opts?.onSuccess?.());
  return {
    useList: () => ({ data: items, isLoading: false, error: null }),
    useCreate: () => ({ mutate: createFn, isPending: false }),
    createFn,
  };
}

describe('ResourceCrudPage', () => {
  it('lista os itens nas colunas configuradas', () => {
    const { useList, useCreate } = makeHooks([{ _id: '1', name: 'Item A' }]);
    render(
      <ResourceCrudPage
        resourceName="Itens"
        useList={useList}
        useCreate={useCreate}
        columns={[{ key: 'name', label: 'Nome' }]}
        formFields={[{ key: 'name', label: 'Nome', type: 'text' }]}
      />
    );
    expect(screen.getByText('Item A')).toBeInTheDocument();
  });

  it('abre o modal e chama create ao salvar um novo item', async () => {
    const { useList, useCreate, createFn } = makeHooks([]);
    render(
      <ResourceCrudPage
        resourceName="Itens"
        useList={useList}
        useCreate={useCreate}
        columns={[{ key: 'name', label: 'Nome' }]}
        formFields={[{ key: 'name', label: 'Nome', type: 'text' }]}
      />
    );
    fireEvent.click(screen.getByText('Novo'));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Item B' } });
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(createFn).toHaveBeenCalledWith({ name: 'Item B' }, expect.anything()));
  });
});
