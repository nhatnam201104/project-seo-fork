import { readFileSync } from "node:fs";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.API_BASE_URL = "http://localhost:8081/api/v1";
  process.env.SESSION_SECRET = "test-session-secret-at-least-32-characters";
});

import { isAbortError, mapAxiosError } from "~/core/api";
import { AdminResourceWorkspace } from "~/features/admin-shared/components/AdminResourceWorkspace";
import type {
  AdminResourceDefinition,
  AdminResourceRecord,
} from "~/features/admin-shared/lib/admin-resource.types";
import { createMockAdminResourceService } from "~/features/admin-shared/services/mock-admin-resource.service";
import {
  ErrorBoundary as AdminErrorBoundary,
  shouldRevalidate as adminShouldRevalidate,
  default as AdminLayout,
} from "~/layouts/admin-layout";
import * as authServer from "~/lib/auth.server";
import { createUserSession } from "~/lib/auth.server";
import { shouldRevalidate as rootShouldRevalidate } from "~/root";
import { loader as brandsLoader } from "~/routes/admin.brands";
import { loader as categoriesLoader } from "~/routes/admin.categories";
import { loader as productsLoader } from "~/routes/admin.products";

const adminUser = {
  id: "a1b2c3d4-5713-4f56-a931-99c08b747f5f",
  email: "admin@projectsale.vn",
  full_name: "Quản trị viên",
  phone: "0909999999",
  role: "ADMIN" as const,
};

const workspaceDefinition: AdminResourceDefinition = {
  eyebrow: "Test",
  title: "Đơn hàng",
  description: "Workspace regression",
  entityLabel: "Đơn hàng",
  countLabel: "đơn hàng",
  searchPlaceholder: "Tìm đơn hàng",
  createLabel: "Thêm đơn hàng",
  columns: [{ key: "code", label: "Mã" }],
  formFields: [{ key: "code", label: "Mã", placeholder: "OD-01" }],
  statuses: [
    { value: "PENDING", label: "Chờ xử lý", tone: "warning" },
    { value: "COMPLETED", label: "Hoàn tất", tone: "positive" },
  ],
};

const sampleRows: ReadonlyArray<AdminResourceRecord> = [
  {
    id: "ord-1",
    title: "OD-20261202-01",
    subtitle: "Nguyễn An",
    status: "PENDING",
    attributes: { code: "OD-01" },
    updatedAt: "2026-12-02T00:00:00Z",
  },
];

const originalAdapter = axios.defaults.adapter;

afterEach(() => {
  cleanup();
  axios.defaults.adapter = originalAdapter;
  vi.restoreAllMocks();
});

beforeEach(() => {
  axios.defaults.adapter = originalAdapter;
});

describe("Admin layout desktop geometry and sidebar height", () => {
  it("aligns header, body, and footer full-width without 1680px/1360px mismatch and subtracts header height from sidebar", () => {
    const shellCss = readFileSync(
      "app/features/admin-shell/styles/admin-shell.css",
      "utf8",
    );
    const layoutCss = readFileSync("app/components/layout/layout.css", "utf8");

    expect(shellCss).toMatch(/--admin-header-height:\s*73px;/);
    expect(shellCss).toMatch(/--admin-shell-gutter:/);
    expect(shellCss).toMatch(/\.admin-shell-body\s*\{[\s\S]*?width:\s*100%;/);
    expect(shellCss).not.toMatch(/width:\s*min\(100%,\s*1680px\)/);
    expect(shellCss).toMatch(
      /\.admin-sidebar\s*\{[\s\S]*?height:\s*calc\(100svh\s*-\s*var\(--admin-header-height,\s*73px\)\);/,
    );
    expect(shellCss).toMatch(
      /@media\s*\(max-width:\s*880px\)\s*\{[\s\S]*?\.admin-sidebar\s*\{[\s\S]*?height:\s*100svh;/,
    );

    expect(layoutCss).not.toMatch(/1360px/);
    expect(layoutCss).toMatch(
      /\.admin-preview\s+\.admin-header\s*\{[\s\S]*?var\(--admin-shell-gutter/,
    );
    expect(layoutCss).toMatch(
      /\.admin-preview\s+\.admin-footer\s*\{[\s\S]*?var\(--admin-shell-gutter/,
    );
  });
});

describe("Admin layout shouldRevalidate", () => {
  it("skips revalidation on internal /admin/* GET navigations and preserves default behavior on actions, boundary crossing, and explicit revalidate", () => {
    const base = {
      currentParams: {},
      nextParams: {},
      defaultShouldRevalidate: true,
    };

    expect(
      adminShouldRevalidate({
        ...base,
        currentUrl: new URL("http://localhost/admin"),
        nextUrl: new URL("http://localhost/admin/orders"),
      }),
    ).toBe(false);

    expect(
      adminShouldRevalidate({
        ...base,
        currentUrl: new URL("http://localhost/admin/brands?page=1"),
        nextUrl: new URL("http://localhost/admin/brands?page=2"),
      }),
    ).toBe(false);

    expect(
      rootShouldRevalidate({
        ...base,
        currentUrl: new URL("http://localhost/admin"),
        nextUrl: new URL("http://localhost/admin/promotions"),
      }),
    ).toBe(false);

    expect(
      adminShouldRevalidate({
        ...base,
        currentUrl: new URL("http://localhost/admin/brands"),
        nextUrl: new URL("http://localhost/admin/categories"),
        formMethod: "POST",
      }),
    ).toBe(true);

    expect(
      adminShouldRevalidate({
        ...base,
        currentUrl: new URL("http://localhost/"),
        nextUrl: new URL("http://localhost/admin"),
      }),
    ).toBe(true);

    expect(
      adminShouldRevalidate({
        ...base,
        currentUrl: new URL("http://localhost/admin"),
        nextUrl: new URL("http://localhost/"),
      }),
    ).toBe(true);

    expect(
      adminShouldRevalidate({
        ...base,
        currentUrl: new URL("http://localhost/admin/brands"),
        nextUrl: new URL("http://localhost/admin/brands"),
      }),
    ).toBe(true);
  });

  it("does not re-run admin-layout loader across rapid sidebar navigations across mock routes", async () => {
    const user = userEvent.setup();
    const layoutLoader = vi.fn(async () => ({ user: adminUser }));
    const router = createMemoryRouter(
      [
        {
          path: "/admin",
          loader: layoutLoader,
          shouldRevalidate: adminShouldRevalidate,
          HydrateFallback: () => null,
          element: <AdminLayout />,
          children: [
            { index: true, element: <h1>Tổng quan kinh doanh</h1> },
            { path: "orders", element: <h1>Đơn hàng</h1> },
            { path: "promotions", element: <h1>Khuyến mãi</h1> },
            { path: "blog", element: <h1>Bài viết</h1> },
            { path: "reviews", element: <h1>Đánh giá</h1> },
            { path: "users", element: <h1>Người dùng</h1> },
          ],
        },
      ],
      { initialEntries: ["/admin"] },
    );

    render(<RouterProvider router={router} />);
    await screen.findByRole("heading", { name: "Tổng quan kinh doanh" });
    expect(layoutLoader).toHaveBeenCalledTimes(1);

    const destinations = [
      { label: "Đơn hàng", heading: "Đơn hàng" },
      { label: "Khuyến mãi", heading: "Khuyến mãi" },
      { label: "Bài viết", heading: "Bài viết" },
      { label: "Đánh giá", heading: "Đánh giá" },
      { label: "Người dùng", heading: "Người dùng" },
      { label: "Tổng quan", heading: "Tổng quan kinh doanh" },
    ];

    for (let round = 0; round < 3; round += 1) {
      for (const item of destinations) {
        await user.click(screen.getByRole("link", { name: item.label }));
        await screen.findByRole("heading", { name: item.heading });
      }
    }

    expect(layoutLoader).toHaveBeenCalledTimes(1);
  });

  it("keeps useRevalidator().revalidate() working inside AdminLayout ErrorBoundary", async () => {
    const user = userEvent.setup();
    let shouldFail = true;
    const brandsLoaderMock = vi.fn(async () => {
      if (shouldFail) {
        throw new Response("Lỗi tạm thời", { status: 503 });
      }
      return null;
    });

    const router = createMemoryRouter(
      [
        {
          path: "/admin",
          loader: async () => ({ user: adminUser }),
          shouldRevalidate: adminShouldRevalidate,
          HydrateFallback: () => null,
          element: <AdminLayout />,
          ErrorBoundary: AdminErrorBoundary as never,
          children: [
            {
              path: "brands",
              loader: brandsLoaderMock,
              element: <h1>Quản lý thương hiệu</h1>,
            },
          ],
        },
      ],
      { initialEntries: ["/admin/brands"] },
    );

    render(<RouterProvider router={router} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("503");

    shouldFail = false;
    await user.click(screen.getByRole("button", { name: "Thử tải lại" }));
    expect(
      await screen.findByRole("heading", { name: "Quản lý thương hiệu" }),
    ).toBeInTheDocument();
    expect(brandsLoaderMock).toHaveBeenCalledTimes(2);
  });
});

describe("AbortError handling and Sidebar highlight consistency", () => {
  it("identifies Axios CanceledError, native AbortError, and aborted signals without converting to 503", async () => {
    const canceledConfig = {} as InternalAxiosRequestConfig;
    const canceledError = new AxiosError(
      "canceled",
      "ERR_CANCELED",
      canceledConfig,
    );
    const mapped = mapAxiosError(canceledError);
    expect(mapped.aborted).toBe(true);
    expect(isAbortError(mapped)).toBe(true);

    const domAbort = new DOMException("Aborted", "AbortError");
    expect(isAbortError(domAbort)).toBe(true);
    expect(mapAxiosError(domAbort).aborted).toBe(true);

    const sessionResponse = await createUserSession({
      accessToken: "valid-access",
      refreshToken: "valid-refresh",
      user: adminUser,
      deviceId: adminUser.id,
      redirectTo: "/admin",
    });
    const cookie = sessionResponse.headers.get("Set-Cookie")!.split(";")[0]!;

    const controller = new AbortController();
    axios.defaults.adapter = async (config) => {
      if (config.url === "/auth/me") {
        controller.abort();
        throw new AxiosError("canceled", "ERR_CANCELED", config);
      }
      return {
        status: 200,
        statusText: "OK",
        data: { error: null, data: adminUser, pagination: null },
        headers: {},
        config,
      };
    };

    const req = new Request("http://localhost/admin/brands", {
      headers: { Cookie: cookie },
      signal: controller.signal,
    });
    const sharedContext = { clientIp: "127.0.0.1" };
    const thrown = await authServer
      .requireAdmin(req, sharedContext)
      .catch((error: unknown) => error);

    expect(thrown).not.toBeInstanceOf(Response);
    expect(isAbortError(thrown)).toBe(true);

    axios.defaults.adapter = async (config) => ({
      status: 200,
      statusText: "OK",
      data: { error: null, data: adminUser, pagination: null },
      headers: {},
      config,
    });
    const freshReq = new Request("http://localhost/admin/brands", {
      headers: { Cookie: cookie },
    });
    const recovered = await authServer.requireAdmin(freshReq, sharedContext);
    expect(recovered.user.email).toBe(adminUser.email);
  });

  it("rethrows AbortError in admin data route loaders when child API call is canceled", async () => {
    const sessionResponse = await createUserSession({
      accessToken: "valid-access",
      refreshToken: "valid-refresh",
      user: adminUser,
      deviceId: adminUser.id,
      redirectTo: "/admin",
    });
    const cookie = sessionResponse.headers.get("Set-Cookie")!.split(";")[0]!;

    for (const loaderCall of [
      (req: Request) =>
        brandsLoader({ request: req, params: {}, context: {} } as never),
      (req: Request) =>
        categoriesLoader({ request: req, params: {}, context: {} } as never),
      (req: Request) =>
        productsLoader({ request: req, params: {}, context: {} } as never),
    ]) {
      const controller = new AbortController();
      axios.defaults.adapter = async (config) => {
        if (config.url === "/auth/me") {
          return {
            status: 200,
            statusText: "OK",
            data: { error: null, data: adminUser, pagination: null },
            headers: {},
            config,
          };
        }
        controller.abort();
        throw new AxiosError("canceled", "ERR_CANCELED", config);
      };

      const req = new Request("http://localhost/admin/brands", {
        headers: { Cookie: cookie },
        signal: controller.signal,
      });
      const thrown = await loaderCall(req).catch((err: unknown) => err);
      expect(isAbortError(thrown)).toBe(true);
      expect(thrown).not.toBeInstanceOf(Response);
    }
  });

  it("rethrows AbortError in productsLoader when list succeeds but secondary requests abort", async () => {
    const sessionResponse = await createUserSession({
      accessToken: "valid-access",
      refreshToken: "valid-refresh",
      user: adminUser,
      deviceId: adminUser.id,
      redirectTo: "/admin/products",
    });
    const cookie = sessionResponse.headers.get("Set-Cookie")!.split(";")[0]!;

    const controller = new AbortController();
    axios.defaults.adapter = async (config) => {
      if (config.url === "/auth/me") {
        return {
          status: 200,
          statusText: "OK",
          data: { error: null, data: adminUser, pagination: null },
          headers: {},
          config,
        };
      }
      if (config.url === "/products") {
        return {
          status: 200,
          statusText: "OK",
          data: {
            error: null,
            data: [],
            pagination: { page: 0, size: 10, totalElements: 0, totalPages: 0 },
          },
          headers: {},
          config,
        };
      }
      controller.abort();
      throw new AxiosError("canceled", "ERR_CANCELED", config);
    };

    const req = new Request(
      "http://localhost/admin/products?edit=11111111-1111-4111-8111-000000000001",
      {
        headers: { Cookie: cookie },
        signal: controller.signal,
      },
    );
    const thrown = await productsLoader({
      request: req,
      params: {},
      context: {},
    } as never).catch((err: unknown) => err);
    expect(isAbortError(thrown)).toBe(true);
    expect(thrown).not.toBeInstanceOf(Response);
  });

  it("prevents double-highlight and clears pending highlight cleanly on rapid overlapping clicks", async () => {
    const user = userEvent.setup();
    let resolveBrands!: () => void;
    let resolveCategories!: () => void;

    const router = createMemoryRouter(
      [
        {
          path: "/admin",
          element: <AdminLayout />,
          ErrorBoundary: AdminErrorBoundary as never,
          children: [
            { index: true, element: <h1>Tổng quan kinh doanh</h1> },
            {
              path: "brands",
              loader: () =>
                new Promise<null>((resolve) => {
                  resolveBrands = () => resolve(null);
                }),
              element: <h1>Quản lý thương hiệu</h1>,
            },
            {
              path: "categories",
              loader: () =>
                new Promise<null>((resolve) => {
                  resolveCategories = () => resolve(null);
                }),
              element: <h1>Quản lý danh mục</h1>,
            },
            {
              path: "orders",
              element: <h1>Quản lý đơn hàng</h1>,
            },
          ],
        },
      ],
      { initialEntries: ["/admin"] },
    );

    render(<RouterProvider router={router} />);
    await screen.findByRole("heading", { name: "Tổng quan kinh doanh" });

    const overviewLink = screen.getByRole("link", { name: "Tổng quan" });
    const brandsLink = screen.getByRole("link", { name: "Thương hiệu" });
    const categoriesLink = screen.getByRole("link", { name: "Danh mục" });
    const ordersLink = screen.getByRole("link", { name: "Đơn hàng" });

    expect(overviewLink).toHaveClass("is-active");

    await user.click(brandsLink);
    await waitFor(() => expect(brandsLink).toHaveClass("is-pending"));
    expect(overviewLink).not.toHaveClass("is-active");
    expect(brandsLink).not.toHaveClass("is-active");

    await user.click(categoriesLink);
    await waitFor(() => expect(categoriesLink).toHaveClass("is-pending"));
    expect(brandsLink).not.toHaveClass("is-pending");
    expect(overviewLink).not.toHaveClass("is-active");

    await user.click(ordersLink);
    await screen.findByRole("heading", { name: "Quản lý đơn hàng" });

    expect(ordersLink).toHaveClass("is-active");
    expect(brandsLink).not.toHaveClass("is-pending");
    expect(categoriesLink).not.toHaveClass("is-pending");
    expect(overviewLink).not.toHaveClass("is-active");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    resolveBrands?.();
    resolveCategories?.();
  });
});

describe("AdminResourceWorkspace synchronous initialization", () => {
  it("renders mock records immediately without initial loading spinner flicker", () => {
    const service = createMockAdminResourceService(sampleRows);
    const { container } = render(
      <AdminResourceWorkspace
        definition={workspaceDefinition}
        service={service}
      />,
    );

    expect(screen.getByText("OD-20261202-01")).toBeInTheDocument();
    expect(
      screen.queryByText("Đang tải dữ liệu minh họa…"),
    ).not.toBeInTheDocument();
    expect(container.querySelector("section.adm-management")).toHaveAttribute(
      "aria-busy",
      "false",
    );
  });
});
