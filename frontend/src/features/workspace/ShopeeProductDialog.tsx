import { useEffect, useState } from "react";
import { AlertCircle, LoaderCircle, Plus, Save, Trash2, X } from "lucide-react";

import api from "../../lib/api";

type JsonRecord = Record<string, unknown>;

type ShopeeVariant = {
  option: string;
  price: string;
  discount: string;
  unitCostText: string;
  stockText: string;
  soldText: string;
  disabled: boolean;
};

type ShopeeProductDialogProps = {
  item: JsonRecord;
  canEdit: boolean;
  onClose: () => void;
  onSaved: (item: JsonRecord) => void;
  onDeleted: () => void;
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function getAttributes(item: JsonRecord): JsonRecord {
  return isRecord(item.attributes) ? item.attributes : {};
}

function getVariants(item: JsonRecord): ShopeeVariant[] {
  const attributes = getAttributes(item);
  let value = item.variants ?? attributes.variants;

  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];

  return value.filter(isRecord).map((variant) => ({
    option: typeof variant.option === "string" ? variant.option : "",
    price: typeof variant.price === "string" ? variant.price : "",
    discount: typeof variant.discount === "string" ? variant.discount : "",
    unitCostText: typeof variant.unitCostText === "string" ? variant.unitCostText : "",
    stockText: typeof variant.stockText === "string" ? variant.stockText : "",
    soldText: typeof variant.soldText === "string" ? variant.soldText : "",
    disabled: variant.disabled === true,
  }));
}

function parsePriceValues(price: string): number[] {
  return (price.match(/\d[\d.,]*/g) ?? [])
    .map((value) => Number(value.replace(/[.,]/g, "")))
    .filter((value) => Number.isFinite(value) && value >= 0);
}

function formatPriceValues(prices: number[]): string {
  if (prices.length === 0) return "";
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const format = (value: number) => `${new Intl.NumberFormat("vi-VN").format(value)} ₫`;
  return min === max ? format(min) : `${format(min)} - ${format(max)}`;
}

function formatPriceRange(variants: ShopeeVariant[]): string {
  return formatPriceValues(variants.flatMap((variant) => parsePriceValues(variant.price)));
}

function parseDiscountRate(value: string): number {
  const parsed = Number.parseFloat(value.trim().replace(",", "."));
  return value.trim() ? parsed : 0;
}

function normalizeDiscountInput(value: string): string {
  const match = value.replace(",", ".").match(/\d+(?:\.\d+)?/);
  return match?.[0] ?? "";
}

function formatDiscountedPrice(price: string, discount: string): string {
  const rate = parseDiscountRate(discount);
  return formatPriceValues(
    parsePriceValues(price).map((value) => Math.round(value * (1 - rate / 100))),
  );
}

function inferPriceBeforeDiscount(price: string, discount: string): string {
  const rate = parseDiscountRate(discount);
  if (!Number.isFinite(rate) || rate <= 0 || rate >= 100) return price;
  return formatPriceValues(
    parsePriceValues(price).map((value) => Math.round(value / (1 - rate / 100))),
  );
}

function getResponseItem(value: unknown): JsonRecord | null {
  if (!isRecord(value)) return null;
  const payload = isRecord(value.data) ? value.data : value;
  return isRecord(payload.data) ? payload.data : payload;
}

function getErrorMessage(error: unknown): string {
  if (isRecord(error) && isRecord(error.response) && isRecord(error.response.data)) {
    const body = error.response.data;
    const serverError = isRecord(body.error) ? body.error : body;
    if (typeof serverError.message === "string") return serverError.message;
  }
  return error instanceof Error ? error.message : "Không thể cập nhật sản phẩm.";
}

export default function ShopeeProductDialog({
  item,
  canEdit,
  onClose,
  onSaved,
  onDeleted,
}: ShopeeProductDialogProps) {
  const [name, setName] = useState(String(item.name ?? ""));
  const attributes = getAttributes(item);
  const [soldText, setSoldText] = useState(
    String(item.sourceSold ?? attributes.soldText ?? ""),
  );
  const [rating, setRating] = useState(
    String(item.sourceRating ?? attributes.rating ?? ""),
  );
  const [unitCostText, setUnitCostText] = useState(String(attributes.unitCostText ?? ""));
  const [variants, setVariants] = useState(() => getVariants(item));
  const savedPrice = String(item.sourcePrice ?? attributes.priceText ?? "");
  const savedDiscount = String(item.sourceDiscount ?? attributes.discount ?? "");
  const savedOriginalPrice = String(item.sourceOriginalPrice ?? attributes.originalPriceText ?? "");
  const [mainPrice, setMainPrice] = useState(
    savedOriginalPrice || inferPriceBeforeDiscount(savedPrice, savedDiscount),
  );
  const [mainDiscount, setMainDiscount] = useState(normalizeDiscountInput(savedDiscount));
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving && !deleting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deleting, onClose, saving]);

  const resizeVariants = (count: number) => {
    const safeCount = Math.max(0, Math.min(500, Math.trunc(count)));
    setVariants((current) => {
      if (safeCount <= current.length) return current.slice(0, safeCount);
      return [
        ...current,
        ...Array.from({ length: safeCount - current.length }, () => ({
          option: "",
          price: "",
          discount: "",
          unitCostText: "",
          stockText: "",
          soldText: "",
          disabled: false,
        })),
      ];
    });
  };

  const updateVariant = (index: number, patch: Partial<ShopeeVariant>) => {
    setVariants((current) =>
      current.map((variant, variantIndex) =>
        variantIndex === index ? { ...variant, ...patch } : variant,
      ),
    );
  };

  const save = async () => {
    if (!name.trim()) {
      setError("Tên sản phẩm không được để trống.");
      return;
    }
    const discountRate = parseDiscountRate(mainDiscount);
    if (
      variants.length === 0 &&
      mainDiscount.trim() &&
      (!Number.isFinite(discountRate) || discountRate < 0 || discountRate > 100)
    ) {
      setError("Giảm giá phải nằm trong khoảng từ 0 đến 100%.");
      return;
    }
    if (variants.length === 0 && mainDiscount.trim() && !mainPrice.trim()) {
      setError("Hãy nhập giá sản phẩm trước khi áp dụng giảm giá.");
      return;
    }
    if (variants.length === 0 && mainPrice.trim() && parsePriceValues(mainPrice).length === 0) {
      setError("Giá sản phẩm phải có ít nhất một giá trị số.");
      return;
    }
    if (unitCostText.trim() && parsePriceValues(unitCostText).length === 0) {
      setError("Giá vốn phải có ít nhất một giá trị số.");
      return;
    }
    if (variants.some((variant) => variant.unitCostText.trim() && parsePriceValues(variant.unitCostText).length === 0)) {
      setError("Giá vốn biến thể phải có ít nhất một giá trị số.");
      return;
    }

    setSaving(true);
    setError("");
    const priceText = variants.length > 0
      ? formatPriceRange(variants)
      : mainPrice.trim()
        ? formatDiscountedPrice(mainPrice, mainDiscount)
        : savedPrice;
    const nextAttributes: JsonRecord = {
      ...attributes,
      name: name.trim(),
      priceText,
      ...(variants.length === 0 && mainPrice.trim()
        ? { originalPriceText: mainPrice.trim() }
        : {}),
      ...(variants.length === 0
        ? { discount: mainDiscount.trim() ? `${discountRate}%` : "" }
        : {}),
      unitCostText: unitCostText.trim(),
      soldText: soldText.trim(),
      rating: rating.trim(),
      optionCount: variants.length,
      variants: JSON.stringify(variants),
    };

    try {
      const response = await api.patch(`/items/${String(item.id)}`, {
        name: name.trim(),
        attributes: nextAttributes,
      });
      const updatedItem = getResponseItem(response.data);
      if (!updatedItem) throw new Error("Máy chủ không trả về vật phẩm đã cập nhật.");
      onSaved(updatedItem);
    } catch (saveError) {
      setError(getErrorMessage(saveError));
    } finally {
      setSaving(false);
    }
  };

  const deleteProduct = async () => {
    if (!window.confirm(`Xóa sản phẩm “${String(item.name ?? "")}”? Thao tác này không thể hoàn tác.`)) {
      return;
    }
    setDeleting(true);
    setError("");
    try {
      await api.delete(`/items/${String(item.id)}`);
      onDeleted();
    } catch (deleteError) {
      setError(getErrorMessage(deleteError));
    } finally {
      setDeleting(false);
    }
  };

  const busy = saving || deleting;
  const productPrice = formatPriceRange(variants) || savedPrice || "—";
  const mainSalePrice = formatDiscountedPrice(mainPrice, mainDiscount);

  return (
    <div
      className="shopee-product-dialog-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <section
        className="shopee-product-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shopee-product-dialog-title"
      >
        <header className="shopee-product-dialog-header">
          <div>
            <span className="shopee-dialog-eyebrow">CHI TIẾT SẢN PHẨM SHOPEE</span>
            <h2 id="shopee-product-dialog-title">{String(item.name ?? "Sản phẩm")}</h2>
            <p>{String(item.code ?? "")} · Dòng chính và các biến thể được phân biệt riêng</p>
          </div>
          <div className="shopee-dialog-header-actions">
            {canEdit && (
              <button
                type="button"
                className="shopee-dialog-delete"
                onClick={() => void deleteProduct()}
                disabled={busy}
              >
                {deleting ? <LoaderCircle size={15} className="workspace-spin" /> : <Trash2 size={15} />}
                Xóa sản phẩm
              </button>
            )}
            <button type="button" className="shopee-dialog-close" onClick={onClose} disabled={busy} aria-label="Đóng">
              <X size={18} />
            </button>
          </div>
        </header>

        <div className="shopee-dialog-legend">
          <span className="shopee-main-legend">DÒNG CHÍNH</span>
          <span>Sản phẩm tổng hợp</span>
          <span className="shopee-variant-legend">BIẾN THỂ</span>
          <span>Tùy chọn cụ thể của sản phẩm</span>
        </div>

        <div className="shopee-product-table-scroll">
          <table className="shopee-product-table">
            <thead>
              <tr>
                <th>Loại dòng</th>
                <th>Tên / Phân loại</th>
                <th>Giá</th>
                <th>Giảm giá</th>
                <th title="Giá vốn một đơn vị; giá vốn ở biến thể sẽ được ưu tiên nếu đã nhập">Giá vốn / đơn vị</th>
                <th>Số biến thể</th>
                <th>Tồn khả dụng</th>
                <th>Đã bán</th>
                <th>Đánh giá</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              <tr className="shopee-product-main-row">
                <td><span className="shopee-main-badge">SẢN PHẨM CHÍNH</span></td>
                <td>
                  {canEdit ? (
                    <input aria-label="Tên sản phẩm chính" value={name} onChange={(event) => setName(event.target.value)} disabled={busy} />
                  ) : name}
                </td>
                <td className="shopee-product-price">
                  {canEdit && variants.length === 0 ? (
                    <div className="shopee-single-price">
                      <input
                        aria-label="Giá sản phẩm"
                        value={mainPrice}
                        onChange={(event) => setMainPrice(event.target.value)}
                        disabled={busy}
                      />
                      <small>Giá sau giảm: {mainSalePrice || "—"}</small>
                    </div>
                  ) : productPrice}
                </td>
                <td>
                  {canEdit && variants.length === 0 ? (
                    <input
                      aria-label="Giảm giá sản phẩm (%)"
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      value={mainDiscount}
                      onChange={(event) => setMainDiscount(event.target.value)}
                      disabled={busy}
                    />
                  ) : String(item.sourceDiscount ?? attributes.discount ?? "—") || "—"}
                </td>
                <td>
                  {canEdit ? (
                    <input
                      aria-label="Giá vốn mặc định mỗi đơn vị"
                      inputMode="decimal"
                      placeholder="VD: 15000"
                      value={unitCostText}
                      onChange={(event) => setUnitCostText(event.target.value)}
                      disabled={busy}
                    />
                  ) : unitCostText || "—"}
                </td>
                <td>
                  {canEdit ? (
                    <input
                      aria-label="Số biến thể"
                      type="number"
                      min="0"
                      max="500"
                      value={variants.length}
                      onChange={(event) => resizeVariants(Number(event.target.value) || 0)}
                      disabled={busy}
                    />
                  ) : variants.length}
                </td>
                <td>—</td>
                <td>
                  {canEdit ? (
                    <input aria-label="Số đã bán" value={soldText} onChange={(event) => setSoldText(event.target.value)} disabled={busy} />
                  ) : soldText || "—"}
                </td>
                <td>
                  {canEdit ? (
                    <input aria-label="Đánh giá sản phẩm" value={rating} onChange={(event) => setRating(event.target.value)} disabled={busy} />
                  ) : rating || "—"}
                </td>
                <td><span className="shopee-main-status">Thông tin chung</span></td>
              </tr>
              {variants.map((variant, index) => (
                <tr className="shopee-product-variant-row" key={`variant-${index}`}>
                  <td><span className="shopee-variant-badge">BIẾN THỂ {String(index + 1).padStart(2, "0")}</span></td>
                  <td>
                    {canEdit ? (
                      <input
                        aria-label={`Tên biến thể ${index + 1}`}
                        value={variant.option}
                        onChange={(event) => updateVariant(index, { option: event.target.value })}
                        disabled={busy}
                      />
                    ) : variant.option || "(chưa đặt tên)"}
                  </td>
                  <td>
                    {canEdit ? (
                      <input
                        aria-label={`Giá biến thể ${index + 1}`}
                        value={variant.price}
                        onChange={(event) => updateVariant(index, { price: event.target.value })}
                        disabled={busy}
                      />
                    ) : variant.price || "—"}
                  </td>
                  <td>
                    {canEdit ? (
                      <input
                        aria-label={`Giảm giá biến thể ${index + 1}`}
                        value={variant.discount}
                        onChange={(event) => updateVariant(index, { discount: event.target.value })}
                        disabled={busy}
                      />
                    ) : variant.discount || "—"}
                  </td>
                  <td>
                    {canEdit ? (
                      <input
                        aria-label={`Giá vốn mỗi đơn vị của biến thể ${index + 1}`}
                        inputMode="decimal"
                        placeholder="Dùng giá vốn mặc định"
                        value={variant.unitCostText}
                        onChange={(event) => updateVariant(index, { unitCostText: event.target.value })}
                        disabled={busy}
                      />
                    ) : variant.unitCostText || unitCostText || "—"}
                  </td>
                  <td className="shopee-inherited-value">—</td>
                  <td>
                    {canEdit ? (
                      <input
                        aria-label={`Tồn kho biến thể ${index + 1}`}
                        value={variant.stockText}
                        onChange={(event) => updateVariant(index, { stockText: event.target.value })}
                        disabled={busy}
                      />
                    ) : variant.stockText || "—"}
                  </td>
                  <td>
                    {canEdit ? (
                      <input
                        aria-label={`Số đã bán biến thể ${index + 1}`}
                        value={variant.soldText}
                        onChange={(event) => updateVariant(index, { soldText: event.target.value })}
                        disabled={busy}
                      />
                    ) : variant.soldText || "—"}
                  </td>
                  <td className="shopee-inherited-value" title="Đánh giá đang được ghi nhận ở cấp sản phẩm">Theo sản phẩm</td>
                  <td>
                    <div className="shopee-variant-state">
                      {canEdit ? (
                        <label className="shopee-disabled-toggle">
                          <input
                            type="checkbox"
                            checked={variant.disabled}
                            onChange={(event) => updateVariant(index, { disabled: event.target.checked })}
                            disabled={busy}
                          />
                          Ngừng bán
                        </label>
                      ) : variant.disabled ? "Ngừng bán" : "Đang bán"}
                      {canEdit && (
                        <button
                          type="button"
                          className="shopee-variant-remove"
                          title={`Xóa biến thể ${index + 1}`}
                          aria-label={`Xóa biến thể ${index + 1}`}
                          onClick={() => setVariants((current) => current.filter((_entry, variantIndex) => variantIndex !== index))}
                          disabled={busy}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {canEdit && (
          <div className="shopee-dialog-add-row">
            <button
              type="button"
              className="workspace-secondary-button"
              onClick={() => resizeVariants(variants.length + 1)}
              disabled={busy || variants.length >= 500}
            >
              <Plus size={15} /> Thêm biến thể
            </button>
            <span>Giá tổng hợp và số biến thể sẽ được cập nhật theo các dòng biến thể khi lưu.</span>
          </div>
        )}

        {error && (
          <div className="workspace-feedback is-error shopee-dialog-error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <footer className="shopee-product-dialog-footer">
          <span>Đã bán và đánh giá là thông tin chung của sản phẩm, không phải số liệu riêng từng biến thể.</span>
          <div>
            <button type="button" className="workspace-secondary-button" onClick={onClose} disabled={busy}>Đóng</button>
            {canEdit && (
              <button type="button" className="workspace-primary-button" onClick={() => void save()} disabled={busy}>
                {saving ? <LoaderCircle size={15} className="workspace-spin" /> : <Save size={15} />}
                {saving ? "Đang lưu..." : "Lưu thay đổi"}
              </button>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
}
