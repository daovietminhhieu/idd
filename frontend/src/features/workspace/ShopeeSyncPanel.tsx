import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Database, Download, FileJson, LoaderCircle, PackageSearch } from "lucide-react";

import api from "../../lib/api";

type JsonRecord = Record<string, unknown>;

type ShopeeProduct = {
  externalId?: string;
  name?: string;
  priceText?: string;
  price?: string | number;
  url?: string;
  imageUrl?: string;
  description?: string;
  category?: string;
  [key: string]: unknown;
};

type ShopeePayload = {
  source?: string;
  shop?: {
    username?: string;
    name?: string;
    url?: string;
    [key: string]: unknown;
  };
  products?: ShopeeProduct[];
  syncedAt?: string;
  [key: string]: unknown;
};

type ImportSummary = {
  total: number;
  created: number;
  updated: number;
  failed: number;
};

type ImportResultItem = {
  index: number;
  status: "created" | "updated" | "error";
  code?: string;
  itemId?: string;
  name: string;
  message?: string;
};

type ImportResponse = {
  source?: string;
  template?: { id: string; code: string; name: string };
  shop?: { name?: string | null; url?: string | null };
  syncedAt?: string;
  summary?: ImportSummary;
  results?: ImportResultItem[];
};

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function normalizePayload(value: unknown): ShopeePayload | null {
  if (Array.isArray(value)) {
    return { source: "shopee", products: value as ShopeeProduct[] };
  }
  const record = asRecord(value);
  if (!record) return null;
  if (Array.isArray(record.products)) {
    return record as ShopeePayload;
  }
  if (Array.isArray(record.results)) {
    return { ...record, source: "shopee", products: record.results as ShopeeProduct[] } as ShopeePayload;
  }
  // Allow single product object
  if (typeof record.name === "string") {
    return { source: "shopee", products: [record as ShopeeProduct] };
  }
  return null;
}

function getErrorMessage(error: unknown): string {
  const err = error as {
    response?: { data?: unknown; status?: number };
    message?: string;
  };
  const data = asRecord(err.response?.data);
  const serverError = asRecord(data?.error);
  const message =
    (typeof serverError?.message === "string" && serverError.message) ||
    (typeof data?.message === "string" && data.message) ||
    (typeof data?.error === "string" && data.error) ||
    err.message ||
    "Không thể đồng bộ dữ liệu.";
  const code =
    typeof serverError?.code === "string"
      ? serverError.code
      : typeof data?.code === "string"
        ? data.code
        : "";
  return code ? `${message} (${code})` : message;
}

const EXTRACTION_SCRIPT = `(async () => {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  // Cuộn để tải thêm sản phẩm (Shopee tải dần theo trang/cuộn).
  for (let i = 0; i < 30; i += 1) {
    window.scrollBy(0, window.innerHeight * 0.9);
    await sleep(700);
  }
  window.scrollTo(0, 0);
  await sleep(500);

  const anchors = Array.from(document.querySelectorAll('a[href*="-i."], a[href*="/product/"]'));
  const seen = new Set();
  const products = [];

  for (const anchor of anchors) {
    const href = anchor.href;
    if (!href || seen.has(href)) continue;

    const card =
      anchor.closest('[data-sqe="item"]') ||
      anchor.closest('[class*="shop-search-result-view__item"]') ||
      anchor.closest('li') ||
      anchor.closest('div') ||
      anchor;

    const textLines = (card.innerText || "")
      .split("\\n")
      .map((line) => line.trim())
      .filter(Boolean);

    const image = card.querySelector("img");
    const name =
      image?.alt?.trim() ||
      textLines.find(
        (line) =>
          line.length > 6 &&
          !/^₫/.test(line) &&
          !/^-\\d+%$/.test(line) &&
          !/^\\d+(\\.\\d+)?k?\\s*(đã bán|sold)?$/i.test(line) &&
          !/^(Yêu thích|Mall|Flash Sale)$/i.test(line),
      ) ||
      "";

    if (!name) continue;
    seen.add(href);

    const priceText = textLines.find((line) => /₫/.test(line)) || "";
    const idMatch = href.match(/-i\\.(\\d+)\\.(\\d+)/) || href.match(/\\/product\\/\\d+\\/(\\d+)/);
    const externalId = idMatch ? (idMatch[2] || idMatch[1] || "") : "";

    products.push({
      externalId,
      name,
      priceText,
      url: href,
      imageUrl: image?.currentSrc || image?.src || "",
    });
  }

  const shopName =
    document.querySelector(".section-seller-overview-horizontal__portrait-name")?.textContent?.trim() ||
    document.querySelector("h1")?.textContent?.trim() ||
    "Inox Diệp Dương";

  const payload = {
    source: "shopee",
    shop: {
      username: "diepduonginox",
      name: shopName,
      url: location.origin + location.pathname,
    },
    products,
    syncedAt: new Date().toISOString(),
  };

  const json = JSON.stringify(payload, null, 2);
  console.log("Shopee extracted payload:", payload);
  try { await navigator.clipboard.writeText(json); } catch {}
  return json;
})();`;

export default function ShopeeSyncPanel() {
  const [rawJson, setRawJson] = useState("");
  const [payload, setPayload] = useState<ShopeePayload | null>(null);
  const [parseError, setParseError] = useState("");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [importResult, setImportResult] = useState<ImportResponse | null>(null);
  const [showScript, setShowScript] = useState(false);

  const products = useMemo(() => payload?.products ?? [], [payload]);

  const handleParse = () => {
    setParseError("");
    setImportResult(null);
    setImportError("");
    try {
      const parsed = JSON.parse(rawJson);
      const normalized = normalizePayload(parsed);
      if (!normalized || !normalized.products || normalized.products.length === 0) {
        throw new Error(
          "Không tìm thấy danh sách sản phẩm. Cần JSON có trường products (mảng) hoặc một mảng sản phẩm.",
        );
      }
      setPayload(normalized);
    } catch (error) {
      setPayload(null);
      setParseError(
        error instanceof Error ? error.message : "JSON không hợp lệ.",
      );
    }
  };

  const handleImport = async () => {
    if (!payload || products.length === 0) {
      setImportError("Chưa có dữ liệu hợp lệ để nhập.");
      return;
    }

    setImporting(true);
    setImportError("");
    setImportResult(null);
    try {
      const response = await api.post("/items/import/shopee", {
        source: "shopee",
        shop: payload.shop ?? { username: "diepduonginox" },
        products,
        syncedAt: payload.syncedAt,
      });
      const data = (asRecord(response.data)?.data ?? response.data) as ImportResponse;
      setImportResult(data);
    } catch (error) {
      setImportError(getErrorMessage(error));
    } finally {
      setImporting(false);
    }
  };

  const handleLoadFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    setRawJson(text);
    setParseError("");
    setImportResult(null);
    setImportError("");
  };

  return (
    <section className="workspace-panel shopee-sync-panel" aria-label="Đồng bộ dữ liệu từ Shopee">
      <div className="workspace-panel-heading">
        <div>
          <h2>Đồng bộ từ Shopee</h2>
          <p>
            Tải và hiển thị dữ liệu sản phẩm trích xuất từ trang Shopee (không dùng Shopee API), sau đó nhập vào kho dữ liệu local.
            Mỗi vật phẩm được gắn thuộc tính nguồn <strong>shopee</strong> để phân biệt với các nguồn khác.
          </p>
        </div>
      </div>

      <div className="shopee-sync-grid">
        <div className="shopee-sync-column">
          <label className="request-field request-body-field">
            <div className="request-field-heading">
              <span>Dữ liệu Shopee (JSON)</span>
              <small>Dán JSON đã trích xuất hoặc tải từ tệp</small>
            </div>
            <textarea
              className="request-input request-textarea shopee-json-input"
              value={rawJson}
              onChange={(event) => setRawJson(event.target.value)}
              placeholder='{"source":"shopee","shop":{"username":"diepduonginox"},"products":[{"name":"...","priceText":"₫...","url":"...","imageUrl":"...","externalId":"..."}]}'
              rows={10}
              spellCheck={false}
            />
          </label>

          <div className="shopee-sync-actions">
            <label className="workspace-secondary-button shopee-file-button" title="Chọn tệp JSON chứa dữ liệu Shopee đã trích xuất">
              <FileJson size={15} />
              Chọn tệp JSON
              <input
                type="file"
                accept=".json,application/json,text/plain"
                onChange={(event) => void handleLoadFile(event.target.files?.[0] ?? null)}
              />
            </label>
            <button
              type="button"
              className="workspace-secondary-button"
              title="Phân tích và hiển thị danh sách sản phẩm từ dữ liệu JSON"
              onClick={handleParse}
              disabled={!rawJson.trim()}
            >
              <PackageSearch size={15} />
              Tải và hiển thị
            </button>
            <button
              type="button"
              className="workspace-primary-button"
              title="Nhập các sản phẩm Shopee đang hiển thị vào hệ thống local"
              onClick={() => void handleImport()}
              disabled={importing || products.length === 0}
            >
              {importing ? <LoaderCircle size={15} className="workspace-spin" /> : <Database size={15} />}
              {importing ? "Đang nhập..." : "Nhập vào hệ thống"}
            </button>
          </div>

          {parseError ? (
            <div className="workspace-feedback is-error" role="alert">
              <AlertCircle size={16} />
              <span>{parseError}</span>
            </div>
          ) : null}
          {importError ? (
            <div className="workspace-feedback is-error" role="alert">
              <AlertCircle size={16} />
              <span>{importError}</span>
            </div>
          ) : null}
          {importResult?.summary ? (
            <div className="workspace-feedback is-success" role="status">
              <CheckCircle2 size={16} />
              <span>
                Đã xử lý {importResult.summary.total} sản phẩm: tạo mới {importResult.summary.created}, cập nhật {importResult.summary.updated}, lỗi {importResult.summary.failed}.
                {importResult.template ? ` (Mẫu nguồn: ${importResult.template.code})` : ""}
              </span>
            </div>
          ) : null}

          <div className="shopee-extract-help">
            <button
              type="button"
              className="workspace-secondary-button"
              title="Hiện hoặc ẩn mã trích xuất dữ liệu từ trang Shopee"
              onClick={() => setShowScript((value) => !value)}
            >
              <Download size={15} />
              {showScript ? "Ẩn mã trích xuất" : "Mã trích xuất từ trang Shopee"}
            </button>
            {showScript ? (
              <div className="shopee-script-block">
                <p>
                  Đăng nhập Shopee, mở trang shop (ví dụ <code>https://shopee.vn/diepduonginox</code>) và tab <strong>Tất cả sản phẩm</strong>,
                  mở DevTools (F12) → Console, dán và chạy đoạn mã sau. Kết quả JSON sẽ được in ra (và cố gắng copy vào clipboard) để dán vào ô bên trên.
                </p>
                <textarea
                  className="request-input request-textarea shopee-script-textarea"
                  readOnly
                  value={EXTRACTION_SCRIPT}
                  rows={12}
                  spellCheck={false}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="shopee-sync-column">
          <div className="workspace-results-heading">
            <div>
              <h3>Dữ liệu đã tải</h3>
              <p>
                {products.length > 0
                  ? `${products.length} sản phẩm${payload?.shop?.name ? ` · ${String(payload.shop.name)}` : ""}`
                  : "Chưa có dữ liệu"}
              </p>
            </div>
          </div>

          {products.length > 0 ? (
            <div className="workspace-table-scroll shopee-preview-scroll">
              <table className="workspace-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Tên sản phẩm</th>
                    <th>Giá</th>
                    <th>Mã nguồn</th>
                    <th>Liên kết</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product, index) => {
                    const result = importResult?.results?.[index];
                    return (
                      <tr key={`${String(product.externalId ?? "")}-${index}`}>
                        <td>{index + 1}</td>
                        <td title={String(product.name ?? "")}>
                          <div className="shopee-product-name">
                            {String(product.name ?? "—")}
                            {result ? (
                              <span className={`shopee-result-badge is-${result.status}`}>
                                {result.status === "created"
                                  ? "Đã tạo"
                                  : result.status === "updated"
                                    ? "Đã cập nhật"
                                    : "Lỗi"}
                              </span>
                            ) : null}
                          </div>
                          {result?.message ? <small className="shopee-result-note">{result.message}</small> : null}
                        </td>
                        <td>{String(product.priceText ?? product.price ?? "—")}</td>
                        <td>{String(product.externalId ?? "—")}</td>
                        <td>
                          {product.url ? (
                            <a href={String(product.url)} target="_blank" rel="noreferrer">Mở</a>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="workspace-empty">
              <div className="workspace-empty-icon"><PackageSearch size={20} /></div>
              <strong>Chưa có dữ liệu Shopee</strong>
              <span>Dán hoặc tải tệp JSON đã trích xuất, sau đó bấm “Tải và hiển thị”.</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
