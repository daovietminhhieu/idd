import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, BarChart3, Boxes, CalendarDays, ChevronRight, CircleDollarSign, ExternalLink, LoaderCircle, Package, RefreshCw, Save, Search, Star, Warehouse, X, type LucideIcon } from "lucide-react";

import api from "../../lib/api";
import { useAuthStore } from "../../stores/auth";

import "./ShopeeSalesInsights.css";

type JsonRecord = Record<string, unknown>;

type NumberRange = {
  min: number;
  max: number;
};

type ProductSnapshot = {
  id: string;
  name: string;
  url: string;
  sold: number | null;
  total: number | null;
  remaining: number | null;
  quantityMismatch: boolean;
  rating: number | null;
  price: NumberRange | null;
  unitCost: NumberRange | null;
  attributes: JsonRecord;
  rawItem: JsonRecord;
  variants: Array<{
    option: string;
    stock: number | null;
    disabled: boolean;
    sold: number | null;
    price: NumberRange | null;
    unitCost: NumberRange | null;
  }>;
};

type Bucket = {
  label: string;
  count: number;
  color: string;
};

type InsightSection = "stats" | "charts";

type InsightDetailKey =
  | "catalog"
  | "sold"
  | "quantity"
  | "expectedRevenue"
  | "achievedRevenue"
  | "profit"
  | "rating"
  | "stock"
  | "quality";

type RevenueComparisonEntry = {
  product: ProductSnapshot;
  expectedRevenue: NumberRange | null;
  revenue: NumberRange | null;
};

type ShopeeDailySnapshot = {
  date: string;
  productCount: number;
  totalQuantity: number;
  totalQuantityKnownProducts: number;
  soldQuantity: number;
  soldQuantityKnownProducts: number;
  estimatedRevenue: NumberRange | null;
  estimatedRevenueProductCount: number;
  achievedRevenue: NumberRange | null;
  achievedRevenueProductCount: number;
};

type ShopeeDailySnapshotInput = Omit<ShopeeDailySnapshot, "date">;
type DailyTrendMetric = "revenue" | "quantity";

const insightDetailConfig: Record<
  InsightDetailKey,
  { title: string; description: string; formula: string }
> = {
  catalog: {
    title: "Danh mục sản phẩm Shopee",
    description: "Danh sách sản phẩm đang có trong hệ thống.",
    formula: "Mỗi dòng tương ứng một sản phẩm; mở chi tiết để xem giá và biến thể.",
  },
  sold: {
    title: "Số lượng đã bán",
    description: "Tổng lượng bán đã đối soát theo sản phẩm.",
    formula: "Tổng đã bán = tổng các số đã bán đang được lưu ở từng sản phẩm.",
  },
  quantity: {
    title: "Tổng số lượng",
    description: "Số lượng tổng đang dùng cho báo cáo.",
    formula: "Tổng số lượng = đã bán + còn trong kho.",
  },
  expectedRevenue: {
    title: "Doanh thu ước tính",
    description: "Giá trị ước tính nếu bán hết tổng số lượng hiện có.",
    formula: "Tổng số lượng × giá hiện tại; sản phẩm nhiều biến thể được tính theo giá từng biến thể khi số liệu khớp.",
  },
  achievedRevenue: {
    title: "Doanh thu đã đạt",
    description: "Giá trị ước tính của số đã bán theo giá hiện tại.",
    formula: "Số đã bán × giá hiện tại; nếu có phân bổ biến thể khớp, tính riêng từng biến thể.",
  },
  profit: {
    title: "Lãi gộp ước tính",
    description: "Ước tính phần chênh giữa giá bán và giá vốn.",
    formula: "Σ số đã bán theo biến thể × (giá hiện tại − giá vốn); nếu chưa phân bổ biến thể, dùng số tổng hợp của sản phẩm.",
  },
  rating: {
    title: "Đánh giá sản phẩm",
    description: "Phân bố sản phẩm theo điểm đánh giá hiện được lưu.",
    formula: "Đánh giá tốt là điểm từ 4,5 trở lên.",
  },
  stock: {
    title: "Số lượng còn trong kho",
    description: "Số tồn kho đã đối soát theo sản phẩm.",
    formula: "Tồn kho = tổng số lượng − đã bán.",
  },
  quality: {
    title: "Sản phẩm cần kiểm tra",
    description: "Các sản phẩm thiếu dữ liệu hoặc có số tổng/biến thể chưa khớp.",
    formula: "Mỗi sản phẩm được tính một lần nếu có ít nhất một tiêu chí kiểm tra.",
  },
};

const EMPTY_PRODUCTS: ProductSnapshot[] = [];

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseCount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, value);
  if (typeof value !== "string" || !value.trim()) return null;

  const plainMatch = value
    .trim()
    .match(/^([\d.,]+)\s*([kmb])?$/i);
  if (plainMatch) {
    const suffix = (plainMatch[2] ?? "").toLowerCase();
    const raw = suffix
      ? Number(plainMatch[1].replace(",", "."))
      : Number(plainMatch[1].replace(/[.,]/g, ""));
    if (Number.isFinite(raw)) {
      const multiplier = { k: 1_000, m: 1_000_000, b: 1_000_000_000 }[
        suffix as "k" | "m" | "b"
      ] ?? 1;
      return Math.round(raw * multiplier);
    }
  }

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

function parseMoneyRange(value: unknown): NumberRange | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return { min: value, max: value };
  }
  if (typeof value !== "string" || !value.trim()) return null;

  const amounts = Array.from(value.matchAll(/(\d[\d.,]*)\s*([kmb])?/gi))
    .map((match) => {
      const raw = match[1];
      const suffix = match[2]?.toLowerCase();
      const number = suffix
        ? Number(raw.replace(",", "."))
        : Number(raw.replace(/[.,]/g, ""));
      const multiplier = suffix === "k" ? 1_000 : suffix === "m" ? 1_000_000 : suffix === "b" ? 1_000_000_000 : 1;
      return number * multiplier;
    })
    .filter((amount) => Number.isFinite(amount) && amount >= 0);

  if (amounts.length === 0) return null;
  return { min: Math.min(...amounts), max: Math.max(...amounts) };
}

function parseStock(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.max(0, value);
  if (typeof value !== "string" || !value.trim()) return null;
  const plainMatch = value.trim().match(/^([\d.,]+)\s*([kmb])?$/i);
  if (plainMatch) {
    const suffix = (plainMatch[2] ?? "").toLowerCase();
    const raw = suffix
      ? Number(plainMatch[1].replace(",", "."))
      : Number(plainMatch[1].replace(/[.,]/g, ""));
    if (Number.isFinite(raw)) {
      const multiplier = { k: 1_000, m: 1_000_000, b: 1_000_000_000 }[
        suffix as "k" | "m" | "b"
      ] ?? 1;
      return Math.max(0, Math.round(raw * multiplier));
    }
  }
  const match = value.match(/([\d.,]+)\s*(?:sản phẩm|sp)?\s*(?:có sẵn|available)/i)
    ?? value.match(/số\s*lượng\s*([\d.,]+)/i);
  if (!match) return null;
  const count = Number(match[1].replace(/[.,]/g, ""));
  return Number.isFinite(count) ? count : null;
}

function sumKnownCounts(values: Array<number | null>): number | null {
  const known = values.filter((value): value is number => value !== null);
  return known.length > 0 ? known.reduce((sum, value) => sum + value, 0) : null;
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
      .map((record) => {
        const attributes = isRecord(record.attributes) ? record.attributes : {};
        const variants = getVariants(record).map((variant) => ({
          option: typeof variant.option === "string" ? variant.option : "Biến thể",
          stock: parseStock(variant.stockText),
          disabled: variant.disabled === true,
          sold: parseCount(variant.soldText),
          price: parseMoneyRange(variant.price),
          unitCost: parseMoneyRange(variant.unitCostText),
        }));
        const sold =
          parseCount(attributes.statSoldQuantity) ??
          parseCount(record.sourceSold) ??
          sumKnownCounts(variants.map((variant) => variant.sold));
        const remaining =
          parseStock(attributes.statRemainingQuantity) ??
          sumKnownCounts(variants.map((variant) => variant.stock));
        const total =
          parseStock(attributes.statTotalQuantity) ??
          (sold !== null && remaining !== null ? sold + remaining : null);
        return {
          id: String(record.id ?? ""),
          name: String(record.name ?? "Chưa có tên"),
          url: String(record.sourceUrl ?? ""),
          sold,
          total,
          remaining,
          quantityMismatch:
            total !== null && sold !== null && remaining !== null && total !== sold + remaining,
          rating: parseRating(record.sourceRating),
          price: parseMoneyRange(
            record.sourcePrice ?? attributes.priceText,
          ),
          unitCost: parseMoneyRange(attributes.unitCostText),
          attributes,
          rawItem: record,
          variants,
        };
      }),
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

function formatCurrency(value: number): string {
  return `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(Math.round(value))} ₫`;
}

function formatCurrencyRange(range: NumberRange | null): string {
  if (!range) return "Chưa đủ dữ liệu";
  if (range.min === range.max) return formatCurrency(range.min);
  return `${formatCurrency(range.min)} – ${formatCurrency(range.max)}`;
}

function multiplyRange(range: NumberRange | null, quantity: number | null): NumberRange | null {
  if (!range || quantity === null) return null;
  return {
    min: range.min * quantity,
    max: range.max * quantity,
  };
}

function sumRanges(ranges: Array<NumberRange | null>): NumberRange | null {
  if (ranges.length === 0 || ranges.some((range) => range === null)) return null;
  return ranges.reduce<NumberRange>(
    (sum, range) => ({
      min: sum.min + (range?.min ?? 0),
      max: sum.max + (range?.max ?? 0),
    }),
    { min: 0, max: 0 },
  );
}

function getRevenueCalculation(product: ProductSnapshot) {
  const rawVariantDetails = product.variants.map((variant) => ({
    ...variant,
    total: variant.sold !== null && variant.stock !== null
      ? variant.sold + variant.stock
      : null,
  }));
  const variantSalesTotal = sumKnownCounts(product.variants.map((variant) => variant.sold));
  const singleVariant = rawVariantDetails.length === 1 ? rawVariantDetails[0] : null;
  const pricesComplete =
    product.variants.length > 0 &&
    rawVariantDetails.every((variant) => variant.price !== null);
  const variantSalesMatch =
    pricesComplete &&
    product.sold !== null &&
    (product.variants.length === 1 || (variantSalesTotal ?? 0) === product.sold);
  const variantSalesConsistent =
    product.variants.length === 1
      ? singleVariant?.sold === null || singleVariant?.sold === product.sold
      : variantSalesMatch;
  const variantDetails = rawVariantDetails.map((variant) => {
    const salesInferred = variant.sold === null && variantSalesMatch;
    const salesForRevenue =
      product.variants.length === 1
        ? product.sold
        : variant.sold ?? (variantSalesMatch ? 0 : null);
    const totalForRevenue =
      product.variants.length === 1
        ? product.total
        : salesForRevenue !== null && variant.stock !== null
          ? salesForRevenue + variant.stock
          : variant.total;
    const quantityInferred =
      totalForRevenue !== null && totalForRevenue !== variant.total;
    const stockForRevenue =
      product.variants.length === 1
        ? product.remaining ?? variant.stock
        : variant.stock;
    return {
      ...variant,
      total: variant.total,
      salesForRevenue,
      totalForRevenue,
      stockForRevenue,
      salesInferred,
      quantityInferred,
      expectedRevenue: multiplyRange(variant.price, totalForRevenue),
      achievedRevenue: multiplyRange(variant.price, salesForRevenue),
    };
  });
  const variantQuantityTotal = sumKnownCounts(
    variantDetails.map((variant) => variant.totalForRevenue),
  );
  const variantQuantityMatch =
    pricesComplete &&
    product.total !== null &&
    (product.variants.length === 1 || (variantQuantityTotal ?? 0) === product.total);
  const variantQuantityConsistent =
    product.variants.length === 1
      ? singleVariant?.total === null || singleVariant?.total === product.total
      : variantQuantityMatch;
  if (variantQuantityMatch) {
    for (const variant of variantDetails) {
      if (variant.totalForRevenue !== null) continue;
      variant.totalForRevenue = 0;
      variant.quantityInferred = true;
      variant.expectedRevenue = multiplyRange(variant.price, 0);
    }
  }

  return {
    expectedRevenue: variantQuantityMatch
      ? sumRanges(variantDetails.map((variant) => variant.expectedRevenue))
      : multiplyRange(product.price, product.total),
    achievedRevenue: variantSalesMatch
      ? sumRanges(variantDetails.map((variant) => variant.achievedRevenue))
      : multiplyRange(product.price, product.sold),
    variantDetails,
    variantSalesMatch,
    variantQuantityMatch,
    variantSalesConsistent,
    variantQuantityConsistent,
    variantDataAvailable: product.variants.length > 0,
    variantSalesTotal,
    variantQuantityTotal,
  };
}

function getProductProfit(product: ProductSnapshot): NumberRange | null {
  const calculation = getRevenueCalculation(product);
  if (
    calculation.variantSalesMatch &&
    calculation.variantDetails.length > 0 &&
    calculation.variantDetails.every(
      (variant) =>
        variant.salesForRevenue !== null &&
        variant.price !== null &&
        (variant.unitCost !== null || product.unitCost !== null),
    )
  ) {
    return calculation.variantDetails.reduce<NumberRange>(
      (sum, variant) => {
        const cost = variant.unitCost ?? product.unitCost;
        const quantity = variant.salesForRevenue ?? 0;
        return {
          min: sum.min + quantity * ((variant.price?.min ?? 0) - (cost?.max ?? 0)),
          max: sum.max + quantity * ((variant.price?.max ?? 0) - (cost?.min ?? 0)),
        };
      },
      { min: 0, max: 0 },
    );
  }

  if (product.unitCost && product.price && product.sold !== null) {
    return {
      min: product.sold * (product.price.min - product.unitCost.max),
      max: product.sold * (product.price.max - product.unitCost.min),
    };
  }
  return null;
}

function getProductIssueLabels(product: ProductSnapshot): string[] {
  const issues = [
    product.price === null ? "Thiếu giá" : "",
    product.sold === null ? "Thiếu số đã bán" : "",
    product.remaining === null ? "Thiếu tồn kho" : "",
    product.quantityMismatch ? "Tổng không khớp" : "",
  ].filter(Boolean);

  if (product.variants.length > 0) {
    const calculation = getRevenueCalculation(product);
    if (product.variants.some((variant) => variant.price === null)) {
      issues.push("Thiếu giá biến thể");
    }
    if (product.sold !== null && !calculation.variantSalesConsistent) {
      issues.push(
        product.variants.length > 1
          ? "Số bán/giá biến thể chưa khớp"
          : "Số bán biến thể lệch số đối soát",
      );
    }
    if (product.total !== null && !calculation.variantQuantityConsistent) {
      issues.push(
        product.variants.length > 1
          ? "Tổng biến thể chưa khớp"
          : "Tổng biến thể lệch số đối soát",
      );
    }
  }
  return issues;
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

function RevenueComparisonChart({
  products,
  expectedTotal,
  achievedTotal,
}: {
  products: RevenueComparisonEntry[];
  expectedTotal: NumberRange | null;
  achievedTotal: NumberRange | null;
}) {
  const rankedProducts = products
    .filter((entry) => entry.expectedRevenue !== null || entry.revenue !== null)
    .sort(
      (left, right) =>
        Math.max(right.expectedRevenue?.max ?? 0, right.revenue?.max ?? 0) -
        Math.max(left.expectedRevenue?.max ?? 0, left.revenue?.max ?? 0),
    )
    .slice(0, 10);
  const scaleMaximum = Math.max(
    0,
    ...rankedProducts.flatMap((entry) => [
      entry.expectedRevenue?.max ?? 0,
      entry.revenue?.max ?? 0,
    ]),
  );
  const totalScaleMaximum = Math.max(expectedTotal?.max ?? 0, achievedTotal?.max ?? 0);

  return (
    <article className="shopee-insight-chart shopee-revenue-comparison">
      <div className="shopee-insight-chart-heading">
        <div>
          <h3>Doanh thu ước tính và đã đạt theo sản phẩm</h3>
          <p>So sánh tối đa 10 sản phẩm có giá trị doanh thu cao nhất, theo giá hiện tại.</p>
        </div>
        <BarChart3 size={17} aria-hidden="true" />
      </div>
      <div className="shopee-revenue-total-comparison">
        <strong>Tổng doanh thu</strong>
        <div className="shopee-revenue-total-row">
          <span>Ước tính</span>
          <div className="shopee-revenue-series-track" role="img" aria-label={`Tổng doanh thu ước tính ${formatCurrencyRange(expectedTotal)}`}>
            <i
              className="is-expected"
              style={{
                width: `${totalScaleMaximum > 0 ? ((expectedTotal?.max ?? 0) / totalScaleMaximum) * 100 : 0}%`,
              }}
            />
          </div>
          <small>{formatCurrencyRange(expectedTotal)}</small>
        </div>
        <div className="shopee-revenue-total-row">
          <span>Đã đạt</span>
          <div className="shopee-revenue-series-track" role="img" aria-label={`Tổng doanh thu đã đạt ${formatCurrencyRange(achievedTotal)}`}>
            <i
              className="is-achieved"
              style={{
                width: `${totalScaleMaximum > 0 ? ((achievedTotal?.max ?? 0) / totalScaleMaximum) * 100 : 0}%`,
              }}
            />
          </div>
          <small>{formatCurrencyRange(achievedTotal)}</small>
        </div>
      </div>
      <div className="shopee-revenue-legend" aria-label="Chú giải biểu đồ">
        <span><i className="is-expected" /> Ước tính · tổng số lượng</span>
        <span><i className="is-achieved" /> Đã đạt · số đã bán</span>
      </div>
      {rankedProducts.length > 0 ? (
        <div className="shopee-revenue-chart-rows">
          {rankedProducts.map(({ product, expectedRevenue, revenue }) => (
            <div className="shopee-revenue-chart-row" key={product.id}>
              <strong title={product.name}>{product.name}</strong>
              <div className="shopee-revenue-series">
                <span>Ước tính</span>
                <div
                  className="shopee-revenue-series-track"
                  role="img"
                  aria-label={`${product.name}, doanh thu ước tính ${formatCurrencyRange(expectedRevenue)}`}
                >
                  <i
                    className="is-expected"
                    style={{
                      width: `${scaleMaximum > 0 ? ((expectedRevenue?.max ?? 0) / scaleMaximum) * 100 : 0}%`,
                    }}
                  />
                </div>
                <small>{formatCurrencyRange(expectedRevenue)}</small>
              </div>
              <div className="shopee-revenue-series">
                <span>Đã đạt</span>
                <div
                  className="shopee-revenue-series-track"
                  role="img"
                  aria-label={`${product.name}, doanh thu đã đạt ${formatCurrencyRange(revenue)}`}
                >
                  <i
                    className="is-achieved"
                    style={{
                      width: `${scaleMaximum > 0 ? ((revenue?.max ?? 0) / scaleMaximum) * 100 : 0}%`,
                    }}
                  />
                </div>
                <small>{formatCurrencyRange(revenue)}</small>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="shopee-insight-all-clear">Chưa có đủ dữ liệu giá và số lượng để lập biểu đồ doanh thu.</p>
      )}
      <p className="shopee-revenue-chart-note">
        Các sản phẩm ngoài nhóm 10 đầu hoặc thiếu giá/số lượng không xuất hiện trong biểu đồ; xem toàn bộ ở vùng Bảng.
      </p>
    </article>
  );
}

function getSnapshotDayOffset(date: string, startDate: string): number {
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) /
      86_400_000,
  );
}

function formatSnapshotDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${day}/${month}`;
}

function formatTrendValue(value: number, metric: DailyTrendMetric): string {
  if (metric === "quantity") return formatNumber(Math.round(value));

  return `${new Intl.NumberFormat("vi-VN", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value)} ₫`;
}

function getDailySeriesValue(
  snapshot: ShopeeDailySnapshot,
  metric: DailyTrendMetric,
  series: "total" | "achieved",
): number | null {
  if (metric === "quantity") {
    return series === "total" ? snapshot.totalQuantity : snapshot.soldQuantity;
  }

  const range =
    series === "total" ? snapshot.estimatedRevenue : snapshot.achievedRevenue;
  return range ? (range.min + range.max) / 2 : null;
}

function DailyTrendChart({
  snapshots,
  isLoading,
  error,
  isSaving,
  saveError,
  onRetryHistory,
  onRetrySave,
}: {
  snapshots: ShopeeDailySnapshot[];
  isLoading: boolean;
  error: string | null;
  isSaving: boolean;
  saveError: string | null;
  onRetryHistory: () => void;
  onRetrySave: () => void;
}) {
  const [metric, setMetric] = useState<DailyTrendMetric>("revenue");
  const chartWidth = 760;
  const chartHeight = 270;
  const chartPadding = { top: 16, right: 18, bottom: 38, left: 76 };
  const plotWidth = chartWidth - chartPadding.left - chartPadding.right;
  const plotHeight = chartHeight - chartPadding.top - chartPadding.bottom;
  const firstDate = snapshots[0]?.date;
  const lastDayOffset = firstDate && snapshots.length > 1
    ? getSnapshotDayOffset(snapshots[snapshots.length - 1].date, firstDate)
    : 0;
  const daySpan = Math.max(lastDayOffset, 1);
  const series = [
    {
      id: "total" as const,
      label: metric === "revenue" ? "Ước tính" : "Tổng số lượng",
      className: "is-total",
    },
    {
      id: "achieved" as const,
      label: metric === "revenue" ? "Đã đạt" : "Đã bán",
      className: "is-achieved",
    },
  ];
  const chartValues = snapshots.flatMap((snapshot) =>
    series
      .map((entry) => getDailySeriesValue(snapshot, metric, entry.id))
      .filter((value): value is number => value !== null),
  );
  const chartMaximum = Math.max(...chartValues, 0) || 1;
  const yMaximum = chartMaximum * 1.1;
  const yTicks = Array.from({ length: 5 }, (_value, index) =>
    (yMaximum * (4 - index)) / 4,
  );
  const getX = (date: string) => {
    if (snapshots.length === 1 || !firstDate) return chartPadding.left + plotWidth / 2;
    return chartPadding.left +
      (getSnapshotDayOffset(date, firstDate) / daySpan) * plotWidth;
  };
  const getY = (value: number) =>
    chartPadding.top + plotHeight * (1 - value / yMaximum);
  const dateLabelStep = Math.max(1, Math.ceil(snapshots.length / 7));
  const labeledDates = snapshots.filter(
    (_snapshot, index) =>
      index % dateLabelStep === 0 || index === snapshots.length - 1,
  );

  return (
    <article className="shopee-insight-chart shopee-daily-trend">
      <div className="shopee-insight-chart-heading">
        <div>
          <h3>Xu hướng theo ngày</h3>
          <p>
            {firstDate
              ? `Bắt đầu từ ${formatSnapshotDate(firstDate)} · Ngày 1`
              : "Ngày đầu tiên được ghi nhận khi dữ liệu phân tích được tải."}
          </p>
        </div>
        <CalendarDays size={17} aria-hidden="true" />
      </div>

      <div className="shopee-daily-trend-toolbar">
        <div className="shopee-daily-trend-tabs" role="group" aria-label="Chỉ số biểu đồ theo ngày">
          <button
            type="button"
            className={metric === "revenue" ? "is-active" : ""}
            aria-pressed={metric === "revenue"}
            onClick={() => setMetric("revenue")}
          >
            Doanh thu
          </button>
          <button
            type="button"
            className={metric === "quantity" ? "is-active" : ""}
            aria-pressed={metric === "quantity"}
            onClick={() => setMetric("quantity")}
          >
            Số lượng
          </button>
        </div>
        <span className="shopee-daily-trend-count">
          {snapshots.length > 0
            ? `${formatNumber(snapshots.length)} ngày ghi nhận`
            : isSaving
              ? "Đang lưu mốc đầu tiên..."
              : "Đang chờ mốc đầu tiên"}
        </span>
      </div>

      {error ? (
        <div className="shopee-daily-trend-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={onRetryHistory}>Thử tải lại</button>
        </div>
      ) : isLoading ? (
        <div className="shopee-daily-trend-state" role="status">
          <RefreshCw size={15} className="workspace-spin" />
          Đang tải lịch sử theo ngày...
        </div>
      ) : snapshots.length === 0 ? (
        <div className="shopee-daily-trend-state" role="status">
          <CalendarDays size={17} />
          {isSaving
            ? "Đang lưu số liệu hôm nay làm mốc Ngày 1..."
            : "Chưa có mốc dữ liệu theo ngày."}
        </div>
      ) : chartValues.length === 0 ? (
        <div className="shopee-daily-trend-state" role="status">
          Chưa có đủ dữ liệu để vẽ {metric === "revenue" ? "doanh thu" : "số lượng"}.
        </div>
      ) : (
        <>
          <div className="shopee-daily-chart-scroll">
            <svg
              className="shopee-daily-chart"
              viewBox={`0 0 ${chartWidth} ${chartHeight}`}
              role="img"
              aria-label={
                metric === "revenue"
                  ? "Biểu đồ doanh thu ước tính và doanh thu đã đạt theo ngày"
                  : "Biểu đồ tổng số lượng và số lượng đã bán theo ngày"
              }
            >
              {yTicks.map((tick) => {
                const y = getY(tick);
                return (
                  <g key={tick}>
                    <line
                      className="shopee-daily-chart-grid"
                      x1={chartPadding.left}
                      x2={chartWidth - chartPadding.right}
                      y1={y}
                      y2={y}
                    />
                    <text
                      className="shopee-daily-chart-axis-label"
                      x={chartPadding.left - 10}
                      y={y + 3}
                      textAnchor="end"
                    >
                      {formatTrendValue(tick, metric)}
                    </text>
                  </g>
                );
              })}
              {series.map((entry) => {
                let hasPreviousPoint = false;
                const path = snapshots
                  .map((snapshot) => {
                    const value = getDailySeriesValue(snapshot, metric, entry.id);
                    if (value === null) {
                      hasPreviousPoint = false;
                      return "";
                    }
                    const command = hasPreviousPoint ? "L" : "M";
                    hasPreviousPoint = true;
                    return `${command}${getX(snapshot.date)},${getY(value)}`;
                  })
                  .filter(Boolean)
                  .join(" ");

                return (
                  <g key={entry.id} className={`shopee-daily-series ${entry.className}`}>
                    {path && <path className="shopee-daily-series-line" d={path} />}
                    {snapshots.map((snapshot, index) => {
                      const value = getDailySeriesValue(snapshot, metric, entry.id);
                      if (value === null) return null;
                      const previousValue = index > 0
                        ? getDailySeriesValue(snapshots[index - 1], metric, entry.id)
                        : null;
                      const delta = previousValue === null ? null : value - previousValue;
                      const valueDescription = metric === "revenue"
                        ? formatCurrencyRange(
                            entry.id === "total"
                              ? snapshot.estimatedRevenue
                              : snapshot.achievedRevenue,
                          )
                        : formatNumber(value);
                      const deltaDescription = delta === null
                        ? ""
                        : `\nSo với lần ghi nhận trước: ${delta > 0 ? "+" : ""}${formatTrendValue(delta, metric)}`;

                      return (
                        <circle
                          key={`${snapshot.date}-${entry.id}`}
                          className="shopee-daily-series-point"
                          cx={getX(snapshot.date)}
                          cy={getY(value)}
                          r={4}
                          tabIndex={0}
                        >
                          <title>
                            {`${formatSnapshotDate(snapshot.date)} · Ngày ${getSnapshotDayOffset(snapshot.date, firstDate ?? snapshot.date) + 1}\n${entry.label}: ${valueDescription}${deltaDescription}`}
                          </title>
                        </circle>
                      );
                    })}
                  </g>
                );
              })}
              {labeledDates.map((snapshot) => (
                <text
                  key={snapshot.date}
                  className="shopee-daily-chart-axis-label"
                  x={getX(snapshot.date)}
                  y={chartHeight - 10}
                  textAnchor="middle"
                >
                  {formatSnapshotDate(snapshot.date)}
                </text>
              ))}
            </svg>
          </div>

          <div className="shopee-daily-trend-legend">
            {series.map((entry) => (
              <span key={entry.id} className={entry.className}>
                <i />
                {entry.label}
              </span>
            ))}
            <small>Rê hoặc focus vào điểm để xem số liệu và chênh lệch.</small>
          </div>
        </>
      )}

      {saveError && (
        <div className="shopee-daily-trend-error" role="alert">
          <span>Không lưu được mốc hôm nay: {saveError}</span>
          <button type="button" onClick={onRetrySave}>Thử lưu lại</button>
        </div>
      )}
      {snapshots.length > 0 && (
        <p className="shopee-daily-trend-coverage">
          {metric === "revenue"
            ? `Doanh thu ước tính có dữ liệu ${formatNumber(snapshots[snapshots.length - 1].estimatedRevenueProductCount)}/${formatNumber(snapshots[snapshots.length - 1].productCount)} sản phẩm; doanh thu đã đạt có dữ liệu ${formatNumber(snapshots[snapshots.length - 1].achievedRevenueProductCount)}/${formatNumber(snapshots[snapshots.length - 1].productCount)} sản phẩm. Đường biểu diễn ở trung điểm khoảng giá; rê vào điểm để xem khoảng đầy đủ.`
            : `Tổng số lượng có dữ liệu ${formatNumber(snapshots[snapshots.length - 1].totalQuantityKnownProducts)}/${formatNumber(snapshots[snapshots.length - 1].productCount)} sản phẩm; đã bán có dữ liệu ${formatNumber(snapshots[snapshots.length - 1].soldQuantityKnownProducts)}/${formatNumber(snapshots[snapshots.length - 1].productCount)} sản phẩm.`}
        </p>
      )}
      <p className="shopee-daily-trend-note">
        Mốc hôm nay được lưu hoặc cập nhật khi dữ liệu phân tích tải xong. Ngày không mở trang sẽ không tự tạo số liệu lịch sử.
      </p>
    </article>
  );
}

function OverviewCard({
  icon: Icon,
  label,
  value,
  caption,
  onClick,
  className = "",
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  caption: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`shopee-overview-card ${className}`}
      onClick={onClick}
    >
      <span className="shopee-overview-card-top">
        <span className="shopee-overview-card-icon"><Icon size={17} /></span>
        <ChevronRight size={15} aria-hidden="true" />
      </span>
      <small>{label}</small>
      <strong>{value}</strong>
      <span className="shopee-overview-card-caption">{caption}</span>
    </button>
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

type ProductCountField = "total" | "sold" | "remaining";

function ProductReconciliationRow({
  product,
  canEdit,
  onEditProduct,
  onShowRevenueDetails,
  onSaved,
}: {
  product: ProductSnapshot;
  canEdit: boolean;
  onEditProduct: (item: JsonRecord) => void;
  onShowRevenueDetails: (product: ProductSnapshot) => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState({
    total: product.total === null ? "" : String(product.total),
    sold: product.sold === null ? "" : String(product.sold),
    remaining: product.remaining === null ? "" : String(product.remaining),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const updateCount = (field: ProductCountField, value: string) => {
    setDraft((current) => {
      const next = { ...current, [field]: value };
      if (!/^\d+$/.test(value)) return next;

      const changed = Number(value);
      if (!Number.isSafeInteger(changed)) return next;
      if (field === "total" && /^\d+$/.test(current.sold)) {
        const sold = Number(current.sold);
        if (changed >= sold) next.remaining = String(changed - sold);
      } else if (field === "sold" && /^\d+$/.test(current.remaining)) {
        next.total = String(changed + Number(current.remaining));
      } else if (field === "remaining" && /^\d+$/.test(current.sold)) {
        next.total = String(changed + Number(current.sold));
      }
      return next;
    });
    setError("");
  };

  const save = async () => {
    const total = Number(draft.total);
    const sold = Number(draft.sold);
    const remaining = Number(draft.remaining);
    if (
      !/^\d+$/.test(draft.total) ||
      !/^\d+$/.test(draft.sold) ||
      !/^\d+$/.test(draft.remaining) ||
      ![total, sold, remaining].every(Number.isSafeInteger)
    ) {
      setError("Nhập đủ ba số nguyên không âm.");
      return;
    }
    if (total !== sold + remaining) {
      setError("Tổng số lượng phải bằng đã bán + còn trong kho.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await api.patch(`/items/${product.id}`, {
        attributes: {
          ...product.attributes,
          statTotalQuantity: String(total),
          statSoldQuantity: String(sold),
          statRemainingQuantity: String(remaining),
        },
      });
      onSaved();
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const issues = getProductIssueLabels(product);
  const revenue = getRevenueCalculation(product);

  const renderCount = (field: ProductCountField, value: string) =>
    canEdit ? (
      <input
        aria-label={`${field === "total" ? "Tổng số lượng" : field === "sold" ? "Đã bán" : "Còn trong kho"}: ${product.name}`}
        type="number"
        min="0"
        step="1"
        value={value}
        onChange={(event) => updateCount(field, event.target.value)}
        disabled={saving}
      />
    ) : value || "—";

  return (
    <tr>
      <td className="shopee-reconcile-product">
        <strong title={product.name}>{product.name}</strong>
        <small>{String(product.rawItem.code ?? product.id)}</small>
      </td>
      <td>{renderCount("total", draft.total)}</td>
      <td>{renderCount("sold", draft.sold)}</td>
      <td>{renderCount("remaining", draft.remaining)}</td>
      <td>{formatCurrencyRange(product.price)}</td>
      <td>{formatCurrencyRange(revenue.expectedRevenue)}</td>
      <td>{formatCurrencyRange(revenue.achievedRevenue)}</td>
      <td>
        {issues.length > 0 ? (
          <span className="shopee-reconcile-issues">{issues.join(" · ")}</span>
        ) : (
          <span className="shopee-reconcile-ok">Đủ dữ liệu</span>
        )}
        {error && <small className="shopee-reconcile-error" role="alert">{error}</small>}
      </td>
      <td className="shopee-reconcile-actions">
        {canEdit && (
          <button type="button" onClick={() => void save()} disabled={saving}>
            {saving ? <LoaderCircle size={13} className="workspace-spin" /> : <Save size={13} />}
            Lưu
          </button>
        )}
        <button type="button" onClick={() => onShowRevenueDetails(product)}>
          Chi tiết doanh thu
        </button>
        {canEdit && (
          <button type="button" onClick={() => onEditProduct(product.rawItem)}>
            Sửa
          </button>
        )}
        {product.url && (
          <a href={product.url} target="_blank" rel="noreferrer" aria-label={`Mở nguồn Shopee: ${product.name}`}>
            <ExternalLink size={13} />
          </a>
        )}
      </td>
    </tr>
  );
}

function RevenueDetailsDialog({
  product,
  canEdit,
  onClose,
  onEditProduct,
}: {
  product: ProductSnapshot;
  canEdit: boolean;
  onClose: () => void;
  onEditProduct: (item: JsonRecord) => void;
}) {
  const calculation = getRevenueCalculation(product);
  const expectedFormula = calculation.variantQuantityMatch
    ? product.variants.length === 1
      ? "Tổng đối soát × giá biến thể"
      : "Tổng từng biến thể × giá biến thể"
    : `${product.total === null ? "Chưa nhập tổng số lượng" : formatNumber(product.total)} × giá hiện tại`;
  const achievedFormula = calculation.variantSalesMatch
    ? product.variants.length === 1
      ? "Số đã bán đối soát × giá biến thể"
      : "Đã bán từng biến thể × giá biến thể"
    : `${product.sold === null ? "Chưa nhập số đã bán" : formatNumber(product.sold)} × giá hiện tại`;
  const formatCountOrUnknown = (value: number | null) =>
    value === null ? "chưa đủ dữ liệu" : formatNumber(value);
  const formatCount = (value: number | null, inferred: boolean) =>
    value === null ? "—" : `${formatNumber(value)}${inferred ? " *" : ""}`;

  return (
    <div
      className="shopee-revenue-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="shopee-revenue-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shopee-revenue-dialog-title"
      >
        <header className="shopee-revenue-dialog-heading">
          <div>
            <span>ĐỐI SOÁT DOANH THU</span>
            <h3 id="shopee-revenue-dialog-title">{product.name}</h3>
            <p>Mức giá đang dùng: {formatCurrencyRange(product.price)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng chi tiết doanh thu"><X size={17} /></button>
        </header>
        <div className="shopee-revenue-calculations">
          <article>
            <span>DOANH THU ƯỚC TÍNH</span>
            <strong>{formatCurrencyRange(calculation.expectedRevenue)}</strong>
            <small>{expectedFormula}</small>
          </article>
          <article>
            <span>DOANH THU ĐÃ ĐẠT</span>
            <strong>{formatCurrencyRange(calculation.achievedRevenue)}</strong>
            <small>{achievedFormula}</small>
          </article>
        </div>
        {calculation.variantDataAvailable && (
          <div className="shopee-revenue-variants">
            <h4>Chi tiết từng biến thể</h4>
            {!calculation.variantSalesMatch && (
              <p className="shopee-revenue-warning" role="status">
                Chưa phân bổ được số đã bán theo biến thể (hiện có {formatCountOrUnknown(calculation.variantSalesTotal)} lượt đã bán theo biến thể, so với {formatCountOrUnknown(product.sold)} lượt ở sản phẩm).
                Doanh thu đã đạt đang dùng số đã bán cấp sản phẩm × khoảng giá chung.
                {canEdit && " Hãy nhập số đã bán cho từng biến thể trong phần sửa sản phẩm để có phép tính chính xác hơn."}
              </p>
            )}
            {calculation.variantSalesMatch && !calculation.variantSalesConsistent && (
              <p className="shopee-revenue-warning" role="status">
                Số đã bán ở biến thể ({formatCountOrUnknown(calculation.variantSalesTotal)}) khác số đối soát sản phẩm ({formatCountOrUnknown(product.sold)}).
                Do chỉ có một biến thể, doanh thu đã đạt vẫn tính theo số đối soát × giá biến thể.
              </p>
            )}
            {!calculation.variantQuantityMatch && (
              <p className="shopee-revenue-warning" role="status">
                Tổng số lượng các biến thể chưa khớp/chưa đủ so với tổng đối soát ({formatCountOrUnknown(calculation.variantQuantityTotal)} so với {formatCountOrUnknown(product.total)}).
                Doanh thu ước tính đang dùng tổng cấp sản phẩm × khoảng giá chung.
              </p>
            )}
            {calculation.variantQuantityMatch && !calculation.variantQuantityConsistent && (
              <p className="shopee-revenue-warning" role="status">
                Tổng biến thể ({formatCountOrUnknown(calculation.variantQuantityTotal)}) khác tổng đối soát ({formatCountOrUnknown(product.total)}).
                Do chỉ có một biến thể, doanh thu ước tính vẫn tính theo tổng đối soát × giá biến thể.
              </p>
            )}
            <div className="shopee-revenue-variant-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Biến thể</th>
                    <th>Tổng</th>
                    <th>Đã bán</th>
                    <th>Còn kho</th>
                    <th>Giá/đơn vị</th>
                    <th>Doanh thu ước tính</th>
                    <th>Doanh thu đã đạt</th>
                  </tr>
                </thead>
                <tbody>
                  {calculation.variantDetails.map((variant, index) => (
                    <tr key={`${variant.option}-${index}`}>
                      <td>{variant.option}</td>
                      <td>{formatCount(variant.totalForRevenue, variant.quantityInferred)}</td>
                      <td>{formatCount(variant.salesForRevenue, variant.salesInferred)}</td>
                      <td>{formatCount(variant.stockForRevenue, variant.quantityInferred)}</td>
                      <td>{formatCurrencyRange(variant.price)}</td>
                      <td>
                        {variant.totalForRevenue === null || variant.price === null
                          ? "Chưa đủ dữ liệu"
                          : `${formatNumber(variant.totalForRevenue)} × ${formatCurrencyRange(variant.price)} = ${formatCurrencyRange(variant.expectedRevenue)}`}
                      </td>
                      <td>
                        {variant.salesForRevenue === null || variant.price === null
                          ? "Chưa đủ dữ liệu"
                          : `${formatNumber(variant.salesForRevenue)} × ${formatCurrencyRange(variant.price)} = ${formatCurrencyRange(variant.achievedRevenue)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {calculation.variantDetails.some(
              (variant) => variant.salesInferred || variant.quantityInferred,
            ) && (
              <p className="shopee-revenue-inferred-note">
                * Số dùng trong phép tính được suy ra từ số đối soát cấp sản phẩm; dữ liệu gốc của biến thể đang thiếu hoặc khác.
              </p>
            )}
          </div>
        )}
        <p className="shopee-revenue-disclaimer">
          Đây là doanh thu ước tính theo giá hiện tại, không phải tiền thực nhận; chưa tính giá lịch sử, giảm giá thực tế, phí sàn, hoàn/hủy hoặc vận chuyển.
        </p>
        <footer>
          {canEdit && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditProduct(product.rawItem);
              }}
            >
              {product.variants.length > 1
                ? "Sửa / phân bổ số liệu biến thể"
                : "Sửa giá / thông tin sản phẩm"}
            </button>
          )}
          <button type="button" onClick={onClose}>Đóng</button>
        </footer>
      </section>
    </div>
  );
}

function ProductReconciliation({
  products,
  canEdit,
  onEditProduct,
  onSaved,
  heading,
  description,
  defaultOnlyIssues = false,
}: {
  products: ProductSnapshot[];
  canEdit: boolean;
  onEditProduct: (item: JsonRecord) => void;
  onSaved: () => void;
  heading: string;
  description: string;
  defaultOnlyIssues?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [onlyIssues, setOnlyIssues] = useState(defaultOnlyIssues);
  const [detailProduct, setDetailProduct] = useState<ProductSnapshot | null>(null);
  const productHasIssues = (product: ProductSnapshot) =>
    getProductIssueLabels(product).length > 0;
  const visibleProducts = products
    .filter((product) =>
      `${product.name} ${String(product.rawItem.code ?? "")}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
    )
    .filter((product) => !onlyIssues || productHasIssues(product));
  const issuesCount = products.filter(
    productHasIssues,
  ).length;

  return (
    <div className="shopee-insight-followup">
      <div className="shopee-insight-followup-heading">
        <div>
          <h3>{heading}</h3>
          <p>{description}</p>
        </div>
        <span>{formatNumber(issuesCount)} sản phẩm cần kiểm tra</span>
      </div>
      <label className="shopee-reconcile-search">
        <Search size={14} />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Tìm tên hoặc mã sản phẩm"
          aria-label="Tìm sản phẩm để đối soát"
        />
      </label>
      <button
        type="button"
        className={`shopee-reconcile-filter${onlyIssues ? " is-active" : ""}`}
        onClick={() => setOnlyIssues((value) => !value)}
        aria-pressed={onlyIssues}
        title="Thiếu giá sản phẩm/biến thể, thiếu số đã bán/tồn kho, tổng không khớp hoặc số liệu biến thể lệch số đối soát."
      >
        <AlertTriangle size={13} />
        {onlyIssues ? "Hiện tất cả" : `Chỉ xem cần kiểm tra (${formatNumber(issuesCount)})`}
      </button>
      <p className="shopee-reconcile-criteria">
        Đếm mỗi sản phẩm một lần nếu thiếu giá/số bán/tồn kho, tổng không khớp, thiếu giá biến thể, hoặc số liệu biến thể chưa khớp số đối soát.
      </p>
      <div className="shopee-reconcile-table-scroll">
        <table className="shopee-reconcile-table">
          <thead>
            <tr>
              <th>Sản phẩm / mã</th>
              <th>Tổng</th>
              <th>Đã bán</th>
              <th>Còn trong kho</th>
              <th>Giá hiện tại</th>
              <th>Doanh thu ước tính · tổng SL</th>
              <th>Doanh thu đã đạt · đã bán</th>
              <th>Kiểm tra dữ liệu</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {visibleProducts.map((product) => (
              <ProductReconciliationRow
                key={product.id}
                product={product}
                canEdit={canEdit}
                onEditProduct={onEditProduct}
                onShowRevenueDetails={setDetailProduct}
                onSaved={onSaved}
              />
            ))}
            {visibleProducts.length === 0 && (
              <tr><td className="shopee-reconcile-empty" colSpan={9}>Không tìm thấy sản phẩm phù hợp.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="shopee-reconcile-baseline-note">
        Chỉ có thể cảnh báo dữ liệu thiếu/sai trong danh sách hiện tại. Muốn tìm sản phẩm chưa từng được thêm, cần có danh sách chuẩn để đối chiếu.
      </p>
      {detailProduct && (
        <RevenueDetailsDialog
          product={detailProduct}
          canEdit={canEdit}
          onClose={() => setDetailProduct(null)}
          onEditProduct={onEditProduct}
        />
      )}
    </div>
  );
}

export default function ShopeeSalesInsights({
  onEditProduct,
  viewSelector,
}: {
  onEditProduct: (item: JsonRecord) => void;
  viewSelector: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [activeSection, setActiveSection] = useState<InsightSection>("stats");
  const [activeDetail, setActiveDetail] = useState<InsightDetailKey | null>(null);
  const canEdit = useAuthStore((state) =>
    (state.user?.permissions ?? []).includes("items.update"),
  );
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
    const totalKnown = products.filter((product) => product.total !== null);
    const knownStock = products.filter((product) => product.remaining !== null);
    const rated = products.filter((product) => product.rating !== null);
    const ratingGood = rated.filter((product) => (product.rating ?? 0) >= 4.5).length;
    const lowRated = rated.filter((product) => (product.rating ?? 5) < 4);
    const totalSold = soldKnown.reduce((sum, product) => sum + (product.sold ?? 0), 0);
    const totalQuantity = totalKnown.reduce((sum, product) => sum + (product.total ?? 0), 0);
    const totalStock = knownStock.reduce((sum, product) => sum + (product.remaining ?? 0), 0);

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
    const outOfStock = knownStock.filter((product) => product.remaining === 0).length;
    const lowStock = knownStock.filter(
      (product) => product.remaining !== null && product.remaining > 0 && product.remaining <= 5,
    ).length;
    const availableStock = knownStock.filter(
      (product) => product.remaining !== null && product.remaining > 5,
    ).length;
    const stockBuckets: Bucket[] = [
      { label: "Còn hàng · trên 5", count: availableStock, color: "#548365" },
      { label: "Tồn thấp · 1–5", count: lowStock, color: "#c5a85e" },
      { label: "Hết hàng", count: outOfStock, color: "#bd7069" },
      { label: "Chưa rõ tồn kho", count: products.length - knownStock.length, color: "#d9dfe1" },
    ];

    const revenueByProduct = products.map((product) => {
      const calculation = getRevenueCalculation(product);
      return {
        product,
        revenue: calculation.achievedRevenue,
        expectedRevenue: calculation.expectedRevenue,
      };
    });
    const revenueProducts = revenueByProduct.filter(
      (entry): entry is typeof entry & { expectedRevenue: NumberRange } => entry.expectedRevenue !== null,
    );
    const achievedRevenueProducts = revenueByProduct.filter(
      (entry): entry is typeof entry & { revenue: NumberRange } => entry.revenue !== null,
    );
    const totalEstimatedRevenue = revenueProducts.length > 0
      ? revenueProducts.reduce(
          (sum, entry) => ({
            min: sum.min + entry.expectedRevenue.min,
            max: sum.max + entry.expectedRevenue.max,
          }),
          { min: 0, max: 0 },
        )
      : null;
    const totalAchievedRevenue = achievedRevenueProducts.length > 0
      ? achievedRevenueProducts.reduce(
          (sum, entry) => ({
            min: sum.min + entry.revenue.min,
            max: sum.max + entry.revenue.max,
          }),
          { min: 0, max: 0 },
        )
      : null;
    const productProfits = products.flatMap((product) => {
      const profit = getProductProfit(product);
      return profit ? [{ product, profit }] : [];
    });
    const estimatedGrossProfit = productProfits.reduce(
      (sum, entry) => ({
        min: sum.min + entry.profit.min,
        max: sum.max + entry.profit.max,
      }),
      { min: 0, max: 0 },
    );
    const productsWithIssues = products.filter(
      (product) => getProductIssueLabels(product).length > 0,
    );
    return {
      soldKnown,
      totalKnown,
      rated,
      ratingGood,
      totalSold,
      totalQuantity,
      totalStock,
      totalEstimatedRevenue,
      totalAchievedRevenue,
      revenueByProduct,
      revenueProducts,
      achievedRevenueProducts,
      productsWithCost: productProfits.length,
      productProfits,
      productsWithIssues,
      estimatedGrossProfit,
      salesBuckets,
      ratingBuckets,
      stockBuckets,
      variants,
      knownStock,
      lowStock,
      outOfStock,
      lowRated,
    };
  }, [products]);

  const dailySnapshotsQuery = useQuery({
    queryKey: ["shopee-sales-daily-snapshots"],
    queryFn: async () => {
      const response = await api.get<{
        success: true;
        data: ShopeeDailySnapshot[];
        timestamp: string;
      }>("/items/daily-snapshots");
      return response.data.data;
    },
    enabled: activeSection === "charts",
    staleTime: 30_000,
  });
  const saveDailySnapshotMutation = useMutation({
    mutationFn: async (input: ShopeeDailySnapshotInput) => {
      const response = await api.put<{
        success: true;
        data: ShopeeDailySnapshot;
        timestamp: string;
      }>("/items/daily-snapshots/today", input);
      return response.data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ["shopee-sales-daily-snapshots"],
      });
    },
  });
  const saveDailySnapshot = saveDailySnapshotMutation.mutate;
  const dailySnapshotInput = useMemo<ShopeeDailySnapshotInput | null>(() => {
    if (!query.isSuccess || products.length === 0) return null;

    return {
      productCount: products.length,
      totalQuantity: analytics.totalQuantity,
      totalQuantityKnownProducts: analytics.totalKnown.length,
      soldQuantity: analytics.totalSold,
      soldQuantityKnownProducts: analytics.soldKnown.length,
      estimatedRevenue: analytics.totalEstimatedRevenue,
      estimatedRevenueProductCount: analytics.revenueProducts.length,
      achievedRevenue: analytics.totalAchievedRevenue,
      achievedRevenueProductCount: analytics.achievedRevenueProducts.length,
    };
  }, [analytics, products.length, query.isSuccess]);
  const dailySnapshotSignature = dailySnapshotInput
    ? JSON.stringify(dailySnapshotInput)
    : null;
  const submittedSnapshotSignature = useRef<string | null>(null);

  useEffect(() => {
    if (
      !dailySnapshotInput ||
      !dailySnapshotSignature ||
      submittedSnapshotSignature.current === dailySnapshotSignature
    ) {
      return;
    }

    submittedSnapshotSignature.current = dailySnapshotSignature;
    saveDailySnapshot(dailySnapshotInput, {
      onError: () => {
        submittedSnapshotSignature.current = null;
      },
    });
  }, [
    dailySnapshotInput,
    dailySnapshotSignature,
    saveDailySnapshot,
  ]);

  if (query.isLoading) {
    return (
      <section className="shopee-insights-panel workspace-panel" aria-label="Phân tích bán hàng Shopee">
        {viewSelector}
        <div className="shopee-insights-loading"><RefreshCw size={18} className="workspace-spin" /> Đang tổng hợp dữ liệu sản phẩm...</div>
      </section>
    );
  }

  if (query.isError) {
    return (
      <section className="shopee-insights-panel workspace-panel" aria-label="Phân tích bán hàng Shopee">
        {viewSelector}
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
  const detail = activeDetail ? insightDetailConfig[activeDetail] : null;
  const openMetric = (key: InsightDetailKey) => {
    setActiveDetail(key);
    setActiveSection(
      key === "expectedRevenue" ||
        key === "achievedRevenue" ||
        key === "sold" ||
        key === "rating" ||
        key === "stock"
        ? "charts"
        : "stats",
    );
  };
  const selectSection = (section: InsightSection) => {
    setActiveSection(section);
    setActiveDetail(null);
  };
  const retrySaveDailySnapshot = () => {
    if (!dailySnapshotInput || !dailySnapshotSignature) return;

    submittedSnapshotSignature.current = dailySnapshotSignature;
    saveDailySnapshot(dailySnapshotInput, {
      onError: () => {
        submittedSnapshotSignature.current = null;
      },
    });
  };

  return (
    <section className="shopee-insights-panel workspace-panel" aria-label="Phân tích bán hàng Shopee">
      {viewSelector}
      <div className="shopee-insights-heading">
        <div>
          <span className="shopee-insights-eyebrow">SHOPEE · PHÂN TÍCH DANH MỤC</span>
          <h2>{detail?.title ?? (
            activeSection === "stats"
              ? "Hiệu quả & chất lượng bán hàng"
              : "Biểu đồ thống kê"
          )}</h2>
          <p>
            {detail?.description
              ?? (activeSection === "stats"
                ? `Tổng hợp toàn bộ ${formatNumber(products.length)} sản phẩm Shopee đang lưu trong hệ thống.`
                : "Các biểu đồ được tách riêng khỏi thẻ chỉ số và bảng dữ liệu.")}
          </p>
        </div>
        <button type="button" className="workspace-refresh" onClick={() => void query.refetch()} disabled={query.isFetching}>
          <RefreshCw size={15} className={query.isFetching ? "workspace-spin" : ""} />
          Cập nhật
        </button>
      </div>

      <nav className="shopee-insight-sections" aria-label="Khu vực thống kê sản phẩm">
        <button
          type="button"
          className={activeSection === "stats" ? "is-active" : ""}
          aria-current={activeSection === "stats" ? "page" : undefined}
          onClick={() => selectSection("stats")}
        >
          Chỉ số &amp; Bảng
        </button>
        <button
          type="button"
          className={activeSection === "charts" ? "is-active" : ""}
          aria-current={activeSection === "charts" ? "page" : undefined}
          onClick={() => selectSection("charts")}
        >
          Biểu đồ
        </button>
      </nav>

      {products.length === 0 ? (
        <div className="shopee-insights-empty">
          <BarChart3 size={22} />
          <strong>Chưa có dữ liệu Shopee để phân tích</strong>
          <span>Hãy nhập dữ liệu Shopee vào hệ thống trước.</span>
        </div>
      ) : (
        <>
        {activeSection === "stats" && (
          <div className="shopee-stats-table-view">
            <div className="shopee-fibo-overview">
              <div className="shopee-fibo-primary">
                <OverviewCard
                  icon={CircleDollarSign}
                  label="DOANH THU ƯỚC TÍNH"
                  value={formatCurrencyRange(analytics.totalEstimatedRevenue)}
                  caption={`${formatNumber(analytics.revenueProducts.length)} sản phẩm có giá và tổng số lượng`}
                  onClick={() => openMetric("expectedRevenue")}
                  className="is-hero"
                />
                <div className="shopee-fibo-primary-secondary">
                  <OverviewCard
                    icon={Boxes}
                    label="SẢN PHẨM"
                    value={formatNumber(products.length)}
                    caption={`${formatNumber(analytics.variants.length)} biến thể`}
                    onClick={() => openMetric("catalog")}
                  />
                  <OverviewCard
                    icon={Package}
                    label="ĐÃ BÁN"
                    value={formatNumber(analytics.totalSold)}
                    caption={`${formatNumber(analytics.soldKnown.length)} sản phẩm có dữ liệu`}
                    onClick={() => openMetric("sold")}
                  />
                </div>
              </div>
              <div className="shopee-fibo-secondary">
                <OverviewCard
                  icon={CircleDollarSign}
                  label="DOANH THU ĐÃ ĐẠT"
                  value={formatCurrencyRange(analytics.totalAchievedRevenue)}
                  caption={`${formatNumber(analytics.achievedRevenueProducts.length)} sản phẩm có số bán`}
                  onClick={() => openMetric("achievedRevenue")}
                  className="is-revenue"
                />
                <OverviewCard
                  icon={Boxes}
                  label="TỔNG SỐ LƯỢNG"
                  value={formatNumber(analytics.totalQuantity)}
                  caption={`${formatNumber(analytics.totalKnown.length)} sản phẩm có số tổng`}
                  onClick={() => openMetric("quantity")}
                />
                <OverviewCard
                  icon={Warehouse}
                  label="CÒN TRONG KHO"
                  value={formatNumber(analytics.totalStock)}
                  caption={`${formatNumber(analytics.knownStock.length)} sản phẩm có tồn`}
                  onClick={() => openMetric("stock")}
                />
                <OverviewCard
                  icon={CircleDollarSign}
                  label="LÃI GỘP ƯỚC TÍNH"
                  value={analytics.productsWithCost > 0
                    ? formatCurrencyRange(analytics.estimatedGrossProfit)
                    : "Chưa có giá vốn"}
                  caption={`${formatNumber(analytics.productsWithCost)} sản phẩm đủ dữ liệu`}
                  onClick={() => openMetric("profit")}
                />
                <OverviewCard
                  icon={Star}
                  label="ĐÁNH GIÁ TỐT"
                  value={analytics.rated.length > 0 ? formatPercent(positiveRatingShare) : "—"}
                  caption={`${formatNumber(analytics.ratingGood)} sản phẩm đạt từ 4,5 sao`}
                  onClick={() => openMetric("rating")}
                />
                <OverviewCard
                  icon={AlertTriangle}
                  label="CẦN KIỂM TRA"
                  value={formatNumber(analytics.productsWithIssues.length)}
                  caption="Sản phẩm thiếu hoặc lệch số liệu"
                  onClick={() => openMetric("quality")}
                  className={analytics.productsWithIssues.length > 0 ? "is-warning" : ""}
                />
              </div>
            </div>
            <div className="shopee-insight-detail">
              {activeDetail && (
                <div className="shopee-detail-navigation">
                  <div className="shopee-detail-formula">
                    <strong>{detail?.title}</strong>
                    <span>{detail?.formula}</span>
                  </div>
                </div>
              )}
              {activeDetail === "profit" ? (
                <div className="shopee-insight-followup shopee-profit-table-region">
                  <div className="shopee-insight-followup-heading">
                    <div>
                      <h3>Lãi gộp theo sản phẩm</h3>
                      <p>{formatNumber(analytics.productProfits.length)} sản phẩm có đủ dữ liệu giá vốn và số đã bán.</p>
                    </div>
                  </div>
                  {analytics.productProfits.length > 0 ? (
                    <div className="shopee-reconcile-table-scroll">
                      <table className="shopee-reconcile-table shopee-profit-table">
                        <thead>
                          <tr>
                            <th>Sản phẩm</th>
                            <th>Đã bán</th>
                            <th>Doanh thu đã đạt</th>
                            <th>Giá vốn</th>
                            <th>Lãi gộp ước tính</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.productProfits.map(({ product, profit }) => (
                            <tr key={product.id}>
                              <td className="shopee-reconcile-product">
                                <strong title={product.name}>{product.name}</strong>
                                <small>{String(product.rawItem.code ?? product.id)}</small>
                              </td>
                              <td>{formatNumber(product.sold ?? 0)}</td>
                              <td>{formatCurrencyRange(getRevenueCalculation(product).achievedRevenue)}</td>
                              <td>{product.unitCost ? formatCurrencyRange(product.unitCost) : "Theo biến thể"}</td>
                              <td>{formatCurrencyRange(profit)}</td>
                              <td>
                                {canEdit && (
                                  <button
                                    type="button"
                                    className="shopee-profit-edit"
                                    onClick={() => onEditProduct(product.rawItem)}
                                  >
                                    Sửa
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="shopee-insight-all-clear">Chưa có sản phẩm đủ dữ liệu giá vốn để tính lãi gộp.</p>
                  )}
                </div>
              ) : (
                <ProductReconciliation
                  key={activeDetail}
                  products={products}
                  canEdit={canEdit}
                  onEditProduct={onEditProduct}
                  onSaved={() => {
                    void queryClient.invalidateQueries({ queryKey: ["shopee-sales-insights"] });
                  }}
                  heading={detail?.title ?? "Đối soát số lượng và doanh thu theo sản phẩm"}
                  description={activeDetail
                    ? detail?.description ?? "Tìm kiếm, đối chiếu số lượng và xem doanh thu chi tiết."
                    : "Sửa số lượng trực tiếp; tổng luôn bằng đã bán cộng còn trong kho."}
                  defaultOnlyIssues={activeDetail === "quality"}
                />
              )}
            </div>
          </div>
        )}

        {activeSection === "charts" && (
          <div className="shopee-insight-detail">
            {!activeDetail && (
              <DailyTrendChart
                snapshots={dailySnapshotsQuery.data ?? []}
                isLoading={dailySnapshotsQuery.isLoading}
                error={dailySnapshotsQuery.isError
                  ? getErrorMessage(dailySnapshotsQuery.error)
                  : null}
                isSaving={saveDailySnapshotMutation.isPending}
                saveError={saveDailySnapshotMutation.isError
                  ? getErrorMessage(saveDailySnapshotMutation.error)
                  : null}
                onRetryHistory={() => void dailySnapshotsQuery.refetch()}
                onRetrySave={retrySaveDailySnapshot}
              />
            )}
            {activeDetail && (
              <div className="shopee-detail-navigation">
                <button type="button" onClick={() => setActiveDetail(null)}>
                  <ArrowLeft size={15} />
                  Tất cả biểu đồ
                </button>
                <div className="shopee-detail-formula">
                  <strong>Cách tính</strong>
                  <span>{detail?.formula}</span>
                </div>
              </div>
            )}
            <div className={`shopee-insight-charts${activeDetail ? " is-focused" : ""}`}>
              {(!activeDetail || activeDetail === "expectedRevenue" || activeDetail === "achievedRevenue") && (
                <RevenueComparisonChart
                  products={analytics.revenueByProduct}
                  expectedTotal={analytics.totalEstimatedRevenue}
                  achievedTotal={analytics.totalAchievedRevenue}
                />
              )}
              {(!activeDetail || activeDetail === "sold") && (
                <DistributionChart
                  title="Phân bố theo lượng đã bán"
                  description={`${formatNumber(analytics.soldKnown.length)} / ${formatNumber(products.length)} sản phẩm có dữ liệu bán`}
                  buckets={analytics.salesBuckets}
                  denominator={products.length}
                />
              )}
              {(!activeDetail || activeDetail === "rating") && (
                <DistributionChart
                  title="Chất lượng đánh giá"
                  description={`${formatNumber(analytics.rated.length)} sản phẩm có điểm đánh giá hợp lệ`}
                  buckets={analytics.ratingBuckets}
                  denominator={products.length}
                />
              )}
              {(!activeDetail || activeDetail === "stock") && (
                <DistributionChart
                  title="Tình trạng tồn kho sản phẩm"
                  description={`${formatNumber(analytics.knownStock.length)} / ${formatNumber(products.length)} sản phẩm có số tồn kho`}
                  buckets={analytics.stockBuckets}
                  denominator={products.length}
                />
              )}
            </div>
            <p className="shopee-insight-note">
              Doanh thu tính theo giá hiện tại, không phải số tiền Shopee thực nhận; chưa trừ phí sàn, hoàn/hủy hoặc vận chuyển.
              Khi chưa phân bổ số bán theo biến thể, biểu đồ dùng dữ liệu tổng hợp của sản phẩm.
            </p>
          </div>
        )}

        </>
      )}
    </section>
  );
}
