import { Form, Link, useRevalidator } from "react-router";
import type { Page } from "~/core/api";
import type {
  CategoryItem,
  CategoryTreeNode,
} from "~/features/admin-categories/api/category.types";
import {
  buildStorefrontCategoriesHref,
  STOREFRONT_CATEGORY_SORT_OPTIONS,
  type StorefrontCategoryQuery,
} from "../lib/storefront-category-query";
import { CategoryThumbnail } from "./CategoryThumbnail";
import "../styles/storefront-categories.css";

interface StorefrontCategoryDirectoryProps {
  readonly pageData: Page<CategoryItem>;
  readonly tree: ReadonlyArray<CategoryTreeNode>;
  readonly query: StorefrontCategoryQuery;
  readonly categoryCountMap?: ReadonlyMap<string, number>;
  readonly loadError?: string | null;
}

function collectDescendants(
  nodes: ReadonlyArray<CategoryTreeNode>,
): CategoryTreeNode[] {
  const items: CategoryTreeNode[] = [];
  for (const node of nodes) {
    items.push(node);
    if (node.children.length > 0) {
      items.push(...collectDescendants(node.children));
    }
  }
  return items;
}

export function StorefrontCategoryDirectory({
  pageData,
  tree,
  query,
  categoryCountMap,
  loadError = null,
}: StorefrontCategoryDirectoryProps) {
  const revalidator = useRevalidator();
  const hasFilters = Boolean(query.q) || query.sort !== "name,asc";
  const showGroupedShowcase = !hasFilters && tree.length > 0;
  const totalPages = Math.max(1, pageData.totalPages);
  const currentPage = query.page;
  const hasPrevPage = currentPage > 1;
  const hasNextPage = currentPage < pageData.totalPages;

  const resolveCount = (slug: string, fallback: number): number =>
    categoryCountMap?.get(slug.trim()) ?? fallback;

  return (
    <section
      className="sf-cats"
      aria-labelledby="storefront-categories-heading"
    >
      <div className="sf-cats__container">
        <header className="sf-cats__header">
          <div className="sf-cats__header-main">
            <h1 id="storefront-categories-heading">Danh mục sản phẩm</h1>
            <p className="sf-cats__lead">
              Khám phá bộ sưu tập gọng kính, kính râm và phụ kiện được phân
              nhóm rõ ràng theo dáng kính và nhu cầu sử dụng hằng ngày.
            </p>
          </div>
          <div className="sf-cats__count" aria-label="Tổng số danh mục">
            <strong>{pageData.totalElements.toLocaleString("vi-VN")}</strong>
            <span>danh mục</span>
          </div>
        </header>

        <Form
          method="get"
          action="/categories"
          className="sf-cats__controls"
          role="search"
          aria-label="Lọc và tìm kiếm danh mục"
          key={`${query.q}|${query.sort}`}
        >
          <div className="sf-cats__field">
            <label htmlFor="sf-category-search">Tìm danh mục</label>
            <input
              id="sf-category-search"
              name="q"
              type="search"
              maxLength={120}
              defaultValue={query.q}
              placeholder="Ví dụ: Kính cận, Kính râm, Gọng titan…"
            />
          </div>

          <div className="sf-cats__field">
            <label htmlFor="sf-category-sort">Sắp xếp</label>
            <select
              id="sf-category-sort"
              name="sort"
              defaultValue={query.sort}
            >
              {STOREFRONT_CATEGORY_SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sf-cats__control-actions">
            <button className="sf-cats__btn" type="submit">
              Lọc danh mục
            </button>
            {hasFilters ? (
              <Link
                className="sf-cats__btn sf-cats__btn--ghost"
                to="/categories"
              >
                Đặt lại
              </Link>
            ) : null}
          </div>
        </Form>

        {query.q ? (
          <div className="sf-cats__meta-bar">
            <span>Từ khóa: &ldquo;{query.q}&rdquo;</span>
            <span>
              {pageData.totalElements.toLocaleString("vi-VN")} kết quả
            </span>
          </div>
        ) : null}

        {loadError ? (
          <div className="sf-cats__state" role="alert">
            <h2>Tạm thời chưa thể tải danh sách danh mục</h2>
            <p>{loadError}</p>
            <button
              className="sf-cats__btn"
              type="button"
              onClick={() => void revalidator.revalidate()}
            >
              Thử lại
            </button>
          </div>
        ) : showGroupedShowcase ? (
          <div
            className="sf-cats__showcase"
            data-testid="category-grouped-showcase"
          >
            {tree.map((root) => {
              const rootCount = resolveCount(root.slug, root.product_count);
              const descendants = collectDescendants(root.children);
              return (
                <article
                  key={root.id}
                  className="sf-cat-group"
                  data-testid="category-group"
                >
                  <div className="sf-cat-group__head">
                    <CategoryThumbnail
                      name={root.name}
                      imageUrl={root.image_url}
                      variant="card"
                    />
                    <div className="sf-cat-group__info">
                      <div className="sf-cat-group__title-row">
                        <h2>
                          <Link
                            to={`/categories/${encodeURIComponent(root.slug)}`}
                          >
                            {root.name}
                          </Link>
                        </h2>
                        <span className="sf-cat-group__count">
                          {rootCount.toLocaleString("vi-VN")} sản phẩm
                        </span>
                      </div>
                      {root.meta_description ? (
                        <p className="sf-cat-group__desc">
                          {root.meta_description}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {descendants.length > 0 ? (
                    <div className="sf-cat-group__pills">
                      {descendants.map((node) => (
                        <Link
                          key={node.id}
                          className="sf-cat-pill"
                          to={`/categories/${encodeURIComponent(node.slug)}`}
                        >
                          {node.name}
                        </Link>
                      ))}
                    </div>
                  ) : (
                    <div className="sf-cat-group__pills">
                      <Link
                        className="sf-cat-pill"
                        to={`/categories/${encodeURIComponent(root.slug)}`}
                      >
                        Khám phá {root.name}
                      </Link>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        ) : pageData.content.length === 0 ? (
          <div className="sf-cats__state">
            <h2>
              {hasFilters
                ? "Không tìm thấy danh mục phù hợp"
                : "Chưa có danh mục nào đang hiển thị"}
            </h2>
            <p>
              {hasFilters
                ? "Không có danh mục nào khớp với bộ lọc hiện tại. Bạn có thể đặt lại bộ lọc để xem toàn bộ danh sách."
                : "Hệ thống danh mục đang được cập nhật. Vui lòng quay lại sau."}
            </p>
            {hasFilters ? (
              <Link className="sf-cats__btn" to="/categories">
                Đặt lại bộ lọc
              </Link>
            ) : null}
          </div>
        ) : (
          <>
            <div className="sf-cats__grid" data-testid="category-flat-grid">
              {pageData.content.map((category) => {
                const count = resolveCount(
                  category.slug,
                  category.product_count,
                );
                return (
                  <article key={category.id} className="sf-cat-card">
                    <div className="sf-cat-card__head">
                      <CategoryThumbnail
                        name={category.name}
                        imageUrl={category.image_url}
                        variant="card"
                      />
                      <span className="sf-cat-card__count">
                        {count.toLocaleString("vi-VN")} sản phẩm
                      </span>
                    </div>

                    <div className="sf-cat-card__body">
                      <h2>
                        <Link
                          to={`/categories/${encodeURIComponent(category.slug)}`}
                        >
                          {category.name}
                        </Link>
                      </h2>
                      <p>
                        {category.meta_description ||
                          `Khám phá danh mục ${category.name} chính hãng tại ProjectSale.`}
                      </p>
                    </div>

                    <div className="sf-cat-card__foot">
                      <Link
                        className="sf-cat-card__link"
                        to={`/categories/${encodeURIComponent(category.slug)}`}
                      >
                        Xem danh mục →
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>

            {pageData.totalPages > 1 ? (
              <nav
                className="sf-cats__pagination"
                aria-label="Phân trang danh mục"
              >
                <span className="sf-cats__pagination-info">
                  Trang {currentPage} / {totalPages}
                </span>
                <div className="sf-cats__pagination-links">
                  {hasPrevPage ? (
                    <Link
                      className="sf-cats__page-link"
                      to={buildStorefrontCategoriesHref(query, currentPage - 1)}
                    >
                      ← Trang trước
                    </Link>
                  ) : (
                    <span className="sf-cats__page-link" aria-disabled="true">
                      ← Trang trước
                    </span>
                  )}
                  {hasNextPage ? (
                    <Link
                      className="sf-cats__page-link"
                      to={buildStorefrontCategoriesHref(query, currentPage + 1)}
                    >
                      Trang sau →
                    </Link>
                  ) : (
                    <span className="sf-cats__page-link" aria-disabled="true">
                      Trang sau →
                    </span>
                  )}
                </div>
              </nav>
            ) : null}
          </>
        )}
      </div>
    </section>
  );
}
