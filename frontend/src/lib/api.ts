import axios from "axios";
import { useRequestStatus } from "../stores/requestStatus";

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:4000/api/v1";

export const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
});

// Tự động đính kèm access token vào các request.
api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem("qlyvp_access_token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  useRequestStatus.getState().startRequest();
  return config;
});

api.interceptors.response.use(
  (response) => {
    useRequestStatus.getState().finishRequest();
    return response;
  },
  (error: unknown) => {
    useRequestStatus.getState().finishRequest();
    return Promise.reject(error);
  },
);

export default api;
