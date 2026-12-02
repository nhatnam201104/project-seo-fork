import type { MetaDescriptor } from "react-router";
import type { CategoryDetail } from "~/features/admin-categories/api/category.types";
import type {
  CategoryFacet,
  ProductListItem,
} from "~/features/admin-products/api/product.types";
import { CATEGORY_IMAGE_URL_REGEX } from "~/features/admin-categories/validation/category.schema";
import {
  buildStorefrontProductsHref,
  countActiveStorefrontFilters,
  DEFAULT_STOREFRONT_PRODUCT_SORT,
  hasActiveStorefrontProductFilters,
  parseStorefrontProductQuery,
  STOREFRONT_PRODUCT_SORT_OPTIONS,
  type StorefrontProductQuery,
  type StorefrontProductSort,
} from "~/features/storefront-products/lib/storefront-product-query";

export type StorefrontCategorySort = "name,asc" | "name,desc" | "createdAt,desc";

export const STOREFRONT_CATEGORY_SORT_OPTIONS: ReadonlyArray<{
  readonly value: StorefrontCategorySort;
  readonly label: string;
}> = [
  { value: "name,asc", label: "Tên A → Z" },
  { value: "name,desc", label: "Tên Z → A" },
  { value: "createdAt,desc", label: "Mới nhất" },
];

export const CATEGORY_PRODUCT_SORT_OPTIONS: ReadonlyArray<{
  readonly value: StorefrontProductSort;
  readonly label: string;
}> = STOREFRONT_PRODUCT_SORT_OPTIONS.filter(
  (option) => option.value !== "ratingAvg,desc",
);

const ALLOWED_STOREFRONT_SORTS = new Set<string>(
  STOREFRONT_CATEGORY_SORT_OPTIONS.map((option) => option.value),
);

export const DEFAULT_CATEGORY_LIST_DESCRIPTION =
  "Khám phá danh mục sản phẩm mắt kính và phụ kiện chính hãng tại ProjectSale. Duyệt theo nhóm danh mục hoặc tìm kiếm nhanh theo tên.";

export type StorefrontCategoryQuery = {
  q: string;
  sort: StorefrontCategorySort;
  page: number;
  apiPage: number;
  size: number;
};

export function parseStorefrontCategoryQuery(url: URL): StorefrontCategoryQuery {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const rawSort = (url.searchParams.get("sort") ?? "").trim();
  const sort: StorefrontCategorySort = ALLOWED_STOREFRONT_SORTS.has(rawSort)
    ? (rawSort as StorefrontCategorySort)
    : "name,asc";

  const parsedPage = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const parsedSize = Number.parseInt(url.searchParams.get("size") ?? "12", 10);
  const size =
    Number.isFinite(parsedSize) && parsedSize >= 1 && parsedSize <= 48
      ? parsedSize
      : 12;

  return {
    q,
    sort,
    page,
    apiPage: page - 1,
    size,
  };
}

export function resolveRequestOrigin(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers
    .get("X-Forwarded-Host")
    ?.split(",")[0]
    ?.trim();
  const forwardedProto = request.headers
    .get("X-Forwarded-Proto")
    ?.split(",")[0]
    ?.trim();

  if (
    forwardedHost &&
    (forwardedProto === "http" || forwardedProto === "https")
  ) {
    return `${forwardedProto}://${forwardedHost}`;
  }
  return url.origin;
}

export function buildStorefrontCategoriesHref(
  query: Pick<StorefrontCategoryQuery, "q" | "sort" | "size">,
  targetPage: number,
): string {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  if (query.sort !== "name,asc") params.set("sort", query.sort);
  if (targetPage > 1) params.set("page", String(targetPage));
  if (query.size !== 12) params.set("size", String(query.size));
  const serialized = params.toString();
  return serialized ? `/categories?${serialized}` : "/categories";
}

export function buildCategoryListMeta(params: {
  origin: string;
  q: string;
  sort: StorefrontCategorySort;
  page: number;
}): MetaDescriptor[] {
  const { origin, q, sort, page } = params;
  const isDefaultSort = sort === "name,asc";
  const title = q
    ? page > 1
      ? `Tìm "${q}" — Trang ${page} — Danh mục sản phẩm — ProjectSale`
      : `Tìm "${q}" — Danh mục sản phẩm — ProjectSale`
    : page > 1
      ? `Danh mục sản phẩm — Trang ${page} — ProjectSale`
      : "Danh mục sản phẩm — ProjectSale";

  const canonical =
    !q && isDefaultSort && page > 1
      ? `${origin}/categories?page=${page}`
      : `${origin}/categories`;

  const descriptors: MetaDescriptor[] = [
    { title },
    { name: "description", content: DEFAULT_CATEGORY_LIST_DESCRIPTION },
    { tagName: "link", rel: "canonical", href: canonical },
    { property: "og:title", content: title },
    { property: "og:description", content: DEFAULT_CATEGORY_LIST_DESCRIPTION },
    { property: "og:type", content: "website" },
    { property: "og:url", content: canonical },
  ];

  if (q || !isDefaultSort) {
    descriptors.push({ name: "robots", content: "noindex, follow" });
  }

  return descriptors;
}

export function isValidCategoryImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return trimmed.length > 0 && CATEGORY_IMAGE_URL_REGEX.test(trimmed);
}

export function categoryInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const first = parts[0];
  if (!first) return "DM";
  const second = parts[1];
  if (!second) return first.slice(0, 2).toUpperCase();
  return `${first[0] ?? ""}${second[0] ?? ""}`.toUpperCase();
}

function resolveAbsoluteImageUrl(
  origin: string,
  imageUrl: string | null,
): string | null {
  if (!imageUrl) return null;
  const trimmed = imageUrl.trim();
  if (!CATEGORY_IMAGE_URL_REGEX.test(trimmed)) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/")) return `${origin}${trimmed}`;
  return null;
}

export function buildCategoryCountMap(
  categories: ReadonlyArray<Pick<CategoryFacet, "slug" | "count">>,
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const item of categories) {
    const slug = item.slug.trim();
    if (!slug) continue;
    counts.set(slug, Math.max(0, Number(item.count) || 0));
  }
  return counts;
}

export function resolveSiblingCategories(
  category: Pick<
    CategoryDetail,
    "id" | "slug" | "parent_id" | "path" | "breadcrumb"
  >,
  categories: ReadonlyArray<CategoryFacet>,
): CategoryFacet[] {
  if (category.parent_id === null) {
    return [];
  }
  const segments = category.path.split("/").filter(Boolean);
  if (segments.length <= 1) {
    return [];
  }
  const parentPrefix = `/${segments.slice(0, -1).join("/")}/`;
  const targetDepth = segments.length;

  return categories.filter((facet) => {
    const facetSegments = facet.path.split("/").filter(Boolean);
    if (facetSegments.length !== targetDepth) {
      return false;
    }
    const facetParentPrefix = `/${facetSegments.slice(0, -1).join("/")}/`;
    return facetParentPrefix === parentPrefix;
  });
}

export function parseCategoryProductQuery(
  url: URL,
  categorySlug: string,
): StorefrontProductQuery {
  const parsed = parseStorefrontProductQuery(url);
  return {
    ...parsed,
    category: categorySlug.trim(),
    sort:
      parsed.sort === "ratingAvg,desc"
        ? DEFAULT_STOREFRONT_PRODUCT_SORT
        : parsed.sort,
  };
}

export function hasCategorySubFilters(query: StorefrontProductQuery): boolean {
  return hasActiveStorefrontProductFilters({
    ...query,
    category: "",
  });
}

export function countCategoryActiveFilters(
  query: StorefrontProductQuery,
): number {
  return countActiveStorefrontFilters({
    ...query,
    category: "",
  });
}

export function buildCategoryProductsHref(
  categorySlug: string,
  query: StorefrontProductQuery,
  overrides?: Parameters<typeof buildStorefrontProductsHref>[1],
): string {
  return buildStorefrontProductsHref(query, overrides, {
    basePath: `/categories/${encodeURIComponent(categorySlug)}`,
    omitCategory: true,
  });
}

export function buildCategoryDetailMeta(params: {
  origin: string;
  category: CategoryDetail;
  hasSubFilters?: boolean;
}): MetaDescriptor[] {
  const { origin, category, hasSubFilters = false } = params;
  const title =
    category.meta_title?.trim() ||
    `${category.name} — Danh mục sản phẩm — ProjectSale`;
  const description =
    category.meta_description?.trim() ||
    `Khám phá danh mục ${category.name} tại ProjectSale với các mẫu gọng kính chính hãng được tuyển chọn kỹ lưỡng.`;
  const canonical = `${origin}/categories/${encodeURIComponent(category.slug)}`;
  const ogImage = resolveAbsoluteImageUrl(origin, category.image_url);

  const descriptors: MetaDescriptor[] = [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: canonical },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: canonical },
  ];

  if (ogImage) {
    descriptors.push({ property: "og:image", content: ogImage });
  }

  if (hasSubFilters) {
    descriptors.push({ name: "robots", content: "noindex, follow" });
  }

  return descriptors;
}

export function buildCategoryDetailJsonLd(params: {
  origin: string;
  category: CategoryDetail;
  products: readonly ProductListItem[];
}): readonly Record<string, unknown>[] {
  const { origin, category, products } = params;
  const crumbs =
    category.breadcrumb.length > 0
      ? category.breadcrumb
      : [{ id: category.id, name: category.name, slug: category.slug }];

  const breadcrumbList = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Trang chủ",
        item: `${origin}/`,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Danh mục",
        item: `${origin}/categories`,
      },
      ...crumbs.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 3,
        name: crumb.name,
        item: `${origin}/categories/${encodeURIComponent(crumb.slug)}`,
      })),
    ],
  };

  const itemList = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: products.map((product, index) => {
      const image = resolveAbsoluteImageUrl(origin, product.thumbnail_url);
      return {
        "@type": "ListItem",
        position: index + 1,
        url: `${origin}/products/${encodeURIComponent(product.slug)}`,
        name: product.name,
        ...(image ? { image } : {}),
      };
    }),
  };

  return [breadcrumbList, itemList];
}
