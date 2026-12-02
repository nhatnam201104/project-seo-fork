import { useMemo } from "react";
import type { Route } from "./+types/categories";
import { emptyPage, type Page } from "~/core/api";
import * as categoryApi from "~/features/admin-categories/api/category.api";
import type {
  CategoryItem,
  CategoryTreeNode,
} from "~/features/admin-categories/api/category.types";
import * as productApi from "~/features/admin-products/api/product.api";
import {
  EMPTY_PRODUCT_FACETS,
  type ProductFacets,
} from "~/features/admin-products/api/product.types";
import { StorefrontCategoryDirectory } from "~/features/storefront-categories/components/StorefrontCategoryDirectory";
import {
  buildCategoryCountMap,
  buildCategoryListMeta,
  parseStorefrontCategoryQuery,
  resolveRequestOrigin,
} from "~/features/storefront-categories/lib/storefront-category-query";
import { createPublicServerApi } from "~/lib/http.server";

export function meta({ loaderData }: Route.MetaArgs) {
  return buildCategoryListMeta({
    origin: loaderData?.origin ?? "",
    q: loaderData?.query.q ?? "",
    sort: loaderData?.query.sort ?? "name,asc",
    page: loaderData?.query.page ?? 1,
  });
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const query = parseStorefrontCategoryQuery(url);
  const origin = resolveRequestOrigin(request);
  const api = createPublicServerApi(request, context);
  const shouldLoadTree = !query.q && query.sort === "name,asc";

  let pageData: Page<CategoryItem> = emptyPage(query.size);
  let tree: CategoryTreeNode[] = [];
  let facets: ProductFacets = EMPTY_PRODUCT_FACETS;
  let loadError: string | null = null;

  const listPromise = categoryApi.listCategories(
    api,
    {
      q: query.q || undefined,
      sort: query.sort,
      page: query.apiPage,
      size: query.size,
    },
    request.signal,
  );
  const treePromise = shouldLoadTree
    ? categoryApi.getCategoryTree(api, request.signal).catch(() => [])
    : Promise.resolve<CategoryTreeNode[]>([]);
  const facetsPromise = productApi
    .getProductFacets(api, request.signal)
    .catch(() => EMPTY_PRODUCT_FACETS);

  const [listResult, treeResult, facetsResult] = await Promise.allSettled([
    listPromise,
    treePromise,
    facetsPromise,
  ]);

  if (listResult.status === "fulfilled") {
    pageData = listResult.value;
  } else {
    loadError =
      "Hệ thống đang bận khi tải danh sách danh mục. Vui lòng thử lại sau giây lát.";
  }

  if (treeResult.status === "fulfilled") {
    tree = treeResult.value;
  }

  if (facetsResult.status === "fulfilled") {
    facets = facetsResult.value;
  }

  return { pageData, tree, facets, query, origin, loadError };
}

export default function CategoriesRoute({ loaderData }: Route.ComponentProps) {
  const categoryCountMap = useMemo(
    () => buildCategoryCountMap(loaderData.facets.categories),
    [loaderData.facets.categories],
  );

  return (
    <StorefrontCategoryDirectory
      pageData={loaderData.pageData}
      tree={loaderData.tree}
      query={loaderData.query}
      categoryCountMap={categoryCountMap}
      loadError={loaderData.loadError}
    />
  );
}
