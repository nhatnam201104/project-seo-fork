import {
  Fragment,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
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
  type ProductFacets,
  type ProductGender,
  type ProductListItem,
} from "~/features/admin-products/api/product.types";
import { PlpActiveChips } from "~/features/storefront-products/components/PlpActiveChips";
import { PlpFilterDrawer } from "~/features/storefront-products/components/PlpFilterDrawer";
import { PlpStickyToolbar } from "~/features/storefront-products/components/PlpStickyToolbar";
import { ProductCard } from "~/features/storefront-products/components/ProductCard";
import {
  buildStorefrontProductsHref,
  countActiveStorefrontFilters,
  DEFAULT_STOREFRONT_PRODUCT_SIZE,
  DEFAULT_STOREFRONT_PRODUCT_SORT,
  hasActiveStorefrontProductFilters,
  type StorefrontProductQuery,
  type StorefrontProductSort,
} from "~/features/storefront-products/lib/storefront-product-query";
import {
  buildCategoryCountMap,
  CATEGORY_PRODUCT_SORT_OPTIONS,
  isValidCategoryImageUrl,
  resolveCategoryProductCount,
  resolveSiblingCategories,
} from "../lib/storefront-category-query";
import { CategoryThumbnail } from "./CategoryThumbnail";
import "../styles/storefront-categories.css";

interface StorefrontCategoryDetailProps {
  readonly category: CategoryDetail;
  readonly productsPage?: Page<ProductListItem>;
  readonly productQuery?: StorefrontProductQuery;
  readonly facets?: ProductFacets;
  readonly savedProductIds?: ReadonlySet<string>;
  readonly productsLoadError?: string | null;
}

const DEFAULT_CATEGORY_DETAIL_PRODUCT_QUERY: StorefrontProductQuery = {
  q: "",
  category: "",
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
  productsPage = emptyPage<ProductListItem>(DEFAULT_STOREFRONT_PRODUCT_SIZE),
  productQuery = DEFAULT_CATEGORY_DETAIL_PRODUCT_QUERY,
  facets = EMPTY_PRODUCT_FACETS,
  savedProductIds,
  productsLoadError = null,
}: StorefrontCategoryDetailProps) {
  const navigate = useNavigate();
  const dataRouterContext = useContext(UNSAFE_DataRouterContext);
  const dataRouterState = useContext(UNSAFE_DataRouterStateContext);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [failedHeroUrl, setFailedHeroUrl] = useState<string | null>(null);
  const filterButtonRef = useRef<HTMLButtonElement | null>(null);

  const countMap = useMemo(
    () => buildCategoryCountMap(facets.categories),
    [facets.categories],
  );
  const rolledUpCount = resolveCategoryProductCount(category, countMap);

  const crumbs =
    category.breadcrumb.length > 0
      ? category.breadcrumb
      : [{ id: category.id, name: category.name, slug: category.slug }];
  const parentCrumb = crumbs.length > 1 ? crumbs[crumbs.length - 2] : null;
  const hasChildren = category.children.length > 0;
  const isLeafWithParent = !hasChildren && parentCrumb !== null;

  const rawSiblings = useMemo(
    () =>
      isLeafWithParent
        ? resolveSiblingCategories(category, facets.categories)
        : [],
    [isLeafWithParent, category, facets.categories],
  );

  const siblingItems = useMemo(() => {
    if (!isLeafWithParent) return [];
    const hasCurrent = rawSiblings.some(
      (item) => item.slug === category.slug || item.id === category.id,
    );
    if (hasCurrent) {
      return rawSiblings;
    }
    return [
      {
        id: category.id,
        slug: category.slug,
        name: category.name,
        path: category.path,
        depth: Math.max(0, category.depth - 1),
        count: rolledUpCount,
      },
      ...rawSiblings,
    ];
  }, [isLeafWithParent, rawSiblings, category, rolledUpCount]);

  const heroImageUrl = category.image_url?.trim() ?? "";
  const hasHeroImage =
    isValidCategoryImageUrl(heroImageUrl) && failedHeroUrl !== heroImageUrl;
  const heroVariant = hasHeroImage ? "split" : "compact";

  const basePath = `/categories/${encodeURIComponent(category.slug)}`;
  const hasSubFilters = hasActiveStorefrontProductFilters(productQuery);
  const activeFilterCount = countActiveStorefrontFilters({
    ...productQuery,
    category: "",
  });
  const totalPages = Math.max(1, productsPage.totalPages);
  const currentPage = productQuery.page;
  const hasPrevPage = currentPage > 1;
  const hasNextPage = currentPage < productsPage.totalPages;
  const outOfRangePage =
    productsPage.totalElements > 0 &&
    productsPage.content.length === 0 &&
    currentPage > productsPage.totalPages;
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
      const nextHref = buildStorefrontProductsHref(productQuery, overrides, {
        basePath,
        omitCategory: true,
      });
      void navigate(nextHref, { preventScrollReset: true });
    },
    [navigate, productQuery, basePath],
  );

  const resetAllFilters = useCallback(() => {
    void navigate(basePath, { preventScrollReset: true });
  }, [navigate, basePath]);

  const siblingsNav = isLeafWithParent && parentCrumb ? (
    <nav
      className={
        hasHeroImage
          ? "sf-cat-siblings sf-cat-siblings--hero"
          : "sf-cat-siblings"
      }
      data-testid="category-siblings"
      aria-label="Danh mục cùng cấp"
    >
      <Link
        className="sf-cat-pill"
        to={`/categories/${encodeURIComponent(parentCrumb.slug)}`}
      >
        {`Tất cả ${parentCrumb.name}`}
      </Link>
      {siblingItems.map((sib) => {
        const isCurrent = sib.slug === category.slug || sib.id === category.id;
        return (
          <Link
            key={sib.id || sib.slug}
            className={isCurrent ? "sf-cat-pill is-active" : "sf-cat-pill"}
            to={`/categories/${encodeURIComponent(sib.slug)}`}
            aria-current={isCurrent ? "page" : undefined}
          >
            {sib.name}
          </Link>
        );
      })}
    </nav>
  ) : null;

  return (
    <section
      className="sf-cats sf-cats--detail"
      aria-labelledby="storefront-category-detail-heading"
    >
      <div className="sf-cats__container">
        <header
          className={`sf-cat-hero sf-cat-hero--${heroVariant}`}
          data-testid="category-hero"
          data-hero-variant={heroVariant}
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

            <h1
              className="sf-cat-hero__title"
              id="storefront-category-detail-heading"
            >
              {category.name}
            </h1>

            <p className="sf-cat-hero__desc">
              {category.meta_description ||
                `Danh mục ${category.name} tập hợp các thiết kế gọng kính chính hãng được tuyển chọn tại ProjectSale.`}
            </p>

            <p className="sf-cat-hero__count">
              {rolledUpCount.toLocaleString("vi-VN")} mẫu kính
            </p>

            {hasHeroImage ? siblingsNav : null}
          </div>

          {hasHeroImage ? (
            <div className="sf-cat-hero__media">
              <img
                src={heroImageUrl}
                alt={category.name}
                width={960}
                height={640}
                onError={() => setFailedHeroUrl(heroImageUrl)}
              />
            </div>
          ) : null}
        </header>

        {!hasHeroImage ? siblingsNav : null}

        {hasChildren ? (
          <section
            className="sf-cat-subcats"
            data-testid="category-subcategories"
            aria-label="Danh mục con"
          >
            <div className="sf-cat-subcats__grid">
              {category.children.map((child) => {
                const childCount = resolveCategoryProductCount(child, countMap);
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
                    <span className="sf-cat-subcard__info">
                      <span className="sf-cat-subcard__name">{child.name}</span>
                      <span className="sf-cat-subcard__count">
                        {childCount.toLocaleString("vi-VN")} sản phẩm
                      </span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        ) : null}
      </div>

      <div className="sf-cat-plp">
        <PlpStickyToolbar
          query={productQuery}
          totalElements={productsPage.totalElements}
          activeFilterCount={activeFilterCount}
          drawerOpen={drawerOpen}
          filterButtonRef={filterButtonRef}
          onOpenDrawer={() => setDrawerOpen(true)}
          onSearchChange={(nextQ) => updateQuery({ q: nextQ, page: 1 })}
          onSortChange={(nextSort) => updateQuery({ sort: nextSort, page: 1 })}
          sortOptions={CATEGORY_PRODUCT_SORT_OPTIONS}
          searchPlaceholder={`Tìm trong ${category.name}...`}
          searchAriaLabel={`Tìm trong ${category.name}`}
        />

        {productQuery.priceRangeSwapped ? (
          <div className="wl-container">
            <p className="plp-notice" role="status">
              Khoảng giá đã được tự động điều chỉnh từ thấp đến cao để đảm bảo
              kết quả chính xác.
            </p>
          </div>
        ) : null}

        <PlpActiveChips
          query={productQuery}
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
          {productsLoadError ? (
            <div
              className="sf-cats__state"
              data-testid="category-products-error"
              role="alert"
            >
              <h2>Tạm thời chưa thể tải danh sách sản phẩm</h2>
              <p>{productsLoadError}</p>
              <button
                type="button"
                className="sf-cats__btn"
                onClick={() => void dataRouterContext?.router.revalidate()}
              >
                Thử lại
              </button>
            </div>
          ) : productsPage.content.length === 0 ? (
            hasSubFilters || outOfRangePage ? (
              <div
                className="sf-cats__state"
                data-testid="category-empty-filtered"
              >
                <h2>
                  {outOfRangePage
                    ? "Trang bạn yêu cầu vượt quá danh sách hiện có"
                    : "Không tìm thấy mẫu kính phù hợp"}
                </h2>
                <p>
                  {outOfRangePage
                    ? "Bạn có thể quay về trang đầu tiên hoặc điều chỉnh lại bộ lọc hiện tại."
                    : "Thử nới lỏng khoảng giá hoặc bỏ bớt tiêu chí lọc để khám phá thêm các thiết kế trong danh mục."}
                </p>
                <div className="sf-cats__state-actions">
                  {outOfRangePage ? (
                    <Link
                      className="sf-cats__btn sf-cats__btn--ghost"
                      to={buildStorefrontProductsHref(
                        productQuery,
                        { page: 1 },
                        { basePath, omitCategory: true },
                      )}
                    >
                      Quay về trang 1
                    </Link>
                  ) : null}
                  <Link className="sf-cats__btn" to={basePath}>
                    Đặt lại bộ lọc
                  </Link>
                </div>
              </div>
            ) : (
              <div
                className="sf-cats__state"
                data-testid="category-empty-catalog"
              >
                <h2>Danh mục này hiện chưa có sản phẩm</h2>
                <p>
                  Bộ sưu tập {category.name} đang được cập nhật thêm mẫu mới. Bạn
                  có thể xem toàn bộ sản phẩm hiện có hoặc quay lại danh mục cấp
                  trên.
                </p>
                <div className="sf-cats__state-actions">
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
                </div>
              </div>
            )
          ) : (
            <>
              <div className="plp-grid">
                {productsPage.content.map((product, index) => (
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

              {productsPage.totalPages > 1 ? (
                <nav
                  className="plp-pagination"
                  aria-label="Phân trang sản phẩm"
                >
                  {hasPrevPage ? (
                    <Link
                      className="plp-page-link"
                      to={buildStorefrontProductsHref(
                        productQuery,
                        { page: currentPage - 1 },
                        { basePath, omitCategory: true },
                      )}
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
                        to={buildStorefrontProductsHref(
                          productQuery,
                          { page: pageNum },
                          { basePath, omitCategory: true },
                        )}
                      >
                        {pageNum}
                      </Link>
                    ),
                  )}

                  {hasNextPage ? (
                    <Link
                      className="plp-page-link"
                      to={buildStorefrontProductsHref(
                        productQuery,
                        { page: currentPage + 1 },
                        { basePath, omitCategory: true },
                      )}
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
      </div>

      <PlpFilterDrawer
        open={drawerOpen}
        query={productQuery}
        facets={facets}
        totalElements={productsPage.totalElements}
        hideCategorySection
        onClose={closeDrawer}
        onUpdateQuery={updateQuery}
        onResetAll={resetAllFilters}
      />
    </section>
  );
}
