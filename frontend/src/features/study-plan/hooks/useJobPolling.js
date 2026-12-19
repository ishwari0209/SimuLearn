import { useCallback, useEffect, useRef, useState } from "react";
import { studyPlanApi } from "../api/studyPlanApi";

const TERMINAL = new Set(["succeeded", "failed"]);

/**
 * Polls GET /jobs/{id} every `interval` ms until the job reaches a terminal
 * state. Returns { job, status, stage, error, result, restart }.
 */
export function useJobPolling(jobId, { interval = 1500 } = {}) {
  const [job, setJob] = useState(null);
  const [status, setStatus] = useState("idle"); // idle | polling | succeeded | failed
  const [error, setError] = useState(null);
  const timer = useRef(null);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const poll = useCallback(async () => {
    if (!jobId) return;
    try {
      const { data } = await studyPlanApi.getJob(jobId);
      setJob(data);
      setStatus(data.status);
      if (TERMINAL.has(data.status)) {
        if (data.status === "failed") setError(data.error || "Generation failed");
        return;
      }
      timer.current = setTimeout(poll, interval);
    } catch (e) {
      setError(e?.response?.data?.detail?.message || "Lost connection to job");
      setStatus("failed");
    }
  }, [jobId, interval]);

  useEffect(() => {
    if (!jobId) return undefined;
    setStatus("polling");
    setError(null);
    poll();
    return stop;
  }, [jobId, poll, stop]);

  const restart = useCallback(() => {
    stop();
    setJob(null);
    setStatus("idle");
    setError(null);
  }, [stop]);

  return {
    job,
    status,
    stage: job?.stage || "queued",
    error,
    planId: job?.result_ref?.plan_id || null,
    restart,
  };
}
