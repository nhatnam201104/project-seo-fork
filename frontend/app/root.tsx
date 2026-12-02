import { useEffect } from "react";
import {
  data,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  isRouteErrorResponse,
  useLocation,
} from "react-router";

import type { Route } from "./+types/root";
import { Toaster } from "~/components/store/Toaster";
import * as categoryApi from "~/features/admin-categories/api/category.api";
import type { CategoryTreeNode } from "~/features/admin-categories/api/category.types";
import * as cartApi from "~/features/cart/api/cart.api";
import {
  EMPTY_CART_SUMMARY,
  type CartSummary,
} from "~/features/cart/api/cart.types";
import { MiniCartDrawer } from "~/features/cart/components/MiniCartDrawer";
import { CartProvider } from "~/features/cart/context/CartProvider";
import { getAuth } from "~/lib/auth.server";
import {
  clearCartToken,
  isValidCartToken,
  readCartToken,
  serializeCartToken,
} from "~/lib/cart-cookie.server";
import { createPublicServerApi } from "~/lib/http.server";
import { useAuthStore } from "~/stores";
import "./app.css";

const NAV_CATEGORIES_TIMEOUT_MS = 2000;

function createNavSignal(requestSignal: AbortSignal): AbortSignal {
  if (typeof AbortSignal.timeout !== "function") {
    return requestSignal;
  }
  const timeoutSignal = AbortSignal.timeout(NAV_CATEGORIES_TIMEOUT_MS);
  return typeof AbortSignal.any === "function"
    ? AbortSignal.any([requestSignal, timeoutSignal])
    : timeoutSignal;
}

export async function loader({ request, context }: Route.LoaderArgs) {
  const auth = await getAuth(request, context);
  const { pathname } = new URL(request.url);
  let navCategories: CategoryTreeNode[] = [];
  let cartSummary: CartSummary = EMPTY_CART_SUMMARY;
  let guestTokenFromResponse: string | null = null;
  let guestInvalid = false;

  if (!pathname.startsWith("/admin")) {
    const guestCookie = readCartToken(request);
    guestInvalid = guestCookie.invalid;

    const categoryTask = (async () => {
      try {
        const api = createPublicServerApi(request, context);
        navCategories = await categoryApi.getCategoryTree(
          api,
          createNavSignal(request.signal),
        );
      } catch {
        navCategories = [];
      }
    })();

    const cartTask = (async () => {
      if (!auth.isAuthenticated && !guestCookie.token) {
        return;
      }
      try {
        const cartClient = auth.isAuthenticated
          ? auth.client
          : createPublicServerApi(request, context, guestCookie.token);
        const res = await cartApi.getCartSummary(
          cartClient,
          createNavSignal(request.signal),
        );
        cartSummary = res.data;
        guestTokenFromResponse = res.cartToken;
      } catch {
        cartSummary = EMPTY_CART_SUMMARY;
      }
    })();

    await Promise.all([categoryTask, cartTask]);
  }

  const headers = new Headers();
  const sessionCookie =
    typeof auth.commit === "function" ? await auth.commit() : null;
  if (sessionCookie) {
    headers.append("Set-Cookie", sessionCookie);
  }
  if (!auth.isAuthenticated) {
    if (guestTokenFromResponse && isValidCartToken(guestTokenFromResponse)) {
      headers.append("Set-Cookie", serializeCartToken(guestTokenFromResponse));
    } else if (guestInvalid) {
      headers.append("Set-Cookie", clearCartToken());
    }
  } else if (guestInvalid) {
    headers.append("Set-Cookie", clearCartToken());
  }

  const hasHeaders = headers.getSetCookie().length > 0;
  return data(
    { user: auth.user, navCategories, cartSummary },
    hasHeaders ? { headers } : undefined,
  );
}

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.svg", type: "image/svg+xml" },
  { rel: "preconnect", href: "https://fonts.googleapis.com" },
  {
    rel: "preconnect",
    href: "https://fonts.gstatic.com",
    crossOrigin: "anonymous",
  },
  {
    rel: "stylesheet",
    href: "https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700&family=Cormorant+Garamond:wght@500;600&display=swap",
  },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App({ loaderData }: Route.ComponentProps) {
  const setUser = useAuthStore((s) => s.setUser);
  const location = useLocation();
  const isAdmin = location.pathname.startsWith("/admin");

  useEffect(() => {
    setUser(loaderData.user);
  }, [loaderData.user, setUser]);

  if (isAdmin) {
    return <Outlet />;
  }

  return (
    <CartProvider
      sessionKey={loaderData.user?.id ?? "guest"}
      initialSummary={loaderData.cartSummary}
      isAuthenticated={Boolean(loaderData.user)}
    >
      <Outlet />
      <MiniCartDrawer />
      <Toaster />
    </CartProvider>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let message = "Đã xảy ra lỗi";
  let detail = "Vui lòng thử lại sau.";

  if (isRouteErrorResponse(error)) {
    message = error.status === 404 ? "Không tìm thấy trang" : "Lỗi";
    detail = error.statusText || detail;
  } else if (import.meta.env.DEV && error instanceof Error) {
    detail = error.message;
  }

  return (
    <main style={{ padding: "2rem", maxWidth: 640, margin: "0 auto" }}>
      <h1>{message}</h1>
      <p>{detail}</p>
    </main>
  );
}
