import { renderHook, act } from '@testing-library/react';
import { useDebouncedValue } from '../src/hooks/useDebouncedValue';

describe('useDebouncedValue', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('cancela o timer anterior — o valor intermediário nunca chega a ser renderizado', () => {
    const seen: string[] = [];
    const { rerender, result } = renderHook(
      ({ value }) => {
        const debounced = useDebouncedValue(value, 400);
        seen.push(debounced);
        return debounced;
      },
      { initialProps: { value: 'a' } }
    );

    rerender({ value: 'b' });
    act(() => vi.advanceTimersByTime(200));
    rerender({ value: 'c' });
    act(() => vi.advanceTimersByTime(400));

    expect(seen).not.toContain('b');
    expect(result.current).toBe('c');
  });
});
