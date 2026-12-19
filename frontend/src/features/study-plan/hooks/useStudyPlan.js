import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { studyPlanApi } from "../api/studyPlanApi";
import { useAutosave } from "./useAutosave";

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Loads a study plan and exposes editing operations with optimistic UI +
 * debounced autosave (PUT /topics with version-based concurrency).
 * `undoStack` powers the "Undo" toast action.
 */
export function useStudyPlan(planId) {
  const [plan, setPlan] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saveState, setSaveState] = useState("idle");
  const undoRef = useRef([]);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await studyPlanApi.getPlan(planId);
      setPlan(data);
      setError(null);
    } catch (e) {
      setError(e?.response?.data?.detail?.message || "Failed to load plan");
    } finally {
      setLoading(false);
    }
  }, [planId]);

  useEffect(() => {
    reload();
  }, [reload]);

  const persist = useCallback(
    async (nextPlan) => {
      const put = (version) =>
        studyPlanApi.putTopics(planId, version, nextPlan.topics);
      try {
        const { data } = await put(nextPlan.version);
        setPlan((prev) => ({ ...data, schedule: prev?.schedule }));
        return data;
      } catch (e) {
        // Optimistic-concurrency conflict: another write (e.g. PATCH task)
        // bumped the version — refetch and retry once with the fresh version.
        if (e?.response?.status !== 409) throw e;
        const { data: fresh } = await studyPlanApi.getPlan(planId);
        const { data } = await put(fresh.version);
        setPlan((prev) => ({ ...data, schedule: prev?.schedule }));
        return data;
      }
    },
    [planId],
  );

  const { status, schedule, flush } = useAutosave(persist, {
    delay: 1200,
    deps: [planId],
  });
  useEffect(() => setSaveState(status), [status]);

  /** Apply a mutation to topics, autosave, and offer undo. */
  const mutate = useCallback(
    (fn, { undoable = true } = {}) => {
      if (!plan) return;
      const snapshot = JSON.parse(JSON.stringify(plan.topics));
      const nextTopics = fn(JSON.parse(JSON.stringify(plan.topics)));
      const next = { ...plan, topics: nextTopics };
      setPlan(next);
      schedule(next);
      if (undoable) {
        undoRef.current.push(snapshot);
        if (undoRef.current.length > 20) undoRef.current.shift();
        toast.success("Saved", {
          action: {
            label: "Undo",
            onClick: () => {
              const prev = undoRef.current.pop();
              if (prev && plan) {
                const restored = { ...plan, topics: prev };
                setPlan(restored);
                schedule(restored);
              }
            },
          },
        });
      }
    },
    [plan, schedule],
  );

  const patchTask = useCallback(
    async (taskId, patch) => {
      if (!plan) return;
      try {
        const { data } = await studyPlanApi.patchTask(planId, taskId, patch);
        setPlan((prev) => ({ ...data, schedule: prev?.schedule }));
      } catch {
        toast.error("Failed to update task");
        reload();
      }
    },
    [plan, planId, reload],
  );

  const toggleTask = useCallback(
    (topicId, taskId) => {
      mutate((topics) =>
        topics.map((t) =>
          t.id !== topicId
            ? t
            : {
                ...t,
                tasks: t.tasks.map((task) =>
                  task.id === taskId
                    ? {
                        ...task,
                        status: task.status === "done" ? "pending" : "done",
                        completed_at:
                          task.status === "done" ? null : new Date().toISOString(),
                      }
                    : task,
                ),
              },
        ),
      );
      // also hit the dedicated endpoint so XP/last_studied update server-side
      const topic = plan?.topics.find((t) => t.id === topicId);
      const task = topic?.tasks.find((tk) => tk.id === taskId);
      if (task) {
        studyPlanApi
          .patchTask(planId, taskId, {
            status: task.status === "done" ? "pending" : "done",
          })
          .catch(() => {});
      }
    },
    [mutate, plan, planId],
  );

  const addTask = useCallback(
    (topicId, task) =>
      mutate((topics) =>
        topics.map((t) =>
          t.id === topicId
            ? { ...t, tasks: [...t.tasks, { id: uid(), status: "pending", actual_minutes: 0, completed_at: null, ...task }] }
            : t,
        ),
      ),
    [mutate],
  );

  const removeTask = useCallback(
    (topicId, taskId) =>
      mutate((topics) =>
        topics.map((t) =>
          t.id === topicId
            ? { ...t, tasks: t.tasks.filter((tk) => tk.id !== taskId) }
            : t,
        ),
      ),
    [mutate],
  );

  const updateTopic = useCallback(
    (topicId, fields) =>
      mutate((topics) =>
        topics.map((t) => (t.id === topicId ? { ...t, ...fields } : t)),
      ),
    [mutate],
  );

  const addTopic = useCallback(
    () =>
      mutate((topics) => [
        ...topics,
        {
          id: uid(),
          order: topics.length,
          title: "New topic",
          summary: "",
          difficulty: "medium",
          est_minutes: 60,
          key_concepts: [],
          prerequisites: [],
          source_pages: [],
          status: "pending",
          mastery: "not_started",
          tasks: [
            { id: uid(), type: "read", title: "Read the material", est_minutes: 30, status: "pending", actual_minutes: 0, completed_at: null },
            { id: uid(), type: "quiz", title: "Checkpoint quiz", est_minutes: 10, status: "pending", actual_minutes: 0, completed_at: null },
          ],
        },
      ]),
    [mutate],
  );

  const removeTopic = useCallback(
    (topicId) => mutate((topics) => topics.filter((t) => t.id !== topicId)),
    [mutate],
  );

  const reorderTopics = useCallback(
    (fromIndex, toIndex) =>
      mutate((topics) => {
        const next = [...topics];
        const [moved] = next.splice(fromIndex, 1);
        next.splice(toIndex, 0, moved);
        return next;
      }),
    [mutate],
  );

  const reorderTasks = useCallback(
    (topicId, fromIndex, toIndex) =>
      mutate((topics) =>
        topics.map((t) => {
          if (t.id !== topicId) return t;
          const tasks = [...t.tasks];
          const [moved] = tasks.splice(fromIndex, 1);
          tasks.splice(toIndex, 0, moved);
          return { ...t, tasks };
        }),
      ),
    [mutate],
  );

  const renamePlan = useCallback(
    async (title) => {
      if (!plan) return;
      const { data } = await studyPlanApi.patchPlan(planId, { title });
      setPlan((prev) => ({ ...prev, ...data, schedule: prev?.schedule }));
    },
    [plan, planId],
  );

  return {
    plan,
    loading,
    error,
    saveState,
    flush,
    reload,
    mutate,
    toggleTask,
    patchTask,
    addTask,
    removeTask,
    updateTopic,
    addTopic,
    removeTopic,
    reorderTopics,
    reorderTasks,
    renamePlan,
  };
}
