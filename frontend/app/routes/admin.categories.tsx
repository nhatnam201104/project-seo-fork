import { data, redirect } from "react-router";
import type { Route } from "./+types/admin.categories";
import { createAbortError, isAbortError, isApiError } from "~/core/api";
import * as categoryApi from "~/features/admin-categories/api/category.api";
import type { AdminCategoryNode } from "~/features/admin-categories/api/category.types";
import { CategoryManagement } from "~/features/admin-categories/components/CategoryManagement";
import { handleCategoryAction } from "~/features/admin-categories/services/category-action.server";
import { actionErrorMessage } from "~/lib/action-error.server";
import { requireAdmin } from "~/lib/auth.server";

export function meta(_: Route.MetaArgs) {
  return [
    { title: "Quản lý danh mục — ProjectSale Admin" },
    { name: "robots", content: "noindex, nofollow" },
  ];
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const auth = await requireAdmin(request, context);
  let tree: AdminCategoryNode[] = [];
  let loadError: string | null = null;

  try {
    tree = await categoryApi.getAdminCategoryTree(auth.client, request.signal);
  } catch (error) {
    if (isAbortError(error, request.signal)) {
      throw createAbortError(error);
    }
    if (isApiError(error) && error.status === 401) {
      const setCookie = await auth.commit();
      throw redirect(
        "/login?redirectTo=%2Fadmin%2Fcategories",
        setCookie ? { headers: { "Set-Cookie": setCookie } } : undefined,
      );
    }
    loadError = actionErrorMessage(error).message;
  }

  const setCookie = await auth.commit();
  return data(
    { tree, loadError },
    setCookie ? { headers: { "Set-Cookie": setCookie } } : undefined,
  );
}

export async function action({ request, context }: Route.ActionArgs) {
  const auth = await requireAdmin(request, context);
  return handleCategoryAction(request, auth);
}

export default function AdminCategoriesRoute({
  loaderData,
  actionData,
}: Route.ComponentProps) {
  return (
    <CategoryManagement
      tree={loaderData.tree}
      loadError={loaderData.loadError}
      actionData={actionData}
    />
  );
}
