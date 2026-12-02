import type { MetaDescriptor } from "react-router";
import type {
  ProductGender,
  ProductSort,
} from "~/features/admin-products/api/product.types";

export type StorefrontProductSort =
  | "createdAt,desc"
  | "minPrice,asc"
  | "minPrice,desc"
  | "name,asc"
  | "name,desc"
  | "ratingAvg,desc";

export const DEFAULT_STOREFRONT_PRODUCT_SORT: StorefrontProductSort =
  "createdAt,desc";

export const DEFAULT_STOREFRONT_PRODUCT_SIZE = 12;

export const STOREFRONT_PRODUCT_SORT_OPTIONS: ReadonlyArray<{
  readonly value: StorefrontProductSort;
  readonly label: string;
}> = [
  { value: "createdAt,desc", label: "Mới nhất" },
  { value: "minPrice,asc", label: "Giá thấp → cao" },
  { value: "minPrice,desc", label: "Giá cao → thấp" },
  { value: "name,asc", label: "Tên A → Z" },
  { value: "name,desc", label: "Tên Z → A" },
  { value: "ratingAvg,desc", label: "Đánh giá cao nhất" },
];

export const STOREFRONT_PRODUCT_GENDER_OPTIONS: ReadonlyArray<{
  readonly value: ProductGender;
  readonly label: string;
}> = [
  { value: "UNISEX", label: "Unisex" },
  { value: "MALE", label: "Nam" },
  { value: "FEMALE", label: "Nữ" },
];

const ALLOWED_STOREFRONT_SORTS = new Set<string>(
  STOREFRONT_PRODUCT_SORT_OPTIONS.map((option) => option.value),
);

const ALLOWED_GENDERS = new Set<ProductGender>(["UNISEX", "MALE", "FEMALE"]);

const MAX_PRICE_VALUE = 9_999_999_999;
const MAX_MULTI_VALUES = 10;

export const DEFAULT_PRODUCT_LIST_DESCRIPTION =
  "Khám phá bộ sưu tập gọng kính, kính mát chính hãng tại ProjectSale. Lọc tức thì theo danh mục, màu sắc, chất liệu, dáng mặt, thương hiệu và khoảng giá.";

export type StorefrontProductQuery = {
  q: string;
  category: string;
  brand: string;
  brands: string[];
  gender: string;
  genders: ProductGender[];
  colors: string[];
  materials: string[];
  faceTags: string[];
  minPrice: number | null;
  maxPrice: number | null;
  priceRangeSwapped: boolean;
  inStock: boolean | null;
  sort: StorefrontProductSort;
  page: number;
  apiPage: number;
  size: number;
};

function parsePriceParam(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_PRICE_VALUE) {
    return null;
  }
  return parsed;
}

function parseMultiParam(
  rawValues: string[],
  maxLength: number,
  maxItems = MAX_MULTI_VALUES,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of rawValues) {
    for (const part of raw.split(",")) {
      const cleaned = part.trim().slice(0, maxLength);
      if (!cleaned) continue;
      const key = cleaned.normalize("NFC").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
      if (result.length >= maxItems) {
        return result;
      }
    }
  }
  return result;
}

function parseGenderMultiParam(rawValues: string[]): ProductGender[] {
  const seen = new Set<ProductGender>();
  const result: ProductGender[] = [];
  for (const raw of rawValues) {
    for (const part of raw.split(",")) {
      const upper = part.trim().toUpperCase() as ProductGender;
      if (ALLOWED_GENDERS.has(upper) && !seen.has(upper)) {
        seen.add(upper);
        result.push(upper);
      }
    }
  }
  return result;
}

function parseInStockParam(raw: string | null): boolean | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return null;
}

export function parseStorefrontProductQuery(url: URL): StorefrontProductQuery {
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 120);
  const category = (url.searchParams.get("category") ?? "").trim().slice(0, 120);
  const brands = parseMultiParam(url.searchParams.getAll("brand"), 120);
  const genders = parseGenderMultiParam(url.searchParams.getAll("gender"));
  const colors = parseMultiParam(url.searchParams.getAll("color"), 60);
  const materials = parseMultiParam(url.searchParams.getAll("material"), 60);
  const faceTags = parseMultiParam(url.searchParams.getAll("faceTag"), 32);

  let minPrice = parsePriceParam(url.searchParams.get("minPrice"));
  let maxPrice = parsePriceParam(url.searchParams.get("maxPrice"));
  let priceRangeSwapped = false;
  if (minPrice !== null && maxPrice !== null && minPrice > maxPrice) {
    const swappedMin = maxPrice;
    maxPrice = minPrice;
    minPrice = swappedMin;
    priceRangeSwapped = true;
  }

  const inStock = parseInStockParam(url.searchParams.get("inStock"));

  const rawSort = (url.searchParams.get("sort") ?? "").trim();
  const sort: StorefrontProductSort = ALLOWED_STOREFRONT_SORTS.has(rawSort)
    ? (rawSort as StorefrontProductSort)
    : DEFAULT_STOREFRONT_PRODUCT_SORT;

  const parsedPage = Number.parseInt(url.searchParams.get("page") ?? "1", 10);
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  const parsedSize = Number.parseInt(
    url.searchParams.get("size") ?? String(DEFAULT_STOREFRONT_PRODUCT_SIZE),
    10,
  );
  const size =
    Number.isFinite(parsedSize) && parsedSize >= 1 && parsedSize <= 48
      ? parsedSize
      : DEFAULT_STOREFRONT_PRODUCT_SIZE;

  return {
    q,
    category,
    brand: brands.join(","),
    brands,
    gender: genders.join(","),
    genders,
    colors,
    materials,
    faceTags,
    minPrice,
    maxPrice,
    priceRangeSwapped,
    inStock,
    sort,
    page,
    apiPage: page - 1,
    size,
  };
}

export function hasActiveStorefrontProductFilters(
  query: Pick<
    StorefrontProductQuery,
    | "q"
    | "category"
    | "brands"
    | "genders"
    | "colors"
    | "materials"
    | "faceTags"
    | "minPrice"
    | "maxPrice"
    | "inStock"
    | "sort"
  >,
): boolean {
  return Boolean(
    query.q ||
      query.category ||
      query.brands.length > 0 ||
      query.genders.length > 0 ||
      query.colors.length > 0 ||
      query.materials.length > 0 ||
      query.faceTags.length > 0 ||
      query.minPrice !== null ||
      query.maxPrice !== null ||
      query.inStock !== null ||
      query.sort !== DEFAULT_STOREFRONT_PRODUCT_SORT,
  );
}

export function countActiveStorefrontFilters(
  query: Pick<
    StorefrontProductQuery,
    | "category"
    | "brands"
    | "genders"
    | "colors"
    | "materials"
    | "faceTags"
    | "minPrice"
    | "maxPrice"
    | "inStock"
  >,
): number {
  let count = 0;
  if (query.category) count += 1;
  count += query.brands.length;
  count += query.genders.length;
  count += query.colors.length;
  count += query.materials.length;
  count += query.faceTags.length;
  if (query.minPrice !== null || query.maxPrice !== null) count += 1;
  if (query.inStock !== null) count += 1;
  return count;
}

export function toggleMultiValue<T extends string>(
  list: readonly T[],
  value: T,
): T[] {
  const target = value.normalize("NFC").toLowerCase();
  const exists = list.some((item) => item.normalize("NFC").toLowerCase() === target);
  if (exists) {
    return list.filter((item) => item.normalize("NFC").toLowerCase() !== target);
  }
  return [...list, value].slice(0, MAX_MULTI_VALUES);
}

export function buildStorefrontProductsHref(
  query: StorefrontProductQuery,
  overrides: Partial<{
    q: string;
    category: string;
    brand: string;
    brands: string[];
    gender: string;
    genders: ProductGender[];
    colors: string[];
    materials: string[];
    faceTags: string[];
    minPrice: number | null;
    maxPrice: number | null;
    inStock: boolean | null;
    sort: ProductSort;
    page: number;
    size: number;
  }> = {},
  options: { basePath?: string; omitCategory?: boolean } = {},
): string {
  const basePath = options.basePath ?? "/products";
  const omitCategory = options.omitCategory ?? false;
  const nextQ = overrides.q !== undefined ? overrides.q : query.q;
  const nextCategory = omitCategory
    ? ""
    : overrides.category !== undefined
      ? overrides.category
      : query.category;
  const nextBrands =
    overrides.brands !== undefined
      ? overrides.brands
      : overrides.brand !== undefined
        ? parseMultiParam([overrides.brand], 120)
        : query.brands;
  const nextGenders =
    overrides.genders !== undefined
      ? overrides.genders
      : overrides.gender !== undefined
        ? parseGenderMultiParam([overrides.gender])
        : query.genders;
  const nextColors =
    overrides.colors !== undefined ? overrides.colors : query.colors;
  const nextMaterials =
    overrides.materials !== undefined ? overrides.materials : query.materials;
  const nextFaceTags =
    overrides.faceTags !== undefined ? overrides.faceTags : query.faceTags;
  const nextMinPrice =
    overrides.minPrice !== undefined ? overrides.minPrice : query.minPrice;
  const nextMaxPrice =
    overrides.maxPrice !== undefined ? overrides.maxPrice : query.maxPrice;
  const nextInStock =
    overrides.inStock !== undefined ? overrides.inStock : query.inStock;
  const nextSort = overrides.sort !== undefined ? overrides.sort : query.sort;
  const nextPage = overrides.page !== undefined ? overrides.page : query.page;
  const nextSize = overrides.size !== undefined ? overrides.size : query.size;

  const params = new URLSearchParams();
  if (nextQ) params.set("q", nextQ);
  if (nextCategory) params.set("category", nextCategory);
  if (nextBrands.length > 0) params.set("brand", nextBrands.join(","));
  if (nextGenders.length > 0) params.set("gender", nextGenders.join(","));
  if (nextColors.length > 0) params.set("color", nextColors.join(","));
  if (nextMaterials.length > 0) params.set("material", nextMaterials.join(","));
  if (nextFaceTags.length > 0) params.set("faceTag", nextFaceTags.join(","));
  if (nextMinPrice !== null) params.set("minPrice", String(nextMinPrice));
  if (nextMaxPrice !== null) params.set("maxPrice", String(nextMaxPrice));
  if (nextInStock !== null) params.set("inStock", String(nextInStock));
  if (nextSort !== DEFAULT_STOREFRONT_PRODUCT_SORT) {
    params.set("sort", nextSort);
  }
  if (nextPage > 1) params.set("page", String(nextPage));
  if (nextSize !== DEFAULT_STOREFRONT_PRODUCT_SIZE) {
    params.set("size", String(nextSize));
  }

  const serialized = params.toString();
  return serialized ? `${basePath}?${serialized}` : basePath;
}

function truncateDescription(text: string, max = 160): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

export function buildProductListMeta(params: {
  origin: string;
  query: StorefrontProductQuery;
  categoryName?: string | null;
  brandName?: string | null;
}): MetaDescriptor[] {
  const { origin, query, categoryName, brandName } = params;
  const filtered = hasActiveStorefrontProductFilters(query);

  let title: string;
  if (query.q) {
    title =
      query.page > 1
        ? `Tìm "${query.q}" — Trang ${query.page} — Sản phẩm — ProjectSale`
        : `Tìm "${query.q}" — Sản phẩm — ProjectSale`;
  } else if (categoryName && brandName) {
    title = `${categoryName} ${brandName} — Sản phẩm — ProjectSale`;
  } else if (categoryName) {
    title = `${categoryName} — Sản phẩm mắt kính — ProjectSale`;
  } else if (brandName) {
    title = `Sản phẩm ${brandName} — ProjectSale`;
  } else if (query.page > 1 && !filtered) {
    title = `Sản phẩm mắt kính chính hãng — Trang ${query.page} — ProjectSale`;
  } else {
    title = "Sản phẩm mắt kính chính hãng — ProjectSale";
  }

  const description = truncateDescription(
    categoryName
      ? `Mua sắm ${categoryName} chính hãng tại ProjectSale với giá minh bạch, nhiều lựa chọn gọng và bảo hành rõ ràng.`
      : brandName
        ? `Khám phá sản phẩm mắt kính chính hãng từ ${brandName} tại ProjectSale.`
        : DEFAULT_PRODUCT_LIST_DESCRIPTION,
  );

  const canonical =
    !filtered && query.page > 1
      ? `${origin}/products?page=${query.page}`
      : `${origin}/products`;

  const descriptors: MetaDescriptor[] = [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: canonical },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: canonical },
  ];

  if (filtered) {
    descriptors.push({ name: "robots", content: "noindex, follow" });
  }

  return descriptors;
}
