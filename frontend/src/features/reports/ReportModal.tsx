import { useState, type FormEvent } from "react";
import { CheckCircle2, Flag, LoaderCircle, X } from "lucide-react";

import { userReportService } from "./service";

interface ReportModalProps {
  currentPage: string;
  onClose: () => void;
}

function getErrorMessage(error: unknown): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "response" in error &&
    typeof error.response === "object" &&
    error.response !== null &&
    "data" in error.response &&
    typeof error.response.data === "object" &&
    error.response.data !== null &&
    "error" in error.response.data &&
    typeof error.response.data.error === "object" &&
    error.response.data.error !== null &&
    "message" in error.response.data.error &&
    typeof error.response.data.error.message === "string"
  ) {
    return error.response.data.error.message;
  }

  return error instanceof Error ? error.message : "Không gửi được report.";
}

export default function ReportModal({ currentPage, onClose }: ReportModalProps) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSent, setIsSent] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      await userReportService.submit({
        title,
        description,
        page: currentPage,
      });
      setIsSent(true);
    } catch (submitError) {
      setError(getErrorMessage(submitError));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="user-report-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) onClose();
      }}
    >
      <section
        className="user-report-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-report-title"
      >
        <header className="user-report-dialog-heading">
          <div className="user-report-heading-icon"><Flag size={18} /></div>
          <div>
            <h2 id="user-report-title">{isSent ? "Đã gửi report" : "Gửi report cho developer"}</h2>
            <p>{isSent ? "Cảm ơn bạn đã mô tả vấn đề." : "Report sẽ được gửi kèm tên tài khoản và trang hiện tại."}</p>
          </div>
          <button type="button" className="user-report-close" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </header>

        {isSent ? (
          <div className="user-report-success" role="status">
            <CheckCircle2 size={26} />
            <strong>Report đã được lưu và chuyển đến danh sách của developer.</strong>
            <button type="button" className="user-report-submit" onClick={onClose}>Đóng</button>
          </div>
        ) : (
          <form className="user-report-form" onSubmit={(event) => void submit(event)}>
            <label>
              <span>Tiêu đề</span>
              <input
                autoFocus
                required
                minLength={3}
                maxLength={160}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="..."
              />
            </label>
            <label>
              <span>Nội dung chi tiết</span>
              <textarea
                required
                minLength={5}
                maxLength={10_000}
                rows={6}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="Viết gì đó vào đây cho dev..."
              />
            </label>
            <div className="user-report-context">
              <span>Trang ghi nhận</span>
              <strong>{currentPage}</strong>
            </div>
            {error && <p className="user-report-error" role="alert">{error}</p>}
            <footer>
              <button type="button" className="user-report-cancel" onClick={onClose} disabled={isSubmitting}>
                Hủy
              </button>
              <button type="submit" className="user-report-submit" disabled={isSubmitting}>
                {isSubmitting ? <LoaderCircle size={15} className="workspace-spin" /> : <Flag size={15} />}
                {isSubmitting ? "Đang gửi..." : "Gửi report"}
              </button>
            </footer>
          </form>
        )}
      </section>
    </div>
  );
}
