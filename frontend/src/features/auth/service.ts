import api from "../../lib/api";

import type { ApiSuccess, AuthUser, LoginInput, LoginResponse } from "./types";

export const authService = {
  async login(input: LoginInput): Promise<LoginResponse> {
    const response = await api.post<ApiSuccess<LoginResponse>>(
      "/auth/login",
      input,
    );

    return response.data.data;
  },

  async me(): Promise<AuthUser> {
    const response = await api.get<ApiSuccess<{ user: AuthUser }>>("/auth/me");

    return response.data.data.user;
  },
};
