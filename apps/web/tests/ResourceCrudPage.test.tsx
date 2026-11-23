import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ResourceCrudPage } from '../src/components/ResourceCrudPage/ResourceCrudPage';

interface Item {
  _id: string;
  name: string;
}

interface BoolItem {
  _id: string;
  name: string;
  requiresInvoice: boolean;
}

function makeBoolHooks(items: BoolItem[]) {
  const createFn = vi.fn((_data: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => opts?.onSuccess?.());
  const updateFn = vi.fn((_vars: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => opts?.onSuccess?.());
  const deleteFn = vi.fn();
  return {
    useList: (): { data: BoolItem[] | undefined; isLoading: boolean; error: Error | null } => ({
      data: items,
      isLoading: false,
      error: null,
    }),
    useCreate: () => ({ mutate: createFn, isPending: false }),
    useUpdate: () => ({ mutate: updateFn, isPending: false }),
    useDelete: () => ({ mutate: deleteFn, isPending: false }),
    createFn,
    updateFn,
    deleteFn,
  };
}

function makeHooks(items: Item[]) {
  const createFn = vi.fn((_data: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => opts?.onSuccess?.());
  const updateFn = vi.fn((_vars: unknown, opts?: { onSuccess?: () => void; onError?: (e: unknown) => void }) => opts?.onSuccess?.());
  const deleteFn = vi.fn();
  return {
    useList: (): { data: Item[] | undefined; isLoading: boolean; error: Error | null } => ({
      data: items,
      isLoading: false,
      error: null,
    }),
    useCreate: () => ({ mutate: createFn, isPending: false }),
    useUpdate: () => ({ mutate: updateFn, isPending: false }),
    useDelete: () => ({ mutate: deleteFn, isPending: false }),
    createFn,
    updateFn,
    deleteFn,
  };
}

function renderPage(hooks: ReturnType<typeof makeHooks>) {
  return render(
    <ResourceCrudPage
      resourceName="Itens"
      useList={hooks.useList}
      useCreate={hooks.useCreate}
      useUpdate={hooks.useUpdate}
      useDelete={hooks.useDelete}
      columns={[{ key: 'name', label: 'Nome' }]}
      formFields={[{ key: 'name', label: 'Nome', type: 'text' }]}
    />
  );
}

describe('ResourceCrudPage', () => {
  it('lista os itens nas colunas configuradas', () => {
    renderPage(makeHooks([{ _id: '1', name: 'Item A' }]));
    expect(screen.getByText('Item A')).toBeInTheDocument();
  });

  it('abre o modal e chama create ao salvar um novo item', async () => {
    const hooks = makeHooks([]);
    renderPage(hooks);
    fireEvent.click(screen.getByText('Novo'));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Item B' } });
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(hooks.createFn).toHaveBeenCalledWith({ name: 'Item B' }, expect.anything()));
  });

  it('abre o modal pré-preenchido e chama update ao editar', async () => {
    const hooks = makeHooks([{ _id: '1', name: 'Item A' }]);
    renderPage(hooks);
    fireEvent.click(screen.getByText('Editar'));
    expect(screen.getByLabelText('Nome')).toHaveValue('Item A');
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Item A editado' } });
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() =>
      expect(hooks.updateFn).toHaveBeenCalledWith(
        { id: '1', data: { _id: '1', name: 'Item A editado' } },
        expect.anything()
      )
    );
  });

  it('pede confirmação e chama delete ao excluir', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const hooks = makeHooks([{ _id: '1', name: 'Item A' }]);
    renderPage(hooks);
    fireEvent.click(screen.getByText('Excluir'));
    expect(hooks.deleteFn).toHaveBeenCalledWith('1');
  });

  it('não chama delete se o usuário cancelar a confirmação', () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const hooks = makeHooks([{ _id: '1', name: 'Item A' }]);
    renderPage(hooks);
    fireEvent.click(screen.getByText('Excluir'));
    expect(hooks.deleteFn).not.toHaveBeenCalled();
  });

  it('mostra a mensagem de erro quando a criação falha', async () => {
    const hooks = makeHooks([]);
    hooks.createFn.mockImplementation((_data, opts) => opts?.onError?.(new Error('Nome já existe')));
    renderPage(hooks);
    fireEvent.click(screen.getByText('Novo'));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Item B' } });
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() => expect(screen.getByText('Nome já existe')).toBeInTheDocument());
  });

  it('mostra "Carregando..." enquanto useList está carregando', () => {
    const hooks = makeHooks([]);
    const originalUseList = hooks.useList;
    hooks.useList = () => ({ ...originalUseList(), isLoading: true, data: undefined });
    renderPage(hooks);
    expect(screen.getByText('Carregando...')).toBeInTheDocument();
  });

  it('mostra uma mensagem de erro quando useList falha', () => {
    const hooks = makeHooks([]);
    hooks.useList = () => ({ data: undefined, isLoading: false, error: new Error('falhou') });
    renderPage(hooks);
    expect(screen.getByText('Erro ao carregar Itens.')).toBeInTheDocument();
  });

  it('inclui campos booleanos como false no payload de criação sem tocar no checkbox', async () => {
    const hooks = makeBoolHooks([]);
    render(
      <ResourceCrudPage<BoolItem>
        resourceName="Canais"
        useList={hooks.useList}
        useCreate={hooks.useCreate}
        useUpdate={hooks.useUpdate}
        useDelete={hooks.useDelete}
        columns={[{ key: 'name', label: 'Nome' }]}
        formFields={[
          { key: 'name', label: 'Nome', type: 'text' },
          { key: 'requiresInvoice', label: 'Exige nota fiscal', type: 'boolean' },
        ]}
      />
    );
    fireEvent.click(screen.getByText('Novo'));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Shopee' } });
    // Não tocamos no checkbox "Exige nota fiscal" — deve ir como false explícito.
    fireEvent.click(screen.getByText('Salvar'));
    await waitFor(() =>
      expect(hooks.createFn).toHaveBeenCalledWith(
        { name: 'Shopee', requiresInvoice: false },
        expect.anything()
      )
    );
  });
});
