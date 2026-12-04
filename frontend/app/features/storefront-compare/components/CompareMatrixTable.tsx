import { useState } from "react";
import { Link } from "react-router";
import type { ProductListItem } from "~/features/admin-products/api/product.types";
import {
  isValidProductImageUrl,
  productInitials,
} from "~/features/admin-products/lib/product-meta";
import { formatVnd } from "~/lib/format";
import type { CompareItem, ComparePayload } from "../api/compare.types";
import {
  addCompareSlug,
  buildCompareHref,
  MAX_COMPARE_ITEMS,
  removeCompareSlug,
} from "../lib/compare-query";

interface CompareMatrixTableProps {
  readonly payload: ComparePayload;
  readonly slugs: readonly string[];
  readonly diffOnly: boolean;
  readonly suggestions?: readonly ProductListItem[];
}

function formatItemPriceRange(item: CompareItem): string {
  if (item.max_price > item.min_price) {
    return `${formatVnd(item.min_price)} – ${formatVnd(item.max_price)}`;
  }
  return formatVnd(item.min_price);
}

function highlightLabelsFor(
  item: CompareItem,
  payload: ComparePayload,
): string[] {
  const tags: string[] = [];
  if (payload.highlights.lowest_price_slug === item.slug) {
    tags.push("Giá tốt nhất");
  }
  if (payload.highlights.highest_rated_slug === item.slug) {
    tags.push("Đánh giá cao nhất");
  }
  if (payload.highlights.longest_warranty_slug === item.slug) {
    tags.push("Bảo hành dài nhất");
  }
  return tags;
}

export function CompareMatrixTable({
  payload,
  slugs,
  diffOnly,
  suggestions = [],
}: CompareMatrixTableProps) {
  const [failedUrls, setFailedUrls] = useState<Readonly<Record<string, boolean>>>(
    {},
  );

  const markFailed = (url: string) => {
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const visibleRows = diffOnly
    ? payload.attributes.filter((row) => row.differs)
    : payload.attributes;

  const toggleDiffHref = buildCompareHref(slugs, { diffOnly: !diffOnly });
  const canAddMore =
    payload.items.length < MAX_COMPARE_ITEMS && suggestions.length > 0;

  return (
    <div className="cmp-matrix-wrap">
      <div className="cmp-toolbar" role="region" aria-label="Điều khiển bảng so sánh">
        <p className="cmp-toolbar__status">
          Đang so sánh <strong>{payload.items.length}</strong> sản phẩm ·{" "}
          <strong>
            {payload.highlights.differing_count}/
            {payload.highlights.total_attribute_count}
          </strong>{" "}
          tiêu chí khác biệt
        </p>

        <div className="cmp-toolbar__actions">
          <Link
            className={
              diffOnly
                ? "cmp-toggle-link cmp-toggle-link--active"
                : "cmp-toggle-link"
            }
            to={toggleDiffHref}
            data-diff-only={diffOnly ? "true" : "false"}
          >
            Chỉ hiện điểm khác biệt ({payload.highlights.differing_count}/
            {payload.highlights.total_attribute_count})
          </Link>

          <Link className="cmp-reset-link" to="/compare">
            Đặt lại so sánh
          </Link>
        </div>
      </div>

      <div
        className="cmp-table-scroll"
        role="region"
        aria-label="Bảng thông số so sánh sản phẩm"
      >
        <table className="cmp-table">
          <thead>
            <tr>
              <th scope="col" className="cmp-table__corner">
                <span className="cmp-table__corner-label">Tiêu chí so sánh</span>
              </th>

              {payload.items.map((item) => {
                const thumbUrl = item.thumbnail_url?.trim() ?? "";
                const canShowImg =
                  isValidProductImageUrl(thumbUrl) && !failedUrls[thumbUrl];
                const detailHref = `/products/${encodeURIComponent(item.slug)}`;
                const removeHref = buildCompareHref(
                  removeCompareSlug(slugs, item.slug),
                  { diffOnly },
                );
                const highlightTags = highlightLabelsFor(item, payload);

                return (
                  <th key={item.id} scope="col">
                    <div className="cmp-col-head" data-compare-slug={item.slug}>
                      <Link
                        className="cmp-col-head__media"
                        to={detailHref}
                        aria-label={item.name}
                      >
                        {canShowImg ? (
                          <img
                            className="cmp-col-head__img"
                            src={thumbUrl}
                            alt={item.name}
                            width={480}
                            height={360}
                            loading="eager"
                            onError={() => markFailed(thumbUrl)}
                          />
                        ) : (
                          <span
                            className="cmp-col-head__initials"
                            aria-hidden="true"
                          >
                            {productInitials(item.name)}
                          </span>
                        )}
                      </Link>

                      <p className="cmp-col-head__brand">{item.brand.name}</p>

                      <h2 className="cmp-col-head__title">
                        <Link to={detailHref}>{item.name}</Link>
                      </h2>

                      <p className="cmp-col-head__price">
                        {formatItemPriceRange(item)}
                      </p>

                      <div className="cmp-col-head__status">
                        <span
                          className={
                            item.in_stock
                              ? "cmp-stock-tag"
                              : "cmp-stock-tag cmp-stock-tag--out"
                          }
                        >
                          {item.in_stock
                            ? `Còn hàng (${item.in_stock_variant_count}/${item.total_variant_count} phiên bản)`
                            : "Tạm hết hàng"}
                        </span>
                      </div>

                      {highlightTags.length > 0 ? (
                        <div className="cmp-highlights">
                          {highlightTags.map((tag) => (
                            <span key={tag} className="cmp-highlight-tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      <div className="cmp-col-head__actions">
                        <Link
                          className="cmp-col-head__detail-link"
                          to={detailHref}
                        >
                          Xem chi tiết
                        </Link>
                        <Link
                          className="cmp-col-head__remove-link"
                          to={removeHref}
                          aria-label={`Bỏ ${item.name} khỏi so sánh`}
                        >
                          Bỏ khỏi so sánh
                        </Link>
                      </div>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td
                  colSpan={payload.items.length + 1}
                  className="cmp-row__empty-diff"
                >
                  Các sản phẩm đang chọn có thông số tương đồng hoàn toàn.
                  <Link to={buildCompareHref(slugs, { diffOnly: false })}>
                    Hiện toàn bộ tiêu chí
                  </Link>
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => (
                <tr
                  key={row.key}
                  className={row.differs ? "cmp-row cmp-row--diff" : "cmp-row"}
                  data-attribute-key={row.key}
                  data-differs={row.differs ? "true" : "false"}
                >
                  <th scope="row" className="cmp-row__label">
                    {row.differs ? (
                      <span
                        className="cmp-row__diff-mark"
                        aria-hidden="true"
                      />
                    ) : null}
                    {row.label}
                  </th>
                  {row.values.map((value, idx) => (
                    <td
                      key={`${row.key}-${payload.items[idx]?.slug ?? idx}`}
                      className="cmp-row__value"
                    >
                      {value}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {canAddMore ? (
        <section
          className="cmp-suggestions"
          aria-labelledby="cmp-add-more-title"
        >
          <div className="cmp-suggestions__head">
            <h2 id="cmp-add-more-title" className="cmp-suggestions__title">
              Thêm sản phẩm vào bảng so sánh
            </h2>
            <p className="cmp-suggestions__hint">
              Còn có thể thêm tối đa {MAX_COMPARE_ITEMS - payload.items.length}{" "}
              sản phẩm nữa.
            </p>
          </div>

          <ul className="cmp-suggestions__grid">
            {suggestions.slice(0, 4).map((product) => {
              const imgUrl = product.thumbnail_url?.trim() ?? "";
              const canShowImg =
                isValidProductImageUrl(imgUrl) && !failedUrls[imgUrl];
              const nextHref = buildCompareHref(
                addCompareSlug(slugs, product.slug),
                { diffOnly },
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
                    aria-label={`Thêm ${product.name} vào so sánh`}
                  >
                    + Thêm vào so sánh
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
