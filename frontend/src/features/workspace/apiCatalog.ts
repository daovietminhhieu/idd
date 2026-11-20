export type ApiMethod = "GET" | "POST" | "PATCH" | "PUT";

export interface ApiEndpoint {
  id: string;
  label: string;
  method: ApiMethod;
  path: string;
  description: string;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
}

export interface ApiWorkspaceConfig {
  title: string;
  description: string;
  listEndpointId: string;
  endpoints: ApiEndpoint[];
}

const endpoint = (
  id: string,
  label: string,
  method: ApiMethod,
  path: string,
  description: string,
  options: Pick<ApiEndpoint, "query" | "body"> = {},
): ApiEndpoint => ({ id, label, method, path, description, ...options });

const reportTo = new Date();
const reportFrom = new Date(reportTo);
reportFrom.setDate(reportTo.getDate() - 29);
const reportDate = (date: Date) => date.toISOString().slice(0, 10);

export const apiWorkspaces: Record<string, ApiWorkspaceConfig> = {
  "Danh mục": {
    title: "Danh mục",
    description: "Quản lý danh mục và trạng thái sử dụng.",
    listEndpointId: "categories.list",
    endpoints: [
      endpoint("categories.list", "Danh sách danh mục", "GET", "/categories", "Lấy danh sách có phân trang, tìm kiếm và lọc.", { query: { page: 1, limit: 20, status: "all" } }),
      endpoint("categories.detail", "Chi tiết danh mục", "GET", "/categories/:id", "Lấy một danh mục theo ID."),
      endpoint("categories.create", "Tạo danh mục", "POST", "/categories", "Tạo danh mục mới.", { body: { code: "VAN_PHONG_PHAM", name: "Văn phòng phẩm", description: null } }),
      endpoint("categories.update", "Cập nhật danh mục", "PATCH", "/categories/:id", "Cập nhật thông tin danh mục.", { body: { name: "Tên danh mục mới" } }),
      endpoint("categories.status", "Đổi trạng thái", "PATCH", "/categories/:id/status", "Bật hoặc tắt danh mục.", { body: { isActive: false } }),
    ],
  },
  "Vật phẩm": {
    title: "Vật phẩm",
    description: "Quản lý vật phẩm, phân loại, thuộc tính và chế độ theo dõi.",
    listEndpointId: "items.list",
    endpoints: [
      endpoint("items.list", "Danh sách vật phẩm", "GET", "/items", "Tìm kiếm, lọc và phân trang vật phẩm.", { query: { page: 1, limit: 20, status: "all" } }),
      endpoint("items.detail", "Chi tiết vật phẩm", "GET", "/items/:id", "Lấy thông tin vật phẩm theo ID."),
      endpoint("items.create", "Tạo vật phẩm", "POST", "/items", "Tạo một mã vật phẩm.", { body: { code: "TB-001", name: "Thiết bị mẫu", categoryId: null, templateId: null, trackingMode: "BULK", unit: "PCS", minStock: "0" } }),
      endpoint("items.update", "Cập nhật vật phẩm", "PATCH", "/items/:id", "Cập nhật thông tin vật phẩm.", { body: { name: "Tên vật phẩm mới" } }),
      endpoint("items.status", "Đổi trạng thái", "PATCH", "/items/:id/status", "Bật hoặc tắt vật phẩm.", { body: { isActive: false } }),
    ],
  },
  "Mẫu vật phẩm": {
    title: "Mẫu vật phẩm",
    description: "Định nghĩa thuộc tính và cách theo dõi cho các nhóm vật phẩm.",
    listEndpointId: "item-templates.list",
    endpoints: [
      endpoint("item-templates.list", "Danh sách mẫu", "GET", "/item-templates", "Lấy danh sách mẫu vật phẩm.", { query: { page: 1, limit: 20, status: "all" } }),
      endpoint("item-templates.detail", "Chi tiết mẫu", "GET", "/item-templates/:id", "Lấy mẫu vật phẩm theo ID."),
      endpoint("item-templates.create", "Tạo mẫu", "POST", "/item-templates", "Tạo mẫu vật phẩm.", { body: { code: "THIET_BI", name: "Thiết bị", trackingMode: "SERIALIZED", attributes: { fields: [] } } }),
      endpoint("item-templates.update", "Cập nhật mẫu", "PATCH", "/item-templates/:id", "Cập nhật cấu hình mẫu.", { body: { name: "Tên mẫu mới" } }),
      endpoint("item-templates.status", "Đổi trạng thái", "PATCH", "/item-templates/:id/status", "Bật hoặc tắt mẫu.", { body: { isActive: false } }),
    ],
  },
  "Nhập kho": {
    title: "Nhập kho",
    description: "Lập phiếu nhập, gửi kiểm tra và theo dõi tiến trình nhập.",
    listEndpointId: "receipts.list",
    endpoints: [
      endpoint("receipts.list", "Danh sách phiếu nhập", "GET", "/receipts", "Lấy danh sách phiếu nhập.", { query: { page: 1, limit: 20, status: "all" } }),
      endpoint("receipts.detail", "Chi tiết phiếu nhập", "GET", "/receipts/:id", "Lấy phiếu nhập và các dòng hàng."),
      endpoint("receipts.create", "Tạo phiếu nhập", "POST", "/receipts", "Tạo phiếu nhập nháp. Thay itemId bằng ID vật phẩm hợp lệ.", { body: { supplierName: "", referenceNo: "", note: "", lines: [{ itemId: "UUID_VAT_PHAM", expectedQty: "1", receivedQty: "1", unitPrice: null, serialAssets: [] }] } }),
      endpoint("receipts.update", "Cập nhật phiếu nhập", "PATCH", "/receipts/:id", "Cập nhật phiếu nhập nháp.", { body: { supplierName: "Nhà cung cấp", note: "" } }),
      endpoint("receipts.submit", "Gửi kiểm tra", "POST", "/receipts/:id/submit", "Gửi phiếu nhập sang bước kiểm tra."),
      endpoint("receipts.cancel", "Hủy phiếu nhập", "POST", "/receipts/:id/cancel", "Hủy phiếu nhập chưa bắt đầu kiểm tra."),
    ],
  },
  "Kiểm tra đầu vào": {
    title: "Kiểm tra đầu vào",
    description: "Bắt đầu phiên kiểm tra, lưu kết quả tiêu chí và hoàn tất kiểm tra.",
    listEndpointId: "inspections.pending",
    endpoints: [
      endpoint("inspections.pending", "Phiếu chờ kiểm tra", "GET", "/inspections/pending", "Danh sách phiếu nhập chờ kiểm tra."),
      endpoint("inspections.receipt-detail", "Chi tiết kiểm tra theo phiếu", "GET", "/inspections/receipts/:receiptId", "Lấy thông tin kiểm tra và vật phẩm của phiếu."),
      endpoint("inspections.start", "Bắt đầu kiểm tra", "POST", "/inspections/receipts/:receiptId/start", "Bắt đầu kiểm tra; thay các ID mẫu bằng ID hợp lệ.", { body: { templates: [{ itemId: "UUID_VAT_PHAM", templateId: "UUID_MAU_KIEM_TRA" }] } }),
      endpoint("inspections.detail", "Chi tiết phiên kiểm tra", "GET", "/inspections/:id", "Lấy thông tin phiên kiểm tra và kết quả."),
      endpoint("inspections.results", "Lưu kết quả", "PUT", "/inspections/:id/results", "Ghi kết quả các tiêu chí PASS, FAIL hoặc NOT_APPLICABLE.", { body: { results: [{ criterionId: "UUID_TIEU_CHI", result: "PASS", note: null }] } }),
      endpoint("inspections.complete", "Hoàn tất kiểm tra", "POST", "/inspections/:id/complete", "Hoàn tất phiên kiểm tra.", { body: { passedQty: "1", failedQty: "0", generalNote: "" } }),
    ],
  },
  "Mẫu kiểm tra": {
    title: "Mẫu kiểm tra",
    description: "Quản lý các mẫu tiêu chí dùng trong kiểm tra đầu vào.",
    listEndpointId: "inspection-templates.list",
    endpoints: [
      endpoint("inspection-templates.list", "Danh sách mẫu kiểm tra", "GET", "/inspection-templates", "Lấy danh sách mẫu.", { query: { page: 1, limit: 20, status: "all" } }),
      endpoint("inspection-templates.detail", "Chi tiết mẫu", "GET", "/inspection-templates/:id", "Lấy tiêu chí và thông tin mẫu."),
      endpoint("inspection-templates.create", "Tạo mẫu kiểm tra", "POST", "/inspection-templates", "Tạo mẫu với ít nhất một tiêu chí.", { body: { code: "KIEM_TRA_NGOAI_QUAN", name: "Kiểm tra ngoại quan", criteria: [{ code: "NGOAI_QUAN", name: "Ngoại quan", isRequired: true, sortOrder: 0 }] } }),
      endpoint("inspection-templates.update", "Cập nhật mẫu", "PATCH", "/inspection-templates/:id", "Cập nhật thông tin hoặc danh sách tiêu chí.", { body: { name: "Tên mẫu mới" } }),
      endpoint("inspection-templates.status", "Đổi trạng thái", "PATCH", "/inspection-templates/:id/status", "Bật hoặc tắt mẫu.", { body: { isActive: false } }),
    ],
  },
  "Duyệt nhập": {
    title: "Duyệt nhập",
    description: "Xem hàng chờ duyệt, phê duyệt toàn phần/một phần hoặc từ chối.",
    listEndpointId: "receipt-approvals.list",
    endpoints: [
      endpoint("receipt-approvals.list", "Phiếu chờ duyệt", "GET", "/receipt-approvals", "Danh sách phiếu nhập chờ duyệt."),
      endpoint("receipt-approvals.detail", "Chi tiết phiếu duyệt", "GET", "/receipt-approvals/:receiptId", "Lấy chi tiết và các dòng cần quyết định."),
      endpoint("receipt-approvals.approve", "Phê duyệt phiếu", "POST", "/receipt-approvals/:receiptId/approve", "Cung cấp receiptLineId và acceptedQty hoặc serialAssetIds.", { body: { lines: [{ receiptLineId: "UUID_DONG_PHIEU", acceptedQty: 1 }], comment: "" } }),
      endpoint("receipt-approvals.reject", "Từ chối phiếu", "POST", "/receipt-approvals/:receiptId/reject", "Từ chối phiếu và ghi lý do.", { body: { comment: "Lý do từ chối" } }),
    ],
  },
  "Xuất kho": {
    title: "Xuất kho",
    description: "Lập phiếu xuất, gửi duyệt và theo dõi trạng thái.",
    listEndpointId: "issues.list",
    endpoints: [
      endpoint("issues.list", "Danh sách phiếu xuất", "GET", "/issues", "Lấy danh sách phiếu xuất."),
      endpoint("issues.detail", "Chi tiết phiếu xuất", "GET", "/issues/:issueId", "Lấy phiếu xuất và các dòng hàng."),
      endpoint("issues.create", "Tạo phiếu xuất", "POST", "/issues", "Tạo phiếu xuất nháp. Thay itemId bằng ID vật phẩm hợp lệ.", { body: { recipientType: "EMPLOYEE", recipientName: "", recipientCode: "", recipientPhone: "", purpose: "", note: "", lines: [{ itemId: "UUID_VAT_PHAM", requestedQty: 1, serialAssetIds: [] }] } }),
      endpoint("issues.update", "Cập nhật phiếu xuất", "PATCH", "/issues/:issueId", "Cập nhật nội dung phiếu xuất nháp.", { body: { recipientType: "EMPLOYEE", recipientName: "", lines: [{ itemId: "UUID_VAT_PHAM", requestedQty: 1, serialAssetIds: [] }] } }),
      endpoint("issues.submit", "Gửi duyệt", "POST", "/issues/:issueId/submit", "Gửi phiếu xuất để phê duyệt."),
      endpoint("issues.cancel", "Hủy phiếu xuất", "POST", "/issues/:issueId/cancel", "Hủy phiếu xuất theo quy tắc trạng thái."),
    ],
  },
  "Duyệt xuất": {
    title: "Duyệt xuất",
    description: "Phê duyệt số lượng cấp phát hoặc từ chối phiếu xuất.",
    listEndpointId: "issue-approvals.list",
    endpoints: [
      endpoint("issue-approvals.list", "Phiếu chờ duyệt", "GET", "/issue-approvals", "Danh sách phiếu xuất chờ duyệt."),
      endpoint("issue-approvals.detail", "Chi tiết phiếu duyệt", "GET", "/issue-approvals/:issueId", "Lấy chi tiết và dòng xuất."),
      endpoint("issue-approvals.approve", "Phê duyệt phiếu", "POST", "/issue-approvals/:issueId/approve", "Cung cấp issueLineId và approvedQty hoặc serialAssetIds.", { body: { lines: [{ issueLineId: "UUID_DONG_PHIEU", approvedQty: 1 }], comment: "" } }),
      endpoint("issue-approvals.reject", "Từ chối phiếu", "POST", "/issue-approvals/:issueId/reject", "Từ chối phiếu và ghi lý do.", { body: { comment: "Lý do từ chối" } }),
    ],
  },
  "Bàn giao": {
    title: "Bàn giao",
    description: "Lập biên bản cho phiếu xuất đủ điều kiện và tra cứu các lần bàn giao.",
    listEndpointId: "handovers.eligible-issues",
    endpoints: [
      endpoint("handovers.eligible-issues", "Danh sách phiếu xuất", "GET", "/issues", "Chọn phiếu đã được duyệt để lập biên bản bàn giao."),
      endpoint("handovers.list", "Danh sách bàn giao", "GET", "/handovers", "Lấy danh sách biên bản bàn giao."),
      endpoint("handovers.detail", "Chi tiết bàn giao", "GET", "/handovers/:handoverId", "Lấy chi tiết biên bản."),
      endpoint("handovers.by-issue", "Tra cứu theo phiếu xuất", "GET", "/handovers/issue/:issueId", "Lấy biên bản gắn với một phiếu xuất."),
      endpoint("handovers.create", "Tạo bàn giao", "POST", "/handovers/issue/:issueId", "Lập biên bản bàn giao cho phiếu xuất.", { body: { handoverNote: "" } }),
    ],
  },
  "Tồn kho": {
    title: "Tồn kho",
    description: "Tra cứu số dư, lịch sử giao dịch và tài sản quản lý theo serial.",
    listEndpointId: "inventory.balances",
    endpoints: [
      endpoint("inventory.balances", "Số dư tồn kho", "GET", "/inventory/balances", "Danh sách số dư tồn kho.", { query: { page: 1, limit: 20 } }),
      endpoint("inventory.balance-item", "Tồn kho theo vật phẩm", "GET", "/inventory/balances/:itemId", "Tra cứu số dư của một vật phẩm."),
      endpoint("inventory.transactions", "Lịch sử giao dịch", "GET", "/inventory/transactions", "Lọc theo vật phẩm, loại giao dịch và khoảng ngày.", { query: { page: 1, limit: 20 } }),
      endpoint("inventory.transaction-detail", "Chi tiết giao dịch", "GET", "/inventory/transactions/:id", "Lấy một giao dịch kho."),
      endpoint("inventory.serial-assets", "Tài sản serial", "GET", "/inventory/serial-assets", "Danh sách tài sản có số serial.", { query: { page: 1, limit: 20 } }),
      endpoint("inventory.serial-detail", "Chi tiết tài sản serial", "GET", "/inventory/serial-assets/:id", "Lấy trạng thái và thông tin tài sản."),
      endpoint("inventory.serial-transactions", "Lịch sử tài sản serial", "GET", "/inventory/serial-assets/:id/transactions", "Lấy lịch sử giao dịch của tài sản."),
    ],
  },
  "Báo cáo": {
    title: "Báo cáo",
    description: "Báo cáo luân chuyển kho, tồn dưới định mức và trạng thái serial.",
    listEndpointId: "reports.low-stock",
    endpoints: [
      endpoint("reports.stock-movements", "Nhập - xuất - tồn", "GET", "/inventory/reports/stock-movements", "Báo cáo luân chuyển theo kỳ; bắt buộc ngày bắt đầu và kết thúc.", { query: { dateFrom: reportDate(reportFrom), dateTo: reportDate(reportTo) } }),
      endpoint("reports.low-stock", "Tồn kho dưới định mức", "GET", "/inventory/reports/low-stock", "Danh sách vật phẩm cần bổ sung.", { query: { page: 1, limit: 20 } }),
      endpoint("reports.serial-status", "Trạng thái tài sản serial", "GET", "/inventory/reports/serial-status", "Tổng hợp trạng thái tài sản theo serial."),
      endpoint("reports.dashboard-activity", "Hoạt động dashboard", "GET", "/inventory/reports/dashboard-activity", "Thống kê nhập/xuất theo ngày.", { query: { days: 30 } }),
    ],
  },
  "Người dùng": {
    title: "Người dùng",
    description: "Quản lý tài khoản, thông tin, trạng thái và vai trò.",
    listEndpointId: "users.list",
    endpoints: [
      endpoint("users.list", "Danh sách người dùng", "GET", "/users", "Tìm kiếm, lọc trạng thái và vai trò.", { query: { page: 1, limit: 20, status: "all" } }),
      endpoint("users.detail", "Chi tiết người dùng", "GET", "/users/:id", "Lấy thông tin tài khoản."),
      endpoint("users.create", "Tạo người dùng", "POST", "/users", "Tạo tài khoản mới; mật khẩu tối thiểu 12 ký tự.", { body: { username: "nguyen.van.a", email: null, password: "ThayBangMatKhau12", fullName: "Nguyễn Văn A", phone: null, status: "ACTIVE", roleIds: [] } }),
      endpoint("users.update", "Cập nhật người dùng", "PATCH", "/users/:id", "Cập nhật thông tin, trạng thái hoặc vai trò.", { body: { fullName: "Nguyễn Văn A", status: "ACTIVE", roleIds: [] } }),
    ],
  },
  "Phân quyền": {
    title: "Phân quyền",
    description: "Quản lý vai trò và quyền truy cập theo chức năng.",
    listEndpointId: "roles.list",
    endpoints: [
      endpoint("roles.list", "Danh sách vai trò", "GET", "/roles", "Lấy danh sách vai trò.", { query: { page: 1, limit: 20, status: "all" } }),
      endpoint("roles.permissions", "Danh sách quyền", "GET", "/roles/permissions", "Tra cứu toàn bộ quyền hoặc lọc theo module."),
      endpoint("roles.detail", "Chi tiết vai trò", "GET", "/roles/:id", "Lấy vai trò và quyền được gán."),
      endpoint("roles.create", "Tạo vai trò", "POST", "/roles", "Tạo vai trò; permissionIds là danh sách ID quyền.", { body: { code: "KHO_NHAN_VIEN", name: "Nhân viên kho", description: "", permissionIds: [] } }),
      endpoint("roles.update", "Cập nhật vai trò", "PATCH", "/roles/:id", "Cập nhật tên, mô tả hoặc trạng thái.", { body: { name: "Tên vai trò mới", isActive: true } }),
      endpoint("roles.replace-permissions", "Thay quyền vai trò", "PATCH", "/roles/:id/permissions", "Thay toàn bộ danh sách quyền được gán.", { body: { permissionIds: [] } }),
    ],
  },
  "Tình trạng hệ thống": {
    title: "Tình trạng hệ thống",
    description: "Kiểm tra khả năng kết nối máy chủ và cơ sở dữ liệu.",
    listEndpointId: "health.check",
    endpoints: [
      endpoint("health.check", "Kiểm tra dịch vụ", "GET", "/health", "Kiểm tra trạng thái API và database."),
    ],
  },
};

export const allApiEndpoints = Object.values(apiWorkspaces).flatMap(
  (workspace) => workspace.endpoints,
);
