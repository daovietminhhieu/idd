import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, BarChart3, Boxes, CircleDollarSign, RefreshCw, Star } from "lucide-react";

import api from "../../lib/api";

import "./ShopeeSalesInsights.css";

type JsonRecord = Record<string, unknown>;

type ProductSnapshot = {
  id: string;
  name: string;
  url: string;
  sold: number | null;
  rating: number | null;
  variants: Array<{ stock: number | null; disabled: boolean }>;
};

type Bucket = {
  label: string;
  count: number;
  color: string;
};

const EMPTY_PRODUCTS: ProductSnapshot[] = [];

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseCount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, value);
  if (typeof value !== "string" || !value.trim()) return null;

  const match =
    value.match(/đã\s*bán\s*([\d.,]+)\s*([kmb])?/i) ??
    value.match(/([\d.,]+)\s*([kmb])?\s*(?:lượt\s*)?đã\s*bán/i);
  if (!match) return null;
  const suffix = (match[2] ?? "").toLowerCase();
  const raw = suffix
    ? Number(match[1].replace(",", "."))
    : Number(match[1].replace(/[.,]/g, ""));
  if (!Number.isFinite(raw)) return null;
  const multiplier = { k: 1_000, m: 1_000_000, b: 1_000_000_000 }[
    suffix as "k" | "m" | "b"
  ] ?? 1;
  return Math.round(raw * multiplier);
}

function parseRating(value: unknown): number | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const match = String(value).match(/\d+(?:[.,]\d+)?/);
  if (!match) return null;
  const rating = Number(match[0].replace(",", "."));
  return Number.isFinite(rating) && rating > 0 && rating <= 5 ? rating : null;
}

function parseStock(value: unknown): number | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const match = value.match(/([\d.,]+)\s*(?:sản phẩm|sp)?\s*(?:có sẵn|available)/i)
    ?? value.match(/số\s*lượng\s*([\d.,]+)/i);
  if (!match) return null;
  const count = Number(match[1].replace(/[.,]/g, ""));
  return Number.isFinite(count) ? count : null;
}

function getVariants(record: JsonRecord): JsonRecord[] {
  const attributes = isRecord(record.attributes) ? record.attributes : {};
  let variants = record.variants ?? attributes.variants;
  if (typeof variants === "string") {
    try {
      variants = JSON.parse(variants);
    } catch {
      return [];
    }
  }
  return Array.isArray(variants) ? variants.filter(isRecord) : [];
}

function extractProducts(response: unknown): {
  products: ProductSnapshot[];
  totalPages: number;
} {
  if (!isRecord(response)) return { products: [], totalPages: 1 };
  const records = Array.isArray(response.data) ? response.data.filter(isRecord) : [];
  const pagination = isRecord(response.pagination) ? response.pagination : {};
  return {
    products: records
      .filter((record) => String(record.source ?? "").toLowerCase() === "shopee")
      .map((record) => ({
        id: String(record.id ?? ""),
        name: String(record.name ?? "Chưa có tên"),
        url: String(record.sourceUrl ?? ""),
        sold: parseCount(record.sourceSold),
        rating: parseRating(record.sourceRating),
        variants: getVariants(record).map((variant) => ({
          stock: parseStock(variant.stockText),
          disabled: variant.disabled === true,
        })),
      })),
    totalPages:
      typeof pagination.totalPages === "number" && pagination.totalPages > 0
        ? pagination.totalPages
        : 1,
  };
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("vi-VN").format(value);
}

function formatPercent(value: number): string {
  return `${new Intl.NumberFormat("vi-VN", {
    maximumFractionDigits: 1,
  }).format(value)}%`;
}

function DistributionChart({
  title,
  description,
  buckets,
  denominator,
}: {
  title: string;
  description: string;
  buckets: Bucket[];
  denominator: number;
}) {
  return (
    <article className="shopee-insight-chart">
      <div className="shopee-insight-chart-heading">
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <BarChart3 size={17} aria-hidden="true" />
      </div>
      <div className="shopee-insight-bars" role="list" aria-label={title}>
        {buckets.map((bucket) => {
          const percentage = denominator > 0 ? (bucket.count / denominator) * 100 : 0;
          return (
            <div className="shopee-insight-bar-row" key={bucket.label} role="listitem">
              <span className="shopee-insight-bar-label">{bucket.label}</span>
              <div
                className="shopee-insight-bar-track"
                role="img"
                aria-label={`${bucket.label}: ${bucket.count} (${formatPercent(percentage)})`}
              >
                <span
                  className="shopee-insight-bar-fill"
                  style={{ width: `${Math.min(100, percentage)}%`, background: bucket.color }}
                />
              </div>
              <span className="shopee-insight-bar-value">
                {formatNumber(bucket.count)}
                <small>{formatPercent(percentage)}</small>
              </span>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function getErrorMessage(error: unknown): string {
  if (isRecord(error) && isRecord(error.response) && isRecord(error.response.data)) {
    const body = error.response.data;
    const serverError = isRecord(body.error) ? body.error : body;
    if (typeof serverError.message === "string") return serverError.message;
  }
  return error instanceof Error ? error.message : "Không thể tải dữ liệu phân tích.";
}

export default function ShopeeSalesInsights() {
  const query = useQuery({
    queryKey: ["shopee-sales-insights"],
    queryFn: async () => {
      const firstResponse = await api.get("/items", {
        params: { page: 1, limit: 100, status: "all", sortBy: "name", sortOrder: "asc" },
      });
      const firstPage = extractProducts(firstResponse.data);
      if (firstPage.totalPages <= 1) return firstPage.products;

      const remainingPages = await Promise.all(
        Array.from({ length: firstPage.totalPages - 1 }, (_value, index) =>
          api.get("/items", {
            params: {
              page: index + 2,
              limit: 100,
              status: "all",
              sortBy: "name",
              sortOrder: "asc",
            },
          }),
        ),
      );
      return [
        ...firstPage.products,
        ...remainingPages.flatMap((response) => extractProducts(response.data).products),
      ];
    },
    staleTime: 60_000,
  });

  const products = query.data ?? EMPTY_PRODUCTS;
  const analytics = useMemo(() => {
    const soldKnown = products.filter((product) => product.sold !== null);
    const rated = products.filter((product) => product.rating !== null);
    const ratingGood = rated.filter((product) => (product.rating ?? 0) >= 4.5).length;
    const lowRated = rated.filter((product) => (product.rating ?? 5) < 4);
    const totalSold = soldKnown.reduce((sum, product) => sum + (product.sold ?? 0), 0);

    const salesBuckets: Bucket[] = [
      { label: "Chưa bán", count: soldKnown.filter((product) => product.sold === 0).length, color: "#b9c3c0" },
      { label: "1–10", count: soldKnown.filter((product) => product.sold !== null && product.sold > 0 && product.sold <= 10).length, color: "#9bb6a5" },
      { label: "11–50", count: soldKnown.filter((product) => product.sold !== null && product.sold > 10 && product.sold <= 50).length, color: "#729683" },
      { label: "51–100", count: soldKnown.filter((product) => product.sold !== null && product.sold > 50 && product.sold <= 100).length, color: "#587d69" },
      { label: ">100", count: soldKnown.filter((product) => (product.sold ?? 0) > 100).length, color: "#385f4b" },
      { label: "Chưa có dữ liệu", count: products.length - soldKnown.length, color: "#d9dfe1" },
    ];

    const ratingBuckets: Bucket[] = [
      { label: "Tốt · 4.5–5", count: rated.filter((product) => (product.rating ?? 0) >= 4.5).length, color: "#548365" },
      { label: "Trung bình · 4–4.4", count: rated.filter((product) => (product.rating ?? 0) >= 4 && (product.rating ?? 0) < 4.5).length, color: "#c5a85e" },
      { label: "Thấp · dưới 4", count: lowRated.length, color: "#bd7069" },
      { label: "Chưa đánh giá", count: products.length - rated.length, color: "#d9dfe1" },
    ];

    const variants = products.flatMap((product) => product.variants);
    const knownStock = variants.filter((variant) => variant.stock !== null);
    const outOfStock = knownStock.filter((variant) => variant.disabled || variant.stock === 0).length;
    const lowStock = knownStock.filter(
      (variant) => !variant.disabled && variant.stock !== null && variant.stock > 0 && variant.stock <= 5,
    ).length;
    const availableStock = knownStock.filter(
      (variant) => !variant.disabled && variant.stock !== null && variant.stock > 5,
    ).length;
    const stockBuckets: Bucket[] = [
      { label: "Còn hàng · trên 5", count: availableStock, color: "#548365" },
      { label: "Tồn thấp · 1–5", count: lowStock, color: "#c5a85e" },
      { label: "Hết hàng / ngừng bán", count: outOfStock, color: "#bd7069" },
      { label: "Chưa rõ tồn kho", count: variants.length - knownStock.length, color: "#d9dfe1" },
    ];

    const noSales = soldKnown.filter((product) => product.sold === 0);
    const attention = [
      ...lowRated.map((product) => ({ product, reason: "Đánh giá thấp", priority: 0 })),
      ...noSales.map((product) => ({ product, reason: "Chưa ghi nhận bán", priority: 1 })),
    ]
      .sort((a, b) => a.priority - b.priority || (a.product.rating ?? 5) - (b.product.rating ?? 5))
      .slice(0, 5);

    return {
      soldKnown,
      rated,
      ratingGood,
      totalSold,
      salesBuckets,
      ratingBuckets,
      stockBuckets,
      variants,
      knownStock,
      lowStock,
      outOfStock,
      lowRated,
      noSales,
      attention,
    };
  }, [products]);

  if (query.isLoading) {
    return (
      <section className="shopee-insights-panel workspace-panel" aria-label="Phân tích bán hàng Shopee">
        <div className="shopee-insights-loading"><RefreshCw size={18} className="workspace-spin" /> Đang tổng hợp dữ liệu sản phẩm...</div>
      </section>
    );
  }

  if (query.isError) {
    return (
      <section className="shopee-insights-panel workspace-panel" aria-label="Phân tích bán hàng Shopee">
        <div className="shopee-insights-error" role="alert">
          <AlertTriangle size={18} />
          <span>Không tải được phân tích: {getErrorMessage(query.error)}</span>
          <button type="button" onClick={() => void query.refetch()}>Thử lại</button>
        </div>
      </section>
    );
  }

  const positiveRatingShare = analytics.rated.length > 0
    ? (analytics.ratingGood / analytics.rated.length) * 100
    : 0;
  const stockAttentionShare = analytics.knownStock.length > 0
    ? ((analytics.lowStock + analytics.outOfStock) / analytics.knownStock.length) * 100
    : 0;

  return (
    <section className="shopee-insights-panel workspace-panel" aria-label="Phân tích bán hàng Shopee">
      <div className="shopee-insights-heading">
        <div>
          <span className="shopee-insights-eyebrow">SHOPEE · PHÂN TÍCH DANH MỤC</span>
          <h2>Hiệu quả &amp; chất lượng bán hàng</h2>
          <p>Tổng hợp toàn bộ {formatNumber(products.length)} sản phẩm Shopee đang lưu trong hệ thống.</p>
        </div>
        <button type="button" className="workspace-refresh" onClick={() => void query.refetch()} disabled={query.isFetching}>
          <RefreshCw size={15} className={query.isFetching ? "workspace-spin" : ""} />
          Cập nhật
        </button>
      </div>

      {products.length === 0 ? (
        <div className="shopee-insights-empty">
          <BarChart3 size={22} />
          <strong>Chưa có dữ liệu Shopee để phân tích</strong>
          <span>Hãy nhập dữ liệu Shopee vào hệ thống trước.</span>
        </div>
      ) : (
        <>
          <div className="shopee-insight-metrics">
            <article className="shopee-insight-metric">
              <span className="shopee-insight-metric-icon"><Boxes size={17} /></span>
              <small>SẢN PHẨM</small>
              <strong>{formatNumber(products.length)}</strong>
              <span>{formatNumber(analytics.variants.length)} biến thể trong dữ liệu</span>
            </article>
            <article className="shopee-insight-metric">
              <span className="shopee-insight-metric-icon is-sales"><CircleDollarSign size={17} /></span>
              <small>ĐÃ BÁN · SNAPSHOT</small>
              <strong>{formatNumber(analytics.totalSold)}</strong>
              <span>{formatNumber(analytics.soldKnown.length)} sản phẩm có số liệu</span>
            </article>
            <article className="shopee-insight-metric">
              <span className="shopee-insight-metric-icon is-rating"><Star size={17} /></span>
              <small>ĐÁNH GIÁ TỐT</small>
              <strong>{analytics.rated.length > 0 ? formatPercent(positiveRatingShare) : "—"}</strong>
              <span>{formatNumber(analytics.ratingGood)} / {formatNumber(analytics.rated.length)} sản phẩm được đánh giá ≥ 4.5</span>
            </article>
            <article className="shopee-insight-metric">
              <span className="shopee-insight-metric-icon is-stock"><AlertTriangle size={17} /></span>
              <small>TỒN CẦN THEO DÕI</small>
              <strong>{analytics.knownStock.length > 0 ? formatPercent(stockAttentionShare) : "—"}</strong>
              <span>{formatNumber(analytics.lowStock + analytics.outOfStock)} / {formatNumber(analytics.knownStock.length)} biến thể tồn rõ</span>
            </article>
          </div>

          <div className="shopee-insight-charts">
            <DistributionChart
              title="Phân bố theo lượng đã bán"
              description={`${formatNumber(analytics.soldKnown.length)} / ${formatNumber(products.length)} sản phẩm có dữ liệu bán`}
              buckets={analytics.salesBuckets}
              denominator={products.length}
            />
            <DistributionChart
              title="Chất lượng đánh giá"
              description={`${formatNumber(analytics.rated.length)} sản phẩm có điểm đánh giá hợp lệ`}
              buckets={analytics.ratingBuckets}
              denominator={products.length}
            />
            <DistributionChart
              title="Tình trạng tồn kho biến thể"
              description={`${formatNumber(analytics.knownStock.length)} / ${formatNumber(analytics.variants.length)} biến thể có tồn kho nhận diện được`}
              buckets={analytics.stockBuckets}
              denominator={analytics.variants.length}
            />
          </div>

          <div className="shopee-insight-followup">
            <div className="shopee-insight-followup-heading">
              <div>
                <h3>Danh sách cần chú ý</h3>
                <p>Sản phẩm chưa có lượt bán ghi nhận hoặc có điểm đánh giá thấp.</p>
              </div>
              <span>{formatNumber(analytics.lowRated.length)} đánh giá thấp · {formatNumber(analytics.noSales.length)} chưa bán</span>
            </div>
            {analytics.attention.length > 0 ? (
              <div className="shopee-insight-attention-list">
                {analytics.attention.map(({ product, reason }) => (
                  <div className="shopee-insight-attention-row" key={`${product.id}-${reason}`}>
                    <span className="shopee-insight-attention-tag">{reason}</span>
                    <span className="shopee-insight-attention-name" title={product.name}>{product.name}</span>
                    <span className="shopee-insight-attention-meta">
                      {product.rating !== null ? `★ ${product.rating.toFixed(1)}` : "Chưa đánh giá"}
                      {" · "}
                      {product.sold !== null ? `${formatNumber(product.sold)} đã bán` : "Chưa có số liệu bán"}
                    </span>
                    {product.url && (
                      <a href={product.url} target="_blank" rel="noreferrer">Xem nguồn</a>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="shopee-insight-all-clear">Không có sản phẩm nào trong các nhóm cần chú ý này.</p>
            )}
          </div>

          <p className="shopee-insight-note">
            Số đã bán, đánh giá và tồn kho là ảnh chụp dữ liệu đã nhập; đây không phải dữ liệu thời gian thực.
            Tỷ lệ chuyển đổi thực cần thêm lượt xem/nhấp, hiện chưa có trong dữ liệu.
          </p>
        </>
      )}
    </section>
  );
}
