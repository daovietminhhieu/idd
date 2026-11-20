import api from "../../lib/api";

import type {
  DashboardApiResponse,
  DashboardPageResponse,
  InventoryBalance,
  DashboardActivityPoint,
} from "./types";

/**
 * Tổng số vật phẩm đang hoạt động.
 *
 * Chỉ cần lấy 1 bản ghi vì tổng số thực tế nằm trong pagination.total.
 */
async function getActiveItemCount(): Promise<number> {
  const response = await api.get<DashboardPageResponse<unknown>>("/items", {
    params: {
      status: "active",
      page: 1,
      limit: 1,
    },
  });

  return response.data.pagination.total;
}

/**
 * Đếm số vật phẩm khác nhau đang có tồn kho.
 *
 * Không cộng số lượng của các đơn vị khác nhau như PCS, BOX, KG.
 *
 * Đọc tất cả các trang để không bỏ sót dữ liệu.
 */
async function getStockItemCount(): Promise<number> {
  const limit = 100;

  const firstResponse = await api.get<DashboardPageResponse<InventoryBalance>>(
    "/inventory/balances",
    {
      params: {
        page: 1,
        limit,
      },
    },
  );

  const firstPage = firstResponse.data;
  const totalPages = firstPage.pagination.totalPages;

  const itemIds = new Set<string>();

  const collectItems = (balances: InventoryBalance[]) => {
    for (const balance of balances) {
      const onHandQty = Number(balance.onHandQty);

      if (balance.item?.id && Number.isFinite(onHandQty) && onHandQty > 0) {
        itemIds.add(balance.item.id);
      }
    }
  };

  collectItems(firstPage.data);

  for (let page = 2; page <= totalPages; page += 1) {
    const response = await api.get<DashboardPageResponse<InventoryBalance>>(
      "/inventory/balances",
      {
        params: {
          page,
          limit,
        },
      },
    );

    collectItems(response.data.data);
  }

  return itemIds.size;
}

/**
 * Số phiếu nhập đang chờ duyệt.
 */
async function getPendingReceiptCount(): Promise<number> {
  const response =
    await api.get<DashboardApiResponse<unknown[]>>("/receipt-approvals");

  return response.data.data.length;
}

/**
 * Số phiếu xuất đang chờ duyệt.
 */
async function getPendingIssueCount(): Promise<number> {
  const response =
    await api.get<DashboardApiResponse<unknown[]>>("/issue-approvals");

  return response.data.data.length;
}

/**
 * Hoạt động nhập và xuất kho trong 30 ngày gần nhất.
 */
export async function getDashboardActivity(): Promise<
  DashboardActivityPoint[]
> {
  const response = await api.get<
    DashboardApiResponse<DashboardActivityPoint[]>
  >("/inventory/reports/dashboard-activity", {
    params: { days: 30 },
  });

  return response.data.data;
}

export const dashboardService = {
  getActiveItemCount,
  getStockItemCount,
  getPendingReceiptCount,
  getPendingIssueCount,
  getDashboardActivity,
};
