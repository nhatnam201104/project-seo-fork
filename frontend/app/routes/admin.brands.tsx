import { data, redirect } from "react-router";
import type { Route } from "./+types/admin.brands";
import { createAbortError, emptyPage, isAbortError, isApiError, type Page } from "~/core/api";
import * as brandApi from "~/features/admin-brands/api/brand.api";
import type { BrandItem } from "~/features/admin-brands/api/brand.types";
import { BrandManagement } from "~/features/admin-brands/components/BrandManagement";
import { parseAdminBrandQuery } from "~/features/admin-brands/lib/brand-meta";
import { handleBrandAction } from "~/features/admin-brands/services/brand-action.server";
import { actionErrorMessage } from "~/lib/action-error.server";
import { requireAdmin } from "~/lib/auth.server";

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Quản lý thương hiệu — ProjectSale Admin" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const auth = await requireAdmin(request, context);
  const query = parseAdminBrandQuery(new URL(request.url));
  let pageData: Page<BrandItem> = emptyPage(query.size);
  let loadError: string | null = null;

  try {
    pageData = await brandApi.listBrands(
      auth.client,
      {
        q: query.q || undefined,
        status: query.status || undefined,
        sort: query.sort,
        page: query.apiPage,
        size: query.size,
      },
      request.signal,
    );
  } catch (error) {
    if (isAbortError(error, request.signal)) {
      throw createAbortError(error);
    }
    if (isApiError(error) && error.status === 401) {
      const setCookie = await auth.commit();
      throw redirect(
        "/login?redirectTo=%2Fadmin%2Fbrands",
        setCookie ? { headers: { "Set-Cookie": setCookie } } : undefined,
      );
    }
    loadError = actionErrorMessage(error).message;
  }

  const setCookie = await auth.commit();
  return data(
    { pageData, query, loadError },
    setCookie ? { headers: { "Set-Cookie": setCookie } } : undefined,
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const auth = await requireAdmin(request, context);
  return handleBrandAction(request, auth);
}

export default function AdminBrandsRoute({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  return (
    <BrandManagement
      pageData={loaderData.pageData}
      query={loaderData.query}
      loadError={loaderData.loadError}
      actionData={actionData}
    />
  );
}
