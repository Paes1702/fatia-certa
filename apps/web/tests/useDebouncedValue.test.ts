import { renderHook, act } from '@testing-library/react';
import { useDebouncedValue } from '../src/hooks/useDebouncedValue';

describe('useDebouncedValue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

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
});
