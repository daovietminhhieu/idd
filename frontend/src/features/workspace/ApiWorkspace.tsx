import { lazy, Suspense, useState } from "react";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { Activity, Check, ChevronDown, CircleAlert, CircleHelp, LoaderCircle, Play, Plus, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";

import api from "../../lib/api";
import { useAuthStore } from "../../stores/auth";
import { apiWorkspaces, type ApiEndpoint } from "./apiCatalog";
import ShopeeProductDialog from "./ShopeeProductDialog";

import "./ApiWorkspace.css";

const ShopeeSalesInsights = lazy(() => import("./ShopeeSalesInsights"));

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function unwrapData(value: unknown): unknown {
  return isRecord(value) && "data" in value ? value.data : value;
}

function getServerErrorDetails(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return typeof value === "string" && value.trim() ? [value.trim()] : [];
  }

  return value.flatMap((entry) => {
    if (typeof entry === "string") return [entry];
    if (!isRecord(entry) || typeof entry.message !== "string") return [];

    const path = Array.isArray(entry.path)
      ? entry.path.map(String).join(".")
      : typeof entry.field === "string"
        ? entry.field
        : "";

    return [`${path ? `${path}: ` : ""}${entry.message}`];
  });
}

function getServerError(errorData: unknown) {
  if (!isRecord(errorData)) {
    return {
      message: typeof errorData === "string" ? errorData : "",
      code: "",
      details: [],
    };
  }

  const serverError = isRecord(errorData.error) ? errorData.error : errorData;
  const message =
    typeof serverError.message === "string"
      ? serverError.message
      : typeof errorData.message === "string"
        ? errorData.message
        : typeof errorData.error === "string"
          ? errorData.error
          : "";
  const code =
    typeof serverError.code === "string"
      ? serverError.code
      : typeof errorData.code === "string"
        ? errorData.code
        : "";
  const details = [
    ...getServerErrorDetails(serverError.details),
    ...getServerErrorDetails(serverError.issues),
    ...getServerErrorDetails(serverError.errors),
    ...getServerErrorDetails(errorData.errors),
  ];

  return { message, code, details: [...new Set(details)] };
}

function getErrorMessage(error: unknown): string {
  if (error instanceof AxiosError) {
    if (error.response) {
      const { message, code, details } = getServerError(error.response.data);
      const status = `HTTP ${error.response.status}`;
      const errorCode = code ? ` · ${code}` : "";
      const serverMessage = message || "Máy chủ không cung cấp nội dung lỗi.";
      const detailMessage =
        details.length > 0 ? `\n${details.join("\n")}` : "";

      return `${status}${errorCode}: ${serverMessage}${detailMessage}`;
    }

    return `Không nhận được phản hồi từ máy chủ: ${
      error.message || "không rõ nguyên nhân"
    }`;
  }

  return error instanceof Error ? error.message : "Đã xảy ra lỗi không xác định.";
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) {
    const parts = value
      .map((entry) => {
        if (entry == null) return "";
        if (typeof entry === "object") {
          const obj = entry as JsonRecord;
          const option = typeof obj.option === "string" ? obj.option.trim() : "";
          const price = typeof obj.price === "string" ? obj.price.trim() : "";
          if (option || price) return [option, price].filter(Boolean).join(": ");
          const name = typeof obj.name === "string" ? obj.name.trim() : "";
          if (name) return name;
          return "";
        }
        return String(entry).trim();
      })
      .filter(Boolean);
    return parts.length ? parts.join(" | ") : "—";
  }
  if (typeof value === "object") return "Nhiều thông tin";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (typeof value === "string") {
    const labels: Record<string, string> = {
      ACTIVE: "Đang hoạt động",
      INACTIVE: "Ngừng hoạt động",
      LOCKED: "Đã khóa",
      DRAFT: "Bản nháp",
      SUBMITTED: "Đã gửi",
      INSPECTING: "Đang kiểm tra",
      PENDING_APPROVAL: "Chờ duyệt",
      APPROVED: "Đã duyệt",
      PARTIALLY_APPROVED: "Duyệt một phần",
      REJECTED: "Đã từ chối",
      COMPLETED: "Hoàn tất",
      CANCELLED: "Đã hủy",
      BULK: "Theo số lượng",
      SERIALIZED: "Theo số sê-ri",
      EMPLOYEE: "Nhân viên",
      EXTERNAL: "Đối tác bên ngoài",
      PASS: "Đạt",
      FAIL: "Không đạt",
      NOT_APPLICABLE: "Không áp dụng",
      shopee: "Shopee",
    };
    return labels[value] ?? value;
  }
  return String(value);
}

function endpointPathParams(path: string): string[] {
  return Array.from(path.matchAll(/:([A-Za-z][A-Za-z0-9]*)/g), (match) => match[1]);
}

function getRecordId(record: JsonRecord): string {
  for (const key of ["id", "itemId", "receiptId", "issueId", "handoverId"]) {
    const value = record[key];
    if (typeof value === "string") return value;
  }
  if (isRecord(record.item) && typeof record.item.id === "string") {
    return record.item.id;
  }
  return "";
}

function getTargetRecordId(endpoint: ApiEndpoint, record: JsonRecord): string {
  const parameter = endpointPathParams(endpoint.path)[0];
  if (!parameter) return getRecordId(record);
  if (parameter === "itemId" && isRecord(record.item) && typeof record.item.id === "string") {
    return record.item.id;
  }
  if (parameter === "issueId" && isRecord(record.issue) && typeof record.issue.id === "string") {
    return record.issue.id;
  }
  if (parameter === "receiptId" && isRecord(record.receipt) && typeof record.receipt.id === "string") {
    return record.receipt.id;
  }
  const value = record[parameter];
  return typeof value === "string" ? value : getRecordId(record);
}

type ItemsView = "analytics" | "catalog";

function ItemsViewSelector({
  value,
  onChange,
}: {
  value: ItemsView;
  onChange: (view: ItemsView) => void;
}) {
  return (
    <nav className="workspace-items-views" aria-label="Không gian quản lý vật phẩm">
      <button
        type="button"
        className={value === "analytics" ? "is-active" : ""}
        aria-pressed={value === "analytics"}
        onClick={() => onChange("analytics")}
      >
        <strong>Phân tích &amp; đối soát</strong>
        <small>Chỉ số, biểu đồ và doanh thu</small>
      </button>
      <button
        type="button"
        className={value === "catalog" ? "is-active" : ""}
        aria-pressed={value === "catalog"}
        onClick={() => onChange("catalog")}
      >
        <strong>Danh mục &amp; thao tác</strong>
        <small>Danh sách gốc, tìm kiếm và quản lý</small>
      </button>
    </nav>
  );
}

function getRecordName(record: JsonRecord): string {
  if (isRecord(record.item)) {
    const itemCode = typeof record.item.code === "string" ? record.item.code : "";
    const itemName = typeof record.item.name === "string" ? record.item.name : "";
    if (itemCode || itemName) return [itemCode, itemName].filter(Boolean).join(" · ");
  }
  for (const key of ["code", "name", "fullName", "username", "serialNumber"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return "Mục đã chọn";
}

interface InspectionChoice {
  id: string;
  label: string;
  status: string;
}

function getInspectionChoices(record: JsonRecord | null): InspectionChoice[] {
  if (!record) return [];
  const choices: InspectionChoice[] = [];
  for (const line of getArray(record.lines)) {
    const item = isRecord(line.item) ? line.item : {};
    for (const inspection of getArray(line.inspections)) {
      if (typeof inspection.id === "string") {
        choices.push({
          id: inspection.id,
          label: `${String(item.name ?? "Vật phẩm")} · Lô hàng`,
          status: String(inspection.status ?? ""),
        });
      }
    }
    for (const asset of getArray(line.serialAssets)) {
      for (const inspection of getArray(asset.inspections)) {
        if (typeof inspection.id === "string") {
          choices.push({
            id: inspection.id,
            label: `${String(item.name ?? "Vật phẩm")} · ${String(asset.serialNumber ?? asset.code ?? "Thiết bị")}`,
            status: String(inspection.status ?? ""),
          });
        }
      }
    }
  }
  return choices;
}

interface RequestEditorProps {
  endpoint: ApiEndpoint;
  selectedRecord: JsonRecord | null;
  isPending: boolean;
  onExecute: (query: JsonRecord, body: JsonRecord | undefined, targetId?: string) => void;
}

function isComplexValue(value: unknown): boolean {
  return typeof value === "object" && value !== null;
}

const endpointPermissions: Record<string, readonly string[]> = {
  "categories.list": ["categories.read"],
  "categories.detail": ["categories.read"],
  "categories.create": ["categories.manage"],
  "categories.update": ["categories.manage"],
  "categories.status": ["categories.manage"],
  "items.list": ["items.read"],
  "items.detail": ["items.read"],
  "items.create": ["items.create"],
  "items.update": ["items.update"],
  "items.status": ["items.update"],
  "item-templates.list": ["items.read"],
  "item-templates.detail": ["items.read"],
  "item-templates.create": ["items.create"],
  "item-templates.update": ["items.update"],
  "item-templates.status": ["items.update"],
  "receipts.list": ["receipts.read"],
  "receipts.detail": ["receipts.read"],
  "receipts.create": ["receipts.create"],
  "receipts.update": ["receipts.update"],
  "receipts.submit": ["receipts.submit"],
  "receipts.cancel": ["receipts.update"],
  "inspections.pending": ["inspections.read"],
  "inspections.receipt-detail": ["inspections.read"],
  "inspections.start": ["inspections.perform"],
  "inspections.detail": ["inspections.read"],
  "inspections.results": ["inspections.perform"],
  "inspections.complete": ["inspections.perform"],
  "inspection-templates.list": ["inspection_templates.read"],
  "inspection-templates.detail": ["inspection_templates.read"],
  "inspection-templates.create": ["inspection_templates.manage"],
  "inspection-templates.update": ["inspection_templates.manage"],
  "inspection-templates.status": ["inspection_templates.manage"],
  "receipt-approvals.list": ["receipts.read"],
  "receipt-approvals.detail": ["receipts.read"],
  "receipt-approvals.approve": ["receipts.approve"],
  "receipt-approvals.reject": ["receipts.reject"],
  "issues.list": ["issues.read"],
  "issues.detail": ["issues.read"],
  "issues.create": ["issues.create"],
  "issues.update": ["issues.update"],
  "issues.submit": ["issues.submit"],
  "issues.cancel": ["issues.update"],
  "issue-approvals.list": ["issues.read"],
  "issue-approvals.detail": ["issues.read"],
  "issue-approvals.approve": ["issues.approve"],
  "issue-approvals.reject": ["issues.reject"],
  "handovers.eligible-issues": ["issues.read"],
  "handovers.list": ["handovers.read"],
  "handovers.detail": ["handovers.read"],
  "handovers.by-issue": ["handovers.read"],
  "handovers.create": ["handovers.create", "issues.execute"],
  "inventory.balances": ["inventory.read"],
  "inventory.balance-item": ["inventory.read"],
  "inventory.transactions": ["inventory.read"],
  "inventory.transaction-detail": ["inventory.read"],
  "inventory.serial-assets": ["inventory.read"],
  "inventory.serial-detail": ["inventory.read"],
  "inventory.serial-transactions": ["inventory.read"],
  "reports.stock-movements": ["reports.read"],
  "reports.low-stock": ["reports.read"],
  "reports.serial-status": ["reports.read"],
  "reports.dashboard-activity": ["reports.read"],
  "users.list": ["users.read"],
  "users.detail": ["users.read"],
  "users.create": ["users.create"],
  "users.update": ["users.update"],
  "roles.list": ["roles.read"],
  "roles.permissions": ["roles.read"],
  "roles.detail": ["roles.read"],
  "roles.create": ["roles.manage"],
  "roles.update": ["roles.manage"],
  "roles.replace-permissions": ["roles.manage"],
  "health.check": [],
};

function canUseEndpoint(endpoint: ApiEndpoint, permissions: string[]): boolean {
  const required = endpointPermissions[endpoint.id];
  return required !== undefined && (
    required.length === 0 || required.some((permission) => permissions.includes(permission))
  );
}

const fieldLabels: Record<string, string> = {
  code: "Mã",
  name: "Tên",
  description: "Mô tả",
  categoryId: "Danh mục",
  templateId: "Mẫu vật phẩm",
  trackingMode: "Cách quản lý",
  unit: "Đơn vị tính",
  minStock: "Mức tồn tối thiểu",
  supplierName: "Nhà cung cấp",
  referenceNo: "Số chứng từ",
  note: "Ghi chú",
  lines: "Danh sách vật phẩm",
  expectedQty: "Số lượng theo chứng từ",
  receivedQty: "Số lượng thực nhận",
  requestedQty: "Số lượng yêu cầu",
  unitPrice: "Đơn giá",
  serialAssets: "Số sê-ri",
  recipientType: "Loại người nhận",
  recipientName: "Người nhận",
  recipientCode: "Mã nhân viên",
  recipientPhone: "Số điện thoại",
  recipientAddress: "Địa chỉ",
  purpose: "Mục đích sử dụng",
  status: "Trạng thái",
  email: "Email",
  password: "Mật khẩu tạm thời",
  fullName: "Họ và tên",
  phone: "Số điện thoại",
  roleIds: "Vai trò",
  permissionIds: "Quyền được cấp",
  isActive: "Đang hoạt động",
  attributes: "Thông tin bổ sung",
  criteria: "Các mục cần kiểm tra",
  templates: "Mẫu kiểm tra cho từng vật phẩm",
  results: "Kết quả từng mục kiểm tra",
  acceptedQty: "Số lượng chấp nhận",
  approvedQty: "Số lượng duyệt",
  receiptLineId: "Dòng phiếu nhập",
  issueLineId: "Dòng phiếu xuất",
  comment: "Ý kiến xử lý",
  handoverNote: "Ghi chú bàn giao",
  passedQty: "Số lượng đạt",
  failedQty: "Số lượng không đạt",
  generalNote: "Nhận xét chung",
  days: "Số ngày thống kê",
  dateFrom: "Từ ngày",
  dateTo: "Đến ngày",
  search: "Tìm vật phẩm",
  source: "Nguồn",
  sourcePrice: "Giá",
  sourceOriginalPrice: "Giá gốc",
  sourceDiscount: "Giảm giá",
  sourceSold: "Đã bán",
  sourceRating: "Đánh giá",
  sourceRankTop: "TOP",
  sourceBadges: "Nhãn",
  sourceUrl: "Link nguồn",
  sourceProductId: "Mã sản phẩm",
  id: "ID vật phẩm",
  externalId: "Mã sản phẩm (Shopee)",
  totalQuantity: "Tổng số lượng",
  totalSold: "Tổng đã bán",
  optionCount: "Số biến thể",
  variants: "Biến thể",
  shopId: "Mã shop",
  extractedAt: "Thời điểm trích xuất",
};

const enumLabels: Record<string, Record<string, string>> = {
  trackingMode: { BULK: "Theo số lượng", SERIALIZED: "Theo số sê-ri" },
  recipientType: { EMPLOYEE: "Nhân viên", EXTERNAL: "Đối tác bên ngoài" },
  status: {
    all: "Tất cả trạng thái",
    active: "Đang hoạt động",
    inactive: "Ngừng hoạt động",
    ACTIVE: "Đang hoạt động",
    INACTIVE: "Ngừng hoạt động",
    LOCKED: "Đã khóa",
    DRAFT: "Bản nháp",
    SUBMITTED: "Đã gửi",
    INSPECTING: "Đang kiểm tra",
    PENDING_APPROVAL: "Chờ duyệt",
    APPROVED: "Đã duyệt",
    PARTIALLY_APPROVED: "Duyệt một phần",
    REJECTED: "Đã từ chối",
    COMPLETED: "Hoàn tất",
    CANCELLED: "Đã hủy",
  },
};

function friendlyDescription(description: string): string {
  return description
    .replace("Lấy danh sách có phân trang, tìm kiếm và lọc.", "Tìm, lọc và xem danh sách.")
    .replace("Lấy danh sách phiếu nhập.", "Xem các phiếu nhập và tình trạng xử lý.")
    .replace("Lấy danh sách phiếu xuất.", "Xem các phiếu xuất và tình trạng xử lý.")
    .replace("Lấy danh sách biên bản bàn giao.", "Xem các biên bản bàn giao đã lập.")
    .replace("Lấy danh sách vai trò.", "Xem các nhóm quyền đang được sử dụng.")
    .replace("Lấy danh sách mẫu.", "Xem các mẫu đang được sử dụng.")
    .replace("Thay itemId bằng ID vật phẩm hợp lệ.", "Chọn vật phẩm từ danh sách có sẵn.")
    .replace("Thay các ID mẫu bằng ID hợp lệ.", "Chọn phiếu và vật phẩm từ danh sách có sẵn.")
    .replace("Cung cấp receiptLineId và acceptedQty hoặc serialAssetIds.", "Chọn số lượng chấp nhận cho từng vật phẩm trong phiếu.")
    .replace("Cung cấp issueLineId và approvedQty hoặc serialAssetIds.", "Chọn số lượng duyệt cho từng vật phẩm trong phiếu.")
    .replace("permissionIds là danh sách ID quyền.", "Chọn các quyền cần cấp cho vai trò này.")
    .replaceAll("ID", "mã");
}

function getFieldLabel(key: string): string {
  return fieldLabels[key] ?? ({
    createdAt: "Ngày tạo",
    updatedAt: "Cập nhật lần cuối",
    submittedAt: "Ngày gửi",
    approvedAt: "Ngày duyệt",
    completedAt: "Ngày hoàn tất",
    trackingMode: "Cách quản lý",
    onHandQty: "Tồn thực tế",
    reservedQty: "Đang giữ",
    availableQty: "Có thể sử dụng",
    receivedQty: "Đã nhận",
    requestedQty: "Đã yêu cầu",
    approvedQty: "Đã duyệt",
    unitPrice: "Đơn giá",
    serialNumber: "Số sê-ri",
    isActive: "Đang hoạt động",
    fullName: "Họ và tên",
    username: "Tên đăng nhập",
    supplierName: "Nhà cung cấp",
    referenceNo: "Số chứng từ",
    recipientName: "Người nhận",
    purpose: "Mục đích",
    warehouse: "Kho",
    item: "Vật phẩm",
    category: "Danh mục",
    status: "Tình trạng",
    note: "Ghi chú",
    description: "Mô tả",
  } as Record<string, string>)[key] ?? key.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
}

function FieldHelp({ content }: { content: string }) {
  return (
    <span
      className="request-help-tooltip"
      tabIndex={0}
      role="img"
      aria-label={content}
      data-tooltip={content}
    >
      <CircleHelp size={14} aria-hidden="true" />
    </span>
  );
}

interface DocumentLine {
  itemId: string;
  expectedQty: string;
  receivedQty: string;
  requestedQty: string;
  unitPrice: string;
  note: string;
  serialNumbers: string;
  serialAssetIds: string[];
}

interface TemplateAttributeForm {
  label: string;
  type: "TEXT" | "NUMBER" | "BOOLEAN" | "DATE" | "SELECT";
  required: boolean;
  options: string;
}

function toAttributeKey(label: string): string {
  return label
    .trim()
    .toLocaleLowerCase("vi")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+(.)?/g, (_match, next: string | undefined) =>
      next ? next.toLocaleUpperCase("en-US") : "",
    )
    .replace(/^[^a-z]+/, "");
}

function initialStringValue(value: unknown, key: string): unknown {
  if (
    typeof value === "string" &&
    (value.startsWith("UUID_") ||
    ["code", "name", "username", "fullName", "password", "comment"].includes(key))
  ) {
    return "";
  }
  return value;
}

function getArray(value: unknown): JsonRecord[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

interface ShopeeVariantForm {
  option: string;
  price: string;
  discount: string;
  quantity: string;
  sold: string;
}

const shopeeShopNames: Record<string, string> = {
  "1855886966": "inoxdiepduong",
};

function extractShopeeIds(url: string): { shopId: string; productId: string } {
  const match = url.match(/-i\.(\d+)\.(\d+)/i);
  return match ? { shopId: match[1], productId: match[2] } : { shopId: "", productId: "" };
}

function formatDiscountedPrice(value: string, discountText: string): string {
  const text = value.trim();
  if (!text) return "";
  const discount = discountText.trim() ? Number(discountText) : 0;
  if (!Number.isFinite(discount) || discount < 0 || discount > 100) return "";
  const amounts = Array.from(text.matchAll(/\d[\d.,]*/g), ([amount]) =>
    Number(amount.replace(/\D/g, "")),
  ).filter((amount) => Number.isFinite(amount));
  if (amounts.length === 0) return "";
  return amounts
    .map((amount) => `${Math.round(amount * (1 - discount / 100)).toLocaleString("vi-VN")} ₫`)
    .join(" - ");
}

function variantHasValues(variant: ShopeeVariantForm): boolean {
  return Boolean(variant.option.trim() || variant.price.trim() || variant.discount.trim() || variant.quantity.trim() || variant.sold.trim());
}

function sumVariantField(variants: ShopeeVariantForm[], key: "quantity" | "sold"): number {
  return variants.reduce((total, variant) => {
    const value = Number(variant[key]);
    return total + (variant[key].trim() && Number.isFinite(value) ? value : 0);
  }, 0);
}

const blankLine: DocumentLine = {
  itemId: "",
  expectedQty: "",
  receivedQty: "",
  requestedQty: "",
  unitPrice: "",
  note: "",
  serialNumbers: "",
  serialAssetIds: [],
};

function RequestEditor({
  endpoint,
  selectedRecord,
  isPending,
  onExecute,
}: RequestEditorProps) {
  const isReceiptLineForm = endpoint.id === "receipts.create";
  const isIssueLineForm = ["issues.create", "issues.update"].includes(endpoint.id);
  const [queryValues, setQueryValues] = useState<JsonRecord>(() => ({
    ...(endpoint.query ?? {}),
  }));
  const [formValues, setFormValues] = useState<JsonRecord>(() => {
    const initial: JsonRecord = {};
    for (const [key, value] of Object.entries(endpoint.body ?? {})) {
      initial[key] =
        selectedRecord && selectedRecord[key] !== undefined
          ? selectedRecord[key]
          : initialStringValue(value, key);
    }
    return initial;
  });
  const [lines, setLines] = useState<DocumentLine[]>(() => {
    if (!isReceiptLineForm && !isIssueLineForm) return [blankLine];
    const existingLines = getArray(selectedRecord?.lines);
    if (existingLines.length === 0) return [blankLine];
    return existingLines.map((line) => ({
      itemId: String(line.itemId ?? (isRecord(line.item) ? line.item.id : "") ?? ""),
      expectedQty: String(line.expectedQty ?? "1"),
      receivedQty: String(line.receivedQty ?? "1"),
      requestedQty: String(line.requestedQty ?? "1"),
      unitPrice: String(line.unitPrice ?? ""),
      note: String(line.note ?? ""),
      serialNumbers: getArray(line.serialAssets)
        .map((asset) => String(asset.serialNumber ?? ""))
        .filter(Boolean)
        .join("\n"),
      serialAssetIds: getArray(line.serialAssets)
        .map((asset) => {
          const serialAsset = isRecord(asset.serialAsset) ? asset.serialAsset : asset;
          return typeof serialAsset.id === "string" ? serialAsset.id : "";
        })
        .filter(Boolean),
    }));
  });
  const [approvalQuantities, setApprovalQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      getArray(selectedRecord?.lines).map((line) => [
        String(line.id),
        "0",
      ]),
    ),
  );
  const [criteria, setCriteria] = useState<JsonRecord[]>([
    { code: "", name: "", isRequired: true, sortOrder: 0 },
  ]);
  const [templateFields, setTemplateFields] = useState<TemplateAttributeForm[]>([]);
  const [inspectionTemplates, setInspectionTemplates] = useState<Record<string, string>>({});
  const [attributeValues, setAttributeValues] = useState<JsonRecord>(() =>
    selectedRecord && isRecord(selectedRecord.attributes)
      ? selectedRecord.attributes
      : {},
  );
  const [shopeeUrl, setShopeeUrl] = useState("");
  const [shopeePrice, setShopeePrice] = useState("");
  const [shopeeDiscount, setShopeeDiscount] = useState("");
  const [shopeeRating, setShopeeRating] = useState("");
  const [shopeeQuantity, setShopeeQuantity] = useState("");
  const [shopeeSold, setShopeeSold] = useState("");
  const [shopeeVariants, setShopeeVariants] = useState<ShopeeVariantForm[]>([]);
  const inspectionChoices = getInspectionChoices(selectedRecord);
  const [inspectionId, setInspectionId] = useState(inspectionChoices[0]?.id ?? "");
  const [inspectionResults, setInspectionResults] = useState<Record<string, { result: string; note: string }>>({});
  const [editorError, setEditorError] = useState("");
  const itemsQuery = useQuery({
    queryKey: ["workspace-options", "items"],
    queryFn: async () => {
      const response = await api.get("/items", {
        params: { page: 1, limit: 100, status: "active" },
      });
      return unwrapData(response.data);
    },
    enabled: isReceiptLineForm || isIssueLineForm || endpoint.id === "inspections.start",
  });
  const categoriesQuery = useQuery({
    queryKey: ["workspace-options", "categories"],
    queryFn: async () => unwrapData((await api.get("/categories", { params: { page: 1, limit: 100 } })).data),
    enabled: Object.hasOwn(endpoint.body ?? {}, "categoryId"),
  });
  const itemTemplatesQuery = useQuery({
    queryKey: ["workspace-options", "item-templates"],
    queryFn: async () => unwrapData((await api.get("/item-templates", { params: { page: 1, limit: 100 } })).data),
    enabled: Object.hasOwn(endpoint.body ?? {}, "templateId"),
  });
  const itemTemplateDetailQuery = useQuery({
    queryKey: ["workspace-options", "item-template-detail", formValues.templateId],
    queryFn: async () =>
      unwrapData(
        (
          await api.get(
            `/item-templates/${encodeURIComponent(String(formValues.templateId))}`,
          )
        ).data,
      ),
    enabled:
      endpoint.id === "items.create" &&
      typeof formValues.templateId === "string" &&
      Boolean(formValues.templateId),
  });
  const rolesQuery = useQuery({
    queryKey: ["workspace-options", "roles"],
    queryFn: async () => unwrapData((await api.get("/roles", { params: { page: 1, limit: 100 } })).data),
    enabled: Object.hasOwn(endpoint.body ?? {}, "roleIds"),
  });
  const inspectionTemplatesQuery = useQuery({
    queryKey: ["workspace-options", "inspection-templates"],
    queryFn: async () => unwrapData((await api.get("/inspection-templates", { params: { page: 1, limit: 100 } })).data),
    enabled: endpoint.id === "inspections.start",
  });
  const permissionsQuery = useQuery({
    queryKey: ["workspace-options", "permissions"],
    queryFn: async () => unwrapData((await api.get("/roles/permissions")).data),
    enabled: Object.hasOwn(endpoint.body ?? {}, "permissionIds"),
  });
  const inspectionDetailQuery = useQuery({
    queryKey: ["workspace-options", "inspection-detail", inspectionId],
    queryFn: async () => unwrapData((await api.get(`/inspections/${encodeURIComponent(inspectionId)}`)).data),
    enabled:
      Boolean(inspectionId) &&
      ["inspections.detail", "inspections.results", "inspections.complete"].includes(endpoint.id),
  });

  const lookupRecords = (value: unknown) =>
    Array.isArray(value)
      ? value.filter(isRecord)
      : isRecord(value)
        ? getArray(value.items)
        : [];
  const items = lookupRecords(itemsQuery.data);
  const roleOptions = lookupRecords(rolesQuery.data);
  const serialAssetQueries = useQueries({
    queries: lines.map((line) => ({
      queryKey: ["workspace-options", "serial-assets", line.itemId],
      queryFn: async () => {
        const response = await api.get("/inventory/serial-assets", {
          params: { page: 1, limit: 100, itemId: line.itemId, status: "AVAILABLE" },
        });
        return lookupRecords(unwrapData(response.data));
      },
      enabled: isIssueLineForm && Boolean(line.itemId),
    })),
  });
  const inspectionTemplateOptions = lookupRecords(inspectionTemplatesQuery.data);
  const itemTemplateDetail = isRecord(itemTemplateDetailQuery.data)
    ? itemTemplateDetailQuery.data
    : null;
  const itemTemplateAttributes =
    itemTemplateDetail && isRecord(itemTemplateDetail.attributes)
      ? getArray(itemTemplateDetail.attributes.fields)
      : [];
  const isShopeeItemForm =
    endpoint.id === "items.create" &&
    itemTemplateDetail !== null &&
    itemTemplateDetail.code === "IMPORT_SHOPEE";
  const shopeeIds = extractShopeeIds(shopeeUrl);
  const activeShopeeVariants = shopeeVariants.filter(variantHasValues);
  const shopeeVariantData = activeShopeeVariants.map((variant) => {
    const discount = variant.discount.trim() || shopeeDiscount.trim();
    return {
      option: variant.option.trim(),
      disabled: false,
      price: formatDiscountedPrice(variant.price, discount),
      discount: discount ? `${discount}%` : "",
      stockText: variant.quantity.trim(),
      soldText: variant.sold.trim(),
    };
  });
  const shopeeVariantsJson = JSON.stringify(shopeeVariantData, null, 2);
  const shopeeCalculatedPrice = (() => {
    const variantPrices = activeShopeeVariants
      .map((variant) =>
        formatDiscountedPrice(
          variant.price,
          variant.discount.trim() || shopeeDiscount,
        ),
      )
      .filter(Boolean);
    return variantPrices.length > 0
      ? [...new Set(variantPrices)].join(" - ")
      : formatDiscountedPrice(shopeePrice, shopeeDiscount);
  })();
  const shopeeTotalQuantity = activeShopeeVariants.length > 0
    ? sumVariantField(activeShopeeVariants, "quantity")
    : Number(shopeeQuantity) || 0;
  const shopeeTotalSold = activeShopeeVariants.length > 0
    ? sumVariantField(activeShopeeVariants, "sold")
    : Number(shopeeSold) || 0;
  const inspectionDetail = isRecord(inspectionDetailQuery.data)
    ? inspectionDetailQuery.data
    : null;
  const inspectionCriteria = inspectionDetail && isRecord(inspectionDetail.template)
    ? getArray(inspectionDetail.template.criteria)
    : [];

  const getReceiptOrIssueLines = (): JsonRecord[] => getArray(selectedRecord?.lines);

  const updateFormValue = (key: string, value: unknown) =>
    setFormValues((previous) => ({ ...previous, [key]: value }));

  const buildLineBody = (): unknown[] =>
    lines.map((line) => {
      const item = items.find((option) => option.id === line.itemId);
      if (!item) throw new Error("Vui lòng chọn vật phẩm cho từng dòng.");

      const isSerialized = item.trackingMode === "SERIALIZED";
      const expectedQty = Number(isReceiptLineForm ? line.expectedQty : line.requestedQty);
      const actualQty = Number(isReceiptLineForm ? line.receivedQty : line.requestedQty);
      if (!Number.isFinite(expectedQty) || expectedQty <= 0 || !Number.isFinite(actualQty) || actualQty <= 0) {
        throw new Error(`Hãy nhập số lượng lớn hơn 0 cho "${String(item.name)}".`);
      }
      if (isReceiptLineForm) {
        const serialAssets = line.serialNumbers
          .split(/\r?\n/)
          .map((serialNumber) => serialNumber.trim())
          .filter(Boolean)
          .map((serialNumber) => ({ serialNumber }));
        if (isSerialized && serialAssets.length !== actualQty) {
          throw new Error(
            `Số sê-ri của "${String(item.name)}" phải bằng số lượng thực nhận.`,
          );
        }
        return {
          itemId: line.itemId,
          expectedQty,
          receivedQty: actualQty,
          ...(line.unitPrice ? { unitPrice: line.unitPrice } : {}),
          ...(line.note ? { note: line.note } : {}),
          ...(isSerialized ? { serialAssets } : {}),
        };
      }

      if (isSerialized && line.serialAssetIds.length !== actualQty) {
        throw new Error(
          `Hãy chọn đủ số sê-ri còn trong kho cho "${String(item.name)}".`,
        );
      }

      return {
        itemId: line.itemId,
        requestedQty: actualQty,
        serialAssetIds: line.serialAssetIds,
        ...(line.note ? { note: line.note } : {}),
      };
    });

  const buildBody = (): JsonRecord | undefined => {
    if (!endpoint.body) return undefined;
    const body: JsonRecord = {};
    for (const [key, value] of Object.entries(formValues)) {
      if (["lines", "roleIds", "permissionIds", "attributes", "criteria", "templates", "results"].includes(key)) continue;
      if (value !== "" && value !== null && value !== undefined) body[key] = value;
    }
    if (isReceiptLineForm || isIssueLineForm) body.lines = buildLineBody();
    if (endpoint.id === "users.create" || endpoint.id === "users.update") {
      body.roleIds = Array.isArray(formValues.roleIds) ? formValues.roleIds : [];
    }
    if (
      endpoint.id === "items.create" &&
      !isShopeeItemForm &&
      itemTemplateAttributes.length > 0
    ) {
      const attributes: JsonRecord = {};
      for (const field of itemTemplateAttributes) {
        const key = String(field.key ?? "");
        const value = attributeValues[key];
        if (field.required && (value === undefined || value === "" || value === null)) {
          throw new Error(`Vui lòng nhập thông tin “${String(field.label ?? key)}”.`);
        }
        if (value !== undefined && value !== "") attributes[key] = value;
      }
      body.attributes = attributes;
    }
    if (isShopeeItemForm) {
      if (!String(formValues.name ?? "").trim()) {
        throw new Error("Vui lòng nhập tên sản phẩm.");
      }
      const discount = shopeeDiscount.trim() ? Number(shopeeDiscount) : 0;
      if (!Number.isFinite(discount) || discount < 0 || discount > 100) {
        throw new Error("Giảm giá phải nằm trong khoảng từ 0 đến 100%.");
      }
      if (activeShopeeVariants.some((variant) => !variant.option.trim())) {
        throw new Error("Vui lòng nhập tên cho mỗi biến thể hoặc xóa dòng còn trống.");
      }
      const variants = activeShopeeVariants.map((variant) => {
        const variantDiscount = variant.discount.trim()
          ? Number(variant.discount)
          : discount;
        if (!Number.isFinite(variantDiscount) || variantDiscount < 0 || variantDiscount > 100) {
          throw new Error(`Giảm giá của biến thể “${variant.option.trim()}” phải từ 0 đến 100%.`);
        }
        return {
          option: variant.option.trim(),
          disabled: false,
          price: formatDiscountedPrice(variant.price, String(variantDiscount)),
          discount: `${variantDiscount}%`,
          stockText: variant.quantity.trim(),
          soldText: variant.sold.trim(),
        };
      });
      if (variants.length === 0 && (shopeeQuantity.trim() || shopeeSold.trim())) {
        variants.push({
          option: "Mặc định",
          disabled: false,
          price: "",
          discount: `${discount}%`,
          stockText: shopeeQuantity.trim(),
          soldText: shopeeSold.trim(),
        });
      }
      const variantsJson = JSON.stringify(variants);
      const parsedVariants: unknown = JSON.parse(variantsJson);
      if (!Array.isArray(parsedVariants)) {
        throw new Error("Không thể chuyển thông tin biến thể thành JSON.");
      }
      const attributes: JsonRecord = {
        source: "shopee",
        externalId: shopeeIds.productId,
        shopId: shopeeIds.shopId,
        name: String(formValues.name ?? "").trim(),
        priceText: shopeeCalculatedPrice,
        discount: shopeeDiscount.trim() ? `${discount}%` : "",
        soldText: String(shopeeTotalSold),
        rating: shopeeRating.trim(),
        url: shopeeUrl.trim(),
        optionCount: activeShopeeVariants.length,
        variants: variantsJson,
        extractedAt: new Date().toISOString(),
      };
      const shopName = shopeeShopNames[shopeeIds.shopId];
      if (shopName) attributes.sourceShop = shopName;
      body.attributes = attributes;
    }
    if (endpoint.id === "roles.create" || endpoint.id === "roles.replace-permissions") {
      body.permissionIds = Array.isArray(formValues.permissionIds)
        ? formValues.permissionIds
        : [];
    }
    if (endpoint.id === "inspection-templates.create") {
      const cleanCriteria = criteria
        .filter((criterion) => String(criterion.code ?? "").trim() && String(criterion.name ?? "").trim())
        .map((criterion, index) => ({ ...criterion, sortOrder: index }));
      if (cleanCriteria.length === 0) throw new Error("Hãy thêm ít nhất một mục cần kiểm tra.");
      body.criteria = cleanCriteria;
    }
    if (endpoint.id === "item-templates.create") {
      if (templateFields.some((field) => !field.label.trim())) {
        throw new Error("Hãy nhập tên cho mỗi thông tin đã thêm hoặc xóa dòng còn trống.");
      }
      const fields = templateFields.map((field) => {
          const label = field.label.trim();
          const key = toAttributeKey(label);
          if (!key) throw new Error("Tên trường phải bắt đầu bằng chữ cái.");
          if (label.length > 100 || key.length > 50) {
            throw new Error("Tên thông tin quá dài. Hãy rút gọn tên trường.");
          }
          if (field.type === "SELECT") {
            const options = field.options
              .split(",")
              .map((option) => option.trim())
              .filter(Boolean);
            if (options.length === 0) {
              throw new Error(`Hãy nhập các lựa chọn cho trường “${field.label}”.`);
            }
            if (options.some((option) => option.length > 150)) {
              throw new Error(`Một lựa chọn của trường “${field.label}” quá dài.`);
            }
            if (new Set(options).size !== options.length) {
              throw new Error(`Các lựa chọn của trường “${field.label}” không được trùng nhau.`);
            }
            return { key, label, type: field.type, required: field.required, options };
          }
          return { key, label, type: field.type, required: field.required };
        });
      if (new Set(fields.map((field) => field.key)).size !== fields.length) {
        throw new Error("Tên các trường cần khác nhau để tránh trùng lặp.");
      }
      body.attributes = { fields };
    }
    if (endpoint.id === "inspections.results") {
      if (inspectionCriteria.length === 0) {
        throw new Error("Hãy chọn một phiên kiểm tra trước khi lưu kết quả.");
      }
      if (
        inspectionCriteria.some(
          (criterion) =>
            criterion.isRequired &&
            !inspectionResults[String(criterion.id)]?.result,
        )
      ) {
        throw new Error("Hãy đánh giá tất cả các mục bắt buộc trước khi lưu.");
      }
      body.results = inspectionCriteria
        .filter((criterion) => inspectionResults[String(criterion.id)]?.result)
        .map((criterion) => ({
        criterionId: criterion.id,
        result: inspectionResults[String(criterion.id)].result,
        ...(inspectionResults[String(criterion.id)]?.note
          ? { note: inspectionResults[String(criterion.id)].note }
          : {}),
        }));
    }
    if (endpoint.id === "receipt-approvals.approve") {
      const approvalLines = getReceiptOrIssueLines();
      if (approvalLines.length === 0) throw new Error("Không tìm thấy vật phẩm trong phiếu đã chọn.");
      body.lines = approvalLines.map((line) => ({
        receiptLineId: line.id,
        ...(line.item && isRecord(line.item) && line.item.trackingMode === "SERIALIZED"
          ? {
              serialAssetIds: getArray(line.serialAssets)
                .filter((asset) =>
                  getArray(asset.inspections).some((inspection) => inspection.status === "PASSED"),
                )
                .map((asset) => asset.id),
            }
          : { acceptedQty: Number(approvalQuantities[String(line.id)] ?? 0) }),
      }));
      if (
        approvalLines.some(
          (line) =>
            isRecord(line.item) && line.item.trackingMode !== "SERIALIZED",
        ) &&
        approvalLines.some(
          (line) =>
            Number(approvalQuantities[String(line.id)] ?? 0) >
            Number(line.receivedQty ?? 0),
        )
      ) {
        throw new Error("Số lượng chấp nhận không được vượt quá số lượng thực nhận.");
      }
    }
    if (endpoint.id === "issue-approvals.approve") {
      const approvalLines = getReceiptOrIssueLines();
      if (approvalLines.length === 0) throw new Error("Không tìm thấy vật phẩm trong phiếu đã chọn.");
      body.lines = approvalLines.map((line) => ({
        issueLineId: line.id,
        ...(line.item && isRecord(line.item) && line.item.trackingMode === "SERIALIZED"
          ? {
              serialAssetIds: getArray(line.serialAssets)
                .map((entry) => (isRecord(entry.serialAsset) ? entry.serialAsset.id : entry.id))
                .filter((id) => typeof id === "string"),
            }
          : { approvedQty: Number(approvalQuantities[String(line.id)] ?? 0) }),
      }));
    }
    if (endpoint.id === "inspections.start") {
      const receiptLines = getReceiptOrIssueLines();
      if (receiptLines.length === 0) throw new Error("Phiếu này không có vật phẩm cần kiểm tra.");
      body.templates = receiptLines.map((line) => ({
        itemId: line.itemId,
        templateId: inspectionTemplates[String(line.itemId)] ?? "",
      }));
      if (receiptLines.some((line) => !inspectionTemplates[String(line.itemId)])) {
        throw new Error("Hãy chọn mẫu kiểm tra cho từng vật phẩm.");
      }
    }
    if (endpoint.id === "inspections.results" || endpoint.id === "inspections.complete") {
      if (!inspectionId) throw new Error("Hãy chọn một mục kiểm tra trong danh sách.");
    }
    const requiredFields: Record<string, string[]> = {
      "categories.create": ["code", "name"],
      "items.create": ["name"],
      "item-templates.create": ["code", "name"],
      "inspection-templates.create": ["code", "name"],
      "users.create": ["username", "password", "fullName"],
      "roles.create": ["code", "name"],
      "issues.create": ["recipientName"],
      "issues.update": ["recipientName"],
      "receipt-approvals.reject": ["comment"],
      "issue-approvals.reject": ["comment"],
    };
    const missing = (requiredFields[endpoint.id] ?? []).filter(
      (key) => !String(body[key] ?? "").trim(),
    );
    if (missing.length > 0) {
      throw new Error(`Vui lòng điền: ${missing.map(getFieldLabel).join(", ")}.`);
    }
    if (
      endpoint.method === "PATCH" &&
      !["categories.status", "items.status", "item-templates.status", "inspection-templates.status"].includes(endpoint.id) &&
      Object.keys(body).length === 0
    ) {
      throw new Error("Hãy nhập ít nhất một thông tin cần cập nhật.");
    }
    return body;
  };

  const showQueryFilters =
    endpoint.method === "GET" &&
    Object.keys(endpoint.query ?? {}).some((key) => !["page", "limit"].includes(key));

  return (
    <>
      {endpointPathParams(endpoint.path).length > 0 && (
        <div className="request-selection-hint">
          {selectedRecord
            ? endpoint.id.startsWith("inspections.") &&
              ["inspections.detail", "inspections.results", "inspections.complete"].includes(endpoint.id)
              ? "Chọn một mục kiểm tra bên dưới để tiếp tục."
              : `Đang thao tác với: ${getRecordName(selectedRecord)}`
            : "Hãy chọn một dòng trong danh sách bên dưới trước khi thực hiện thao tác này."}
        </div>
      )}
      {["inspections.detail", "inspections.results", "inspections.complete"].includes(endpoint.id) && (
        <label className="request-field">
          <span>Phiên kiểm tra <small>Chọn vật phẩm cần xem hoặc xử lý</small></span>
          <select className="request-input" value={inspectionId} onChange={(event) => setInspectionId(event.target.value)}>
            <option value="">Chọn mục kiểm tra</option>
            {inspectionChoices.map((inspection) => (
              <option key={inspection.id} value={inspection.id}>
                {inspection.label} · {formatCell(inspection.status)}
              </option>
            ))}
          </select>
        </label>
      )}
      {endpoint.id === "inspections.results" && inspectionCriteria.length > 0 && (
        <div className="inspection-results">
          <strong>Đánh giá từng mục</strong>
          {inspectionCriteria.map((criterion) => (
            <div className="inspection-result-row" key={String(criterion.id)}>
              <span>{String(criterion.name ?? "Mục kiểm tra")}{criterion.isRequired ? " · Bắt buộc" : ""}</span>
              <select
                className="request-input"
                value={inspectionResults[String(criterion.id)]?.result ?? ""}
                onChange={(event) =>
                  setInspectionResults((previous) => ({
                    ...previous,
                    [String(criterion.id)]: {
                      result: event.target.value,
                      note: previous[String(criterion.id)]?.note ?? "",
                    },
                  }))
                }
              >
                <option value="">Chọn kết quả</option>
                <option value="PASS">Đạt</option>
                <option value="FAIL">Không đạt</option>
                {!criterion.isRequired && <option value="NOT_APPLICABLE">Không áp dụng</option>}
              </select>
              <input
                className="request-input"
                placeholder="Ghi chú (không bắt buộc)"
                value={inspectionResults[String(criterion.id)]?.note ?? ""}
                onChange={(event) =>
                  setInspectionResults((previous) => ({
                    ...previous,
                    [String(criterion.id)]: {
                      result: previous[String(criterion.id)]?.result ?? "PASS",
                      note: event.target.value,
                    },
                  }))
                }
              />
            </div>
          ))}
        </div>
      )}
      {showQueryFilters && (
        <div className="request-form-grid">
          {Object.entries(queryValues)
            .filter(([key]) => !["page", "limit"].includes(key))
            .map(([key, value]) => (
              <label className="request-field" key={key}>
                <span>{getFieldLabel(key)}</span>
                {enumLabels[key] ? (
                  <select
                    className="request-input"
                    value={String(value)}
                    onChange={(event) =>
                      setQueryValues((previous) => ({ ...previous, [key]: event.target.value }))
                    }
                  >
                    {Object.entries(enumLabels[key]).map(([option, label]) => (
                      <option key={option} value={option}>{label}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    className="request-input"
                    type={key.startsWith("date") ? "date" : "search"}
                    value={String(value ?? "")}
                    onChange={(event) =>
                      setQueryValues((previous) => ({ ...previous, [key]: event.target.value }))
                    }
                  />
                )}
              </label>
            ))}
        </div>
      )}
      {endpoint.method !== "GET" && (
        <div className="request-field request-body-field">
          <div className="request-field-heading">
            <span>
              Thông tin cần điền
              {endpoint.id === "items.create" && (
                <FieldHelp content="Mã vật phẩm sẽ được hệ thống tự động tạo sau khi lưu thành công." />
              )}
            </span>
          </div>
          {endpoint.body && (
            <div className="request-form-grid">
              {Object.entries(endpoint.body).map(([key, initialValue]) => {
                if (key === "lines" && (isReceiptLineForm || isIssueLineForm)) {
                  return (
                    <div className="document-lines" key={key}>
                      <div className="document-lines-heading">
                        <div>
                          <strong>Vật phẩm trong phiếu</strong>
                          <small>Chọn vật phẩm, sau đó nhập số lượng.</small>
                        </div>
                        <button
                          type="button"
                          className="workspace-secondary-button"
                          title="Thêm một dòng vật phẩm vào phiếu"
                          onClick={() => setLines((previous) => [...previous, { ...blankLine }])}
                        >
                          <Plus size={14} /> Thêm vật phẩm
                        </button>
                      </div>
                      {lines.map((line, index) => {
                        const selectedItem = items.find((item) => item.id === line.itemId);
                        return (
                          <div className="document-line" key={index}>
                            <label className="request-field">
                              <span>Vật phẩm</span>
                              <select
                                className="request-input"
                                value={line.itemId}
                                onChange={(event) =>
                                  setLines((previous) =>
                                    previous.map((entry, rowIndex) =>
                                      rowIndex === index
                                        ? { ...entry, itemId: event.target.value }
                                        : entry,
                                    ),
                                  )
                                }
                              >
                                <option value="">Chọn vật phẩm</option>
                                {items.map((item) => (
                                  <option key={String(item.id)} value={String(item.id)}>
                                    {String(item.code ?? "")} · {String(item.name ?? "Vật phẩm")}
                                  </option>
                                ))}
                              </select>
                            </label>
                            {isReceiptLineForm && (
                              <label className="request-field">
                                <span>Số lượng theo chứng từ</span>
                                <input className="request-input" type="number" min="0.001" step="0.001" value={line.expectedQty} onChange={(event) => setLines((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, expectedQty: event.target.value } : entry))} />
                              </label>
                            )}
                            <label className="request-field">
                              <span>{isReceiptLineForm ? "Số lượng thực nhận" : "Số lượng yêu cầu"}</span>
                              <input className="request-input" type="number" min="0.001" step="0.001" value={isReceiptLineForm ? line.receivedQty : line.requestedQty} onChange={(event) => setLines((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, [isReceiptLineForm ? "receivedQty" : "requestedQty"]: event.target.value } : entry))} />
                            </label>
                            {isReceiptLineForm && (
                              <label className="request-field">
                                <span>Đơn giá <small>Không bắt buộc</small></span>
                                <input className="request-input" type="number" min="0" step="0.01" value={line.unitPrice} onChange={(event) => setLines((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, unitPrice: event.target.value } : entry))} />
                              </label>
                            )}
                            {isReceiptLineForm && selectedItem?.trackingMode === "SERIALIZED" && (
                              <label className="request-field request-field-complex">
                                <span>Số sê-ri <small>Mỗi dòng nhập một số sê-ri.</small></span>
                                <textarea className="request-textarea" rows={3} value={line.serialNumbers} onChange={(event) => setLines((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, serialNumbers: event.target.value } : entry))} />
                              </label>
                            )}
                            {isIssueLineForm && selectedItem?.trackingMode === "SERIALIZED" && (
                              <fieldset className="serial-asset-picker request-field-complex">
                                <legend>Chọn thiết bị theo số sê-ri</legend>
                                {serialAssetQueries[index]?.isLoading ? (
                                  <small>Đang tìm thiết bị còn trong kho...</small>
                                ) : serialAssetQueries[index]?.isError ? (
                                  <small className="request-editor-error">Không tải được danh sách thiết bị.</small>
                                ) : (
                                  lookupRecords(serialAssetQueries[index]?.data).map((asset) => {
                                    const id = String(asset.id);
                                    return (
                                      <label key={id}>
                                        <input
                                          type="checkbox"
                                          checked={line.serialAssetIds.includes(id)}
                                          onChange={(event) =>
                                            setLines((previous) =>
                                              previous.map((entry, rowIndex) =>
                                                rowIndex === index
                                                  ? {
                                                      ...entry,
                                                      serialAssetIds: event.target.checked
                                                        ? [...entry.serialAssetIds, id]
                                                        : entry.serialAssetIds.filter((assetId) => assetId !== id),
                                                    }
                                                  : entry,
                                              ),
                                            )
                                          }
                                        />
                                        {String(asset.serialNumber ?? asset.code ?? "Thiết bị")}
                                      </label>
                                    );
                                  })
                                )}
                                <small>Đã chọn {line.serialAssetIds.length} thiết bị; khớp với số lượng yêu cầu.</small>
                              </fieldset>
                            )}
                            <label className="request-field request-field-complex">
                              <span>Ghi chú cho vật phẩm <small>Không bắt buộc</small></span>
                              <input className="request-input" value={line.note} onChange={(event) => setLines((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, note: event.target.value } : entry))} />
                            </label>
                            {lines.length > 1 && (
                              <button type="button" className="document-line-remove" title="Xóa vật phẩm này khỏi phiếu" onClick={() => setLines((previous) => previous.filter((_entry, rowIndex) => rowIndex !== index))}>
                                <Trash2 size={15} /> Xóa dòng
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {itemsQuery.isLoading && <small className="request-help">Đang tải danh sách vật phẩm...</small>}
                      {itemsQuery.isError && <small className="request-editor-error">Không tải được danh sách vật phẩm.</small>}
                    </div>
                  );
                }
                if (key === "attributes" && endpoint.id === "item-templates.create") {
                  return (
                    <div className="request-template-attributes" key={key}>
                      <div className="document-lines-heading">
                        <div>
                          <strong>Thông tin riêng của mẫu</strong>
                          <small>Thêm các thông tin cần ghi nhận cho từng vật phẩm theo mẫu này.</small>
                        </div>
                        <button
                          type="button"
                          className="workspace-secondary-button"
                          title="Thêm một trường thông tin cho mẫu vật phẩm"
                          onClick={() =>
                            setTemplateFields((previous) => [
                              ...previous,
                              { label: "", type: "TEXT", required: false, options: "" },
                            ])
                          }
                        >
                          <Plus size={14} /> Thêm thông tin
                        </button>
                      </div>
                      {templateFields.map((field, index) => (
                        <div className="template-attribute-row" key={index}>
                          <label className="request-field">
                            <span>Tên thông tin</span>
                            <input
                              className="request-input"
                              value={field.label}
                              placeholder="Ví dụ: Màu sắc"
                              onChange={(event) =>
                                setTemplateFields((previous) =>
                                  previous.map((entry, rowIndex) =>
                                    rowIndex === index ? { ...entry, label: event.target.value } : entry,
                                  ),
                                )
                              }
                            />
                          </label>
                          <label className="request-field">
                            <span>Loại thông tin</span>
                            <select
                              className="request-input"
                              value={field.type}
                              onChange={(event) =>
                                setTemplateFields((previous) =>
                                  previous.map((entry, rowIndex) =>
                                    rowIndex === index
                                      ? {
                                          ...entry,
                                          type: (["TEXT", "NUMBER", "BOOLEAN", "DATE", "SELECT"] as const)
                                            .find((type) => type === event.target.value) ?? "TEXT",
                                        }
                                      : entry,
                                  ),
                                )
                              }
                            >
                              <option value="TEXT">Nội dung chữ</option>
                              <option value="NUMBER">Con số</option>
                              <option value="BOOLEAN">Có hoặc không</option>
                              <option value="DATE">Ngày tháng</option>
                              <option value="SELECT">Chọn từ danh sách</option>
                            </select>
                          </label>
                          {field.type === "SELECT" && (
                            <label className="request-field">
                              <span>Các lựa chọn <small>Phân cách bằng dấu phẩy</small></span>
                              <input
                                className="request-input"
                                value={field.options}
                                placeholder="Ví dụ: Đỏ, Xanh, Đen"
                                onChange={(event) =>
                                  setTemplateFields((previous) =>
                                    previous.map((entry, rowIndex) =>
                                      rowIndex === index ? { ...entry, options: event.target.value } : entry,
                                    ),
                                  )
                                }
                              />
                            </label>
                          )}
                          <label className="criteria-required">
                            <input
                              type="checkbox"
                              checked={field.required}
                              onChange={(event) =>
                                setTemplateFields((previous) =>
                                  previous.map((entry, rowIndex) =>
                                    rowIndex === index ? { ...entry, required: event.target.checked } : entry,
                                  ),
                                )
                              }
                            />
                            Bắt buộc điền
                          </label>
                          <button
                            type="button"
                            className="document-line-remove"
                            title="Xóa trường thông tin này"
                            onClick={() =>
                              setTemplateFields((previous) => previous.filter((_entry, rowIndex) => rowIndex !== index))
                            }
                          >
                            <Trash2 size={15} /> Xóa
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                }
                if (
                  isComplexValue(initialValue) &&
                  key !== "roleIds" &&
                  key !== "permissionIds"
                ) {
                  if (
                    key === "lines" &&
                    ["receipt-approvals.approve", "issue-approvals.approve"].includes(endpoint.id)
                  ) {
                    return (
                      <div className="approval-lines request-field-complex" key={key}>
                        <strong>Kiểm tra từng vật phẩm trong phiếu</strong>
                        {getReceiptOrIssueLines().map((line) => {
                          const item = isRecord(line.item) ? line.item : {};
                          const id = String(line.id ?? "");
                          const serialized = item.trackingMode === "SERIALIZED";
                          const maximum = Number(line.receivedQty ?? line.requestedQty ?? 0);
                          const eligibleSerials =
                            endpoint.id === "receipt-approvals.approve"
                              ? getArray(line.serialAssets).filter((asset) =>
                                  getArray(asset.inspections).some(
                                    (inspection) => inspection.status === "PASSED",
                                  ),
                                ).length
                              : getArray(line.serialAssets).length;
                          return (
                            <div className="approval-line" key={id}>
                              <span>{String(item.code ?? "")} · {String(item.name ?? "Vật phẩm")}</span>
                              {serialized ? (
                                <small>
                                  {eligibleSerials} thiết bị đủ điều kiện sẽ được chọn tự động.
                                </small>
                              ) : (
                                <label className="request-field">
                                  <span>
                                    {endpoint.id === "receipt-approvals.approve"
                                      ? "Số lượng chấp nhận"
                                      : "Số lượng duyệt"}
                                    <small>Tối đa {maximum} {String(item.unit ?? "")}</small>
                                  </span>
                                  <input
                                    className="request-input"
                                    type="number"
                                    min="0"
                                    max={maximum}
                                    step="0.001"
                                    value={approvalQuantities[id] ?? "0"}
                                    onChange={(event) =>
                                      setApprovalQuantities((previous) => ({
                                        ...previous,
                                        [id]: event.target.value,
                                      }))
                                    }
                                  />
                                </label>
                              )}
                            </div>
                          );
                        })}
                        {getReceiptOrIssueLines().length === 0 && (
                          <small className="request-editor-error">Không tìm thấy các vật phẩm trong phiếu. Hãy tải lại danh sách.</small>
                        )}
                      </div>
                    );
                  }
                  if (key === "criteria" && endpoint.id === "inspection-templates.create") {
                    return (
                      <div className="criteria-editor request-field-complex" key={key}>
                        <div className="document-lines-heading">
                          <div>
                            <strong>Các mục cần kiểm tra</strong>
                            <small>Ví dụ: ngoại quan, phụ kiện đi kèm, tình trạng hoạt động.</small>
                          </div>
                          <button
                            type="button"
                            className="workspace-secondary-button"
                            title="Thêm một mục kiểm tra vào mẫu"
                            onClick={() =>
                              setCriteria((previous) => [
                                ...previous,
                                { code: "", name: "", isRequired: true, sortOrder: previous.length },
                              ])
                            }
                          >
                            <Plus size={14} /> Thêm mục
                          </button>
                        </div>
                        {criteria.map((criterion, index) => (
                          <div className="criteria-row" key={index}>
                            <label className="request-field">
                              <span>Tên mục kiểm tra</span>
                              <input className="request-input" value={String(criterion.name ?? "")} onChange={(event) => setCriteria((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, name: event.target.value, code: event.target.value.toLocaleUpperCase("vi").replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "") } : entry))} />
                            </label>
                            <label className="criteria-required">
                              <input type="checkbox" checked={criterion.isRequired === true} onChange={(event) => setCriteria((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, isRequired: event.target.checked } : entry))} />
                              Bắt buộc kiểm tra
                            </label>
                            {criteria.length > 1 && <button type="button" className="document-line-remove" title="Xóa mục kiểm tra này" onClick={() => setCriteria((previous) => previous.filter((_entry, rowIndex) => rowIndex !== index))}><Trash2 size={15} /> Xóa mục</button>}
                          </div>
                        ))}
                      </div>
                    );
                  }
                  if (key === "templates" && endpoint.id === "inspections.start") {
                    return (
                      <div className="inspection-template-list request-field-complex" key={key}>
                        <strong>Chọn mẫu kiểm tra cho từng vật phẩm</strong>
                        {getReceiptOrIssueLines().map((line) => {
                          const item = isRecord(line.item) ? line.item : {};
                          const itemId = String(line.itemId ?? item.id ?? "");
                          return (
                            <label className="request-field" key={itemId}>
                              <span>{String(item.code ?? "")} · {String(item.name ?? "Vật phẩm")}</span>
                              <select className="request-input" value={inspectionTemplates[itemId] ?? ""} onChange={(event) => setInspectionTemplates((previous) => ({ ...previous, [itemId]: event.target.value }))}>
                                <option value="">Chọn mẫu kiểm tra</option>
                                {inspectionTemplateOptions.map((option) => <option key={String(option.id)} value={String(option.id)}>{String(option.code ?? "")} · {String(option.name ?? "")}</option>)}
                              </select>
                            </label>
                          );
                        })}
                      </div>
                    );
                  }
                  return (
                    <div className="request-advanced-notice request-field-complex" key={key}>
                      <span>{getFieldLabel(key)}</span>
                      <small>Để xử lý chính xác, hãy chọn phiếu hoặc vật phẩm liên quan trước. Trường này sẽ được thiết lập từ thông tin đã chọn.</small>
                    </div>
                  );
                }
                if (key === "categoryId" || key === "templateId") {
                  const options = lookupRecords(
                    key === "categoryId" ? categoriesQuery.data : itemTemplatesQuery.data,
                  );
                  return (
                    <label className="request-field" key={key}>
                      <span>
                        {getFieldLabel(key)}
                        <FieldHelp content="Trường này không bắt buộc; có thể để trống nếu chưa cần phân loại hoặc chưa chọn mẫu." />
                      </span>
                      <select className="request-input" value={String(formValues[key] ?? "")} onChange={(event) => updateFormValue(key, event.target.value || null)}>
                        <option value="">Không chọn</option>
                        {options.map((option) => <option key={String(option.id)} value={String(option.id)}>{String(option.code ?? "")} · {String(option.name ?? "")}</option>)}
                      </select>
                    </label>
                  );
                }
                if (key === "roleIds") {
                  const roles = roleOptions;
                  return (
                    <fieldset className="request-role-options request-field-complex" key={key}>
                      <legend>Vai trò cho tài khoản</legend>
                      {roles.map((role) => (
                        <label key={String(role.id)}>
                          <input type="checkbox" checked={Array.isArray(formValues.roleIds) && formValues.roleIds.includes(role.id)} onChange={(event) => {
                            const current = Array.isArray(formValues.roleIds) ? formValues.roleIds : [];
                            updateFormValue("roleIds", event.target.checked ? [...current, role.id] : current.filter((id) => id !== role.id));
                          }} />
                          {String(role.name ?? role.code ?? "Vai trò")}
                        </label>
                      ))}
                    </fieldset>
                  );
                }
                if (key === "permissionIds") {
                  const permissionData = permissionsQuery.data;
                  const permissionOptions = Array.isArray(permissionData)
                    ? permissionData.filter(isRecord)
                    : isRecord(permissionData)
                      ? Object.values(permissionData).flatMap((value) =>
                          Array.isArray(value) ? value.filter(isRecord) : [],
                        )
                      : [];
                  return (
                    <fieldset className="request-role-options request-field-complex" key={key}>
                      <legend>Chọn quyền cần cấp</legend>
                      {permissionOptions.map((permission) => (
                        <label key={String(permission.id)}>
                          <input type="checkbox" checked={Array.isArray(formValues.permissionIds) && formValues.permissionIds.includes(permission.id)} onChange={(event) => {
                            const current = Array.isArray(formValues.permissionIds) ? formValues.permissionIds : [];
                            updateFormValue("permissionIds", event.target.checked ? [...current, permission.id] : current.filter((id) => id !== permission.id));
                          }} />
                          {String(permission.name ?? permission.code ?? "Quyền")}
                        </label>
                      ))}
                    </fieldset>
                  );
                }

                if (typeof initialValue === "boolean") {
                  if (enumLabels[key]) {
                    return (
                      <label className="request-field" key={key}>
                        <span>{getFieldLabel(key)}</span>
                        <select className="request-input" value={String(formValues[key] ?? "")} onChange={(event) => updateFormValue(key, event.target.value)}>
                          {Object.entries(enumLabels[key]).map(([option, label]) => <option key={option} value={option}>{label}</option>)}
                        </select>
                      </label>
                    );
                  }

                  if (key === "trackingMode") {
                    return (
                      <label className="request-field" key={key}>
                        <span>
                          {getFieldLabel(key)}
                          <FieldHelp content="Không bắt buộc. Theo số lượng phù hợp với vật phẩm phổ thông; theo số sê-ri dùng để quản lý từng thiết bị. Mặc định là Theo số lượng." />
                        </span>
                        <select
                          className="request-input"
                          value={String(formValues[key] ?? "BULK")}
                          onChange={(event) => updateFormValue(key, event.target.value)}
                        >
                          <option value="BULK">Theo số lượng</option>
                          <option value="SERIALIZED">Theo số sê-ri</option>
                        </select>
                      </label>
                    );
                  }

                  return (
                    <label className="request-field" key={key}>
                      <span>{getFieldLabel(key)}</span>
                      <select
                        className="request-input"
                        value={String(formValues[key])}
                        onChange={(event) =>
                          setFormValues((values) => ({ ...values, [key]: event.target.value === "true" }))
                        }
                      >
                        <option value="true">Đang hoạt động</option>
                        <option value="false">Ngừng hoạt động</option>
                      </select>
                    </label>
                  );
                }

                return (
                  <label className="request-field" key={key}>
                    <span>
                      {getFieldLabel(key)}
                      {initialValue === null && (
                        <FieldHelp content="Trường này không bắt buộc; có thể để trống." />
                      )}
                    </span>
                    <input
                      className="request-input"
                      type={key === "password" ? "password" : typeof initialValue === "number" ? "number" : "text"}
                      value={String(formValues[key] ?? "")}
                      placeholder={typeof initialValue === "string" && ["code", "name", "username", "fullName"].includes(key) ? `Nhập ${getFieldLabel(key).toLocaleLowerCase("vi")}` : ""}
                      onChange={(event) =>
                        setFormValues((values) => ({
                          ...values,
                          [key]: typeof initialValue === "number" && event.target.value !== ""
                            ? Number(event.target.value)
                            : event.target.value,
                        }))
                      }
                    />
                  </label>
                );
              })}
              {endpoint.id === "items.create" &&
                Boolean(formValues.templateId) &&
                (itemTemplateDetailQuery.isLoading ? (
                  <small className="request-help">Đang tải các trường thông tin của mẫu...</small>
                ) : itemTemplateDetailQuery.isError ? (
                  <small className="request-editor-error">Không tải được thông tin mẫu. Vui lòng tải lại hoặc chọn mẫu khác.</small>
                ) : isShopeeItemForm ? (
                  <div className="request-template-attributes shopee-product-form">
                    <strong>
                      Thông tin sản phẩm Shopee
                      <FieldHelp content="Dán link Shopee để tự nhận diện mã shop và mã sản phẩm. Tổng số lượng và số đã bán được cộng từ các biến thể nếu có." />
                    </strong>
                    <label className="request-field shopee-product-full">
                      <span>
                        Link sản phẩm Shopee
                        <FieldHelp content="Dán URL sản phẩm Shopee. Mã shop và mã sản phẩm sẽ được trích xuất tự động nếu link có dạng chuẩn." />
                      </span>
                      <input
                        className="request-input"
                        type="url"
                        value={shopeeUrl}
                        placeholder="Dán link sản phẩm Shopee"
                        onChange={(event) => setShopeeUrl(event.target.value)}
                      />
                    </label>
                    <label className="request-field">
                      <span>
                        Mã shop
                        <FieldHelp
                          content={
                            shopeeShopNames[shopeeIds.shopId]
                              ? `Tự nhận diện từ link. Shop: ${shopeeShopNames[shopeeIds.shopId]}.`
                              : "Mã shop được nhận diện tự động từ link sản phẩm."
                          }
                        />
                      </span>
                      <input className="request-input" value={shopeeIds.shopId} readOnly />
                    </label>
                    <label className="request-field">
                      <span>
                        Mã sản phẩm
                        <FieldHelp content="Mã sản phẩm được nhận diện tự động từ link Shopee." />
                      </span>
                      <input className="request-input" value={shopeeIds.productId} readOnly />
                    </label>
                    <label className="request-field">
                      <span>Giá</span>
                      <input
                        className="request-input"
                        value={shopeePrice}
                        placeholder="Ví dụ: 24.000 hoặc 24.000 - 52.500"
                        onChange={(event) => setShopeePrice(event.target.value)}
                      />
                    </label>
                    <label className="request-field">
                      <span>
                        Giảm giá
                        <FieldHelp content="Nhập tỷ lệ giảm giá từ 0 đến 100%. Giá sau giảm sẽ được tính và lưu tự động." />
                      </span>
                      <input
                        className="request-input"
                        type="number"
                        min="0"
                        max="100"
                        step="0.1"
                        value={shopeeDiscount}
                        placeholder="0 - 100%"
                        onChange={(event) => setShopeeDiscount(event.target.value)}
                      />
                    </label>
                    <label className="request-field">
                      <span>Giá sau giảm</span>
                      <input className="request-input" value={shopeeCalculatedPrice} readOnly />
                    </label>
                    <label className="request-field">
                      <span>
                        Đánh giá
                        <FieldHelp content="Không bắt buộc; có thể để trống nếu chưa có thông tin đánh giá." />
                      </span>
                      <input
                        className="request-input"
                        value={shopeeRating}
                        onChange={(event) => setShopeeRating(event.target.value)}
                      />
                    </label>
                    <label className="request-field">
                      <span>
                        Tổng số lượng
                        <FieldHelp content="Nếu có biến thể, trường này tự cộng số lượng của từng biến thể. Nếu không, nhập tổng số lượng tại đây." />
                      </span>
                      <input
                        className="request-input"
                        type="number"
                        min="0"
                        step="1"
                        value={shopeeTotalQuantity}
                        readOnly={activeShopeeVariants.length > 0}
                        onChange={(event) => setShopeeQuantity(event.target.value)}
                      />
                    </label>
                    <label className="request-field">
                      <span>
                        Đã bán
                        <FieldHelp content="Nếu có biến thể, trường này tự cộng số đã bán của từng biến thể. Nếu không, nhập tổng số đã bán tại đây." />
                      </span>
                      <input
                        className="request-input"
                        type="number"
                        min="0"
                        step="1"
                        value={shopeeTotalSold}
                        readOnly={activeShopeeVariants.length > 0}
                        onChange={(event) => setShopeeSold(event.target.value)}
                      />
                    </label>
                    <div className="shopee-variants">
                      <div className="document-lines-heading">
                        <div>
                          <strong>
                            Biến thể
                            <FieldHelp content="Thêm tên, giá, số lượng và số đã bán cho mỗi lựa chọn của sản phẩm. Dữ liệu sẽ được chuyển thành JSON tự động." />
                          </strong>
                        </div>
                        <button
                          type="button"
                          className="workspace-secondary-button"
                          onClick={() => setShopeeVariants((previous) => [...previous, { option: "", price: "", discount: "", quantity: "", sold: "" }])}
                        >
                          <Plus size={14} /> Thêm biến thể
                        </button>
                      </div>
                      {shopeeVariants.map((variant, index) => (
                        <div className="shopee-variant-row" key={index}>
                          <label className="request-field">
                            <span>Tên biến thể</span>
                            <input
                              className="request-input"
                              value={variant.option}
                              onChange={(event) => setShopeeVariants((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, option: event.target.value } : entry))}
                            />
                          </label>
                          <label className="request-field">
                            <span>Giá</span>
                            <input
                              className="request-input"
                              type="number"
                              min="0"
                              step="1"
                              value={variant.price}
                              onChange={(event) => setShopeeVariants((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, price: event.target.value } : entry))}
                            />
                          </label>
                          <label className="request-field">
                            <span>Giảm giá (%)</span>
                            <input
                              className="request-input"
                              type="number"
                              min="0"
                              max="100"
                              step="0.1"
                              value={variant.discount}
                              onChange={(event) => setShopeeVariants((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, discount: event.target.value } : entry))}
                            />
                          </label>
                          <label className="request-field">
                            <span>Số lượng</span>
                            <input
                              className="request-input"
                              type="number"
                              min="0"
                              step="1"
                              value={variant.quantity}
                              onChange={(event) => setShopeeVariants((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, quantity: event.target.value } : entry))}
                            />
                          </label>
                          <label className="request-field">
                            <span>Đã bán</span>
                            <input
                              className="request-input"
                              type="number"
                              min="0"
                              step="1"
                              value={variant.sold}
                              onChange={(event) => setShopeeVariants((previous) => previous.map((entry, rowIndex) => rowIndex === index ? { ...entry, sold: event.target.value } : entry))}
                            />
                          </label>
                          <button
                            type="button"
                            className="document-line-remove"
                            title="Xóa biến thể"
                            onClick={() => setShopeeVariants((previous) => previous.filter((_entry, rowIndex) => rowIndex !== index))}
                          >
                            <Trash2 size={15} /> Xóa biến thể
                          </button>
                        </div>
                      ))}
                      <details className="shopee-json-preview">
                        <summary>JSON biến thể · tự kiểm tra khi lưu</summary>
                        <pre>{shopeeVariantsJson}</pre>
                      </details>
                    </div>
                  </div>
                ) : itemTemplateAttributes.length > 0 ? (
                  <div className="request-template-attributes">
                    <strong>Thông tin theo mẫu vật phẩm</strong>
                    <small>Điền những mục được đánh dấu bắt buộc.</small>
                    {itemTemplateAttributes.map((field) => {
                      const key = String(field.key ?? "");
                      const fieldType = String(field.type ?? "TEXT");
                      const label = String(field.label ?? key);
                      const required = field.required === true;
                      const options = Array.isArray(field.options)
                        ? field.options.filter((option): option is string => typeof option === "string")
                        : [];
                      return (
                        <label className="request-field" key={key}>
                          <span>{label}{required && <small>Bắt buộc</small>}</span>
                          {fieldType === "SELECT" ? (
                            <select className="request-input" value={String(attributeValues[key] ?? "")} onChange={(event) => setAttributeValues((previous) => ({ ...previous, [key]: event.target.value }))}>
                              <option value="">Chọn một mục</option>
                              {options.map((option) => <option key={option} value={option}>{option}</option>)}
                            </select>
                          ) : fieldType === "BOOLEAN" ? (
                            <select className="request-input" value={attributeValues[key] === undefined ? "" : String(attributeValues[key])} onChange={(event) => setAttributeValues((previous) => ({ ...previous, [key]: event.target.value === "" ? undefined : event.target.value === "true" }))}>
                              <option value="">Chọn câu trả lời</option>
                              <option value="true">Có</option>
                              <option value="false">Không</option>
                            </select>
                          ) : (
                            <input
                              className="request-input"
                              type={fieldType === "NUMBER" ? "number" : fieldType === "DATE" ? "date" : "text"}
                              value={String(attributeValues[key] ?? "")}
                              onChange={(event) => setAttributeValues((previous) => ({
                                ...previous,
                                [key]: fieldType === "NUMBER" && event.target.value !== ""
                                  ? Number(event.target.value)
                                  : event.target.value,
                              }))}
                            />
                          )}
                        </label>
                      );
                    })}
                  </div>
                ) : null)}
            </div>
          )}
        </div>
      )}
      {editorError && <span className="request-editor-error" role="alert">{editorError}</span>}
      <button
        type="button"
        className="workspace-run-button"
        onClick={() => {
          try {
            setEditorError("");
            const inspectionTarget =
              ["inspections.detail", "inspections.results", "inspections.complete"].includes(endpoint.id)
                ? inspectionId
                : undefined;
            const body = buildBody();
            const needsConfirmation =
              ["receipts.cancel", "issues.cancel", "receipt-approvals.reject", "issue-approvals.reject", "receipt-approvals.approve", "issue-approvals.approve"].includes(endpoint.id) ||
              (endpoint.id.endsWith(".status") && body?.isActive === false);
            if (
              needsConfirmation &&
              !window.confirm(
                endpoint.id.includes("reject")
                  ? "Bạn có chắc muốn từ chối phiếu này?"
                  : endpoint.id.includes("cancel")
                    ? "Bạn có chắc muốn hủy phiếu này?"
                    : endpoint.id.includes("approve")
                      ? "Bạn xác nhận các số lượng đã chọn là chính xác?"
                      : "Bạn có chắc muốn ngừng sử dụng mục này?",
              )
            ) {
              return;
            }
            onExecute(queryValues, body, inspectionTarget);
          } catch (error) {
            setEditorError(error instanceof Error ? error.message : "JSON không hợp lệ.");
          }
        }}
        disabled={
          isPending ||
          (endpointPathParams(endpoint.path).length > 0 &&
            (["inspections.detail", "inspections.results", "inspections.complete"].includes(endpoint.id)
              ? !inspectionId
              : !selectedRecord || !getTargetRecordId(endpoint, selectedRecord)))
        }
        title={`${endpoint.label}. ${friendlyDescription(endpoint.description)}`}
      >
        {isPending ? <LoaderCircle size={16} className="workspace-spin" /> : <Play size={15} />}
        {endpoint.method === "GET" ? "Xem kết quả" : endpoint.label}
      </button>
    </>
  );
}

function ApiWorkspace({ page }: { page: string }) {
  const workspace = apiWorkspaces[page];
  const permissions = useAuthStore((state) => state.user?.permissions ?? []);
  const availableEndpoints = workspace.endpoints.filter((endpoint) =>
    canUseEndpoint(endpoint, permissions),
  );
  const [endpointId, setEndpointId] = useState(workspace.listEndpointId);
  const [lastResponse, setLastResponse] = useState<{ endpointId: string; data: unknown } | null>(null);
  const [responseMessage, setResponseMessage] = useState("");
  const [requestError, setRequestError] = useState("");
  const [selectedRecord, setSelectedRecord] = useState<JsonRecord | null>(null);
  const [dialogItem, setDialogItem] = useState<JsonRecord | null>(null);
  const [itemsView, setItemsView] = useState<ItemsView>("analytics");
  const [pageNumber, setPageNumber] = useState(1);
  const [isExecuting, setIsExecuting] = useState(false);
  const [itemListSearch, setItemListSearch] = useState("");
  const queryClient = useQueryClient();

  const selectedEndpoint =
    availableEndpoints.find((item) => item.id === endpointId) ??
    availableEndpoints.find((item) => item.id === workspace.listEndpointId) ??
    availableEndpoints[0] ??
    workspace.endpoints[0];

  const listEndpoint =
    workspace.endpoints.find((item) => item.id === workspace.listEndpointId) ?? workspace.endpoints[0];

  const listQuery = useQuery({
    queryKey: ["workspace", page, listEndpoint.id, pageNumber],
    queryFn: async () => {
      const result = await api.get(listEndpoint.path, {
        params: { ...(listEndpoint.query ?? {}), page: pageNumber },
      });
      return result.data as unknown;
    },
    enabled:
      availableEndpoints.some((item) => item.id === listEndpoint.id) &&
      (page !== "Vật phẩm" || itemsView === "catalog"),
  });
  const isPending =
    isExecuting ||
    ((page !== "Vật phẩm" || itemsView === "catalog") && listQuery.isFetching);
  const isEndpointPending =
    isExecuting ||
    (selectedEndpoint.id === listEndpoint.id && listQuery.isFetching);
  const responseData =
    lastResponse?.endpointId === selectedEndpoint.id
      ? lastResponse.data
      : listQuery.data;
  const data = unwrapData(responseData);
  const records = Array.isArray(data) ? data.filter(isRecord) : [];
  const pagination =
    isRecord(responseData) && isRecord(responseData.pagination)
      ? responseData.pagination
      : null;
  const totalPages =
    pagination && typeof pagination.totalPages === "number"
      ? pagination.totalPages
      : 1;
  const totalCount =
    pagination && typeof pagination.total === "number"
      ? pagination.total
      : records.length;
  const hiddenColumns = new Set([
    "id",
    "itemId",
    "categoryId",
    "templateId",
    "createdById",
    "updatedById",
    "userId",
  ]);
  const displayRecord =
    isRecord(data)
      ? Object.entries(data).filter(
          ([key]) => !hiddenColumns.has(key) && !key.endsWith("Id"),
        )
      : [];
  const numericItemSearch = /^[\d.,\sđ₫]+$/i.test(itemListSearch.trim()) && /\d/.test(itemListSearch);
  const internalIdSearch = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(itemListSearch.trim());
  const itemListColumns = itemListSearch.trim()
    ? numericItemSearch
      ? ["sourcePrice", "sourceProductId", "shopId", "name", "code", "optionCount", "sourceSold", "sourceRating", "sourceBadges", "source", "isActive"]
      : internalIdSearch
        ? ["id", "name", "sourcePrice", "sourceProductId", "shopId", "code", "optionCount", "sourceSold", "sourceRating", "sourceBadges", "source", "isActive"]
        : ["name", "sourcePrice", "sourceProductId", "shopId", "code", "optionCount", "sourceSold", "sourceRating", "sourceBadges", "source", "isActive"]
    : ["code", "name", "sourcePrice", "optionCount", "sourceSold", "sourceRating", "sourceBadges", "source", "isActive"];

  const columns =
    page === "Vật phẩm" && selectedEndpoint.id === listEndpoint.id
      ? itemListColumns.filter((column) =>
          records.some((record) => {
            const value = record[column];
            return value !== undefined && value !== null && value !== "" && !(Array.isArray(value) && value.length === 0);
          }),
        )
      : Array.from(
          new Set(records.slice(0, 5).flatMap((record) => Object.keys(record))),
        )
          .filter((column) => !hiddenColumns.has(column) && !column.endsWith("Id"))
          .slice(0, 5);

  const executeEndpoint = async (
    query: JsonRecord,
    body: JsonRecord | undefined,
    targetId?: string,
  ) => {
    setIsExecuting(true);
    setRequestError("");
    setResponseMessage("");
    try {
      const selectedId =
        targetId ||
        (selectedRecord ? getTargetRecordId(selectedEndpoint, selectedRecord) : "");

      const path = selectedEndpoint.path.replace(/:([A-Za-z][A-Za-z0-9]*)/g, () => {
        if (!selectedId) {
          throw new Error("Hãy chọn một mục trong danh sách trước khi tiếp tục.");
        }
        return encodeURIComponent(selectedId);
      });

      const result = await api.request({
        method: selectedEndpoint.method,
        url: path,
        params: query,
        data: body,
      });
      if (selectedEndpoint.id === listEndpoint.id) {
        if (page === "Vật phẩm") {
          setItemListSearch(String(query.search ?? "").trim());
        }
        queryClient.setQueryData(
          ["workspace", page, listEndpoint.id, pageNumber],
          result.data,
        );
        setLastResponse(null);
      } else {
        setLastResponse({ endpointId: selectedEndpoint.id, data: result.data });
        await queryClient.invalidateQueries({
          queryKey: ["workspace", page, listEndpoint.id],
        });
      }
      setResponseMessage(`${selectedEndpoint.label} đã hoàn tất.`);
    } catch (error) {
      setRequestError(getErrorMessage(error));
    } finally {
      setIsExecuting(false);
    }
  };

  const selectRecord = (record: JsonRecord) => {
    setSelectedRecord(record);
    if (page === "Vật phẩm" && String(record.source ?? "").toLowerCase() === "shopee") {
      setDialogItem(record);
    }
  };

  const handleShopeeItemSaved = (item: JsonRecord) => {
    setSelectedRecord(item);
    setDialogItem(item);
    void queryClient.invalidateQueries({
      queryKey: ["workspace", page, listEndpoint.id],
    });
    void queryClient.invalidateQueries({ queryKey: ["shopee-sales-insights"] });
    void queryClient.invalidateQueries({ queryKey: ["shopee-sales-insights"] });
  };

  const handleShopeeItemDeleted = () => {
    setDialogItem(null);
    setSelectedRecord(null);
    void queryClient.invalidateQueries({
      queryKey: ["workspace", page, listEndpoint.id],
    });
    void queryClient.invalidateQueries({ queryKey: ["shopee-sales-insights"] });
  };

  const chooseEndpoint = (id: string) => {
    setEndpointId(id);
    if (id === listEndpoint.id) {
      setItemListSearch("");
      setLastResponse(null);
      void listQuery.refetch();
    }
  };

  const isListEndpoint = selectedEndpoint.id === listEndpoint.id;

  if (availableEndpoints.length === 0) {
    return (
      <section className="coming-soon permission-empty">
        <div className="coming-soon-icon"><ShieldCheck size={25} /></div>
        <h1>Chưa được cấp quyền</h1>
        <p>Tài khoản của bạn chưa được cấp quyền sử dụng chức năng này.</p>
      </section>
    );
  }

  return (
    <div className="workspace-page">
      <section className="page-heading workspace-heading">
        <div>
          <div className="eyebrow"><span className="eyebrow-dot" />QUẢN LÝ HỆ THỐNG</div>
          <h1>{workspace.title}</h1>
          <p className="page-description">{workspace.description}</p>
        </div>
        <div className={`workspace-connection ${isPending ? "is-pending" : ""}`} aria-live="polite">
          <span className="connection-dot" />
          {isPending ? "Đang tải thông tin..." : "Đã kết nối"}
        </div>
      </section>

      {page === "Vật phẩm" && itemsView === "analytics" && (
        <Suspense
          fallback={
            <section className="workspace-panel">
              <ItemsViewSelector value={itemsView} onChange={setItemsView} />
              Đang tải thống kê sản phẩm...
            </section>
          }
        >
          <ShopeeSalesInsights
            onEditProduct={setDialogItem}
            viewSelector={
              <ItemsViewSelector value={itemsView} onChange={setItemsView} />
            }
          />
        </Suspense>
      )}

      {(page !== "Vật phẩm" || itemsView === "catalog") && (
        <>
        <section className="workspace-panel">
        {page === "Vật phẩm" && (
          <ItemsViewSelector value={itemsView} onChange={setItemsView} />
        )}
        <div className="workspace-panel-heading">
          <div>
            <h2>{isListEndpoint ? "Thông tin hiện có" : selectedEndpoint.label}</h2>
            <p>{totalCount.toLocaleString("vi-VN")} mục</p>
          </div>
          <button type="button" className="workspace-refresh" title="Tải lại danh sách mới nhất" onClick={() => void listQuery.refetch()} disabled={isPending}>
            <RefreshCw size={15} className={isPending ? "workspace-spin" : ""} />
            Tải lại
          </button>
        </div>

        <div className="workspace-toolbar">
          <label className="endpoint-select-label" htmlFor="workspace-endpoint">Tôi muốn</label>
          <div className="endpoint-select-wrap">
            <select id="workspace-endpoint" title="Chọn việc bạn muốn thực hiện" value={endpointId} onChange={(event) => chooseEndpoint(event.target.value)}>
              {availableEndpoints.map((item) => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
            <ChevronDown size={16} aria-hidden="true" />
          </div>
        </div>
        <p className="endpoint-description">{friendlyDescription(selectedEndpoint.description)}</p>

        <div className="request-editor-grid">
          <RequestEditor
            key={`${selectedEndpoint.id}:${selectedRecord ? getRecordId(selectedRecord) : ""}`}
            endpoint={selectedEndpoint}
            selectedRecord={selectedRecord}
            isPending={isEndpointPending}
            onExecute={(query, body, targetId) => {
              void executeEndpoint(query, body, targetId);
            }}
          />
        </div>

        {(requestError || (selectedEndpoint.id === listEndpoint.id && listQuery.error)) && (
          <div className="workspace-feedback is-error" role="alert">
            <CircleAlert size={16} />
            <span>{requestError || getErrorMessage(listQuery.error)}</span>
          </div>
        )}
        {responseMessage && !requestError && (
          <div className="workspace-feedback is-success" role="status">
            <Check size={16} />
            <span>{responseMessage}</span>
          </div>
        )}

        <div className="workspace-results-heading">
          <div>
            <h3>{isListEndpoint ? "Danh sách" : "Thông tin trả về"}</h3>
            <p>{records.length ? `Đang hiển thị ${records.length} mục` : "Thông tin mới nhất"}</p>
          </div>
          {isPending && <Activity size={17} className="workspace-pending-icon" aria-label="Đang tải" />}
        </div>

        {records.length > 0 ? (
          <>
            <div className="workspace-table-scroll">
              <table className="workspace-table">
                <thead>
                  <tr>
                    {columns.map((column) => <th key={column}>{getFieldLabel(column)}</th>)}
                    <th aria-label="Thao tác" />
                  </tr>
                </thead>
                <tbody>
                  {records.map((record, index) => {
                    const rowId = typeof record.id === "string" ? record.id : `${index}`;
                    const isSelected = selectedRecord === record;
                    return (
                      <tr
                        key={rowId}
                        className={`${isSelected ? "is-selected" : ""}${page === "Vật phẩm" && String(record.source ?? "").toLowerCase() === "shopee" ? " shopee-clickable-row" : ""}`}
                        onClick={() => selectRecord(record)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            selectRecord(record);
                          }
                        }}
                        tabIndex={page === "Vật phẩm" && String(record.source ?? "").toLowerCase() === "shopee" ? 0 : undefined}
                        aria-label={page === "Vật phẩm" && String(record.source ?? "").toLowerCase() === "shopee" ? `Mở chi tiết ${String(record.name ?? "sản phẩm")}` : undefined}
                      >
                        {columns.map((column) => <td key={column} title={formatCell(record[column])}>{formatCell(record[column])}</td>)}
                        <td className="workspace-row-action">
                          <button
                            type="button"
                            title={`Mở ${getRecordName(record)}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              selectRecord(record);
                            }}
                          >
                            {isSelected ? <Check size={14} /> : null}
                            {page === "Vật phẩm" && String(record.source ?? "").toLowerCase() === "shopee"
                              ? "Chi tiết"
                              : isSelected
                                ? "Đã chọn"
                                : "Chọn"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {totalPages > 1 && (
              <div className="workspace-pagination">
                <span>Trang {pageNumber} / {totalPages}</span>
                <div>
                  <button type="button" title="Xem trang trước" disabled={pageNumber <= 1 || isPending} onClick={() => setPageNumber((value) => value - 1)}>Trước</button>
                  <button type="button" title="Xem trang tiếp theo" disabled={pageNumber >= totalPages || isPending} onClick={() => setPageNumber((value) => value + 1)}>Tiếp</button>
                </div>
              </div>
            )}
          </>
        ) : Array.isArray(data) ? (
          <div className="workspace-empty">
            <div className="workspace-empty-icon"><Activity size={20} /></div>
            <strong>Chưa có mục nào</strong>
            <span>Thay đổi điều kiện tìm kiếm hoặc tạo mục mới nếu bạn được cấp quyền.</span>
          </div>
        ) : displayRecord.length > 0 ? (
          <dl className="workspace-detail-list">
            {displayRecord.map(([key, value]) => (
              <div key={key}>
                <dt>{getFieldLabel(key)}</dt>
                <dd>
                  {isRecord(value)
                    ? Object.entries(value)
                        .filter(([nestedKey]) => !hiddenColumns.has(nestedKey) && !nestedKey.endsWith("Id"))
                        .map(([nestedKey, nestedValue]) => `${getFieldLabel(nestedKey)}: ${formatCell(nestedValue)}`)
                        .join(" · ") || "Có thông tin chi tiết"
                    : Array.isArray(value)
                      ? value.map((entry) => (isRecord(entry) ? getRecordName(entry) : formatCell(entry))).join(", ") || "Không có"
                      : formatCell(value)}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <div className="workspace-empty">
            <div className="workspace-empty-icon"><Activity size={20} /></div>
            <strong>{isPending ? "Đang tải dữ liệu..." : "Chưa có dữ liệu để hiển thị"}</strong>
            <span>{isPending ? "Đang tải thông tin..." : "Chọn một thao tác hoặc tải lại danh sách để xem thông tin."}</span>
          </div>
        )}
        </section>
        <p className="workspace-note">
          {selectedRecord && getRecordId(selectedRecord)
            ? `Đang chọn: ${getRecordName(selectedRecord)}`
            : "Chọn một mục trong danh sách để xem chi tiết hoặc tiếp tục xử lý."}
        </p>
        </>
      )}
      {dialogItem && (
        <ShopeeProductDialog
          key={String(dialogItem.id)}
          item={dialogItem}
          canEdit={permissions.includes("items.update")}
          onClose={() => setDialogItem(null)}
          onSaved={handleShopeeItemSaved}
          onDeleted={handleShopeeItemDeleted}
        />
      )}
    </div>
  );
}

export default ApiWorkspace;
