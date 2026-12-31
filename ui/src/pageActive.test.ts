import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePageActive } from './pageActive';

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
}

describe('usePageActive', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setHidden(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    setHidden(false);
  });

  it('always stays active when disabled (local mode)', () => {
    setHidden(true);
    const { result } = renderHook(() => usePageActive(false, 60_000, 10_000));
    expect(result.current).toBe(true);

    act(() => {
      window.dispatchEvent(new Event('pagehide'));
      vi.advanceTimersByTime(120_000);
    });
    expect(result.current).toBe(true);
  });

  it('starts inactive when loaded in a hidden background tab and wakes on visibility', () => {
    setHidden(true);
    const { result } = renderHook(() => usePageActive(true, 60_000, 10_000));
    expect(result.current).toBe(false);

    act(() => {
      setHidden(false);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe(true);
  });

  it('pauses after hidden grace period and resumes when tab becomes visible', () => {
    const { result } = renderHook(() => usePageActive(true, 60_000, 10_000));
    expect(result.current).toBe(true);

    act(() => {
      setHidden(true);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    act(() => {
      vi.advanceTimersByTime(9_999);
    });
    expect(result.current).toBe(true);

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(false);

    act(() => {
      setHidden(false);
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current).toBe(true);
  });

  it('pauses after idle timeout while visible and resumes on user interaction', () => {
    const { result } = renderHook(() => usePageActive(true, 60_000, 10_000));
    expect(result.current).toBe(true);

    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(result.current).toBe(false);

    act(() => {
      window.dispatchEvent(new Event('pointerdown'));
    });
    expect(result.current).toBe(true);
  });

  it('pauses immediately on pagehide and resumes on pageshow', () => {
    const { result } = renderHook(() => usePageActive(true, 60_000, 10_000));
    expect(result.current).toBe(true);

    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(result.current).toBe(false);

    act(() => {
      window.dispatchEvent(new Event('pageshow'));
    });
    expect(result.current).toBe(true);
  });
});
