import { afterEach, describe, expect, it, vi } from 'vitest';
import { startInactivityWatchdog } from './watchdog';

afterEach(() => vi.useRealTimers());

describe('long statement processing', () => {
  it('allows an import to run for many minutes while pages keep completing', () => {
    vi.useFakeTimers();
    const stop = vi.fn();
    const watchdog = startInactivityWatchdog(stop);
    for (let page = 0; page < 20; page++) {
      vi.advanceTimersByTime(30_000);
      watchdog.reset();
    }
    expect(stop).not.toHaveBeenCalled();
    watchdog.clear();
  });
  it('stops a worker stage that makes no progress for two minutes', () => {
    vi.useFakeTimers();
    const stop = vi.fn();
    const watchdog = startInactivityWatchdog(stop);
    vi.advanceTimersByTime(119_999);
    expect(stop).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(stop).toHaveBeenCalledOnce();
    watchdog.clear();
  });
  it('cannot stop a completed or cancelled import later', () => {
    vi.useFakeTimers();
    const stop = vi.fn();
    const watchdog = startInactivityWatchdog(stop);
    watchdog.clear();
    watchdog.reset();
    vi.advanceTimersByTime(240_000);
    expect(stop).not.toHaveBeenCalled();
  });
});
