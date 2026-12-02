import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createRoutesStub, MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.API_BASE_URL = "http://localhost:8081/api/v1";
  process.env.SESSION_SECRET = "test-session-secret-at-least-32-characters";
});

import { StorefrontFooter } from "~/components/storefront/StorefrontFooter";
import type { BrandItem } from "~/features/admin-brands/api/brand.types";
import type { CategoryDetail } from "~/features/admin-categories/api/category.types";
import * as productApi from "~/features/admin-products/api/product.api";
import type {
  ProductFacets,
  ProductListItem,
} from "~/features/admin-products/api/product.types";
import { CartProvider } from "~/features/cart/context/CartProvider";
import { buildPlpJsonLd, serializeJsonLd } from "~/features/product/lib/json-ld";
import { StorefrontBrandDetail } from "~/features/storefront-brands/components/StorefrontBrandDetail";
import { StorefrontCategoryDetail } from "~/features/storefront-categories/components/StorefrontCategoryDetail";
import * as authServer from "~/lib/auth.server";
import * as httpServer from "~/lib/http.server";
import {
  loader as productsLoader,
  meta as productsMeta,
} from "~/routes/products";
import { useNotificationStore } from "~/stores/notification.store";
import { StorefrontProductCatalog } from "./components/StorefrontProductCatalog";
import {
  buildProductListMeta,
  buildStorefrontProductsHref,
  countActiveStorefrontFilters,
  parseStorefrontProductQuery,
} from "./lib/storefront-product-query";

function unwrapLoaderResult<T>(value: T | { data: T }): T {
  if (value && typeof value === "object" && "data" in value) {
    return (value as { data: T }).data;
  }
  return value as T;
}

const SAMPLE_BRAND: BrandItem = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
  name: "Atelier Mira",
  slug: "atelier-mira",
  logo_url: "/landing/panel-shell-800.webp",
  info: "Thương hiệu gọng kính thủ công.",
  meta_title: null,
  meta_description: null,
  status: "ACTIVE",
  product_count: 5,
  created_at: null,
  updated_at: null,
};

const SAMPLE_FACETS: ProductFacets = {
  categories: [
    {
      id: "cat-1",
      slug: "gong-kinh",
      name: "Gọng kính",
      path: "/1/",
      depth: 0,
      count: 18,
    },
    {
      id: "cat-2",
      slug: "gong-kinh-tron",
      name: "Gọng kính tròn",
      path: "/1/2/",
      depth: 1,
      count: 8,
    },
  ],
  brands: [
    {
      id: SAMPLE_BRAND.id,
      slug: SAMPLE_BRAND.slug,
      name: SAMPLE_BRAND.name,
      count: 6,
    },
  ],
  colors: [
    { value: "Đen hổ phách", count: 6 },
    { value: "Xám khói", count: 4 },
  ],
  materials: [
    { value: "Acetate", count: 7 },
    { value: "Titanium", count: 6 },
  ],
  face_tags: [
    { value: "Mặt tròn", count: 8 },
    { value: "Mặt trái xoan", count: 9 },
  ],
  genders: [
    { value: "UNISEX", count: 12 },
    { value: "MALE", count: 4 },
    { value: "FEMALE", count: 2 },
  ],
  price_range: { min: 490_000, max: 3_290_000 },
  stock: { in_stock_count: 17, out_of_stock_count: 1 },
};

const SAMPLE_PRODUCTS: ProductListItem[] = [
  {
    id: "11111111-1111-4111-8111-000000000001",
    slug: "gong-kinh-tron-acetate-titanium",
    name: "Gọng kính tròn Acetate – Titanium",
    thumbnail_url: "/landing/panel-shell-800.webp",
    secondary_image_url: "/landing/hero-800.webp",
    color_swatches: [
      {
        color: "Đen hổ phách",
        image_url: "/landing/panel-shell-800.webp",
        in_stock: true,
      },
      {
        color: "Xám khói",
        image_url: "/landing/panel-boot-800.webp",
        in_stock: true,
      },
    ],
    quick_variants: [
      {
        id: "var-1",
        sku: "SKU-48",
        color: "Đen hổ phách",
        size: "48□20",
        material: "Acetate",
        lens_option: "Chỉ gọng",
        price: 1_290_000,
        in_stock: true,
      },
      {
        id: "var-2",
        sku: "SKU-50",
        color: "Đen hổ phách",
        size: "50□20",
        material: "Acetate",
        lens_option: "Chỉ gọng",
        price: 1_290_000,
        in_stock: false,
      },
    ],
    min_price: 1_290_000,
    gender: "UNISEX",
    has_lens: false,
    warranty_months: 12,
    rating_avg: 4.8,
    review_count: 5,
    in_stock: true,
    variant_count: 6,
    status: "ACTIVE",
    brand: {
      id: SAMPLE_BRAND.id,
      name: SAMPLE_BRAND.name,
      slug: SAMPLE_BRAND.slug,
    },
    category: {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000011",
      name: "Gọng kính tròn",
      slug: "gong-kinh-tron",
    },
    created_at: "2026-11-20T12:00:00Z",
    updated_at: "2026-11-20T12:00:00Z",
  },
  {
    id: "11111111-1111-4111-8111-000000000002",
    slug: "gong-kinh-vuong-titanium",
    name: "Gọng kính vuông Titanium",
    thumbnail_url: "/landing/panel-boot-800.webp",
    secondary_image_url: null,
    color_swatches: [],
    quick_variants: [],
    min_price: 1_590_000,
    gender: "MALE",
    has_lens: false,
    warranty_months: 12,
    rating_avg: 4.0,
    review_count: 3,
    in_stock: false,
    variant_count: 2,
    status: "ACTIVE",
    brand: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000002",
      name: "Kuro Optics",
      slug: "kuro-optics",
    },
    category: {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000012",
      name: "Gọng kính vuông",
      slug: "gong-kinh-vuong",
    },
    created_at: "2026-11-19T12:00:00Z",
    updated_at: "2026-11-19T12:00:00Z",
  },
];

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(authServer, "getAuth").mockResolvedValue({
    user: null,
    isAuthenticated: false,
    client: {} as never,
    commit: async () => null,
  } as never);
});

afterEach(() => {
  cleanup();
  useNotificationStore.getState().clear();
});

describe("storefront product query, 8 filters, SEO meta and JSON-LD", () => {
  it("parses all 8 filter groups, sanitizes invalid URL params and swaps reversed prices", () => {
    const query = parseStorefrontProductQuery(
      new URL(
        "https://projectsale.vn/products?category=gong-kinh&brand=atelier-mira,kuro&gender=male,unisex&color=Đen hổ phách,Xám khói&material=Acetate&faceTag=Mặt tròn&minPrice=5000000&maxPrice=1000000&inStock=true&page=-5&sort=hack",
      ),
    );
    expect(query.category).toBe("gong-kinh");
    expect(query.brands).toEqual(["atelier-mira", "kuro"]);
    expect(query.genders).toEqual(["MALE", "UNISEX"]);
    expect(query.colors).toEqual(["Đen hổ phách", "Xám khói"]);
    expect(query.materials).toEqual(["Acetate"]);
    expect(query.faceTags).toEqual(["Mặt tròn"]);
    expect(query.minPrice).toBe(1_000_000);
    expect(query.maxPrice).toBe(5_000_000);
    expect(query.priceRangeSwapped).toBe(true);
    expect(query.inStock).toBe(true);
    expect(query.page).toBe(1);
    expect(query.sort).toBe("createdAt,desc");
    expect(countActiveStorefrontFilters(query)).toBe(11);

    const badPrice = parseStorefrontProductQuery(
      new URL("https://projectsale.vn/products?minPrice=abc&maxPrice=-10&inStock=maybe"),
    );
    expect(badPrice.minPrice).toBeNull();
    expect(badPrice.maxPrice).toBeNull();
    expect(badPrice.inStock).toBeNull();
  });

  it("emits canonical and noindex, follow when any filter is active", () => {
    const page1 = buildProductListMeta({
      origin: "https://projectsale.vn",
      query: parseStorefrontProductQuery(
        new URL("https://projectsale.vn/products"),
      ),
    });
    expect(page1).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/products",
    });
    expect(page1).not.toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });

    const inStockFiltered = buildProductListMeta({
      origin: "https://projectsale.vn",
      query: parseStorefrontProductQuery(
        new URL("https://projectsale.vn/products?inStock=true"),
      ),
    });
    expect(inStockFiltered).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });
  });

  it("preserves filters on pagination links and resets page when clearing a filter", () => {
    const query = parseStorefrontProductQuery(
      new URL(
        "https://projectsale.vn/products?category=gong-kinh&brand=atelier-mira&material=Acetate&page=2",
      ),
    );
    expect(buildStorefrontProductsHref(query, { page: 3 })).toBe(
      "/products?category=gong-kinh&brand=atelier-mira&material=Acetate&page=3",
    );
    expect(buildStorefrontProductsHref(query, { brands: [], page: 1 })).toBe(
      "/products?category=gong-kinh&material=Acetate",
    );
  });

  it("builds ItemList and BreadcrumbList JSON-LD with escaped XSS characters", () => {
    const blocks = buildPlpJsonLd({
      origin: "https://projectsale.vn",
      products: [
        { ...SAMPLE_PRODUCTS[0]!, name: "Gọng </script> & <img />" },
      ],
    });
    const raw = serializeJsonLd(blocks);
    expect(raw).toContain('"@type":"BreadcrumbList"');
    expect(raw).toContain('"@type":"ItemList"');
    expect(raw).not.toContain("</script>");
    expect(raw).toContain("\\u003c/script\\u003e");
  });
});

describe("Storefront /products SSR loader", () => {
  it("loads products and facets without cookies using createPublicServerApi", async () => {
    const publicSpy = vi
      .spyOn(httpServer, "createPublicServerApi")
      .mockReturnValue({} as never);
    const listSpy = vi.spyOn(productApi, "listProducts").mockResolvedValue({
      content: SAMPLE_PRODUCTS,
      number: 0,
      size: 12,
      totalElements: 18,
      totalPages: 2,
    });
    vi.spyOn(productApi, "getProductFacets").mockResolvedValue(SAMPLE_FACETS);

    const loaded = unwrapLoaderResult(
      await productsLoader({
        request: new Request(
          "https://projectsale.vn/products?brand=atelier-mira&material=Acetate&inStock=true",
        ),
        context: {},
        params: {},
      } as never),
    );

    expect(publicSpy).toHaveBeenCalledTimes(1);
    expect(listSpy).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        brand: "atelier-mira",
        material: "Acetate",
        inStock: true,
        page: 0,
        size: 12,
      }),
      expect.any(AbortSignal),
    );
    expect(loaded.loadError).toBeNull();
    expect(loaded.brandName).toBe("Atelier Mira");
    expect(loaded.facets.colors).toHaveLength(2);
    expect(loaded.pageData.totalElements).toBe(18);

    const meta = productsMeta({ loaderData: loaded } as never);
    expect(meta).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });
  });

  it("returns a friendly loadError instead of throwing 500 when backend fails", async () => {
    vi.spyOn(httpServer, "createPublicServerApi").mockReturnValue({} as never);
    vi.spyOn(productApi, "listProducts").mockRejectedValue(
      new Error("ECONNREFUSED"),
    );
    vi.spyOn(productApi, "getProductFacets").mockRejectedValue(
      new Error("ECONNREFUSED"),
    );

    const loaded = unwrapLoaderResult(
      await productsLoader({
        request: new Request("https://projectsale.vn/products"),
        context: {},
        params: {},
      } as never),
    );

    expect(loaded.loadError).toBeTruthy();
    expect(loaded.pageData.content).toEqual([]);
  });
});

describe("StorefrontProductCatalog Warm Lifestyle UI, Drawer, Swatches, Quick Add & Wishlist", () => {
  it("enforces 4/3/2 responsive grid, 4:3 card aspect ratio, 2-line title clamp and zero global :root overrides in CSS", () => {
    const css = readFileSync(
      resolve(__dirname, "styles/storefront-products.css"),
      "utf-8",
    );
    expect(css).not.toMatch(/:root\s*\{/);
    expect(css).toContain("grid-template-columns: repeat(4, minmax(0, 1fr))");
    expect(css).toContain("grid-template-columns: repeat(3, minmax(0, 1fr))");
    expect(css).toContain("grid-template-columns: repeat(2, minmax(0, 1fr))");
    expect(css).toContain("aspect-ratio: 4 / 3");
    expect(css).toContain("-webkit-line-clamp: 2");
  });

  it("renders single h1, sticky toolbar, 8-group Filter Drawer, active chips, swatches, Quick Add and Guest wishlist toast", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        summary: {
          cart_token: "guest-tok",
          item_count: 1,
          total_quantity: 1,
          estimated_total: 1_290_000,
          has_issues: false,
          can_checkout: true,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const query = parseStorefrontProductQuery(
      new URL(
        "https://projectsale.vn/products?brand=atelier-mira&material=Acetate&page=1",
      ),
    );

    const Stub = createRoutesStub([
      {
        path: "/products",
        Component: () => (
          <CartProvider isAuthenticated={false}>
            <StorefrontProductCatalog
              pageData={{
                content: SAMPLE_PRODUCTS,
                number: 0,
                size: 12,
                totalElements: 18,
                totalPages: 2,
              }}
              query={query}
              facets={SAMPLE_FACETS}
              brandName="Atelier Mira"
            />
          </CartProvider>
        ),
      },
    ]);

    render(
      <Stub initialEntries={["/products?brand=atelier-mira&material=Acetate&page=1"]} />,
    );

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: /Xóa bộ lọc Thương hiệu: Atelier Mira/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Xóa bộ lọc Chất liệu: Acetate/i }),
    ).toBeInTheDocument();

    const filterBtn = screen.getByRole("button", { name: /Bộ lọc/i });
    fireEvent.click(filterBtn);
    const drawer = screen.getByRole("dialog", { name: "Bộ lọc sản phẩm" });
    expect(within(drawer).getByText("1. Danh mục")).toBeInTheDocument();
    expect(within(drawer).getByText("2. Màu sắc")).toBeInTheDocument();
    expect(within(drawer).getByText("3. Chất liệu gọng")).toBeInTheDocument();
    expect(within(drawer).getByText("4. Phù hợp dáng mặt")).toBeInTheDocument();
    expect(within(drawer).getByText("5. Thương hiệu")).toBeInTheDocument();
    expect(within(drawer).getByText("6. Giới tính")).toBeInTheDocument();
    expect(within(drawer).getByText("7. Khoảng giá (VND)")).toBeInTheDocument();
    expect(within(drawer).getByText("8. Tình trạng kho")).toBeInTheDocument();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Bộ lọc sản phẩm" }),
    ).not.toBeInTheDocument();

    const firstCard = document.querySelector<HTMLElement>(
      '[data-product-id="11111111-1111-4111-8111-000000000001"]',
    )!;
    const greySwatch = within(firstCard).getByRole("button", {
      name: "Màu Xám khói",
    });
    fireEvent.click(greySwatch);
    expect(greySwatch).toHaveAttribute("aria-pressed", "true");
    expect(
      firstCard.querySelector<HTMLImageElement>(".plp-card__img--primary"),
    ).toHaveAttribute("src", "/landing/panel-boot-800.webp");

    const blackSwatch = within(firstCard).getByRole("button", {
      name: "Màu Đen hổ phách",
    });
    fireEvent.click(blackSwatch);

    fireEvent.click(
      within(firstCard).getByRole("button", { name: "+ Thêm nhanh" }),
    );
    const size48Btn = within(firstCard).getByRole("button", { name: "48–20" });
    const size50Btn = within(firstCard).getByRole("button", { name: "50–20" });
    expect(size50Btn).toBeDisabled();
    fireEvent.click(size48Btn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/cart",
        expect.objectContaining({ method: "POST" }),
      );
    });

    fireEvent.click(
      within(firstCard).getByRole("button", {
        name: /Lưu yêu thích Gọng kính tròn/i,
      }),
    );
    const toasts = useNotificationStore.getState().toasts;
    expect(
      toasts.some((t) => t.message.includes("Đăng nhập để lưu sản phẩm yêu thích")),
    ).toBe(true);
  });

  it("links to /products from Brand detail, Category detail and Footer", () => {
    const categoryDetail: CategoryDetail = {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001",
      name: "Gọng kính",
      slug: "gong-kinh",
      parent_id: null,
      path: "/1/",
      depth: 1,
      image_url: null,
      meta_title: null,
      meta_description: null,
      status: "ACTIVE",
      product_count: 8,
      created_at: null,
      updated_at: null,
      breadcrumb: [
        {
          id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000001",
          name: "Gọng kính",
          slug: "gong-kinh",
        },
      ],
      children: [],
    };

    render(
      <MemoryRouter>
        <CartProvider isAuthenticated={false}>
          <StorefrontBrandDetail brand={SAMPLE_BRAND} />
          <StorefrontCategoryDetail category={categoryDetail} />
          <StorefrontFooter />
        </CartProvider>
      </MemoryRouter>,
    );

    expect(
      screen.getByRole("link", { name: "Xem sản phẩm Atelier Mira" }),
    ).toHaveAttribute("href", "/products?brand=atelier-mira");
    expect(
      screen.getByRole("link", { name: "Xem tất cả sản phẩm" }),
    ).toHaveAttribute("href", "/products");
    expect(
      screen.getByRole("link", { name: "Sản phẩm" }),
    ).toHaveAttribute("href", "/products");
  });
});
