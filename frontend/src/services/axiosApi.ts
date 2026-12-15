import { BACKEND_URL } from "@/constants/constants";
import axios from "axios";
import { auth } from "./firebaseConfig";

export const AxiosAPI = axios.create({
  timeout: 12000,
  baseURL: `${BACKEND_URL.replace(/\/+$/, "")}/api`,
  headers: {
    "Content-Type": "application/json",
  },
});

AxiosAPI.interceptors.request.use(
  async (config) => {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken(false);
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (err) => Promise.reject(err),
);

// interceptor واحد بس
AxiosAPI.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (error.response?.status === 401 && !error.config._retry) {
      error.config._retry = true;
      const user = auth.currentUser;
      if (user) {
        const token = await user.getIdToken(true);
        error.config.headers.Authorization = `Bearer ${token}`;
        return AxiosAPI.request(error.config);
      }
    }
    return Promise.reject(error);
  },
);
