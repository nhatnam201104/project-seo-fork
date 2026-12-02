import { Link } from "react-router";
import type { ProductFacets } from "~/features/admin-products/api/product.types";
import { formatVnd } from "~/lib/format";
import {
  buildStorefrontProductsHref,
  DEFAULT_STOREFRONT_PRODUCT_SORT,
  STOREFRONT_PRODUCT_GENDER_OPTIONS,
  STOREFRONT_PRODUCT_SORT_OPTIONS,
  type StorefrontProductQuery,
} from "../lib/storefront-product-query";

interface PlpActiveChipsProps {
  readonly query: StorefrontProductQuery;
  readonly facets: ProductFacets;
  readonly categoryName?: string | null;
  readonly basePath?: string;
  readonly hideCategoryChip?: boolean;
}

type ActiveChip = {
  key: string;
  label: string;
  removeHref: string;
};

function genderLabel(value: string): string {
  return (
    STOREFRONT_PRODUCT_GENDER_OPTIONS.find((option) => option.value === value)
      ?.label ?? value
  );
}

function sortLabel(value: string): string {
  return (
    STOREFRONT_PRODUCT_SORT_OPTIONS.find((option) => option.value === value)
      ?.label ?? value
  );
}

export function PlpActiveChips({
  query,
  facets,
  categoryName = null,
  basePath = "/products",
  hideCategoryChip = false,
}: PlpActiveChipsProps) {
  const chips: ActiveChip[] = [];
  const hrefOptions = { basePath, omitCategory: hideCategoryChip };

  if (query.q) {
    chips.push({
      key: `q:${query.q}`,
      label: `Từ khóa: "${query.q}"`,
      removeHref: buildStorefrontProductsHref(query, { q: "", page: 1 }, hrefOptions),
    });
  }

  if (!hideCategoryChip && query.category) {
    const resolvedCategory =
      categoryName ||
      facets.categories.find((c) => c.slug === query.category)?.name ||
      query.category;
    chips.push({
      key: `category:${query.category}`,
      label: `Danh mục: ${resolvedCategory}`,
      removeHref: buildStorefrontProductsHref(
        query,
        { category: "", page: 1 },
        hrefOptions,
      ),
    });
  }

  for (const color of query.colors) {
    chips.push({
      key: `color:${color}`,
      label: `Màu sắc: ${color}`,
      removeHref: buildStorefrontProductsHref(
        query,
        {
          colors: query.colors.filter((item) => item !== color),
          page: 1,
        },
        hrefOptions,
      ),
    });
  }

  for (const material of query.materials) {
    chips.push({
      key: `material:${material}`,
      label: `Chất liệu: ${material}`,
      removeHref: buildStorefrontProductsHref(
        query,
        {
          materials: query.materials.filter((item) => item !== material),
          page: 1,
        },
        hrefOptions,
      ),
    });
  }

  for (const faceTag of query.faceTags) {
    chips.push({
      key: `faceTag:${faceTag}`,
      label: `Dáng mặt: ${faceTag}`,
      removeHref: buildStorefrontProductsHref(
        query,
        {
          faceTags: query.faceTags.filter((item) => item !== faceTag),
          page: 1,
        },
        hrefOptions,
      ),
    });
  }

  for (const brandSlug of query.brands) {
    const brandName =
      facets.brands.find((b) => b.slug === brandSlug || b.id === brandSlug)
        ?.name ?? brandSlug;
    chips.push({
      key: `brand:${brandSlug}`,
      label: `Thương hiệu: ${brandName}`,
      removeHref: buildStorefrontProductsHref(
        query,
        {
          brands: query.brands.filter((item) => item !== brandSlug),
          page: 1,
        },
        hrefOptions,
      ),
    });
  }

  for (const gender of query.genders) {
    chips.push({
      key: `gender:${gender}`,
      label: `Giới tính: ${genderLabel(gender)}`,
      removeHref: buildStorefrontProductsHref(
        query,
        {
          genders: query.genders.filter((item) => item !== gender),
          page: 1,
        },
        hrefOptions,
      ),
    });
  }

  if (query.minPrice !== null) {
    chips.push({
      key: `minPrice:${query.minPrice}`,
      label: `Từ: ${formatVnd(query.minPrice)}`,
      removeHref: buildStorefrontProductsHref(
        query,
        {
          minPrice: null,
          page: 1,
        },
        hrefOptions,
      ),
    });
  }

  if (query.maxPrice !== null) {
    chips.push({
      key: `maxPrice:${query.maxPrice}`,
      label: `Đến: ${formatVnd(query.maxPrice)}`,
      removeHref: buildStorefrontProductsHref(
        query,
        {
          maxPrice: null,
          page: 1,
        },
        hrefOptions,
      ),
    });
  }

  if (query.inStock !== null) {
    chips.push({
      key: `inStock:${String(query.inStock)}`,
      label: query.inStock ? "Tình trạng: Còn hàng" : "Tình trạng: Tạm hết hàng",
      removeHref: buildStorefrontProductsHref(
        query,
        {
          inStock: null,
          page: 1,
        },
        hrefOptions,
      ),
    });
  }

  if (query.sort !== DEFAULT_STOREFRONT_PRODUCT_SORT) {
    chips.push({
      key: `sort:${query.sort}`,
      label: `Sắp xếp: ${sortLabel(query.sort)}`,
      removeHref: buildStorefrontProductsHref(
        query,
        {
          sort: DEFAULT_STOREFRONT_PRODUCT_SORT,
          page: 1,
        },
        hrefOptions,
      ),
    });
  }

  if (chips.length === 0) {
    return null;
  }

  return (
    <div className="wl-container">
      <div className="plp-chips" aria-label="Bộ lọc đang áp dụng">
        {chips.map((chip) => (
          <Link
            key={chip.key}
            className="plp-chip"
            to={chip.removeHref}
            preventScrollReset
            aria-label={`Xóa bộ lọc ${chip.label}`}
          >
            <span>{chip.label}</span>
            <span className="plp-chip__x" aria-hidden="true">
              ×
            </span>
          </Link>
        ))}
        <Link className="plp-chips__clear" to={basePath} preventScrollReset>
          Xóa tất cả
        </Link>
      </div>
    </div>
  );
}
