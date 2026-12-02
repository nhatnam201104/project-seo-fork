import type { ReactNode } from "react";
import {
  data,
  isRouteErrorResponse,
  Link,
  Outlet,
  useNavigation,
  useRevalidator,
  useRouteError,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import type { Route } from "./+types/admin-layout";
import { AdminFooter } from "~/components/layout/admin/AdminFooter";
import { AdminHeader } from "~/components/layout/admin/AdminHeader";
import { MainLayout } from "~/components/layout/MainLayout";
import { useAdminTheme } from "~/features/admin-dashboard/hooks/useAdminTheme";
import { AdminSidebar } from "~/features/admin-shell/components/AdminSidebar";
import { useAdminSidebar } from "~/features/admin-shell/hooks/useAdminSidebar";
import { requireAdmin } from "~/lib/auth.server";
import "~/components/layout/layout.css";
import "~/features/admin-shell/styles/admin-shell.css";

function isAdminPathname(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function shouldRevalidate({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs): boolean {
  if (formMethod) {
    return defaultShouldRevalidate;
  }
  if (!isAdminPathname(currentUrl.pathname) || !isAdminPathname(nextUrl.pathname)) {
    return defaultShouldRevalidate;
  }
  if (
    currentUrl.pathname === nextUrl.pathname &&
    currentUrl.search === nextUrl.search
  ) {
    return defaultShouldRevalidate;
  }
  return false;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const auth = await requireAdmin(request, context);
  const setCookie = await auth.commit();
  return data(
    { user: auth.user },
    setCookie ? { headers: { "Set-Cookie": setCookie } } : undefined,
  );
}

function AdminShellFrame({ children }: { readonly children: ReactNode }) {
  const { theme, toggleTheme } = useAdminTheme();
  const sidebar = useAdminSidebar();
  const navigation = useNavigation();
  const isNavigating = navigation.state !== "idle";

  return (
    <div className="admin-preview" data-theme={theme}>
      <MainLayout
        variant="admin"
        header={
          <AdminHeader
            theme={theme}
            onThemeToggle={toggleTheme}
            onMenuToggle={sidebar.toggleMobile}
            isMenuOpen={sidebar.isMobileOpen}
            onCloseMenu={sidebar.closeMobile}
          />
        }
        footer={<AdminFooter />}
      >
        <div className="admin-shell-body">
          <AdminSidebar
            collapsed={sidebar.isCollapsed}
            mobileOpen={sidebar.isMobileOpen}
            onCollapseToggle={sidebar.toggleCollapsed}
            onCloseMobile={sidebar.closeMobile}
          />
          <div
            className="admin-shell-content"
            aria-busy={isNavigating || undefined}
            data-navigating={isNavigating ? "true" : undefined}
          >
            {isNavigating ? (
              <div
                className="admin-shell-progress"
                role="status"
                aria-live="polite"
                aria-label="Đang chuyển trang quản trị"
              />
            ) : null}
            {children}
          </div>
        </div>
      </MainLayout>
    </div>
  );
}

export default function AdminLayout() {
  return (
    <AdminShellFrame>
      <Outlet />
    </AdminShellFrame>
  );
}

export function ErrorBoundary({ error }: Partial<Route.ErrorBoundaryProps>) {
  const routeError = useRouteError();
  const activeError = error ?? routeError;
  const revalidator = useRevalidator();
  let heading = "Không thể tải trang quản trị";
  let detail = "Vui lòng thử lại hoặc chuyển sang mục quản trị khác.";

  if (isRouteErrorResponse(activeError)) {
    heading =
      activeError.status === 404
        ? "Không tìm thấy mục quản trị"
        : `Không thể tải trang quản trị (${activeError.status})`;
    if (typeof activeError.data === "string" && activeError.data.trim().length > 0) {
      detail = activeError.data;
    } else if (activeError.statusText) {
      detail = activeError.statusText;
    }
  } else if (import.meta.env.DEV && activeError instanceof Error && activeError.message) {
    detail = activeError.message;
  }

  return (
    <AdminShellFrame>
      <section className="admin-shell-error" role="alert">
        <h1>{heading}</h1>
        <p>{detail}</p>
        <div className="admin-shell-error__actions">
          <button
            className="admin-shell-error__retry"
            type="button"
            onClick={() => revalidator.revalidate()}
            disabled={revalidator.state === "loading"}
          >
            {revalidator.state === "loading" ? "Đang tải lại..." : "Thử tải lại"}
          </button>
          <Link className="admin-shell-error__link" to="/admin">
            Về tổng quan
          </Link>
        </div>
      </section>
    </AdminShellFrame>
  );
}
