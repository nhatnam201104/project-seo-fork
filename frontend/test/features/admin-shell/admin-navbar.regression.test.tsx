import { readFileSync } from "node:fs";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.API_BASE_URL = "http://localhost:8081/api/v1";
  process.env.SESSION_SECRET = "test-session-secret-at-least-32-characters";
});

import AdminLayout, {
  ErrorBoundary as AdminErrorBoundary,
  shouldRevalidate as adminLayoutShouldRevalidate,
} from "~/layouts/admin-layout";

interface MediaQueryController {
  setMatches: (nextMatches: boolean) => void;
  matchMedia: typeof window.matchMedia;
}

function createControllableMatchMedia(initialMatches: boolean): MediaQueryController {
  let matches = initialMatches;
  const listeners = new Set<(event: MediaQueryListEvent) => void>();

  const mediaQueryList: MediaQueryList = {
    get matches() {
      return matches;
    },
    media: "(min-width: 881px)",
    onchange: null,
    addListener: vi.fn((listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener);
    }),
    removeListener: vi.fn((listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener);
    }),
    addEventListener: vi.fn((_type: string, listener: EventListenerOrEventListenerObject) => {
      if (typeof listener === "function") {
        listeners.add(listener as (event: MediaQueryListEvent) => void);
      }
    }),
    removeEventListener: vi.fn((_type: string, listener: EventListenerOrEventListenerObject) => {
      if (typeof listener === "function") {
        listeners.delete(listener as (event: MediaQueryListEvent) => void);
      }
    }),
    dispatchEvent: vi.fn(() => true),
  };

  return {
    matchMedia: vi.fn((query: string): MediaQueryList => {
      if (query === "(min-width: 881px)") {
        return mediaQueryList;
      }
      return {
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(() => true),
      };
    }),
    setMatches(nextMatches: boolean) {
      matches = nextMatches;
      const event = {
        matches: nextMatches,
        media: "(min-width: 881px)",
      } as MediaQueryListEvent;
      for (const listener of listeners) {
        listener(event);
      }
    },
  };
}

function renderAdminApp(options?: {
  initialEntry?: string;
  brandsLoader?: (args: { request: Request }) => Promise<unknown> | unknown;
  categoriesLoader?: (args: { request: Request }) => Promise<unknown> | unknown;
}) {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        element: <h1>Trang chủ cửa hàng</h1>,
      },
      {
        path: "/admin",
        element: <AdminLayout />,
        ErrorBoundary: AdminErrorBoundary as never,
        HydrateFallback: () => null,
        children: [
          {
            index: true,
            element: <h1>Tổng quan kinh doanh</h1>,
          },
          {
            path: "brands",
            loader: options?.brandsLoader,
            element: <h1>Quản lý thương hiệu</h1>,
          },
          {
            path: "categories",
            loader: options?.categoriesLoader,
            element: <h1>Quản lý danh mục</h1>,
          },
          {
            path: "products",
            element: <h1>Quản lý sản phẩm</h1>,
          },
          {
            path: "orders",
            element: <h1>Đơn hàng</h1>,
          },
          {
            path: "promotions",
            element: <h1>Khuyến mãi</h1>,
          },
          {
            path: "blog",
            element: <h1>Bài viết</h1>,
          },
          {
            path: "reviews",
            element: <h1>Đánh giá</h1>,
          },
          {
            path: "users",
            element: <h1>Người dùng</h1>,
          },
        ],
      },
    ],
    { initialEntries: [options?.initialEntry ?? "/admin"] },
  );

  const view = render(<RouterProvider router={router} />);
  return { ...view, router };
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  document.body.style.overflow = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Admin navbar hotfix regression suite", () => {
  it("routes Xem cửa hàng to / and navigates smoothly across sidebar items", async () => {
    const user = userEvent.setup();
    const { router } = renderAdminApp();

    expect(
      await screen.findByRole("heading", { name: "Tổng quan kinh doanh" }),
    ).toBeInTheDocument();

    const storeLink = screen.getByRole("link", { name: "Xem cửa hàng" });
    expect(storeLink).toHaveAttribute("href", "/");

    await user.click(screen.getByRole("link", { name: "Thương hiệu" }));
    expect(
      await screen.findByRole("heading", { name: "Quản lý thương hiệu" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Thương hiệu" })).toHaveClass("is-active");

    await user.click(screen.getByRole("link", { name: "Danh mục" }));
    expect(
      await screen.findByRole("heading", { name: "Quản lý danh mục" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Danh mục" })).toHaveClass("is-active");

    await user.click(storeLink);
    expect(
      await screen.findByRole("heading", { name: "Trang chủ cửa hàng" }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/");
  });

  it("toggles desktop sidebar collapse with explicit accessible labels in both states", async () => {
    const user = userEvent.setup();
    renderAdminApp();

    await screen.findByRole("heading", { name: "Tổng quan kinh doanh" });
    const sidebar = document.getElementById("admin-sidebar");
    expect(sidebar).toHaveAttribute("data-collapsed", "false");

    const collapseButton = screen.getByRole("button", { name: "Thu gọn menu" });
    expect(collapseButton).toHaveAttribute("aria-expanded", "true");

    await user.click(collapseButton);
    expect(sidebar).toHaveAttribute("data-collapsed", "true");
    const expandButton = screen.getByRole("button", { name: "Mở rộng menu" });
    expect(expandButton).toHaveAttribute("aria-expanded", "false");
    expect(window.localStorage.getItem("projectsale-admin-sidebar")).toBe("collapsed");

    await user.click(expandButton);
    expect(sidebar).toHaveAttribute("data-collapsed", "false");
    expect(screen.getByRole("button", { name: "Thu gọn menu" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(window.localStorage.getItem("projectsale-admin-sidebar")).toBe("expanded");
  });

  it("keeps focus stable on theme toggle and restores body overflow across Escape, route change, brand click, and desktop resize", async () => {
    const user = userEvent.setup();
    const mediaController = createControllableMatchMedia(false);
    vi.stubGlobal("matchMedia", mediaController.matchMedia);
    document.body.style.overflow = "auto";

    renderAdminApp();
    await screen.findByRole("heading", { name: "Tổng quan kinh doanh" });

    const menuButton = screen.getByRole("button", { name: "Mở menu quản trị" });
    const sidebar = document.getElementById("admin-sidebar");
    expect(menuButton).toHaveAttribute("aria-controls", "admin-sidebar");
    expect(menuButton).toHaveAttribute("aria-expanded", "false");

    await user.click(menuButton);
    expect(menuButton).toHaveAttribute("aria-expanded", "true");
    expect(sidebar).toHaveAttribute("data-mobile-open", "true");
    expect(document.body.style.overflow).toBe("hidden");

    const themeButton = screen.getByRole("button", { name: "Chuyển sang giao diện tối" });
    await user.click(themeButton);
    expect(screen.getByRole("button", { name: "Chuyển sang giao diện sáng" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    await user.keyboard("{Escape}");
    expect(sidebar).toHaveAttribute("data-mobile-open", "false");
    expect(menuButton).toHaveAttribute("aria-expanded", "false");
    expect(document.body.style.overflow).toBe("auto");

    await user.click(menuButton);
    expect(document.body.style.overflow).toBe("hidden");
    await user.click(screen.getByRole("link", { name: "Thương hiệu" }));
    expect(
      await screen.findByRole("heading", { name: "Quản lý thương hiệu" }),
    ).toBeInTheDocument();
    expect(sidebar).toHaveAttribute("data-mobile-open", "false");
    expect(document.body.style.overflow).toBe("auto");

    await user.click(menuButton);
    expect(sidebar).toHaveAttribute("data-mobile-open", "true");
    expect(document.body.style.overflow).toBe("hidden");
    act(() => {
      mediaController.setMatches(true);
    });
    await waitFor(() => {
      expect(sidebar).toHaveAttribute("data-mobile-open", "false");
    });
    expect(document.body.style.overflow).toBe("auto");

    act(() => {
      mediaController.setMatches(false);
    });
    await user.click(menuButton);
    expect(document.body.style.overflow).toBe("hidden");
    await user.click(screen.getByRole("link", { name: /ProjectSale/i }));
    expect(
      await screen.findByRole("heading", { name: "Tổng quan kinh doanh" }),
    ).toBeInTheDocument();
    expect(sidebar).toHaveAttribute("data-mobile-open", "false");
    expect(document.body.style.overflow).toBe("auto");
  });

  it("toggles admin theme without crashing when localStorage throws", async () => {
    const user = userEvent.setup();
    const storageError = new DOMException("Storage disabled", "SecurityError");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw storageError;
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw storageError;
    });

    const { container } = renderAdminApp();
    await screen.findByRole("heading", { name: "Tổng quan kinh doanh" });

    const wrapper = container.querySelector(".admin-preview");
    expect(wrapper).toHaveAttribute("data-theme", "light");

    await user.click(screen.getByRole("button", { name: "Chuyển sang giao diện tối" }));
    expect(wrapper).toHaveAttribute("data-theme", "dark");

    await user.click(screen.getByRole("button", { name: "Chuyển sang giao diện sáng" }));
    expect(wrapper).toHaveAttribute("data-theme", "light");
  });

  it("shows non-blocking pending feedback during slow route loaders and allows switching destination", async () => {
    const user = userEvent.setup();
    let resolveBrands!: (value: null) => void;
    const brandsPromise = new Promise<null>((resolve) => {
      resolveBrands = resolve;
    });

    renderAdminApp({
      brandsLoader: () => brandsPromise,
      categoriesLoader: async () => null,
    });

    await screen.findByRole("heading", { name: "Tổng quan kinh doanh" });
    const brandsLink = screen.getByRole("link", { name: "Thương hiệu" });
    await user.click(brandsLink);

    expect(
      await screen.findByRole("status", { name: "Đang chuyển trang quản trị" }),
    ).toBeInTheDocument();
    expect(brandsLink).toHaveClass("is-pending");

    await user.click(screen.getByRole("link", { name: "Danh mục" }));
    expect(
      await screen.findByRole("heading", { name: "Quản lý danh mục" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Đang chuyển trang quản trị" }),
    ).not.toBeInTheDocument();

    resolveBrands(null);
  });

  it("keeps admin navbar accessible inside local ErrorBoundary and recovers when navigating away", async () => {
    const user = userEvent.setup();
    let shouldFail = true;

    renderAdminApp({
      initialEntry: "/admin/brands",
      brandsLoader: () => {
        if (shouldFail) {
          throw new Response("Máy chủ tạm thời quá tải", { status: 503 });
        }
        return null;
      },
    });

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Không thể tải trang quản trị (503)");
    expect(alert).toHaveTextContent("Máy chủ tạm thời quá tải");
    expect(screen.getByRole("navigation", { name: "Điều hướng quản trị" })).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Các trang quản trị" })).toBeInTheDocument();

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: "Thử tải lại" }));
    expect(
      await screen.findByRole("heading", { name: "Quản lý thương hiệu" }),
    ).toBeInTheDocument();
  });

  it("enforces scrollable sidebar CSS and debounced ResponsiveContainer", () => {
    const css = readFileSync("app/features/admin-shell/styles/admin-shell.css", "utf8");
    expect(css).toMatch(/\.admin-sidebar\s*\{[\s\S]*?overflow-y:\s*auto;/);
    expect(css).toMatch(/\.admin-sidebar\s*\{[\s\S]*?overscroll-behavior:\s*contain;/);

    const chartSource = readFileSync(
      "app/features/admin-dashboard/components/SalesTrendChart.tsx",
      "utf8",
    );
    expect(chartSource).toMatch(/<ResponsiveContainer[\s\S]*?debounce=\{\d+\}/);
  });

  it("synchronizes full-width admin frame alignment and subtracts header height from desktop sidebar", () => {
    const shellCss = readFileSync("app/features/admin-shell/styles/admin-shell.css", "utf8");
    const layoutCss = readFileSync("app/components/layout/layout.css", "utf8");

    expect(shellCss).toMatch(/--admin-header-height:\s*73px;/);
    expect(shellCss).toMatch(/--admin-shell-gutter:\s*clamp\(/);
    expect(shellCss).toMatch(/\.admin-shell-body\s*\{[\s\S]*?width:\s*100%;/);
    expect(shellCss).toMatch(/\.admin-shell-body\s*\{[\s\S]*?margin-inline:\s*0;/);
    expect(shellCss).not.toMatch(/width:\s*min\(100%,\s*1680px\)/);
    expect(shellCss).toMatch(
      /\.admin-sidebar\s*\{[\s\S]*?top:\s*var\(--admin-header-height,\s*73px\);[\s\S]*?height:\s*calc\(100svh - var\(--admin-header-height,\s*73px\)\);/,
    );
    expect(shellCss).toMatch(
      /@media\s*\(max-width:\s*880px\)\s*\{[\s\S]*?\.admin-sidebar\s*\{[\s\S]*?height:\s*100svh;/,
    );

    expect(layoutCss).toMatch(
      /\.admin-preview \.admin-header\s*\{[\s\S]*?padding:\s*14px var\(--admin-shell-gutter/,
    );
    expect(layoutCss).toMatch(
      /\.admin-preview \.admin-footer\s*\{[\s\S]*?padding-inline:\s*var\(--admin-shell-gutter/,
    );
    expect(layoutCss).not.toMatch(/calc\(\(100vw - 1360px\)\s*\/\s*2 \+ 20px\)/);
  });

  it("skips admin-layout revalidation across internal /admin/* navigations while preserving mutations, boundary crossings, and manual revalidate", async () => {
    expect(
      adminLayoutShouldRevalidate({
        currentUrl: new URL("http://localhost/admin"),
        nextUrl: new URL("http://localhost/admin/orders"),
        currentParams: {},
        nextParams: {},
        defaultShouldRevalidate: true,
      }),
    ).toBe(false);

    expect(
      adminLayoutShouldRevalidate({
        currentUrl: new URL("http://localhost/admin/brands?page=1"),
        nextUrl: new URL("http://localhost/admin/brands?page=2"),
        currentParams: {},
        nextParams: {},
        defaultShouldRevalidate: true,
      }),
    ).toBe(false);

    expect(
      adminLayoutShouldRevalidate({
        currentUrl: new URL("http://localhost/admin/brands"),
        nextUrl: new URL("http://localhost/admin/brands"),
        currentParams: {},
        nextParams: {},
        formMethod: "POST",
        defaultShouldRevalidate: true,
      }),
    ).toBe(true);

    expect(
      adminLayoutShouldRevalidate({
        currentUrl: new URL("http://localhost/"),
        nextUrl: new URL("http://localhost/admin"),
        currentParams: {},
        nextParams: {},
        defaultShouldRevalidate: true,
      }),
    ).toBe(true);

    expect(
      adminLayoutShouldRevalidate({
        currentUrl: new URL("http://localhost/admin"),
        nextUrl: new URL("http://localhost/"),
        currentParams: {},
        nextParams: {},
        defaultShouldRevalidate: true,
      }),
    ).toBe(true);

    expect(
      adminLayoutShouldRevalidate({
        currentUrl: new URL("http://localhost/admin/brands"),
        nextUrl: new URL("http://localhost/admin/brands"),
        currentParams: {},
        nextParams: {},
        defaultShouldRevalidate: true,
      }),
    ).toBe(true);

    const layoutLoader = vi.fn(async () => ({
      user: { id: "admin-1", email: "admin@test.local", role: "ADMIN" },
    }));
    const user = userEvent.setup();

    const router = createMemoryRouter(
      [
        {
          id: "admin-layout",
          loader: layoutLoader,
          shouldRevalidate: adminLayoutShouldRevalidate,
          element: <AdminLayout />,
          HydrateFallback: () => null,
          children: [
            { path: "admin", element: <h1>Tổng quan kinh doanh</h1> },
            { path: "admin/orders", element: <h1>Đơn hàng</h1> },
            { path: "admin/promotions", element: <h1>Khuyến mãi</h1> },
            { path: "admin/blog", element: <h1>Bài viết</h1> },
            { path: "admin/reviews", element: <h1>Đánh giá</h1> },
            { path: "admin/users", element: <h1>Người dùng</h1> },
          ],
        },
      ],
      { initialEntries: ["/admin"] },
    );

    render(<RouterProvider router={router} />);
    expect(await screen.findByRole("heading", { name: "Tổng quan kinh doanh" })).toBeInTheDocument();
    expect(layoutLoader).toHaveBeenCalledTimes(1);

    const targets = [
      { label: "Đơn hàng", heading: "Đơn hàng" },
      { label: "Khuyến mãi", heading: "Khuyến mãi" },
      { label: "Bài viết", heading: "Bài viết" },
      { label: "Đánh giá", heading: "Đánh giá" },
      { label: "Người dùng", heading: "Người dùng" },
      { label: "Tổng quan", heading: "Tổng quan kinh doanh" },
    ];

    for (let index = 0; index < 120; index += 1) {
      const target = targets[index % targets.length]!;
      await user.click(screen.getByRole("link", { name: target.label }));
    }

    expect(
      await screen.findByRole("heading", { name: targets[119 % targets.length]!.heading }),
    ).toBeInTheDocument();
    expect(layoutLoader).toHaveBeenCalledTimes(1);
  });

  it("clears pending sidebar highlight without showing 503 ErrorBoundary when rapid clicks abort an in-flight loader", async () => {
    const user = userEvent.setup();
    let brandsAborted = false;

    renderAdminApp({
      brandsLoader: ({ request }: { request: Request }) =>
        new Promise((_resolve, reject) => {
          request.signal.addEventListener("abort", () => {
            brandsAborted = true;
            reject(new DOMException("Yêu cầu đã bị huỷ.", "AbortError"));
          });
        }),
      categoriesLoader: async () => null,
    });

    await screen.findByRole("heading", { name: "Tổng quan kinh doanh" });
    const brandsLink = screen.getByRole("link", { name: "Thương hiệu" });
    const categoriesLink = screen.getByRole("link", { name: "Danh mục" });

    await user.click(brandsLink);
    expect(brandsLink).toHaveClass("is-pending");

    await user.click(categoriesLink);
    expect(
      await screen.findByRole("heading", { name: "Quản lý danh mục" }),
    ).toBeInTheDocument();
    expect(brandsAborted).toBe(true);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    const navLinks = screen.getAllByRole("link").filter((link) => link.closest("#admin-sidebar"));
    expect(navLinks.filter((link) => link.classList.contains("is-active"))).toEqual([categoriesLink]);
    expect(navLinks.filter((link) => link.classList.contains("is-pending"))).toEqual([]);
    expect(brandsLink).not.toHaveClass("is-pending");
    expect(brandsLink).not.toHaveClass("is-active");
  });
});
