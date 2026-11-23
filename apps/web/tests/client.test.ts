import { apiFetch, ApiError } from '../src/api/client';

describe('apiFetch', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('retorna o JSON em resposta bem-sucedida', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ hello: 'world' }),
      })
    );
    const result = await apiFetch<{ hello: string }>('/test');
    expect(result).toEqual({ hello: 'world' });
  });

  it('lança ApiError com a mensagem do corpo em resposta de erro', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({ error: 'ValidationError', message: 'Campo inválido' }),
      })
    );
    await expect(apiFetch('/test')).rejects.toThrow('Campo inválido');
  });

  it('lança ApiError com mensagem composta a partir de "issues" (formato real do Zod)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: async () => ({
          error: 'ValidationError',
          issues: [{ path: ['requiresInvoice'], message: 'Required' }],
        }),
      })
    );
    await expect(apiFetch('/test')).rejects.toThrow('requiresInvoice: Required');
  });

  it('retorna undefined em resposta 204', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 204 }));
    const result = await apiFetch('/test');
    expect(result).toBeUndefined();
  });
});
