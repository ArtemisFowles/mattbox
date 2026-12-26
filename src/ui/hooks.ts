import { useEffect, useReducer } from 'preact/hooks';

export function useRerender(): () => void {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  return rerender as unknown as () => void;
}

/** Keeps the screen on where supported (needs HTTPS). The browser drops it on tab switch. */
export function useWakeLock(): void {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined;
    let done = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock?.request('screen');
        if (done) void next?.release();
        else lock = next;
      } catch {
        // Low battery or unsupported: the game still works.
      }
    };
    void request();
    document.addEventListener('visibilitychange', request);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', request);
      void lock?.release();
    };
  }, []);
}
