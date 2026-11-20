import { useCallback, useEffect, useMemo, useState } from "react";

import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Package,
  RefreshCw,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

import { dashboardService } from "./service";
import DailyBriefing from "./DailyBriefing";
import { useAuthStore } from "../../stores/auth";

import type { DashboardActivityPoint, DashboardMetric } from "./types";

import "./Dashboard.css";

type MetricKey = "items" | "stock" | "receipts" | "issues";

interface MetricConfig {
  key: MetricKey;
  label: string;
  description: string;
  icon: LucideIcon;
  permission: string;
}

const metricConfigs: MetricConfig[] = [
  {
    key: "items",
    label: "Tổng vật phẩm",
    description: "Vật phẩm đang hoạt động",
    icon: Package,
    permission: "items.read",
  },
  {
    key: "stock",
    label: "Vật phẩm có tồn kho",
    description: "Số mã vật phẩm có tồn thực tế lớn hơn 0",
    icon: Warehouse,
    permission: "inventory.read",
  },
  {
    key: "receipts",
    label: "Phiếu nhập chờ duyệt",
    description: "Đang chờ quyết định phê duyệt",
    icon: ArrowDownToLine,
    permission: "receipts.read",
  },
  {
    key: "issues",
    label: "Phiếu xuất chờ duyệt",
    description: "Đang chờ quyết định phê duyệt",
    icon: ArrowUpFromLine,
    permission: "issues.read",
  },
];

const initialMetrics: Record<MetricKey, DashboardMetric> = {
  items: {
    value: null,
    loading: true,
    error: null,
  },
  stock: {
    value: null,
    loading: true,
    error: null,
  },
  receipts: {
    value: null,
    loading: true,
    error: null,
  },
  issues: {
    value: null,
    loading: true,
    error: null,
  },
};

function getErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (
      error as {
        response?: {
          status?: number;
          data?: {
            error?: {
              message?: string;
            };
          };
        };
      }
    ).response;

    if (response?.status === 403) {
      return "Tài khoản không có quyền xem dữ liệu này.";
    }

    return (
      response?.data?.error?.message || "Không thể tải dữ liệu từ máy chủ."
    );
  }

  return error instanceof Error
    ? error.message
    : "Đã xảy ra lỗi không xác định.";
}

function isUnauthorized(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("response" in error)) {
    return false;
  }

  const response = (
    error as {
      response?: {
        status?: number;
      };
    }
  ).response;

  return response?.status === 401;
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("vi-VN").format(value);
}

function formatActivityDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${day}/${month}`;
}

function Dashboard() {
  const permissions = useAuthStore((state) => state.user?.permissions ?? []);
  const visibleMetricConfigs = useMemo(
    () => metricConfigs.filter((config) => permissions.includes(config.permission)),
    [permissions],
  );
  const canViewActivity = permissions.includes("reports.read");
  const canViewAuditLog = permissions.includes("audit_logs.read");
  const [metrics, setMetrics] =
    useState<Record<MetricKey, DashboardMetric>>(initialMetrics);

  const [activity, setActivity] = useState<{
    data: DashboardActivityPoint[];
    loading: boolean;
    error: string | null;
  }>({
    data: [],
    loading: true,
    error: null,
  });

  const loadDashboard = useCallback(async () => {
    const requestByKey: Record<MetricKey, () => Promise<number>> = {
      items: dashboardService.getActiveItemCount,
      stock: dashboardService.getStockItemCount,
      receipts: dashboardService.getPendingReceiptCount,
      issues: dashboardService.getPendingIssueCount,
    };
    const requests = visibleMetricConfigs.map(({ key }) => ({
      key,
      request: requestByKey[key],
    }));

    setMetrics((previous) => {
      const next = { ...previous };

      for (const { key } of requests) {
        next[key] = {
          ...previous[key],
          loading: true,
          error: null,
        };
      }

      return next;
    });

    if (canViewActivity) {
      setActivity((previous) => ({
        ...previous,
        loading: true,
        error: null,
      }));
    } else {
      setActivity({ data: [], loading: false, error: null });
    }

    const activityRequest = canViewActivity
      ? (async () => {
          try {
            const data = await dashboardService.getDashboardActivity();
            setActivity({ data, loading: false, error: null });
          } catch (error) {
            if (isUnauthorized(error)) {
              useAuthStore.getState().logout();
              return;
            }
            setActivity((previous) => ({
              ...previous,
              loading: false,
              error: getErrorMessage(error),
            }));
          }
        })()
      : Promise.resolve();

    await Promise.all([
      ...requests.map(async ({ key, request }) => {
        try {
          const value = await request();

          setMetrics((previous) => ({
            ...previous,
            [key]: {
              value,
              loading: false,
              error: null,
            },
          }));
        } catch (error) {
          if (isUnauthorized(error)) {
            useAuthStore.getState().logout();
            return;
          }

          setMetrics((previous) => ({
            ...previous,
            [key]: {
              ...previous[key],
              loading: false,
              error: getErrorMessage(error),
            },
          }));
        }
      }),
      activityRequest,
    ]);
  }, [canViewActivity, visibleMetricConfigs]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const isLoading =
    visibleMetricConfigs.some((config) => metrics[config.key].loading) ||
    (canViewActivity && activity.loading);

  const hasError =
    visibleMetricConfigs.some((config) => metrics[config.key].error !== null) ||
    (canViewActivity && activity.error !== null);

  const statusLabel = isLoading
    ? "Đang đồng bộ dữ liệu"
    : hasError
      ? "Một số dữ liệu chưa tải được"
      : "Đã đồng bộ dữ liệu";

  const dateLabel = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());

  const hasActivity = activity.data.some(
    (point) => point.receipts > 0 || point.issues > 0,
  );

  const maxActivity = Math.max(
    1,
    ...activity.data.map((point) => Math.max(point.receipts, point.issues)),
  );

  const totalReceipts = activity.data.reduce(
    (sum, point) => sum + point.receipts,
    0,
  );

  const totalIssues = activity.data.reduce(
    (sum, point) => sum + point.issues,
    0,
  );

  return (
    <div className="dashboard-page">
      <section className="page-heading">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" />
            INOXDIEPDUONG
          </div>

          <h1>Tổng quan</h1>

          <p className="page-description">
            Theo dõi vật phẩm và hoạt động kho của hệ thống.
          </p>
        </div>

        <div className="dashboard-heading-actions">
          <div className="heading-date">
            <CalendarDays size={16} />
            <span>{dateLabel}</span>
          </div>

          <button
            type="button"
            className="dashboard-refresh-button"
            onClick={() => void loadDashboard()}
            disabled={isLoading}
            title="Đồng bộ lại dữ liệu"
          >
            <RefreshCw
              size={16}
              className={isLoading ? "refresh-spinning" : ""}
            />
            <span>Đồng bộ</span>
          </button>
        </div>
      </section>

      <DailyBriefing />

      {visibleMetricConfigs.length > 0 && (
      <section className="summary-section" aria-label="Chỉ số tổng quan">
        <div className="section-heading">
          <div>
            <h2>Chỉ số hệ thống</h2>
            <p>Các thông tin tổng hợp về kho và vật phẩm</p>
          </div>

          <span
            className={`data-status ${
              hasError ? "has-error" : ""
            } ${isLoading ? "is-loading" : ""}`}
          >
            <span />
            {statusLabel}
          </span>
        </div>

        <div className="summary-grid">
          {visibleMetricConfigs.map((config) => {
            const metric = metrics[config.key];
            const Icon = config.icon;

            return (
              <article className="summary-item" key={config.key}>
                <div className="summary-topline">
                  <span className="summary-icon">
                    <Icon size={19} strokeWidth={1.8} />
                  </span>

                  <span className="summary-caption">TỔNG HỢP</span>
                </div>

                <div className="summary-value">
                  {metric.value !== null
                    ? formatNumber(metric.value)
                    : metric.loading
                      ? "..."
                      : "—"}
                </div>

                <div className="summary-label">{config.label}</div>

                <div
                  className={`summary-description ${
                    metric.error ? "metric-error" : ""
                  }`}
                  title={metric.error || undefined}
                >
                  {metric.error || config.description}
                </div>
              </article>
            );
          })}
        </div>
      </section>
      )}

      {(canViewActivity || canViewAuditLog) && (
      <section className="dashboard-lower">
        {canViewActivity && <div className="overview-panel">
          <div className="section-heading">
            <div>
              <h2>Tình hình hoạt động</h2>
              <p>Thống kê lượt nhập và xuất kho trong 30 ngày gần nhất</p>
            </div>

            <button
              type="button"
              className="subtle-icon-button"
              aria-label="Thông tin tình hình hoạt động"
              title="Biểu đồ thể hiện số phiếu nhập và xuất trong 30 ngày gần nhất"
            >
              <Activity size={18} />
            </button>
          </div>

          {activity.loading ? (
            <div className="chart-empty-state">
              <RefreshCw size={24} className="refresh-spinning" />
              <strong>Đang tải dữ liệu hoạt động...</strong>
            </div>
          ) : activity.error ? (
            <div className="chart-empty-state chart-error-state">
              <Activity size={26} />
              <strong>Không thể tải biểu đồ</strong>
              <span>{activity.error}</span>
            </div>
          ) : !hasActivity ? (
            <div className="chart-empty-state">
              <div className="empty-illustration">
                <BarChart3 size={29} strokeWidth={1.4} />
              </div>

              <strong>Chưa có hoạt động nhập, xuất</strong>

              <span>
                Chưa ghi nhận giao dịch nhập hoặc xuất kho trong 30 ngày gần
                nhất.
              </span>
            </div>
          ) : (
            <div className="activity-chart">
              <div className="chart-legend">
                <span>
                  <i className="legend-receipt" />
                  Nhập kho
                </span>

                <span>
                  <i className="legend-issue" />
                  Xuất kho
                </span>
              </div>

              <div className="chart-plot">
                <div className="chart-y-axis">
                  {[1, 0.75, 0.5, 0.25, 0].map((ratio) => (
                    <span key={ratio}>{Math.round(maxActivity * ratio)}</span>
                  ))}
                </div>

                <div className="chart-columns">
                  {activity.data.map((point, index) => {
                    const receiptHeight = (point.receipts / maxActivity) * 100;

                    const issueHeight = (point.issues / maxActivity) * 100;

                    return (
                      <div className="chart-column" key={point.date}>
                        <div className="chart-bar-area">
                          <div
                            className="chart-bar-group"
                            title={`${formatActivityDate(point.date)}: Nhập ${point.receipts}, xuất ${point.issues}`}
                          >
                            <div
                              className="chart-bar chart-bar-receipt"
                              style={{
                                height: `${receiptHeight}%`,
                                minHeight: point.receipts > 0 ? "3px" : "0",
                              }}
                            />

                            <div
                              className="chart-bar chart-bar-issue"
                              style={{
                                height: `${issueHeight}%`,
                                minHeight: point.issues > 0 ? "3px" : "0",
                              }}
                            />
                          </div>
                        </div>

                        <span className="chart-date">
                          {index % 5 === 0 || index === activity.data.length - 1
                            ? formatActivityDate(point.date)
                            : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="chart-summary">
                <div>
                  <span>Tổng lượt nhập</span>
                  <strong>{formatNumber(totalReceipts)}</strong>
                </div>

                <div>
                  <span>Tổng lượt xuất</span>
                  <strong>{formatNumber(totalIssues)}</strong>
                </div>
              </div>
            </div>
          )}
        </div>}

        {canViewAuditLog && <div className="activity-panel">
          <div className="section-heading">
            <div>
              <h2>Hoạt động gần đây</h2>
              <p>Lịch sử thao tác trong hệ thống</p>
            </div>

            <Clock3 size={18} className="section-heading-icon" />
          </div>

          <div className="activity-empty-state">
            <div className="activity-empty-icon">
              <CheckCircle2 size={23} strokeWidth={1.5} />
            </div>

            <strong>Chưa có hoạt động</strong>

            <span>
              Các thao tác nhập kho, xuất kho và bàn giao sẽ được ghi nhận tại
              đây.
            </span>
          </div>
        </div>}
      </section>
      )}

      <footer className="dashboard-footer">
        <span>INOXDIEPDUONG</span>
        <span>Hệ thống quản trị</span>
      </footer>
    </div>
  );
}

export default Dashboard;
