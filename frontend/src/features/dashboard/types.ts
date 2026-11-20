export interface DashboardPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface DashboardPageResponse<T> {
  success: true;
  data: T[];
  pagination: DashboardPagination;
  timestamp: string;
}

export interface DashboardApiResponse<T> {
  success: true;
  data: T;
  timestamp: string;
}

export interface InventoryBalance {
  onHandQty: string;
  reservedQty: string;
  availableQty: string;
  item: {
    id: string;
    code: string;
    name: string;
    unit: string;
    isActive: boolean;
  };
}

export interface DashboardMetric {
  value: number | null;
  loading: boolean;
  error: string | null;
}

export interface DashboardActivityPoint {
  date: string;
  receipts: number;
  issues: number;
}
