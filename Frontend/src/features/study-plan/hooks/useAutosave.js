import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * Debounced auto-save helper.
 *
 * @param {(payload: unknown) => Promise<unknown>} save - performs the request
 * @param {{ delay?: number, deps?: unknown[] }} options - `deps` are extra
 *   effect dependencies (e.g. the resource id) that re-arm the timer context
 * @returns {{ status: string, schedule: (payload: unknown) => void,
 *             flush: () => Promise<void> }}
 *   status: idle | dirty | saving | saved | error
 */
export function useAutosave(save, { delay = 800, deps = [] } = {}) {
  const [status, setStatus] = useState("idle");
  const timer = useRef(null);
  const pending = useRef(null);
  const saveRef = useRef(save);
  saveRef.current = save;

  const run = useCallback(async (payload) => {
    setStatus("saving");
    try {
      await saveRef.current(payload);
      setStatus("saved");
    } catch (err) {
      setStatus("error");
      toast.error(err?.response?.data?.message || "Save failed");
      throw err;
    }
  }, []);

  const schedule = useCallback(
    (payload) => {
      pending.current = payload;
      if (timer.current) clearTimeout(timer.current);
      setStatus("dirty");
      timer.current = setTimeout(() => {
        const p = pending.current;
        pending.current = null;
        if (p !== null && p !== undefined) run(p).catch(() => {});
      }, delay);
    },
    [delay, run],
  );

  const flush = useCallback(async () => {
    if (timer.current) clearTimeout(timer.current);
    const p = pending.current;
    pending.current = null;
    if (p !== null && p !== undefined) await run(p);
  }, [run]);

  // Re-arm timer context when deps change (component identity).
  useEffect(() => {
    return () => timer.current && clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  return { status, schedule, flush };
}
