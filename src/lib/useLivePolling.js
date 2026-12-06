import { useEffect, useRef, useState } from 'react';

export function useLivePolling(taskFn, { intervalMs = 30_000, enabled = true } = {}) {
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState(null);
  const [paused, setPaused] = useState(false);

  const taskRef = useRef(taskFn);
  taskRef.current = taskFn;
  const inflightRef = useRef(false);

  const runNow = async () => {
    if (inflightRef.current || !taskRef.current) return;
    inflightRef.current = true;
    setIsSyncing(true);
    try {
      const ok = await taskRef.current();
      if (ok !== false) setLastUpdatedAt(Date.now());
    } catch {
      // ignore background tick errors
    } finally {
      inflightRef.current = false;
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    if (!enabled || paused) return undefined;
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') runNow();
    }, intervalMs);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && lastUpdatedAt && Date.now() - lastUpdatedAt >= intervalMs) {
        runNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [enabled, paused, intervalMs, lastUpdatedAt]);

  return {
    isSyncing,
    lastUpdatedAt,
    paused,
    markUpdated: () => setLastUpdatedAt(Date.now()),
    togglePaused: () => setPaused((p) => !p),
    triggerSync: runNow,
  };
}
