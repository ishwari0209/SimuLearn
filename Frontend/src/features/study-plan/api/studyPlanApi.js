import { apiClient } from "../../../lib/apiClient";

// Thin API layer for the study-plan feature. All paths are relative to the
// shared Axios instance (baseURL already includes /api/v1).

const SP = "/study-plans";

export const studyPlanApi = {
  // materials
  uploadMaterial: (file, onUploadProgress) => {
    const form = new FormData();
    form.append("file", file);
    return apiClient.post("/materials/upload", form, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress,
    });
  },
  listMaterials: () => apiClient.get("/materials"),

  // generation + jobs
  generatePlan: (payload) => apiClient.post(`${SP}/generate`, payload),
  getJob: (jobId) => apiClient.get(`/jobs/${jobId}`),

  // plans
  listPlans: ({ status, q, skip = 0, limit = 20 } = {}) =>
    apiClient.get(SP, { params: { status, q, skip, limit } }),
  getPlan: (id) => apiClient.get(`${SP}/${id}`),
  patchPlan: (id, patch) => apiClient.patch(`${SP}/${id}`, patch),
  putTopics: (id, version, topics) =>
    apiClient.put(`${SP}/${id}/topics`, { version, topics }),
  patchTask: (planId, taskId, patch) =>
    apiClient.patch(`${SP}/${planId}/tasks/${taskId}`, patch),
  duplicatePlan: (id) => apiClient.post(`${SP}/${id}/duplicate`),
  archivePlan: (id) => apiClient.post(`${SP}/${id}/archive`),
  deletePlan: (id) => apiClient.delete(`${SP}/${id}`),
  listVersions: (id) => apiClient.get(`${SP}/${id}/versions`),
  restoreVersion: (id, version) =>
    apiClient.post(`${SP}/${id}/versions/${version}/restore`),
  getProgress: (id) => apiClient.get(`${SP}/${id}/progress`),

  // schedule
  getSchedule: (id) => apiClient.get(`${SP}/${id}/schedule`),
  replanSchedule: (id) => apiClient.post(`${SP}/${id}/schedule/replan`),

  // quizzes
  startTopicQuiz: (planId, topicId, body) =>
    apiClient.post(`${SP}/${planId}/topics/${topicId}/quiz`, body),
  startPlanQuiz: (planId, body) => apiClient.post(`${SP}/${planId}/quiz`, body),
  getAttempt: (attemptId) => apiClient.get(`/quizzes/${attemptId}`),
  practiceAnswer: (attemptId, answer) =>
    apiClient.post(`/quizzes/${attemptId}/answer`, answer),
  submitQuiz: (attemptId, answers) =>
    apiClient.post(`/quizzes/${attemptId}/submit`, { answers }),
  listAttempts: (planId) => apiClient.get(`${SP}/${planId}/attempts`),

  // flashcards + notes
  generateFlashcards: (planId, topicId) =>
    apiClient.post(`${SP}/${planId}/topics/${topicId}/flashcards`),
  dueFlashcards: () => apiClient.get("/flashcards/due"),
  listFlashcards: (planId, topicId) =>
    apiClient.get(`${SP}/${planId}/flashcards`, { params: { topic_id: topicId } }),
  reviewFlashcard: (cardId, quality) =>
    apiClient.post(`/flashcards/${cardId}/review`, { quality }),
  getNotes: (planId, topicId) =>
    apiClient.post(`${SP}/${planId}/topics/${topicId}/notes`),

  // remedial + gamification
  getRemedial: (planId, topicId) =>
    apiClient.get(`${SP}/${planId}/topics/${topicId}/remedial`),
  getGamification: () => apiClient.get("/gamification/me"),
  todayTasks: () => apiClient.get(`${SP}/today-tasks`),

  // export (blob downloads — auth header required)
  exportPdf: async (id) => {
    const res = await apiClient.get(`${SP}/${id}/export.pdf`, {
      responseType: "blob",
    });
    return res.data;
  },
  exportIcs: async (id) => {
    const res = await apiClient.get(`${SP}/${id}/export.ics`, {
      responseType: "text",
    });
    return res.data;
  },
};

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
