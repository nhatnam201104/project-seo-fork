import { Link } from "react-router";
import type { Route } from "./+types/compare";
import * as adminProductApi from "~/features/admin-products/api/product.api";
import type { ProductListItem } from "~/features/admin-products/api/product.types";
import { getProductDetail } from "~/features/product/api/product.api";
import type { ProductDetail } from "~/features/product/api/product.types";
import { resolveRequestOrigin } from "~/features/storefront-brands/lib/storefront-brand-query";
import { fetchProductComparison } from "~/features/storefront-compare/api/compare.api";
import type { ComparePayload } from "~/features/storefront-compare/api/compare.types";
import { CompareEmptyState } from "~/features/storefront-compare/components/CompareEmptyState";
import { CompareMatrixTable } from "~/features/storefront-compare/components/CompareMatrixTable";
import {
  buildCompareMeta,
  MAX_COMPARE_ITEMS,
  MIN_COMPARE_ITEMS,
  parseCompareSlugs,
  parseDiffOnly,
} from "~/features/storefront-compare/lib/compare-query";
import { createPublicServerApi } from "~/lib/http.server";
import "~/features/storefront-compare/styles/storefront-compare.css";

const SUGGESTIONS_FETCH_SIZE = 8;
const MAX_SUGGESTIONS = 4;

function pickSuggestions(
  catalog: readonly ProductListItem[],
  excludedSlugs: readonly string[],
): ProductListItem[] {
  const excluded = new Set(excludedSlugs.map((slug) => slug.toLowerCase()));
  return catalog
    .filter((item) => !excluded.has(item.slug.toLowerCase()))
    .slice(0, MAX_SUGGESTIONS);
}

export function meta({ loaderData }: Route.MetaArgs) {
  const slugs = loaderData?.slugs ?? [];
  const itemNames = loaderData?.comparison
    ? loaderData.comparison.items.map((item) => item.name)
    : loaderData?.selectedProduct
      ? [loaderData.selectedProduct.name]
      : [];

  return buildCompareMeta({
    slugs,
    itemNames,
    siteUrl: loaderData?.origin ?? "",
  });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const slugs = parseCompareSlugs(url.searchParams);
  const diffOnly = parseDiffOnly(url.searchParams);
  const origin = resolveRequestOrigin(request);
  const api = createPublicServerApi(request, context);

  const loadCatalogSuggestions = () =>
    adminProductApi
      .listProducts(api, { page: 0, size: SUGGESTIONS_FETCH_SIZE }, request.signal)
      .then((page) => page.content)
      .catch(() => [] as ProductListItem[]);

  if (slugs.length >= MIN_COMPARE_ITEMS) {
    const [compareResult, catalogItems] = await Promise.all([
      fetchProductComparison(api, slugs, { signal: request.signal }),
      loadCatalogSuggestions(),
    ]);

    if (compareResult.ok) {
      const resolvedSlugs = compareResult.data.items.map((item) => item.slug);
      const suggestions =
        compareResult.data.items.length < MAX_COMPARE_ITEMS
          ? pickSuggestions(catalogItems, resolvedSlugs)
          : [];

      return {
        slugs: resolvedSlugs,
        diffOnly,
        comparison: compareResult.data as ComparePayload | null,
        compareError: null as string | null,
        selectedProduct: null as ProductDetail | null,
        suggestions,
        origin,
      };
    }

    return {
      slugs,
      diffOnly,
      comparison: null as ComparePayload | null,
      compareError: compareResult.message,
      selectedProduct: null as ProductDetail | null,
      suggestions: pickSuggestions(catalogItems, []),
      origin,
    };
  }

  if (slugs.length === 1) {
    const [selectedProduct, catalogItems] = await Promise.all([
      getProductDetail(api, slugs[0]!, request.signal).catch(() => null),
      loadCatalogSuggestions(),
    ]);

    return {
      slugs,
      diffOnly,
      comparison: null as ComparePayload | null,
      compareError: null as string | null,
      selectedProduct,
      suggestions: pickSuggestions(catalogItems, slugs),
      origin,
    };
  }

  const catalogItems = await loadCatalogSuggestions();

  return {
    slugs,
    diffOnly,
    comparison: null as ComparePayload | null,
    compareError: null as string | null,
    selectedProduct: null as ProductDetail | null,
    suggestions: pickSuggestions(catalogItems, []),
    origin,
  };
}

export default function CompareRoute({ loaderData }: Route.ComponentProps) {
  const {
    slugs,
    diffOnly,
    comparison,
    compareError,
    selectedProduct,
    suggestions,
  } = loaderData;

  return (
    <section className="sf-compare" aria-labelledby="compare-page-title">
      <div className="cmp-container">
        <nav className="wl-breadcrumb" aria-label="Breadcrumb">
          <ol>
            <li>
              <Link to="/">Trang chủ</Link>
            </li>
            <li>
              <Link to="/products">Sản phẩm</Link>
            </li>
            <li aria-current="page">So sánh</li>
          </ol>
        </nav>

        <header className="cmp-header">
          <div>
            <p className="cmp-header__eyebrow">ĐỐI CHIẾU THÔNG SỐ KỸ THUẬT</p>
            <h1 id="compare-page-title" className="cmp-header__title">
              So sánh sản phẩm
            </h1>
            <p className="cmp-header__lead">
              So sánh trực quan từ 2 đến 4 mẫu kính về khoảng giá, chất liệu
              gọng, bảng màu, kích thước, dáng mặt phù hợp và thời hạn bảo hành.
            </p>
          </div>
          <div className="cmp-header__meta">
            <span>Tối đa {MAX_COMPARE_ITEMS} sản phẩm cùng lúc</span>
          </div>
        </header>

        {comparison ? (
          <CompareMatrixTable
            payload={comparison}
            slugs={slugs}
            diffOnly={diffOnly}
            suggestions={suggestions}
          />
        ) : (
          <CompareEmptyState
            selectedSlugs={slugs}
            selectedProduct={selectedProduct}
            suggestions={suggestions}
            errorMessage={compareError}
          />
        )}
      </div>
    </section>
  );
}
