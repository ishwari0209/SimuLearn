import axios from "axios";
import { auth, isFirebaseEnabled } from "./firebase";

const TOKEN_STORAGE_KEY = "simulearn_access_token";

export const apiClient = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 30000,
  headers: {
    "Content-Type": "application/json",
  },
});

export function getStoredToken() {
  return localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

apiClient.interceptors.request.use(async (config) => {
  if (isFirebaseEnabled && auth?.currentUser) {
    const idToken = await auth.currentUser.getIdToken();
    config.headers.Authorization = `Bearer ${idToken}`;
    return config;
  }

  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export const authApi = {
  health: () => apiClient.get("/health").then((r) => r.data),
  registerLocal: (payload) => apiClient.post("/auth/register", payload).then((r) => r.data),
  loginLocal: (payload) => apiClient.post("/auth/login", payload).then((r) => r.data),
  googleDemoLogin: (payload) => apiClient.post("/auth/google-demo", payload).then((r) => r.data),
  syncFirebaseUser: (payload = {}) => apiClient.post("/auth/sync", payload).then((r) => r.data),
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
