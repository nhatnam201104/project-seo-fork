import { data, redirect } from "react-router";
import type { Route } from "./+types/admin.products";
import { createAbortError, emptyPage, isAbortError, isApiError, type Page } from "~/core/api";
import * as brandApi from "~/features/admin-brands/api/brand.api";
import type { BrandItem } from "~/features/admin-brands/api/brand.types";
import * as categoryApi from "~/features/admin-categories/api/category.api";
import {
  flattenCategoryTree,
  type FlatCategoryRow,
} from "~/features/admin-categories/lib/flatten-tree";
import * as productApi from "~/features/admin-products/api/product.api";
import type {
  AdminProductDetail,
  ProductListItem,
} from "~/features/admin-products/api/product.types";
import { ProductManagement } from "~/features/admin-products/components/ProductManagement";
import { parseAdminProductQuery } from "~/features/admin-products/lib/product-meta";
import { handleProductAction } from "~/features/admin-products/services/product-action.server";
import { actionErrorMessage } from "~/lib/action-error.server";
import { requireAdmin } from "~/lib/auth.server";

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Quản lý sản phẩm — ProjectSale Admin" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const auth = await requireAdmin(request, context);
  const query = parseAdminProductQuery(new URL(request.url));

  let pageData: Page<ProductListItem> = emptyPage(query.size);
  let categories: FlatCategoryRow[] = [];
  let brands: BrandItem[] = [];
  let editingProduct: AdminProductDetail | null = null;
  let loadError: string | null = null;
  let editLoadError: string | null = null;

  const listPromise = productApi.listProducts(
    auth.client,
    {
      q: query.q || undefined,
      status: query.status || undefined,
      category: query.category || undefined,
      brand: query.brand || undefined,
      sort: query.sort,
      page: query.apiPage,
      size: query.size,
    },
    request.signal,
  );

  const categoriesPromise = categoryApi
    .getAdminCategoryTree(auth.client, request.signal)
    .then((tree) => flattenCategoryTree(tree))
    .catch(() => [] as FlatCategoryRow[]);

  const brandsPromise = brandApi
    .listBrands(
      auth.client,
      { page: 0, size: 100, sort: "name,asc" },
      request.signal,
    )
    .then((page) => page.content)
    .catch(() => [] as BrandItem[]);

  const editPromise = query.edit
    ? productApi
        .getProductById(auth.client, query.edit, request.signal)
        .catch((error: unknown) => {
          editLoadError = actionErrorMessage(error).message;
          return null;
        })
    : Promise.resolve(null);

  try {
    const [resolvedPage, resolvedCategories, resolvedBrands, resolvedEdit] =
      await Promise.all([
        listPromise,
        categoriesPromise,
        brandsPromise,
        editPromise,
      ]);
    if (request.signal?.aborted) {
      throw createAbortError(request.signal.reason);
    }
    pageData = resolvedPage;
    categories = resolvedCategories;
    brands = resolvedBrands;
    editingProduct = resolvedEdit;
  } catch (error) {
    if (isAbortError(error, request.signal)) {
      throw createAbortError(error);
    }
    if (isApiError(error) && error.status === 401) {
      const setCookie = await auth.commit();
      throw redirect(
        "/login?redirectTo=%2Fadmin%2Fproducts",
        setCookie ? { headers: { "Set-Cookie": setCookie } } : undefined,
      );
    }
    loadError = actionErrorMessage(error).message;
    const [resolvedCategories, resolvedBrands] = await Promise.all([
      categoriesPromise,
      brandsPromise,
    ]);
    if (request.signal?.aborted) {
      throw createAbortError(request.signal.reason);
    }
    categories = resolvedCategories;
    brands = resolvedBrands;
  }

  const setCookie = await auth.commit();
  return data(
    {
      pageData,
      query,
      categories,
      brands,
      editingProduct,
      editLoadError,
      loadError,
    },
    setCookie ? { headers: { "Set-Cookie": setCookie } } : undefined,
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const auth = await requireAdmin(request, context);
  return handleProductAction(request, auth);
}

export default function AdminProductsRoute({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  return (
    <ProductManagement
      pageData={loaderData.pageData}
      query={loaderData.query}
      categories={loaderData.categories}
      brands={loaderData.brands}
      editingProduct={loaderData.editingProduct}
      editLoadError={loaderData.editLoadError}
      loadError={loaderData.loadError}
      actionData={actionData}
    />
  );
}
