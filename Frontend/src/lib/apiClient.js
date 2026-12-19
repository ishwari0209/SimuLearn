import axios from "axios";
import { auth } from "./firebase";

let customTokenGetter = null;

export function setAuthTokenGetter(fn) {
  customTokenGetter = fn;
}

function resolveV1BaseUrl() {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL;
  }
  const apiUrl = import.meta.env.VITE_API_URL;
  if (apiUrl) {
    return `${apiUrl.replace(/\/$/, "")}/v1`;
  }
  return "/api/v1";
}

export const apiClient = axios.create({
  baseURL: resolveV1BaseUrl(),
  timeout: 60000,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use(async (config) => {
  if (typeof customTokenGetter === "function") {
    const token = await customTokenGetter();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
      return config;
    }
  }

  if (auth?.currentUser) {
    const idToken = await auth.currentUser.getIdToken();
    config.headers.Authorization = `Bearer ${idToken}`;
  }
  return config;
});
