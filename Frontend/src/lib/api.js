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
