import { renderHook, act } from '@testing-library/react';
import { useDebouncedValue } from '../src/hooks/useDebouncedValue';

describe('useDebouncedValue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('só atualiza o valor depois do delay, com o valor mais recente', () => {
    const { result, rerender } = renderHook(({ value }) => useDebouncedValue(value, 400), {
      initialProps: { value: 'a' },
    });
    expect(result.current).toBe('a');

    rerender({ value: 'b' });
    act(() => vi.advanceTimersByTime(200));
    expect(result.current).toBe('a');

    rerender({ value: 'c' });
    act(() => vi.advanceTimersByTime(400));
    expect(result.current).toBe('c');
  });

  it('cancela o timer do valor anterior ao receber um novo valor antes do delay expirar', () => {
    const clearTimeoutSpy = vi.spyOn(global, 'clearTimeout');
    const { rerender } = renderHook(({ value }) => useDebouncedValue(value, 400), {
      initialProps: { value: 'a' },
    });

    const callsBeforeChange = clearTimeoutSpy.mock.calls.length;
    rerender({ value: 'b' });

    // React executa a função de limpeza do efeito anterior (que chama clearTimeout
    // no timer agendado para 'a') ANTES de rodar o novo efeito para 'b' — isso é
    // garantido pelo próprio contrato do useEffect, independente de qualquer
    // batching de renderização. Se o hook não retornasse a função de cleanup
    // (bug: timer nunca cancelado), clearTimeout nunca seria chamado aqui.
    expect(clearTimeoutSpy.mock.calls.length).toBeGreaterThan(callsBeforeChange);
  });
});
