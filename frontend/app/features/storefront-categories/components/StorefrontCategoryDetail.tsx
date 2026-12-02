import { Fragment, useCallback, useContext, useRef, useState } from "react";
import {
  Link,
  UNSAFE_DataRouterContext,
  UNSAFE_DataRouterStateContext,
  useNavigate,
} from "react-router";
import { emptyPage, type Page } from "~/core/api";
import type { CategoryDetail } from "~/features/admin-categories/api/category.types";
import {
  EMPTY_PRODUCT_FACETS,
  type CategoryFacet,
  type ProductFacets,
  type ProductGender,
  type ProductListItem,
} from "~/features/admin-products/api/product.types";
import { PlpActiveChips } from "~/features/storefront-products/components/PlpActiveChips";
import { PlpFilterDrawer } from "~/features/storefront-products/components/PlpFilterDrawer";
import { PlpStickyToolbar } from "~/features/storefront-products/components/PlpStickyToolbar";
import { ProductCard } from "~/features/storefront-products/components/ProductCard";
import {
  DEFAULT_STOREFRONT_PRODUCT_SIZE,
  DEFAULT_STOREFRONT_PRODUCT_SORT,
  type StorefrontProductQuery,
  type StorefrontProductSort,
} from "~/features/storefront-products/lib/storefront-product-query";
import {
  buildCategoryProductsHref,
  CATEGORY_PRODUCT_SORT_OPTIONS,
  countCategoryActiveFilters,
  hasCategorySubFilters,
  isValidCategoryImageUrl,
} from "../lib/storefront-category-query";
import { CategoryThumbnail } from "./CategoryThumbnail";
import "../styles/storefront-categories.css";

interface StorefrontCategoryDetailProps {
  readonly category: CategoryDetail;
  readonly pageData?: Page<ProductListItem>;
  readonly query?: StorefrontProductQuery;
  readonly facets?: ProductFacets;
  readonly savedProductIds?: ReadonlySet<string>;
  readonly categoryCountMap?: ReadonlyMap<string, number>;
  readonly siblingCategories?: ReadonlyArray<CategoryFacet>;
  readonly loadError?: string | null;
}

function createFallbackCategoryQuery(
  categorySlug: string,
): StorefrontProductQuery {
  return {
    q: "",
    category: categorySlug,
    brand: "",
    brands: [],
    gender: "",
    genders: [],
    colors: [],
    materials: [],
    faceTags: [],
    minPrice: null,
    maxPrice: null,
    priceRangeSwapped: false,
    inStock: null,
    sort: DEFAULT_STOREFRONT_PRODUCT_SORT,
    page: 1,
    apiPage: 0,
    size: DEFAULT_STOREFRONT_PRODUCT_SIZE,
  };
}

function visiblePages(current: number, total: number): number[] {
  const pages: number[] = [];
  const start = Math.max(1, current - 2);
  const end = Math.min(total, current + 2);
  for (let p = start; p <= end; p += 1) {
    pages.push(p);
  }
  return pages;
}

export function StorefrontCategoryDetail({
  category,
  pageData = emptyPage<ProductListItem>(DEFAULT_STOREFRONT_PRODUCT_SIZE),
  query: providedQuery,
  facets = EMPTY_PRODUCT_FACETS,
  savedProductIds,
  categoryCountMap,
  siblingCategories = [],
  loadError = null,
}: StorefrontCategoryDetailProps) {
  const navigate = useNavigate();
  const dataRouter = useContext(UNSAFE_DataRouterContext);
  const dataRouterState = useContext(UNSAFE_DataRouterStateContext);
  const filterButtonRef = useRef<HTMLButtonElement | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [failedHeroUrl, setFailedHeroUrl] = useState<string | null>(null);

  const query = providedQuery ?? createFallbackCategoryQuery(category.slug);
  const basePath = `/categories/${encodeURIComponent(category.slug)}`;

  const crumbs =
    category.breadcrumb.length > 0
      ? category.breadcrumb
      : [{ id: category.id, name: category.name, slug: category.slug }];
  const parentCrumb = crumbs.length > 1 ? crumbs[crumbs.length - 2] : null;

  const heroImageUrl = category.image_url?.trim() ?? "";
  const hasHeroImage =
    isValidCategoryImageUrl(heroImageUrl) && failedHeroUrl !== heroImageUrl;

  const rolledUpCount =
    categoryCountMap?.get(category.slug.trim()) ??
    (pageData.totalElements > 0 ? pageData.totalElements : category.product_count);

  const hasChildren = category.children.length > 0;
  const isLeafWithParent =
    !hasChildren && (category.parent_id !== null || parentCrumb !== null);

  const siblingPills =
    siblingCategories.length > 0
      ? siblingCategories
      : [
          {
            id: category.id,
            slug: category.slug,
            name: category.name,
            path: category.path,
            depth: Math.max(0, category.depth - 1),
            count: rolledUpCount,
          },
        ];

  const hasSubFilters = hasCategorySubFilters(query);
  const activeFilterCount = countCategoryActiveFilters(query);
  const totalPages = Math.max(1, pageData.totalPages);
  const currentPage = query.page;
  const hasPrevPage = currentPage > 1;
  const hasNextPage = currentPage < pageData.totalPages;
  const outOfRangePage =
    pageData.totalElements > 0 &&
    pageData.content.length === 0 &&
    currentPage > pageData.totalPages;
  const isLoading = dataRouterState?.navigation.state === "loading";

  const closeDrawer = useCallback(() => {
    setDrawerOpen(false);
    filterButtonRef.current?.focus();
  }, []);

  const updateQuery = useCallback(
    (
      overrides: Partial<{
        q: string;
        category: string;
        brands: string[];
        genders: ProductGender[];
        colors: string[];
        materials: string[];
        faceTags: string[];
        minPrice: number | null;
        maxPrice: number | null;
        inStock: boolean | null;
        sort: StorefrontProductSort;
        page: number;
      }>,
    ) => {
      const nextHref = buildCategoryProductsHref(category.slug, query, overrides);
      void navigate(nextHref, { preventScrollReset: true });
    },
    [category.slug, navigate, query],
  );

  const resetAllFilters = useCallback(() => {
    void navigate(basePath, { preventScrollReset: true });
  }, [basePath, navigate]);

  const siblingNav = isLeafWithParent ? (
    <nav
      className="sf-cat-siblings"
      aria-label="Danh mục cùng cấp"
      data-testid="category-sibling-pills"
    >
      {parentCrumb ? (
        <Link
          className="sf-cat-pill"
          to={`/categories/${encodeURIComponent(parentCrumb.slug)}`}
        >
          Tất cả {parentCrumb.name}
        </Link>
      ) : null}
      {siblingPills.map((sibling) => {
        const isCurrent = sibling.slug === category.slug;
        return (
          <Link
            key={sibling.id || sibling.slug}
            className={
              isCurrent ? "sf-cat-pill sf-cat-pill--active" : "sf-cat-pill"
            }
            to={`/categories/${encodeURIComponent(sibling.slug)}`}
            aria-current={isCurrent ? "page" : undefined}
          >
            {sibling.name}
          </Link>
        );
      })}
    </nav>
  ) : null;

  return (
    <section
      className="sf-cats"
      aria-labelledby="storefront-category-detail-heading"
    >
      <div className="sf-cats__container sf-cats__container--hero">
        <header
          className="sf-cat-hero"
          data-testid="category-hero"
          data-layout={hasHeroImage ? "split" : "compact"}
        >
          <div className="sf-cat-hero__copy">
            <nav aria-label="Breadcrumb">
              <ol className="sf-cat-breadcrumb">
                <li>
                  <Link to="/">Trang chủ</Link>
                </li>
                <li aria-hidden="true">/</li>
                <li>
                  <Link to="/categories">Danh mục</Link>
                </li>
                {crumbs.map((crumb, index) => {
                  const isCurrent = index === crumbs.length - 1;
                  return (
                    <Fragment key={crumb.id || crumb.slug}>
                      <li aria-hidden="true">/</li>
                      {isCurrent ? (
                        <li aria-current="page">{crumb.name}</li>
                      ) : (
                        <li>
                          <Link
                            to={`/categories/${encodeURIComponent(crumb.slug)}`}
                          >
                            {crumb.name}
                          </Link>
                        </li>
                      )}
                    </Fragment>
                  );
                })}
              </ol>
            </nav>

            <h1 id="storefront-category-detail-heading">{category.name}</h1>

            <p className="sf-cat-hero__desc">
              {category.meta_description ||
                `Khám phá bộ sưu tập ${category.name} chính hãng với thiết kế tinh gọn tại ProjectSale.`}
            </p>

            <p className="sf-cat-hero__count">
              {rolledUpCount.toLocaleString("vi-VN")} mẫu kính
            </p>

            {siblingNav}
          </div>

          {hasHeroImage ? (
            <div className="sf-cat-hero__media">
              <img
                src={heroImageUrl}
                alt={category.name}
                width={960}
                height={640}
                decoding="async"
                onError={() => setFailedHeroUrl(heroImageUrl)}
              />
            </div>
          ) : null}
        </header>

        {hasChildren ? (
          <section
            className="sf-cat-children"
            aria-label="Danh mục con"
            data-testid="category-children-strip"
          >
            <div className="sf-cat-children__grid">
              {category.children.map((child) => {
                const childCount =
                  categoryCountMap?.get(child.slug.trim()) ??
                  child.product_count;
                return (
                  <Link
                    key={child.id}
                    className="sf-cat-subcard"
                    to={`/categories/${encodeURIComponent(child.slug)}`}
                  >
                    <CategoryThumbnail
                      name={child.name}
                      imageUrl={child.image_url}
                      variant="card"
                    />
                    <div className="sf-cat-subcard__meta">
                      <span className="sf-cat-subcard__name">{child.name}</span>
                      <span className="sf-cat-subcard__count">
                        {childCount.toLocaleString("vi-VN")} sản phẩm
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>

      <PlpStickyToolbar
        query={query}
        totalElements={pageData.totalElements}
        activeFilterCount={activeFilterCount}
        drawerOpen={drawerOpen}
        filterButtonRef={filterButtonRef}
        onOpenDrawer={() => setDrawerOpen(true)}
        onSearchChange={(nextQ) => updateQuery({ q: nextQ, page: 1 })}
        onSortChange={(nextSort) => updateQuery({ sort: nextSort, page: 1 })}
        sortOptions={CATEGORY_PRODUCT_SORT_OPTIONS}
        searchPlaceholder={`Tìm trong ${category.name}...`}
      />

      {query.priceRangeSwapped ? (
        <div className="wl-container">
          <p className="plp-notice" role="status">
            Khoảng giá đã được tự động điều chỉnh từ thấp đến cao để đảm bảo kết
            quả chính xác.
          </p>
        </div>
      ) : null}

      <PlpActiveChips
        query={query}
        facets={facets}
        categoryName={category.name}
        basePath={basePath}
        hideCategoryChip
      />

      <div
        className={
          isLoading
            ? "wl-container plp-catalog plp-catalog--loading"
            : "wl-container plp-catalog"
        }
      >
        {loadError ? (
          <div className="sf-cats__state" role="alert">
            <h2>Tạm thời chưa thể tải danh sách sản phẩm</h2>
            <p>{loadError}</p>
            <button
              className="sf-cats__btn"
              type="button"
              onClick={() => {
                if (dataRouter?.router) {
                  void dataRouter.router.revalidate();
                } else {
                  void navigate(basePath, { preventScrollReset: true });
                }
              }}
            >
              Thử lại
            </button>
          </div>
        ) : pageData.content.length === 0 ? (
          <div className="sf-cats__state">
            <h2>
              {outOfRangePage
                ? "Trang bạn yêu cầu vượt quá danh sách hiện có"
                : hasSubFilters
                  ? "Không tìm thấy mẫu kính phù hợp"
                  : "Danh mục đang được cập nhật sản phẩm"}
            </h2>
            <p>
              {outOfRangePage
                ? "Bạn có thể quay về trang đầu tiên hoặc đặt lại bộ lọc hiện tại."
                : hasSubFilters
                  ? `Không có sản phẩm nào trong ${category.name} khớp với bộ lọc hiện tại. Thử điều chỉnh tiêu chí để khám phá thêm.`
                  : `Hiện chưa có mẫu kính nào trong ${category.name}. Bạn có thể khám phá toàn bộ bộ sưu tập hoặc quay lại nhóm danh mục phía trên.`}
            </p>
            <div className="sf-cats__state-actions">
              {outOfRangePage ? (
                <>
                  <Link
                    className="sf-cats__btn"
                    to={buildCategoryProductsHref(category.slug, query, {
                      page: 1,
                    })}
                  >
                    Quay về trang 1
                  </Link>
                  {hasSubFilters ? (
                    <Link
                      className="sf-cats__btn sf-cats__btn--ghost"
                      to={basePath}
                    >
                      Đặt lại bộ lọc
                    </Link>
                  ) : null}
                </>
              ) : hasSubFilters ? (
                <Link className="sf-cats__btn" to={basePath}>
                  Đặt lại bộ lọc
                </Link>
              ) : (
                <>
                  <Link className="sf-cats__btn" to="/products">
                    Xem tất cả sản phẩm
                  </Link>
                  {parentCrumb ? (
                    <Link
                      className="sf-cats__btn sf-cats__btn--ghost"
                      to={`/categories/${encodeURIComponent(parentCrumb.slug)}`}
                    >
                      Quay lại {parentCrumb.name}
                    </Link>
                  ) : null}
                </>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="plp-grid" data-testid="category-product-grid">
              {pageData.content.map((product, index) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  eagerImage={index < 4}
                  highPriorityImage={index === 0}
                  initialSaved={savedProductIds?.has(product.id) ?? false}
                  showRating={false}
                  hideInStockBadge
                />
              ))}
            </div>

            {pageData.totalPages > 1 ? (
              <nav
                className="plp-pagination"
                aria-label="Phân trang sản phẩm"
              >
                {hasPrevPage ? (
                  <Link
                    className="plp-page-link"
                    to={buildCategoryProductsHref(category.slug, query, {
                      page: currentPage - 1,
                    })}
                  >
                    ← Trang trước
                  </Link>
                ) : (
                  <span
                    className="plp-page-link plp-page-link--disabled"
                    aria-disabled="true"
                  >
                    ← Trang trước
                  </span>
                )}

                {visiblePages(currentPage, totalPages).map((pageNum) =>
                  pageNum === currentPage ? (
                    <span
                      key={pageNum}
                      className="plp-page-link"
                      aria-current="page"
                    >
                      {pageNum}
                    </span>
                  ) : (
                    <Link
                      key={pageNum}
                      className="plp-page-link"
                      to={buildCategoryProductsHref(category.slug, query, {
                        page: pageNum,
                      })}
                    >
                      {pageNum}
                    </Link>
                  ),
                )}

                {hasNextPage ? (
                  <Link
                    className="plp-page-link"
                    to={buildCategoryProductsHref(category.slug, query, {
                      page: currentPage + 1,
                    })}
                  >
                    Trang sau →
                  </Link>
                ) : (
                  <span
                    className="plp-page-link plp-page-link--disabled"
                    aria-disabled="true"
                  >
                    Trang sau →
                  </span>
                )}
              </nav>
            ) : null}
          </>
        )}
      </div>

      <PlpFilterDrawer
        open={drawerOpen}
        query={query}
        facets={facets}
        totalElements={pageData.totalElements}
        hideCategorySection
        onClose={closeDrawer}
        onUpdateQuery={updateQuery}
        onResetAll={resetAllFilters}
      />
    </section>
  );
}
