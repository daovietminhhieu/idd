import { create } from "zustand";

import { authService } from "../features/auth/service";

import type { AuthUser, LoginInput } from "../features/auth/types";

const TOKEN_KEY = "qlyvp_access_token";

interface AuthState {
  user: AuthUser | null;
  isInitializing: boolean;
  initializationError: string | null;

  initializeAuth: () => Promise<void>;
  login: (input: LoginInput) => Promise<void>;
  logout: () => void;
}

function getErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (
      error as {
        response?: {
          data?: {
            error?: { message?: string };
          };
        };
      }
    ).response;

    return response?.data?.error?.message || "Không thể thực hiện yêu cầu.";
  }

  return error instanceof Error
    ? error.message
    : "Đã xảy ra lỗi không xác định.";
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isInitializing: true,
  initializationError: null,

  initializeAuth: async () => {
    const token = sessionStorage.getItem(TOKEN_KEY);

    if (!token) {
      set({
        user: null,
        isInitializing: false,
        initializationError: null,
      });
      return;
    }

    set({
      isInitializing: true,
      initializationError: null,
    });

    try {
      const user = await authService.me();

      set({
        user,
        isInitializing: false,
        initializationError: null,
      });
    } catch (error) {
      const status = (error as { response?: { status?: number } })?.response
        ?.status;

      if (status === 401 || status === 403) {
        sessionStorage.removeItem(TOKEN_KEY);

        set({
          user: null,
          isInitializing: false,
          initializationError: null,
        });

        return;
      }

      // Lỗi mạng hoặc server không khả dụng:
      // giữ token để người dùng có thể thử lại.
      set({
        user: null,
        isInitializing: false,
        initializationError: getErrorMessage(error),
      });
    }
  },

  login: async (input) => {
    const result = await authService.login(input);

    sessionStorage.setItem(TOKEN_KEY, result.accessToken);

    set({
      user: result.user,
      initializationError: null,
      isInitializing: false,
    });
  },

  logout: () => {
    sessionStorage.removeItem(TOKEN_KEY);

    set({
      user: null,
      isInitializing: false,
      initializationError: null,
    });
  },
}));
