import api from "../../lib/api";

export interface UserReportRole {
  code: string;
  name: string;
}

export interface UserReport {
  id: string;
  title: string;
  description: string;
  page: string | null;
  createdAt: string;
  reporter: {
    fullName: string;
    username: string;
    roles: UserReportRole[];
  };
}

export interface UserReportPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface ApiResponse<T> {
  success: true;
  data: T;
  pagination?: UserReportPagination;
  timestamp: string;
}

export const userReportService = {
  async submit(input: {
    title: string;
    description: string;
    page: string;
  }): Promise<void> {
    await api.post<ApiResponse<UserReport>>("/reports", input);
  },

  async list(page: number, limit: number) {
    const response = await api.get<ApiResponse<UserReport[]>>("/reports", {
      params: { page, limit },
    });

    if (!response.data.pagination) {
      throw new Error("Máy chủ chưa trả về thông tin phân trang report.");
    }

    return {
      items: response.data.data,
      pagination: response.data.pagination,
    };
  },
};
