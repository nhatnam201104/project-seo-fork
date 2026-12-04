import { useState } from "react";
import { Link } from "react-router";
import type { ProductListItem } from "~/features/admin-products/api/product.types";
import {
  isValidProductImageUrl,
  productInitials,
} from "~/features/admin-products/lib/product-meta";
import type { ProductDetail } from "~/features/product/api/product.types";
import { formatVnd } from "~/lib/format";
import {
  addCompareSlug,
  buildCompareHref,
  MAX_COMPARE_ITEMS,
  MIN_COMPARE_ITEMS,
} from "../lib/compare-query";

interface CompareEmptyStateProps {
  readonly selectedSlugs: readonly string[];
  readonly selectedProduct?: ProductDetail | null;
  readonly suggestions: readonly ProductListItem[];
  readonly errorMessage?: string | null;
}

export function CompareEmptyState({
  selectedSlugs,
  selectedProduct = null,
  suggestions,
  errorMessage = null,
}: CompareEmptyStateProps) {
  const [failedUrls, setFailedUrls] = useState<Readonly<Record<string, boolean>>>(
    {},
  );

  const markFailed = (url: string) => {
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const hasSingleSelection = !errorMessage && selectedSlugs.length === 1;
  const baseSlugs = errorMessage ? [] : selectedSlugs;
  const quickPairHref =
    baseSlugs.length === 0 && suggestions.length >= MIN_COMPARE_ITEMS
      ? buildCompareHref([suggestions[0]!.slug, suggestions[1]!.slug])
      : null;

  const selectedThumb = selectedProduct?.thumbnail_url?.trim() ?? "";
  const canShowSelectedThumb =
    isValidProductImageUrl(selectedThumb) && !failedUrls[selectedThumb];

  return (
    <div className="cmp-empty">
      {errorMessage ? (
        <div className="cmp-alert" role="alert">
          <p className="cmp-alert__title">Không thể tải bảng so sánh</p>
          <p className="cmp-alert__text">{errorMessage}</p>
        </div>
      ) : null}

      <div className="cmp-empty__intro">
        <div>
          <h2 className="cmp-empty__heading">
            {hasSingleSelection
              ? "Chọn thêm ít nhất 1 mẫu kính để bắt đầu so sánh"
              : `Chọn từ ${MIN_COMPARE_ITEMS} đến ${MAX_COMPARE_ITEMS} mẫu kính để đối chiếu thông số`}
          </h2>
          <p className="cmp-empty__copy">
            Đặt cạnh nhau khoảng giá, chất liệu gọng, kích thước, tùy chọn tròng,
            dáng mặt phù hợp và thời hạn bảo hành để chọn ra chiếc kính vừa vặn
            nhất.
          </p>
        </div>

        <div className="cmp-empty__actions">
          {quickPairHref ? (
            <Link className="cmp-btn-primary" to={quickPairHref}>
              So sánh nhanh 2 mẫu tiêu biểu
            </Link>
          ) : null}
          {errorMessage || selectedSlugs.length > 0 ? (
            <Link className="cmp-btn-ghost" to="/compare">
              Đặt lại so sánh
            </Link>
          ) : null}
          <Link className="cmp-btn-ghost" to="/products">
            Xem tất cả sản phẩm
          </Link>
        </div>
      </div>

      {hasSingleSelection ? (
        <div
          className="cmp-selected-bar"
          role="region"
          aria-label="Sản phẩm đang chọn để so sánh"
        >
          <div className="cmp-selected-bar__product">
            {canShowSelectedThumb ? (
              <img
                className="cmp-selected-bar__thumb"
                src={selectedThumb}
                alt={selectedProduct?.name ?? selectedSlugs[0] ?? ""}
                width={64}
                height={48}
                onError={() => markFailed(selectedThumb)}
              />
            ) : null}
            <div>
              <p className="cmp-selected-bar__eyebrow">Đã chọn 1/{MAX_COMPARE_ITEMS}</p>
              <p className="cmp-selected-bar__name">
                {selectedProduct ? (
                  <Link
                    to={`/products/${encodeURIComponent(selectedProduct.slug)}`}
                  >
                    {selectedProduct.name}
                  </Link>
                ) : (
                  selectedSlugs[0]
                )}
              </p>
              {selectedProduct ? (
                <p className="cmp-selected-bar__price">
                  {selectedProduct.brand.name} ·{" "}
                  {formatVnd(selectedProduct.min_price)}
                </p>
              ) : null}
            </div>
          </div>

          <Link className="cmp-reset-link" to="/compare">
            Bỏ chọn
          </Link>
        </div>
      ) : null}

      {suggestions.length > 0 ? (
        <section
          className="cmp-suggestions"
          aria-labelledby="cmp-suggestions-title"
        >
          <div className="cmp-suggestions__head">
            <h2 id="cmp-suggestions-title" className="cmp-suggestions__title">
              {hasSingleSelection
                ? "Chọn mẫu thứ hai để mở bảng so sánh ngay"
                : "Gợi ý sản phẩm nổi bật"}
            </h2>
            <p className="cmp-suggestions__hint">
              {hasSingleSelection
                ? "Nhấn chọn một sản phẩm bên dưới để so sánh trực tiếp."
                : "Chọn nhanh từ danh mục hiện có để thêm vào bảng so sánh."}
            </p>
          </div>

          <ul className="cmp-suggestions__grid">
            {suggestions.slice(0, 4).map((product) => {
              const imgUrl = product.thumbnail_url?.trim() ?? "";
              const canShowImg =
                isValidProductImageUrl(imgUrl) && !failedUrls[imgUrl];
              const nextHref = buildCompareHref(
                addCompareSlug(baseSlugs, product.slug),
              );

              return (
                <li key={product.id} className="cmp-suggestion">
                  <Link
                    className="cmp-suggestion__media"
                    to={`/products/${encodeURIComponent(product.slug)}`}
                    aria-label={product.name}
                  >
                    {canShowImg ? (
                      <img
                        className="cmp-suggestion__img"
                        src={imgUrl}
                        alt={product.name}
                        width={400}
                        height={300}
                        loading="lazy"
                        onError={() => markFailed(imgUrl)}
                      />
                    ) : (
                      <span
                        className="cmp-col-head__initials"
                        aria-hidden="true"
                      >
                        {productInitials(product.name)}
                      </span>
                    )}
                  </Link>

                  <p className="cmp-suggestion__brand">{product.brand.name}</p>
                  <h3 className="cmp-suggestion__name">
                    <Link to={`/products/${encodeURIComponent(product.slug)}`}>
                      {product.name}
                    </Link>
                  </h3>
                  <p className="cmp-suggestion__price">
                    {formatVnd(product.min_price)}
                  </p>
                  <Link
                    className="cmp-suggestion__cta"
                    to={nextHref}
                    aria-label={
                      hasSingleSelection
                        ? `So sánh cùng ${product.name}`
                        : `Chọn ${product.name} để so sánh`
                    }
                  >
                    {hasSingleSelection
                      ? "So sánh với mẫu này"
                      : "Chọn để so sánh"}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
