import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, FileText, RefreshCw } from "lucide-react";

import { userReportService } from "./service";

import "./Reports.css";

const REPORTS_PER_PAGE = 30;

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Không tải được danh sách report.";
}

export default function ReportsWorkspace() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["user-reports", page],
    queryFn: () => userReportService.list(page, REPORTS_PER_PAGE),
    staleTime: 30_000,
  });
  const reports = query.data?.items ?? [];
  const pagination = query.data?.pagination;

  return (
    <section className="reports-workspace workspace-panel" aria-label="Reports từ người dùng">
      <header className="reports-workspace-heading">
        <div>
          <span className="reports-eyebrow">DEVELOPER · USER FEEDBACK</span>
          <h1>Reports từ người dùng</h1>
          <p>Hiển thị người gửi, vai trò, trang phát sinh và nội dung report.</p>
        </div>
        <button
          type="button"
          className="workspace-refresh"
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
        >
          <RefreshCw size={15} className={query.isFetching ? "workspace-spin" : ""} />
          Tải lại
        </button>
      </header>

      {query.isError && (
        <div className="reports-error" role="alert">
          <AlertTriangle size={17} />
          <span>{getErrorMessage(query.error)}</span>
          <button type="button" onClick={() => void query.refetch()}>Thử lại</button>
        </div>
      )}

      {query.isLoading ? (
        <div className="reports-state" role="status">
          <RefreshCw size={17} className="workspace-spin" />
          Đang tải reports...
        </div>
      ) : reports.length === 0 ? (
        <div className="reports-empty">
          <FileText size={25} />
          <strong>Chưa có report nào</strong>
          <span>Report mới từ người dùng sẽ xuất hiện tại đây.</span>
        </div>
      ) : (
        <>
          <div className="reports-table-scroll">
            <table className="reports-table">
              <thead>
                <tr>
                  <th>Thời gian</th>
                  <th>Người gửi</th>
                  <th>Vai trò</th>
                  <th>Trang</th>
                  <th>Report</th>
                </tr>
              </thead>
              <tbody>
                {reports.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <time dateTime={report.createdAt}>{formatDate(report.createdAt)}</time>
                    </td>
                    <td>
                      <strong>{report.reporter.fullName}</strong>
                      <small>@{report.reporter.username}</small>
                    </td>
                    <td>{report.reporter.roles.map((role) => role.name).join(", ") || "Không có vai trò"}</td>
                    <td>{report.page || "Không rõ"}</td>
                    <td className="reports-content-cell">
                      <strong>{report.title}</strong>
                      <details>
                        <summary>Xem nội dung</summary>
                        <p>{report.description}</p>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pagination && pagination.totalPages > 1 && (
            <footer className="reports-pagination">
              <span>
                Trang {pagination.page} / {pagination.totalPages} · {pagination.total} reports
              </span>
              <div>
                <button
                  type="button"
                  disabled={page <= 1 || query.isFetching}
                  onClick={() => setPage((current) => current - 1)}
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages || query.isFetching}
                  onClick={() => setPage((current) => current + 1)}
                >
                  Tiếp
                </button>
              </div>
            </footer>
          )}
        </>
      )}
    </section>
  );
}
