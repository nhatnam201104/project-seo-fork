import type { ShouldRevalidateFunctionArgs } from "react-router";

function isAdminPathname(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function shouldRevalidateAdminNavigation({
  currentUrl,
  nextUrl,
  formMethod,
  defaultShouldRevalidate,
}: Pick<
  ShouldRevalidateFunctionArgs,
  "currentUrl" | "nextUrl" | "formMethod" | "defaultShouldRevalidate"
>): boolean {
  if (formMethod) {
    return defaultShouldRevalidate;
  }
  if (
    !isAdminPathname(currentUrl.pathname) ||
    !isAdminPathname(nextUrl.pathname)
  ) {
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
