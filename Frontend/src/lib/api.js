import axios from "axios";
import { auth } from "./firebase";

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use(async (config) => {
  if (!config.headers.Authorization && auth?.currentUser) {
    const idToken = await auth.currentUser.getIdToken();
    config.headers.Authorization = `Bearer ${idToken}`;
  }
  return config;
});

export const authApi = {
  health: () => apiClient.get("/health").then((r) => r.data),
  syncFirebaseUser: (payload = {}, idToken = null) =>
    apiClient
      .post(
        "/auth/sync",
        payload,
        idToken ? { headers: { Authorization: `Bearer ${idToken}` } } : undefined
      )
      .then((r) => r.data),
  sendSignupOtp: (payload = {}, idToken = null) =>
    apiClient
      .post(
        "/auth/otp/send",
        payload,
        idToken ? { headers: { Authorization: `Bearer ${idToken}` } } : undefined
      )
      .then((r) => r.data),
  resendSignupOtp: (idToken = null) =>
    apiClient
      .post(
        "/auth/otp/resend",
        {},
        idToken ? { headers: { Authorization: `Bearer ${idToken}` } } : undefined
      )
      .then((r) => r.data),
  verifySignupOtp: (otp, idToken = null) =>
    apiClient
      .post(
        "/auth/otp/verify",
        { otp },
        idToken ? { headers: { Authorization: `Bearer ${idToken}` } } : undefined
      )
      .then((r) => r.data),
  getOtpStatus: (idToken = null) =>
    apiClient
      .get(
        "/auth/otp/status",
        idToken ? { headers: { Authorization: `Bearer ${idToken}` } } : undefined
      )
      .then((r) => r.data),
  getProfile: () => apiClient.get("/users/me").then((r) => r.data),
  updateProfile: (payload) => apiClient.put("/users/me", payload).then((r) => r.data),
};

export const dashboardApi = {
  getOverview: () => apiClient.get("/dashboard").then((r) => r.data),
};

export const chatApi = {
  listConversations: () => apiClient.get("/chat/conversations").then((r) => r.data),
  createConversation: (payload) => apiClient.post("/chat/conversations", payload).then((r) => r.data),
  getConversation: (id) => apiClient.get(`/chat/conversations/${id}`).then((r) => r.data),
  deleteConversation: (id) => apiClient.delete(`/chat/conversations/${id}`),
  sendMessage: (payload) => apiClient.post("/chat/send", payload).then((r) => r.data),
};

export const contactApi = {
  submit: (payload) => apiClient.post("/contact", payload).then((r) => r.data),
};

export const videoApi = {
  generate: (payload) => apiClient.post("/videos/generate", payload).then((r) => r.data),
  list: () => apiClient.get("/videos").then((r) => r.data),
  get: (videoId) => apiClient.get(`/videos/${videoId}`).then((r) => r.data),
  getTranscript: (videoId) => apiClient.get(`/videos/${videoId}/transcript`).then((r) => r.data),
  delete: (videoId) => apiClient.delete(`/videos/${videoId}`),
};

export const teacherApi = {
  createLesson: (payload) => apiClient.post("/teacher/lessons", payload).then((r) => r.data),
  listLessons: () => apiClient.get("/teacher/lessons").then((r) => r.data),
  getLesson: (sessionId) => apiClient.get(`/teacher/lessons/${sessionId}`).then((r) => r.data),
  updateProgress: (sessionId, payload) =>
    apiClient.patch(`/teacher/lessons/${sessionId}/progress`, payload).then((r) => r.data),
  askQuestion: (sessionId, payload) =>
    apiClient.post(`/teacher/lessons/${sessionId}/ask`, payload).then((r) => r.data),
  renderLessonVideo: (sessionId) =>
    apiClient.post(`/teacher/lessons/${sessionId}/render-video`).then((r) => r.data),
  getLessonVideoStatus: (sessionId) =>
    apiClient.get(`/teacher/lessons/${sessionId}/video-status`).then((r) => r.data),
  deleteLesson: (sessionId) => apiClient.delete(`/teacher/lessons/${sessionId}`),
  getAvatarConfig: () => apiClient.get("/teacher/avatar/config").then((r) => r.data),
  createAvatarSession: (payload) =>
    apiClient.post("/teacher/avatar/session", payload).then((r) => r.data),
  startAvatarSession: (payload) =>
    apiClient.post("/teacher/avatar/start", payload).then((r) => r.data),
  sendAvatarIce: (payload) => apiClient.post("/teacher/avatar/ice", payload).then((r) => r.data),
  speakAvatar: (payload) => apiClient.post("/teacher/avatar/speak", payload).then((r) => r.data),
  interruptAvatar: (payload) =>
    apiClient.post("/teacher/avatar/interrupt", payload).then((r) => r.data),
  stopAvatar: (payload) => apiClient.post("/teacher/avatar/stop", payload).then((r) => r.data),
};
