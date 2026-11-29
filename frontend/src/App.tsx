import { useEffect, useMemo, useState } from "react";
import LoginPage from "./pages/LoginPage";
import Dashboard from "./features/dashboard/Dashboard";
import ApiWorkspace from "./features/workspace/ApiWorkspace";
import { apiWorkspaces } from "./features/workspace/apiCatalog";
import { useAuthStore } from "./stores/auth";
import { useRequestStatus } from "./stores/requestStatus";
import StainlessScene from "./components/StainlessScene";
import NotificationsPanel from "./features/notifications/NotificationsPanel";
import NotificationDetail from "./features/notifications/NotificationDetail";
import { useNotifications } from "./features/notifications/useNotifications";
import type { NotificationItem } from "./features/notifications/types";
import ReportModal from "./features/reports/ReportModal";
import ReportsWorkspace from "./features/reports/ReportsWorkspace";

import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  Download,
  FileText,
  Flag,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Search,
  ShieldCheck,
  Tags,
  Users,
  Warehouse,
  X,
  ClipboardList,
  type LucideIcon,
} from "lucide-react";

import "./App.css";
import "./features/notifications/Notifications.css";

type NavigationItem = {
  label: string;
  icon: LucideIcon;
  section: string;
  permission?: string;
  role?: string;
};

const navigationItems: NavigationItem[] = [
  { label: "Tổng quan", icon: LayoutDashboard, section: "Không gian làm việc", permission: "dashboard.read" },
  { label: "Danh mục", icon: Tags, section: "Quản lý vật phẩm", permission: "categories.read" },
  { label: "Vật phẩm", icon: Package, section: "Quản lý vật phẩm", permission: "items.read" },
  { label: "Mẫu vật phẩm", icon: Boxes, section: "Quản lý vật phẩm", permission: "items.read" },
  { label: "Nhập kho", icon: ArrowDownToLine, section: "Nghiệp vụ kho", permission: "receipts.read" },
  { label: "Kiểm tra đầu vào", icon: ClipboardCheck, section: "Nghiệp vụ kho", permission: "inspections.read" },
  { label: "Mẫu kiểm tra", icon: ClipboardList, section: "Nghiệp vụ kho", permission: "inspection_templates.read" },
  { label: "Duyệt nhập", icon: ShieldCheck, section: "Nghiệp vụ kho", permission: "receipts.read" },
  { label: "Xuất kho", icon: ArrowUpFromLine, section: "Nghiệp vụ kho", permission: "issues.read" },
  { label: "Duyệt xuất", icon: ShieldCheck, section: "Nghiệp vụ kho", permission: "issues.read" },
  { label: "Bàn giao", icon: FileText, section: "Nghiệp vụ kho", permission: "handovers.read" },
  { label: "Tồn kho", icon: Warehouse, section: "Theo dõi & báo cáo", permission: "inventory.read" },
  { label: "Báo cáo", icon: BarChart3, section: "Theo dõi & báo cáo", permission: "reports.read" },
  { label: "Người dùng", icon: Users, section: "Hệ thống", permission: "users.read" },
  { label: "Phân quyền", icon: ShieldCheck, section: "Hệ thống", permission: "roles.read" },
  { label: "Tình trạng hệ thống", icon: Activity, section: "Hệ thống" },
  { label: "Report từ người dùng", icon: ClipboardList, section: "Hệ thống", role: "DEVELOPER" },
];

const sections = [
  "Không gian làm việc",
  "Quản lý vật phẩm",
  "Nghiệp vụ kho",
  "Theo dõi & báo cáo",
  "Hệ thống",
];

const userGuides = [
  {
    title: "Quản trị hệ thống",
    description: "Tài khoản, vai trò và cấu hình nền",
    href: "/guides/quan-tri-he-thong.pdf",
  },
  {
    title: "Quản lý",
    description: "Theo dõi và duyệt nhập, xuất",
    href: "/guides/quan-ly.pdf",
  },
  {
    title: "Nhân viên kho",
    description: "Lập phiếu nhập, xuất và bàn giao",
    href: "/guides/nhan-vien-kho.pdf",
  },
  {
    title: "Nhân viên kiểm tra",
    description: "Kiểm tra vật phẩm đầu vào",
    href: "/guides/nhan-vien-kiem-tra.pdf",
  },
];

function App() {
  const [activePage, setActivePage] = useState("Tổng quan");
  const [searchQuery, setSearchQuery] = useState("");
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isReportOpen, setIsReportOpen] = useState(false);
  const user = useAuthStore((state) => state.user);
  const notifications = useNotifications(user?.id);
  const isInitializing = useAuthStore((state) => state.isInitializing);
  const initializationError = useAuthStore(
    (state) => state.initializationError,
  );
  const initializeAuth = useAuthStore((state) => state.initializeAuth);
  const logout = useAuthStore((state) => state.logout);
  const isRequestPending = useRequestStatus((state) => state.pendingCount > 0);
  const [selectedNotification, setSelectedNotification] =
    useState<NotificationItem | null>(null);
  const [notificationReturnPage, setNotificationReturnPage] =
    useState("Tổng quan");

  const permittedNavigationItems = useMemo(() => {
    const permissions = user?.permissions ?? [];
    const roles = user?.roles ?? [];
    return navigationItems.filter(
      (item) =>
        (!item.permission || permissions.includes(item.permission)) &&
        (!item.role ||
          roles.some((role) => role.toUpperCase() === item.role?.toUpperCase())),
    );
  }, [user?.permissions, user?.roles]);

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase("vi");

    if (!query) return permittedNavigationItems;

    return permittedNavigationItems.filter((item) =>
      item.label.toLocaleLowerCase("vi").includes(query),
    );
  }, [permittedNavigationItems, searchQuery]);

  const effectiveActivePage = permittedNavigationItems.some(
    (item) => item.label === activePage,
  ) ||
    activePage === "Trợ giúp" ||
    (activePage === "Chi tiết thông báo" && selectedNotification !== null)
    ? activePage
    : permittedNavigationItems[0]?.label ?? "Trợ giúp";
  const pageTitle = effectiveActivePage;

  const handleNavigate = (label: string) => {
    if (
      label !== "Trợ giúp" &&
      !permittedNavigationItems.some((item) => item.label === label)
    ) {
      return;
    }
    setActivePage(label);
    setSelectedNotification(null);
    setIsSidebarOpen(false);
    setIsProfileOpen(false);
    setIsNotificationOpen(false);
  };

  const isDashboard = effectiveActivePage === "Tổng quan";

  const handleOpenNotification = async (notification: NotificationItem) => {
    setNotificationReturnPage(
      effectiveActivePage === "Chi tiết thông báo"
        ? "Tổng quan"
        : effectiveActivePage,
    );
    setSelectedNotification(notification);
    setActivePage("Chi tiết thông báo");
    setIsNotificationOpen(false);

    if (!notification.isRead) {
      const markedAsRead = await notifications.markAsRead(notification.id);
      if (markedAsRead) {
        setSelectedNotification((current) =>
          current?.id === notification.id
            ? { ...current, isRead: true }
            : current,
        );
      }
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    const markedAsRead = await notifications.markAllAsRead();
    if (markedAsRead) {
      setSelectedNotification((current) =>
        current ? { ...current, isRead: true } : current,
      );
    }

    return markedAsRead;
  };

  const handleBackFromNotification = () => {
    setSelectedNotification(null);
    handleNavigate(notificationReturnPage);
  };

  useEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  if (isInitializing) {
    return (
      <div className="auth-loading-screen">
        <div className="login-spinner">
          <Boxes size={28} />
        </div>
        <strong>Đang xác thực phiên đăng nhập...</strong>
      </div>
    );
  }

  if (initializationError) {
    return (
      <div className="auth-error-screen">
        <ShieldCheck size={32} />
        <strong>Không thể xác minh phiên đăng nhập</strong>
        <p>{initializationError}</p>
        <button type="button" title="Kết nối lại để xác minh phiên làm việc" onClick={() => void initializeAuth()}>
          Thử kết nối lại
        </button>
        <button type="button" title="Thoát phiên hiện tại và quay về trang đăng nhập" onClick={logout}>
          Quay về đăng nhập
        </button>
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <div className="app-shell">
      <StainlessScene variant="app" />
      <div
        className={`sidebar-backdrop ${isSidebarOpen ? "is-visible" : ""}`}
        onClick={() => setIsSidebarOpen(false)}
        aria-hidden="true"
      />

      <aside className={`sidebar ${isSidebarOpen ? "is-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">
            <img className="brand-icon" src="/inoxdiepduong.svg" alt="" />
          </div>

          <div className="brand-copy">
            <span className="brand-name">INOXDIEPDUONG</span>
            <span className="brand-caption">Quản lý vật phẩm</span>
          </div>

          <button
            className="icon-button sidebar-close"
            type="button"
            title="Đóng thanh điều hướng"
            onClick={() => setIsSidebarOpen(false)}
            aria-label="Đóng menu"
          >
            <X size={19} />
          </button>
        </div>

        <div className="sidebar-search">
          <Search size={16} />
          <input
            type="search"
            placeholder="Tìm chức năng..."
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            aria-label="Tìm chức năng"
          />
        </div>

        <nav className="sidebar-nav" aria-label="Điều hướng chính">
          {sections.map((section) => {
            const items = filteredItems.filter(
              (item) => item.section === section,
            );

            if (items.length === 0) return null;

            return (
              <div className="nav-section" key={section}>
                <div className="nav-section-title">{section}</div>

                {items.map((item) => {
                  const Icon = item.icon;
                  const isActive = effectiveActivePage === item.label;

                  return (
                    <button
                      type="button"
                      key={item.label}
                      className={`nav-item ${isActive ? "is-active" : ""}`}
                      title={`Mở mục ${item.label}`}
                      onClick={() => handleNavigate(item.label)}
                      aria-current={isActive ? "page" : undefined}
                    >
                      <Icon size={18} strokeWidth={1.8} />
                      <span>{item.label}</span>
                      {isActive && <span className="active-indicator" />}
                    </button>
                  );
                })}
              </div>
            );
          })}

          {filteredItems.length === 0 && (
            <div className="nav-empty">Không tìm thấy chức năng phù hợp.</div>
          )}
        </nav>

        <div className="sidebar-bottom">
          <button
            type="button"
            className="nav-item"
            title="Xem hướng dẫn sử dụng hệ thống"
            onClick={() => handleNavigate("Trợ giúp")}
          >
            <CircleHelp size={18} strokeWidth={1.8} />
            <span>Trợ giúp</span>
          </button>

          <div className="sidebar-footer">
            <div className="system-status-dot" />
            <span>Giao diện quản trị</span>
            <span className="system-version">v1.0</span>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="icon-button mobile-menu-button"
              title="Mở thanh điều hướng"
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Mở menu"
            >
              <Menu size={21} />
            </button>

            <div className="breadcrumb">
              <span>INOXDIEPDUONG</span>
              <span className="breadcrumb-separator">/</span>
              <strong>{pageTitle}</strong>
            </div>
          </div>

          <div className="topbar-actions">
            {isRequestPending && (
              <div className="request-wait-indicator" role="status" aria-live="polite">
                <span className="request-wait-dot" />
                <span className="light-sweep">Đang xử lý</span>
              </div>
            )}
            <div className="topbar-search">
              <Search size={17} />
              <input
                type="search"
                placeholder="Tìm chức năng..."
                aria-label="Tìm chức năng"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
            </div>

            <div className="popover-wrapper">
              <button
                type="button"
                className={`icon-button notification-button ${
                  isNotificationOpen ? "is-pressed" : ""
                }`}
                title="Xem thông báo"
                aria-label={
                  notifications.unreadCount > 0
                    ? `Thông báo, ${notifications.unreadCount} chưa đọc`
                    : "Thông báo"
                }
                aria-expanded={isNotificationOpen}
                onClick={() => {
                  const willOpen = !isNotificationOpen;
                  setIsNotificationOpen(willOpen);
                  if (willOpen) {
                    void notifications.refreshNotifications();
                  }
                  setIsProfileOpen(false);
                }}
              >
                <Bell size={19} strokeWidth={1.8} />
                {notifications.unreadCount > 0 && (
                  <span className="notification-count" aria-hidden="true">
                    {notifications.unreadCount > 99
                      ? "99+"
                      : notifications.unreadCount}
                  </span>
                )}
              </button>

              {isNotificationOpen && (
                <NotificationsPanel
                  notifications={notifications.notifications}
                  unreadCount={notifications.unreadCount}
                  loading={notifications.loading}
                  error={notifications.error}
                  onOpen={(notification) =>
                    void handleOpenNotification(notification)
                  }
                  onMarkAsRead={notifications.markAsRead}
                  onMarkAllAsRead={handleMarkAllNotificationsRead}
                  onRetry={() =>
                    void notifications.refreshNotifications()
                  }
                />
              )}
            </div>

            <div className="popover-wrapper">
              <button
                type="button"
                className={`profile-trigger ${
                  isProfileOpen ? "is-pressed" : ""
                }`}
                title="Xem tài khoản và các tùy chọn"
                aria-expanded={isProfileOpen}
                onClick={() => {
                  setIsProfileOpen((value) => !value);
                  setIsNotificationOpen(false);
                }}
              >
                <span className="profile-avatar">
                  <Users size={17} />
                </span>
                <span className="profile-label">
                  <strong>{user.fullName}</strong>
                  <small>{user.roles.join(", ") || "Chưa có vai trò"}</small>
                </span>
                <ChevronDown size={15} />
              </button>

              {isProfileOpen && (
                <div className="popover-panel profile-panel">
                  <div className="profile-panel-heading">
                    <strong>{user.fullName}</strong>
                    <span>{user.email || user.username}</span>
                  </div>
                  <button
                    type="button"
                    className="popover-action"
                    title="Đăng xuất khỏi hệ thống"
                    onClick={logout}
                  >
                    <LogOut size={16} />
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="page-content">
          {effectiveActivePage === "Chi tiết thông báo" &&
          selectedNotification ? (
            <NotificationDetail
              notification={selectedNotification}
              error={notifications.error}
              onBack={handleBackFromNotification}
            />
          ) : isDashboard ? (
            <Dashboard />
          ) : effectiveActivePage === "Report từ người dùng" ? (
            <ReportsWorkspace />
          ) : effectiveActivePage === "Trợ giúp" ? (
            <section className="coming-soon help-page">
              <div className="coming-soon-icon"><CircleHelp size={25} strokeWidth={1.6} /></div>
              <span className="eyebrow">HƯỚNG DẪN SỬ DỤNG</span>
              <h1>Bắt đầu nhanh</h1>
              <p>Chọn công việc ở thanh bên trái. Nếu chưa rõ một nút dùng để làm gì, hãy rê chuột lên nút để xem hướng dẫn.</p>
              <div className="help-steps">
                <article><strong>1. Tìm mục cần làm</strong><span>Dùng thanh “Tìm chức năng” hoặc chọn một nhóm ở thanh bên.</span></article>
                <article><strong>2. Chọn thao tác</strong><span>Trong trang công việc, chọn việc bạn muốn làm trong danh sách.</span></article>
                <article><strong>3. Chọn phiếu hoặc vật phẩm</strong><span>Chọn một dòng trong danh sách rồi nhập thông tin được yêu cầu.</span></article>
                <article><strong>4. Kiểm tra trước khi lưu</strong><span>Đọc lại tên vật phẩm, số lượng và người nhận trước khi xác nhận.</span></article>
              </div>
              <section className="help-downloads" aria-labelledby="help-downloads-title">
                <div className="help-downloads-heading">
                  <h2 id="help-downloads-title">Tài liệu hướng dẫn theo bộ phận</h2>
                  <p>Mọi vai trò đều có thể tải cả bốn tài liệu để tìm hiểu các quy trình khác.</p>
                </div>
                <div className="help-download-grid">
                  {userGuides.map((guide) => (
                    <a
                      className="help-download-card"
                      href={guide.href}
                      download
                      key={guide.href}
                      title={`Tải hướng dẫn dành cho ${guide.title}`}
                    >
                      <span className="help-download-icon"><FileText size={19} /></span>
                      <span className="help-download-copy">
                        <strong>{guide.title}</strong>
                        <small>{guide.description}</small>
                      </span>
                      <Download className="help-download-action" size={18} />
                    </a>
                  ))}
                </div>
              </section>
            </section>
          ) : effectiveActivePage in apiWorkspaces ? (
            <ApiWorkspace key={effectiveActivePage} page={effectiveActivePage} />
          ) : (
            <section className="coming-soon">
              <div className="coming-soon-icon">
                <Activity size={25} strokeWidth={1.6} />
              </div>
              <span className="eyebrow">ĐANG PHÁT TRIỂN</span>
              <h1>{effectiveActivePage}</h1>
              <p>
                Chức năng này sẽ được triển khai trong các giai đoạn tiếp theo.
              </p>
              <button
                type="button"
                className="primary-button"
                title="Quay lại trang tổng quan"
                onClick={() => handleNavigate("Tổng quan")}
              >
                Quay lại tổng quan
              </button>
            </section>
          )}
        </div>
      </main>
      <button
        type="button"
        className="report-floating-trigger"
        title="Có gì đó sai sai???"
        aria-label="Gửi report cho developer"
        onClick={() => {
          setIsReportOpen(true);
          setIsNotificationOpen(false);
          setIsProfileOpen(false);
        }}
      >
        <Flag size={21} aria-hidden="true" />
      </button>
      {isReportOpen && (
        <ReportModal
          currentPage={effectiveActivePage}
          onClose={() => setIsReportOpen(false)}
        />
      )}
    </div>
  );
}

export default App;


