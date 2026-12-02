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
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.API_BASE_URL = "http://localhost:8081/api/v1";
  process.env.SESSION_SECRET = "test-session-secret-at-least-32-characters";
});

const categoryApi = vi.hoisted(() => ({
  listCategories: vi.fn(),
  getCategoryTree: vi.fn(),
  getCategoryBySlug: vi.fn(),
}));

const productApi = vi.hoisted(() => ({
  listProducts: vi.fn(),
  getProductFacets: vi.fn(),
}));

const cartApi = vi.hoisted(() => ({
  getCartSummary: vi.fn(),
  getSavedItems: vi.fn(),
}));

const createPublicServerApiMock = vi.hoisted(() => vi.fn(() => ({})));
const getAuthMock = vi.hoisted(() =>
  vi.fn(async () => ({
    user: null,
    isAuthenticated: false,
    client: {},
    commit: async () => null,
  })),
);

vi.mock("~/features/admin-categories/api/category.api", () => categoryApi);
vi.mock("~/features/admin-products/api/product.api", () => productApi);
vi.mock("~/features/cart/api/cart.api", () => cartApi);
vi.mock("~/lib/http.server", () => ({
  createPublicServerApi: createPublicServerApiMock,
}));
vi.mock("~/lib/auth.server", () => ({
  getAuth: getAuthMock,
}));

import { StorefrontFooter } from "~/components/storefront/StorefrontFooter";
import { StorefrontHeader } from "~/components/storefront/StorefrontHeader";
import type {
  CategoryDetail,
  CategoryItem,
  CategoryTreeNode,
} from "~/features/admin-categories/api/category.types";
import {
  EMPTY_PRODUCT_FACETS,
  type ProductFacets,
  type ProductListItem,
} from "~/features/admin-products/api/product.types";
import { CartProvider } from "~/features/cart/context/CartProvider";
import { StorefrontCategoryDetail } from "~/features/storefront-categories/components/StorefrontCategoryDetail";
import { StorefrontCategoryDirectory } from "~/features/storefront-categories/components/StorefrontCategoryDirectory";
import {
  buildCategoryCountMap,
  buildCategoryDetailJsonLd,
  buildCategoryDetailMeta,
  buildCategoryListMeta,
  CATEGORY_PRODUCT_SORT_OPTIONS,
  parseCategoryDetailProductQuery,
  parseStorefrontCategoryQuery,
  resolveCategoryProductCount,
  resolveRequestOrigin,
  resolveSiblingCategories,
} from "~/features/storefront-categories/lib/storefront-category-query";
import {
  buildStorefrontProductsHref,
  parseStorefrontProductQuery,
} from "~/features/storefront-products/lib/storefront-product-query";
import { links as rootLinks, loader as rootLoader } from "~/root";
import {
  loader as categoriesLoader,
  meta as categoriesMeta,
} from "~/routes/categories";
import CategoryDetailRoute, {
  ErrorBoundary as CategoryDetailErrorBoundary,
  loader as categoryDetailLoader,
  meta as categoryDetailMeta,
} from "~/routes/categories.$slug";
import { useNotificationStore } from "~/stores/notification.store";

function unwrapLoaderResult<T>(value: T | { data: T }): T {
  if (value && typeof value === "object" && "data" in value) {
    return (value as { data: T }).data;
  }
  return value as T;
}

const ROOT_ID = "11111111-1111-4111-8111-111111111111";
const CHILD_ID = "22222222-2222-4222-8222-222222222222";
const SIBLING_ID = "44444444-4444-4444-8444-444444444444";
const GRAND_ID = "33333333-3333-4333-8333-333333333333";
const ROOT_LEAF_ID = "55555555-5555-4555-8555-555555555555";

const sampleCategoryItem: CategoryItem = {
  id: ROOT_ID,
  name: "Mắt kính",
  slug: "mat-kinh",
  parent_id: null,
  path: "/1/",
  depth: 1,
  image_url: "https://cdn.projectsale.vn/categories/mat-kinh.webp",
  meta_title: "Mắt kính chính hãng — ProjectSale",
  meta_description: "Khám phá bộ sưu tập mắt kính tối giản tại ProjectSale.",
  status: "ACTIVE",
  product_count: 14,
  created_at: "2026-12-01T02:00:00Z",
  updated_at: "2026-12-01T03:00:00Z",
};

const sampleChildItem: CategoryItem = {
  id: CHILD_ID,
  name: "Kính râm",
  slug: "kinh-ram",
  parent_id: ROOT_ID,
  path: "/1/2/",
  depth: 2,
  image_url: "/images/categories/kinh-ram.webp",
  meta_title: null,
  meta_description: "Kính râm chống UV400 bảo vệ mắt tối ưu.",
  status: "ACTIVE",
  product_count: 6,
  created_at: "2026-12-01T02:10:00Z",
  updated_at: "2026-12-01T03:10:00Z",
};

const sampleSiblingItem: CategoryItem = {
  id: SIBLING_ID,
  name: "Gọng kính cận",
  slug: "gong-kinh-can",
  parent_id: ROOT_ID,
  path: "/1/4/",
  depth: 2,
  image_url: "/images/categories/gong-kinh-can.webp",
  meta_title: null,
  meta_description: "Gọng kính cận nhẹ bền.",
  status: "ACTIVE",
  product_count: 8,
  created_at: "2026-12-01T02:15:00Z",
  updated_at: "2026-12-01T03:15:00Z",
};

const sampleTree: CategoryTreeNode[] = [
  {
    ...sampleCategoryItem,
    children: [
      {
        ...sampleChildItem,
        children: [
          {
            id: GRAND_ID,
            name: "Kính râm phân cực",
            slug: "kinh-ram-phan-cuc",
            parent_id: CHILD_ID,
            path: "/1/2/3/",
            depth: 3,
            image_url: null,
            meta_title: null,
            meta_description: null,
            status: "ACTIVE",
            product_count: 3,
            created_at: "2026-12-01T02:20:00Z",
            updated_at: "2026-12-01T03:20:00Z",
            children: [],
          },
        ],
      },
      {
        ...sampleSiblingItem,
        children: [],
      },
    ],
  },
];

const sampleDetail: CategoryDetail = {
  ...sampleCategoryItem,
  breadcrumb: [{ id: ROOT_ID, name: "Mắt kính", slug: "mat-kinh" }],
  children: [sampleChildItem, sampleSiblingItem],
};

const sampleLeafWithParentDetail: CategoryDetail = {
  ...sampleChildItem,
  breadcrumb: [
    { id: ROOT_ID, name: "Mắt kính", slug: "mat-kinh" },
    { id: CHILD_ID, name: "Kính râm", slug: "kinh-ram" },
  ],
  children: [],
};

const sampleRootLeafDetail: CategoryDetail = {
  id: ROOT_LEAF_ID,
  name: "Phụ kiện kính",
  slug: "phu-kien-kinh",
  parent_id: null,
  path: "/9/",
  depth: 1,
  image_url: null,
  meta_title: null,
  meta_description: "Hộp đựng và khăn lau kính tối giản.",
  status: "ACTIVE",
  product_count: 4,
  created_at: "2026-12-01T02:30:00Z",
  updated_at: "2026-12-01T03:30:00Z",
  breadcrumb: [{ id: ROOT_LEAF_ID, name: "Phụ kiện kính", slug: "phu-kien-kinh" }],
  children: [],
};

const sampleFacets: ProductFacets = {
  categories: [
    {
      id: ROOT_ID,
      slug: "mat-kinh",
      name: "Mắt kính",
      path: "/1/",
      depth: 0,
      count: 18,
    },
    {
      id: CHILD_ID,
      slug: "kinh-ram",
      name: "Kính râm",
      path: "/1/2/",
      depth: 1,
      count: 9,
    },
    {
      id: GRAND_ID,
      slug: "kinh-ram-phan-cuc",
      name: "Kính râm phân cực",
      path: "/1/2/3/",
      depth: 2,
      count: 4,
    },
    {
      id: SIBLING_ID,
      slug: "gong-kinh-can",
      name: "Gọng kính cận",
      path: "/1/4/",
      depth: 1,
      count: 9,
    },
    {
      id: "66666666-6666-4666-8666-666666666666",
      slug: "kinh-the-thao",
      name: "Kính thể thao",
      path: "/2/5/",
      depth: 1,
      count: 3,
    },
  ],
  brands: [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
      slug: "atelier-mira",
      name: "Atelier Mira",
      count: 8,
    },
  ],
  colors: [
    { value: "Đen hổ phách", count: 6 },
    { value: "Xám khói", count: 4 },
  ],
  materials: [
    { value: "Acetate", count: 7 },
    { value: "Titanium", count: 5 },
  ],
  face_tags: [
    { value: "Mặt tròn", count: 6 },
    { value: "Mặt trái xoan", count: 8 },
  ],
  genders: [
    { value: "UNISEX", count: 10 },
    { value: "MALE", count: 4 },
    { value: "FEMALE", count: 4 },
  ],
  price_range: { min: 490_000, max: 3_290_000 },
  stock: { in_stock_count: 16, out_of_stock_count: 2 },
};

const sampleProducts: ProductListItem[] = [
  {
    id: "prod-1",
    slug: "kinh-ram-acetate-solaris",
    name: "Kính râm Acetate Solaris",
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
        sku: "SOL-48",
        color: "Đen hổ phách",
        size: "48□20",
        material: "Acetate",
        lens_option: "Chống UV400",
        price: 1_290_000,
        in_stock: true,
      },
      {
        id: "var-2",
        sku: "SOL-50",
        color: "Đen hổ phách",
        size: "50□20",
        material: "Acetate",
        lens_option: "Chống UV400",
        price: 1_390_000,
        in_stock: false,
      },
    ],
    min_price: 1_290_000,
    gender: "UNISEX",
    has_lens: true,
    warranty_months: 12,
    rating_avg: 4.9,
    review_count: 12,
    in_stock: true,
    variant_count: 2,
    status: "ACTIVE",
    brand: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
      name: "Atelier Mira",
      slug: "atelier-mira",
    },
    category: {
      id: CHILD_ID,
      name: "Kính râm",
      slug: "kinh-ram",
    },
    created_at: "2026-12-01T00:00:00Z",
    updated_at: "2026-12-01T00:00:00Z",
  },
  {
    id: "prod-2",
    slug: "kinh-ram-titanium-noir",
    name: "Kính râm Titanium Noir",
    thumbnail_url: "/landing/panel-boot-800.webp",
    secondary_image_url: null,
    color_swatches: [],
    quick_variants: [],
    min_price: 1_890_000,
    gender: "MALE",
    has_lens: true,
    warranty_months: 12,
    rating_avg: 0,
    review_count: 0,
    in_stock: false,
    variant_count: 1,
    status: "ACTIVE",
    brand: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
      name: "Atelier Mira",
      slug: "atelier-mira",
    },
    category: {
      id: CHILD_ID,
      name: "Kính râm",
      slug: "kinh-ram",
    },
    created_at: "2026-11-30T00:00:00Z",
    updated_at: "2026-11-30T00:00:00Z",
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  getAuthMock.mockResolvedValue({
    user: null,
    isAuthenticated: false,
    client: {},
    commit: async () => null,
  });
  cartApi.getCartSummary.mockResolvedValue({ data: { item_count: 0, subtotal: 0 }, cartToken: null });
  cartApi.getSavedItems.mockResolvedValue([]);
  productApi.getProductFacets.mockResolvedValue(sampleFacets);
  productApi.listProducts.mockResolvedValue({
    content: sampleProducts,
    totalElements: 2,
    totalPages: 1,
    number: 0,
    size: 12,
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useNotificationStore.getState().clear();
});

describe("AC-01 & AC-09: Warm Minimalist Optical v6 Final CSS tokens, fonts & code hygiene", () => {
  it("storefront-categories.css định nghĩa token --wmo-* scoped trên .sf-cats, không :root, không IBM Plex Mono, có :focus-visible & prefers-reduced-motion, 0 comment", () => {
    const cssPath = resolve(
      process.cwd(),
      "app/features/storefront-categories/styles/storefront-categories.css",
    );
    const css = readFileSync(cssPath, "utf8");
    expect(css).toContain(".sf-cats");
    expect(css).toContain("--wmo-bg-page");
    expect(css).toContain("--wmo-bg-surface");
    expect(css).toContain("--wmo-bg-warm");
    expect(css).toContain("--wmo-ink-primary");
    expect(css).toContain("--wmo-ink-secondary");
    expect(css).toContain("--wmo-ink-muted");
    expect(css).toContain("--wmo-accent");
    expect(css).toContain(":focus-visible");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).not.toMatch(/:root\b/);
    expect(css).not.toContain("IBM Plex Mono");
    expect(css).not.toContain(["/", "*"].join(""));
    expect(css).not.toMatch(new RegExp("(^|\\s)" + ["/", "/"].join(""), "m"));
  });

  it("root.tsx links nạp Google Fonts Cormorant Garamond và Be Vietnam Pro", () => {
    const links = rootLinks();
    const serialized = JSON.stringify(links);
    expect(serialized).toMatch(/Cormorant(\+|%20| )Garamond/);
    expect(serialized).toMatch(/Be(\+|%20| )Vietnam(\+|%20| )Pro/);
  });

  it("file test không chứa code comments", () => {
    const testPath = resolve(
      process.cwd(),
      "test/features/storefront-categories/categories.storefront.test.tsx",
    );
    const source = readFileSync(testPath, "utf8");
    const blockCommentRegex = new RegExp(
      ["/", "\\*", "[\\s\\S]*?", "\\*", "/"].join(""),
    );
    const lineCommentRegex = new RegExp("^\\s*" + ["/", "/"].join(""), "m");
    expect(source).not.toMatch(blockCommentRegex);
    expect(source).not.toMatch(lineCommentRegex);
  });
});

describe("AC-06 & AC-08: Query helpers, category count rollup, siblings, SEO meta & JSON-LD", () => {
  it("chuẩn hóa tham số danh mục tổng và In-page Category PLP (khóa category, ép sort ratingAvg,desc)", () => {
    expect(
      parseStorefrontCategoryQuery(
        new URL(
          "https://projectsale.vn/categories?q=%20Kính%20râm%20&sort=createdAt,desc&page=3&size=24",
        ),
      ),
    ).toEqual({
      q: "Kính râm",
      sort: "createdAt,desc",
      page: 3,
      apiPage: 2,
      size: 24,
    });

    expect(
      parseStorefrontCategoryQuery(
        new URL(
          "https://projectsale.vn/categories?sort=invalid&page=0&size=999",
        ),
      ),
    ).toEqual({
      q: "",
      sort: "name,asc",
      page: 1,
      apiPage: 0,
      size: 12,
    });

    expect(CATEGORY_PRODUCT_SORT_OPTIONS.map((o) => o.value)).toEqual([
      "createdAt,desc",
      "minPrice,asc",
      "minPrice,desc",
      "name,asc",
      "name,desc",
    ]);

    const detailQuery = parseCategoryDetailProductQuery(
      new URL(
        "https://projectsale.vn/categories/mat-kinh?category=gong-kinh&sort=ratingAvg,desc&material=Acetate&page=2",
      ),
    );
    expect(detailQuery.category).toBe("");
    expect(detailQuery.sort).toBe("createdAt,desc");
    expect(detailQuery.materials).toEqual(["Acetate"]);
    expect(detailQuery.page).toBe(2);

    expect(
      buildStorefrontProductsHref(detailQuery, { page: 3 }, {
        basePath: "/categories/mat-kinh",
        omitCategory: true,
      }),
    ).toBe("/categories/mat-kinh?material=Acetate&page=3");
    expect(
      buildStorefrontProductsHref(
        parseStorefrontProductQuery(new URL("https://projectsale.vn/products?category=mat-kinh")),
        { page: 2 },
      ),
    ).toBe("/products?category=mat-kinh&page=2");
  });

  it("buildCategoryCountMap, resolveCategoryProductCount & resolveSiblingCategories hoạt động đúng O(N)", () => {
    const countMap = buildCategoryCountMap(sampleFacets.categories);
    expect(countMap.get(ROOT_ID)).toBe(18);
    expect(countMap.get("mat-kinh")).toBe(18);
    expect(countMap.get("kinh-ram")).toBe(9);

    expect(resolveCategoryProductCount(sampleCategoryItem, countMap)).toBe(18);
    expect(
      resolveCategoryProductCount(
        { id: "unknown-id", slug: "unknown-slug", product_count: 7 },
        countMap,
      ),
    ).toBe(7);

    expect(resolveSiblingCategories(sampleDetail, sampleFacets.categories)).toEqual(
      [],
    );
    expect(
      resolveSiblingCategories(sampleRootLeafDetail, sampleFacets.categories),
    ).toEqual([]);

    const siblings = resolveSiblingCategories(
      sampleLeafWithParentDetail,
      sampleFacets.categories,
    );
    expect(siblings.map((item) => item.slug)).toEqual([
      "kinh-ram",
      "gong-kinh-can",
    ]);
  });

  it("xuất đúng SEO metadata /categories & /categories/:slug (hasSubFilters → noindex, follow) và JSON-LD 0 aggregateRating", () => {
    const defaultMeta = buildCategoryListMeta({
      origin: "https://projectsale.vn",
      q: "",
      sort: "name,asc",
      page: 1,
    });
    expect(defaultMeta).toContainEqual({
      title: "Danh mục sản phẩm — ProjectSale",
    });
    expect(defaultMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/categories",
    });
    expect(
      defaultMeta.some((item) => "name" in item && item.name === "robots"),
    ).toBe(false);

    const detailNoFilterMeta = buildCategoryDetailMeta({
      origin: "https://projectsale.vn",
      category: sampleDetail,
      hasSubFilters: false,
    });
    expect(detailNoFilterMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/categories/mat-kinh",
    });
    expect(
      detailNoFilterMeta.some((item) => "name" in item && item.name === "robots"),
    ).toBe(false);

    const detailSubFilterMeta = buildCategoryDetailMeta({
      origin: "https://projectsale.vn",
      category: sampleDetail,
      hasSubFilters: true,
    });
    expect(detailSubFilterMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/categories/mat-kinh",
    });
    expect(detailSubFilterMeta).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });

    const jsonLd = buildCategoryDetailJsonLd({
      origin: "https://projectsale.vn",
      category: sampleLeafWithParentDetail,
      products: sampleProducts,
    });
    expect(jsonLd).toHaveLength(2);
    expect(jsonLd[0]).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Trang chủ", item: "https://projectsale.vn/" },
        { "@type": "ListItem", position: 2, name: "Danh mục", item: "https://projectsale.vn/categories" },
        { "@type": "ListItem", position: 3, name: "Mắt kính", item: "https://projectsale.vn/categories/mat-kinh" },
        { "@type": "ListItem", position: 4, name: "Kính râm", item: "https://projectsale.vn/categories/kinh-ram" },
      ],
    });
    expect(jsonLd[1]).toMatchObject({
      "@type": "ItemList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          url: "https://projectsale.vn/products/kinh-ram-acetate-solaris",
          name: "Kính râm Acetate Solaris",
        },
        {
          "@type": "ListItem",
          position: 2,
          url: "https://projectsale.vn/products/kinh-ram-titanium-noir",
          name: "Kính râm Titanium Noir",
        },
      ],
    });
    expect(JSON.stringify(jsonLd)).not.toContain("aggregateRating");
  });
});

describe("AC-08: SSR loaders (categories, categories.$slug, root)", () => {
  it("loader /categories nạp listCategories, getCategoryTree (khi không lọc) và getProductFacets (fallback an toàn)", async () => {
    const pageData = {
      content: [sampleCategoryItem],
      totalElements: 1,
      totalPages: 1,
      number: 0,
      size: 12,
    };
    categoryApi.listCategories.mockResolvedValue(pageData);
    categoryApi.getCategoryTree.mockResolvedValue(sampleTree);
    productApi.getProductFacets.mockResolvedValue(sampleFacets);

    const unfiltered = await categoriesLoader({
      request: new Request("https://projectsale.vn/categories"),
      params: {},
      context: {} as never,
      url: new URL("https://projectsale.vn/categories"),
      pattern: "/categories",
    });
    expect(unfiltered.tree).toEqual(sampleTree);
    expect(unfiltered.facets).toEqual(sampleFacets);
    expect(unfiltered.loadError).toBeNull();

    vi.clearAllMocks();
    categoryApi.listCategories.mockResolvedValue(pageData);
    productApi.getProductFacets.mockRejectedValue(new Error("FACETS_DOWN"));

    const filtered = await categoriesLoader({
      request: new Request("https://projectsale.vn/categories?q=kinh&page=2"),
      params: {},
      context: {} as never,
      url: new URL("https://projectsale.vn/categories?q=kinh&page=2"),
      pattern: "/categories",
    });
    expect(categoryApi.getCategoryTree).not.toHaveBeenCalled();
    expect(filtered.facets).toEqual(EMPTY_PRODUCT_FACETS);
    expect(categoriesMeta({ loaderData: filtered } as never)).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });
  });

  it("loader /categories/:slug tải song song sản phẩm theo category slug, facets, savedItems và không crash 500 khi listProducts lỗi", async () => {
    categoryApi.getCategoryBySlug.mockResolvedValueOnce(sampleDetail);
    getAuthMock.mockResolvedValueOnce({
      user: { id: "u-1" } as never,
      isAuthenticated: true,
      client: { tag: "authed" },
      commit: async () => null,
    });
    cartApi.getSavedItems.mockResolvedValueOnce([
      { product_id: "prod-1", variant_id: "var-1" },
    ]);

    const res = unwrapLoaderResult(
      await categoryDetailLoader({
        request: new Request(
          "https://projectsale.vn/categories/mat-kinh?material=Acetate&sort=ratingAvg,desc",
        ),
        params: { slug: "mat-kinh" },
        context: {} as never,
        url: new URL(
          "https://projectsale.vn/categories/mat-kinh?material=Acetate&sort=ratingAvg,desc",
        ),
        pattern: "/categories/:slug",
      }),
    );

    expect(productApi.listProducts).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        category: "mat-kinh",
        material: "Acetate",
        sort: "createdAt,desc",
      }),
      expect.anything(),
    );
    expect(cartApi.getSavedItems).toHaveBeenCalledOnce();
    expect(res.productsLoadError).toBeNull();
    expect(res.savedItems).toHaveLength(1);
    expect(categoryDetailMeta({ loaderData: res } as never)).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });

    categoryApi.getCategoryBySlug.mockResolvedValueOnce(sampleDetail);
    productApi.listProducts.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    const partialError = unwrapLoaderResult(
      await categoryDetailLoader({
        request: new Request("https://projectsale.vn/categories/mat-kinh"),
        params: { slug: "mat-kinh" },
        context: {} as never,
        url: new URL("https://projectsale.vn/categories/mat-kinh"),
        pattern: "/categories/:slug",
      }),
    );
    expect(partialError.productsPage.content).toEqual([]);
    expect(partialError.productsLoadError).toBeTruthy();

    categoryApi.getCategoryBySlug.mockRejectedValueOnce({
      status: 404,
      message: "Không tìm thấy danh mục",
    });
    let thrown404: unknown;
    try {
      await categoryDetailLoader({
        request: new Request("https://projectsale.vn/categories/missing"),
        params: { slug: "missing" },
        context: {} as never,
        url: new URL("https://projectsale.vn/categories/missing"),
        pattern: "/categories/:slug",
      });
    } catch (error) {
      thrown404 = error;
    }
    expect(thrown404).toMatchObject({ init: { status: 404 } });
  });

  it("root loader nạp navCategories trên storefront, bỏ qua trên /admin/* và fallback [] khi API lỗi", async () => {
    categoryApi.getCategoryTree.mockResolvedValueOnce(sampleTree);

    const homeRes = unwrapLoaderResult(
      await rootLoader({
        request: new Request("https://projectsale.vn/"),
        params: {},
        context: {} as never,
        url: new URL("https://projectsale.vn/"),
        pattern: "/",
      }),
    );
    expect(homeRes.navCategories).toEqual(sampleTree);

    vi.clearAllMocks();
    const adminRes = unwrapLoaderResult(
      await rootLoader({
        request: new Request("https://projectsale.vn/admin/categories"),
        params: {},
        context: {} as never,
        url: new URL("https://projectsale.vn/admin/categories"),
        pattern: "/admin/categories",
      }),
    );
    expect(categoryApi.getCategoryTree).not.toHaveBeenCalled();
    expect(adminRes.navCategories).toEqual([]);
  });
});

describe("AC-01 & AC-02: StorefrontCategoryDirectory (/categories v6 Final)", () => {
  it("mặc định hiển thị Unified Grouped Showcase với số lượng cộng gộp, ẩn category-flat-grid và không có nhãn kỹ thuật", () => {
    const router = createMemoryRouter(
      [
        {
          path: "/categories",
          element: (
            <StorefrontCategoryDirectory
              pageData={{
                content: [sampleCategoryItem],
                totalElements: 1,
                totalPages: 1,
                number: 0,
                size: 12,
              }}
              tree={sampleTree}
              facets={sampleFacets}
              query={{
                q: "",
                sort: "name,asc",
                page: 1,
                apiPage: 0,
                size: 12,
              }}
              loadError={null}
            />
          ),
        },
      ],
      { initialEntries: ["/categories"] },
    );

    const { container } = render(<RouterProvider router={router} />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    const showcase = screen.getByTestId("category-grouped-showcase");
    expect(showcase).toHaveAttribute(
      "aria-label",
      "Khám phá theo nhóm danh mục",
    );
    expect(screen.queryByTestId("category-flat-grid")).toBeNull();

    const cards = within(showcase).getAllByTestId("category-group-card");
    expect(cards.length).toBeGreaterThan(0);
    expect(within(cards[0]!).getByText(/18 sản phẩm/)).toBeInTheDocument();
    expect(
      within(cards[0]!).getByRole("link", { name: /^Kính râm$/ }),
    ).toHaveAttribute("href", "/categories/kinh-ram");
    expect(
      within(cards[0]!).getByRole("link", { name: /^Kính râm phân cực$/ }),
    ).toHaveAttribute("href", "/categories/kinh-ram-phan-cuc");

    const textContent = container.textContent ?? "";
    expect(textContent).not.toContain("SLUG:");
    expect(textContent).not.toContain("CATEGORY DIRECTORY / PROJECTSALE");
    expect(textContent).not.toContain("TAXONOMY / CÂY PHÂN CẤP");
    expect(textContent).not.toContain("sản phẩm liên kết");
    expect(textContent).not.toMatch(/Cấp\s+\d+/);
    expect(container.querySelectorAll("div[role='button']")).toHaveLength(0);
  });

  it("khi có tìm kiếm/sort chuyển sang category-flat-grid sạch sẽ, ẩn grouped showcase, hỗ trợ fallback ảnh & phân trang", () => {
    const sortedRouter = createMemoryRouter(
      [
        {
          path: "/categories",
          element: (
            <StorefrontCategoryDirectory
              pageData={{
                content: [sampleCategoryItem],
                totalElements: 24,
                totalPages: 2,
                number: 0,
                size: 12,
              }}
              tree={sampleTree}
              facets={sampleFacets}
              query={{
                q: "",
                sort: "createdAt,desc",
                page: 1,
                apiPage: 0,
                size: 12,
              }}
              loadError={null}
            />
          ),
        },
      ],
      { initialEntries: ["/categories?sort=createdAt,desc"] },
    );

    const { container } = render(<RouterProvider router={sortedRouter} />);
    expect(screen.queryByTestId("category-grouped-showcase")).toBeNull();
    const flatGrid = screen.getByTestId("category-flat-grid");
    expect(within(flatGrid).getByText(/18 sản phẩm/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Trang sau/ })).toHaveAttribute(
      "href",
      "/categories?sort=createdAt%2Cdesc&page=2",
    );
    expect(container.textContent ?? "").not.toMatch(/Cấp\s+\d+/);
    expect(container.textContent ?? "").not.toContain("/mat-kinh");

    const thumbImg = within(flatGrid).getByRole("img", { name: "Mắt kính" });
    fireEvent.error(thumbImg);
    expect(within(flatGrid).queryByRole("img", { name: "Mắt kính" })).toBeNull();
    expect(within(flatGrid).getByText("MK")).toBeInTheDocument();

    cleanup();
    const emptyRouter = createMemoryRouter(
      [
        {
          path: "/categories",
          element: (
            <StorefrontCategoryDirectory
              pageData={{
                content: [],
                totalElements: 0,
                totalPages: 0,
                number: 0,
                size: 12,
              }}
              tree={sampleTree}
              facets={sampleFacets}
              query={{
                q: "khong-ton-tai",
                sort: "name,asc",
                page: 1,
                apiPage: 0,
                size: 12,
              }}
              loadError={null}
            />
          ),
        },
      ],
      { initialEntries: ["/categories?q=khong-ton-tai"] },
    );
    render(<RouterProvider router={emptyRouter} />);
    expect(screen.queryByTestId("category-grouped-showcase")).toBeNull();
    expect(
      screen.getByText("Không tìm thấy danh mục phù hợp"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Đặt lại bộ lọc" }),
    ).toHaveAttribute("href", "/categories");
  });
});

describe("AC-03, AC-04, AC-05 & AC-07: StorefrontCategoryDetail & In-page Category PLP", () => {
  it("AC-03 & AC-04: Adaptive Hero (split → compact khi lỗi ảnh / null) và 3 case danh mục con / cùng cấp / lá gốc", () => {
    const parentRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleDetail}
                facets={sampleFacets}
                productsPage={{
                  content: sampleProducts,
                  totalElements: 18,
                  totalPages: 2,
                  number: 0,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL("https://projectsale.vn/categories/mat-kinh"),
                )}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/mat-kinh"] },
    );

    const { container } = render(<RouterProvider router={parentRouter} />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    const hero = screen.getByTestId("category-hero");
    expect(hero).toHaveAttribute("data-hero-variant", "split");
    expect(within(hero).getByText("18 mẫu kính")).toBeInTheDocument();

    const heroImg = within(hero).getByRole("img", { name: "Mắt kính" });
    fireEvent.error(heroImg);
    expect(hero).toHaveAttribute("data-hero-variant", "compact");
    expect(within(hero).queryByRole("img")).toBeNull();

    const subSection = screen.getByTestId("category-subcategories");
    expect(subSection).toHaveAttribute("aria-label", "Danh mục con");
    const kinhRamSubLink = within(subSection).getByRole("link", {
      name: /Kính râm/,
    });
    expect(kinhRamSubLink).toHaveAttribute("href", "/categories/kinh-ram");
    expect(within(kinhRamSubLink).getByText(/9 sản phẩm/)).toBeInTheDocument();
    const gongKinhSubLink = within(subSection).getByRole("link", {
      name: /Gọng kính cận/,
    });
    expect(gongKinhSubLink).toHaveAttribute(
      "href",
      "/categories/gong-kinh-can",
    );
    expect(within(gongKinhSubLink).getByText(/9 sản phẩm/)).toBeInTheDocument();
    expect(screen.queryByTestId("category-siblings")).toBeNull();

    cleanup();
    const leafRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleLeafWithParentDetail}
                facets={sampleFacets}
                productsPage={{
                  content: sampleProducts,
                  totalElements: 9,
                  totalPages: 1,
                  number: 0,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL("https://projectsale.vn/categories/kinh-ram"),
                )}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/kinh-ram"] },
    );
    render(<RouterProvider router={leafRouter} />);
    expect(screen.queryByTestId("category-subcategories")).toBeNull();
    expect(screen.queryByText(/Danh mục con trực tiếp/)).toBeNull();

    const siblingsNav = screen.getByTestId("category-siblings");
    expect(siblingsNav).toHaveAttribute("aria-label", "Danh mục cùng cấp");
    expect(
      within(siblingsNav).getByRole("link", { name: "Tất cả Mắt kính" }),
    ).toHaveAttribute("href", "/categories/mat-kinh");
    const activePill = within(siblingsNav).getByRole("link", {
      name: /^Kính râm$/,
    });
    expect(activePill).toHaveAttribute("aria-current", "page");
    expect(
      within(siblingsNav).getByRole("link", { name: /^Gọng kính cận$/ }),
    ).toHaveAttribute("href", "/categories/gong-kinh-can");

    cleanup();
    const rootLeafRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleRootLeafDetail}
                facets={sampleFacets}
                productsPage={{
                  content: sampleProducts,
                  totalElements: 2,
                  totalPages: 1,
                  number: 0,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL("https://projectsale.vn/categories/phu-kien-kinh"),
                )}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/phu-kien-kinh"] },
    );
    render(<RouterProvider router={rootLeafRouter} />);
    expect(screen.getByTestId("category-hero")).toHaveAttribute(
      "data-hero-variant",
      "compact",
    );
    expect(screen.queryByTestId("category-subcategories")).toBeNull();
    expect(screen.queryByTestId("category-siblings")).toBeNull();
  });

  it("AC-01 & AC-05: 0 sidebar, toolbar bỏ đánh giá sao, Drawer ẩn Danh mục + backdrop button, Card 0 sao & badge sạch + Swatch/QuickAdd/Wishlist", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        detail: {
          cart_token: "token-1",
          item_count: 1,
          subtotal: 1_290_000,
          discount_amount: 0,
          total: 1_290_000,
          items: [],
          promotion: null,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const activeQuery = parseCategoryDetailProductQuery(
      new URL("https://projectsale.vn/categories/kinh-ram?material=Acetate"),
    );

    const router = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider
              isAuthenticated={false}
              initialSavedItems={[]}
            >
              <StorefrontCategoryDetail
                category={sampleLeafWithParentDetail}
                facets={sampleFacets}
                productsPage={{
                  content: sampleProducts,
                  totalElements: 2,
                  totalPages: 1,
                  number: 0,
                  size: 12,
                }}
                productQuery={activeQuery}
                savedProductIds={new Set(["prod-1"])}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/kinh-ram?material=Acetate"] },
    );

    const { container } = render(<RouterProvider router={router} />);
    const textContent = container.textContent ?? "";
    expect(textContent).not.toContain("Điều hướng nhanh");
    expect(textContent).not.toContain("SLUG:");
    expect(textContent).not.toContain("CATEGORY / PROJECTSALE");
    expect(textContent).not.toContain("★");
    expect(textContent).not.toContain("Chưa có đánh giá");
    expect(textContent).not.toContain("Còn hàng");
    expect(textContent).toContain("Tạm hết hàng");

    const sortSelect = screen.getByLabelText("Sắp xếp");
    const optionValues = within(sortSelect)
      .getAllByRole("option")
      .map((option) => (option as HTMLOptionElement).value);
    expect(optionValues).not.toContain("ratingAvg,desc");

    const removeMaterialChip = screen.getByRole("link", {
      name: /Xóa bộ lọc Chất liệu: Acetate/i,
    });
    expect(removeMaterialChip).toHaveAttribute("href", "/categories/kinh-ram");
    expect(screen.queryByRole("link", { name: /Xóa bộ lọc Danh mục/i })).toBeNull();

    const filterBtn = screen.getByRole("button", { name: /Bộ lọc/i });
    fireEvent.click(filterBtn);
    const drawer = screen.getByRole("dialog", { name: "Bộ lọc sản phẩm" });
    expect(within(drawer).queryByText(/Danh mục/)).toBeNull();
    expect(within(drawer).getByText(/Màu sắc/)).toBeInTheDocument();
    expect(within(drawer).getByText(/Chất liệu gọng/)).toBeInTheDocument();
    expect(within(drawer).getByText(/Khoảng giá/)).toBeInTheDocument();

    const backdrop = document.querySelector(".plp-drawer-backdrop");
    expect(backdrop).not.toBeNull();
    expect(backdrop?.tagName).toBe("BUTTON");
    expect(container.querySelectorAll("div[role='button']")).toHaveLength(0);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Bộ lọc sản phẩm" })).toBeNull();
    expect(document.activeElement).toBe(filterBtn);

    const firstCard = document.querySelector<HTMLElement>(
      '[data-product-id="prod-1"]',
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
    const size48 = within(firstCard).getByRole("button", { name: "48–20" });
    expect(within(firstCard).getByRole("button", { name: "50–20" })).toBeDisabled();
    fireEvent.click(size48);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/cart",
        expect.objectContaining({ method: "POST" }),
      );
    });

    const wishBtn = within(firstCard).getByRole("button", {
      name: /yêu thích Kính râm Acetate Solaris/i,
    });
    expect(wishBtn).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(wishBtn);
    expect(
      useNotificationStore
        .getState()
        .toasts.some((t) => t.message.includes("Đăng nhập để lưu sản phẩm yêu thích")),
    ).toBe(true);
  });

  it("AC-07: phân trang chỉ hiện khi totalPages > 1 và hiển thị đúng 4 trạng thái error / filtered-empty / catalog-empty / 404-503", () => {
    const pagedRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleDetail}
                facets={sampleFacets}
                productsPage={{
                  content: sampleProducts,
                  totalElements: 20,
                  totalPages: 2,
                  number: 0,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL("https://projectsale.vn/categories/mat-kinh"),
                )}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/mat-kinh"] },
    );
    render(<RouterProvider router={pagedRouter} />);
    const pagination = screen.getByRole("navigation", {
      name: "Phân trang sản phẩm",
    });
    expect(within(pagination).getByRole("link", { name: "2" })).toHaveAttribute(
      "href",
      "/categories/mat-kinh?page=2",
    );

    cleanup();
    const singlePageRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleDetail}
                facets={sampleFacets}
                productsPage={{
                  content: sampleProducts,
                  totalElements: 2,
                  totalPages: 1,
                  number: 0,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL("https://projectsale.vn/categories/mat-kinh"),
                )}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/mat-kinh"] },
    );
    render(<RouterProvider router={singlePageRouter} />);
    expect(
      screen.queryByRole("navigation", { name: "Phân trang sản phẩm" }),
    ).toBeNull();

    cleanup();
    const errorStateRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleDetail}
                facets={sampleFacets}
                productsPage={{
                  content: [],
                  totalElements: 0,
                  totalPages: 0,
                  number: 0,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL("https://projectsale.vn/categories/mat-kinh"),
                )}
                productsLoadError="Không thể tải danh sách sản phẩm."
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/mat-kinh"] },
    );
    render(<RouterProvider router={errorStateRouter} />);
    const errorBox = screen.getByTestId("category-products-error");
    expect(errorBox).toHaveAttribute("role", "alert");
    expect(
      within(errorBox).getByRole("button", { name: "Thử lại" }),
    ).toBeInTheDocument();

    cleanup();
    const filteredEmptyRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleDetail}
                facets={sampleFacets}
                productsPage={{
                  content: [],
                  totalElements: 0,
                  totalPages: 0,
                  number: 0,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL("https://projectsale.vn/categories/mat-kinh?material=Titanium"),
                )}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/mat-kinh?material=Titanium"] },
    );
    render(<RouterProvider router={filteredEmptyRouter} />);
    const filteredEmpty = screen.getByTestId("category-empty-filtered");
    expect(
      within(filteredEmpty).getByRole("link", { name: "Đặt lại bộ lọc" }),
    ).toHaveAttribute("href", "/categories/mat-kinh");

    cleanup();
    const catalogEmptyRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleLeafWithParentDetail}
                facets={sampleFacets}
                productsPage={{
                  content: [],
                  totalElements: 0,
                  totalPages: 0,
                  number: 0,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL("https://projectsale.vn/categories/kinh-ram"),
                )}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/kinh-ram"] },
    );
    render(<RouterProvider router={catalogEmptyRouter} />);
    const catalogEmpty = screen.getByTestId("category-empty-catalog");
    expect(
      within(catalogEmpty).getByRole("link", { name: "Xem tất cả sản phẩm" }),
    ).toHaveAttribute("href", "/products");
    expect(
      within(catalogEmpty).getByRole("link", { name: "Quay lại Mắt kính" }),
    ).toHaveAttribute("href", "/categories/mat-kinh");

    cleanup();
    const notFoundRouter = createMemoryRouter(
      [
        {
          path: "*",
          element: (
            <CategoryDetailErrorBoundary
              params={{ slug: "missing" }}
              error={{
                status: 404,
                statusText: "Not Found",
                data: null,
                internal: false,
              }}
            />
          ),
        },
      ],
      { initialEntries: ["/categories/missing"] },
    );
    const { container: errContainer } = render(
      <RouterProvider router={notFoundRouter} />,
    );
    expect(errContainer.textContent ?? "").not.toContain("DANH MỤC / 404");
    expect(
      screen.getByRole("heading", { level: 1, name: "Không tìm thấy danh mục" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Quay lại danh sách danh mục" }),
    ).toHaveAttribute("href", "/categories");
  });

  it("AC-08: CategoryDetailRoute xuất thẻ JSON-LD hợp lệ không chứa aggregateRating", () => {
    const router = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <CategoryDetailRoute
                params={{ slug: "mat-kinh" }}
                matches={[] as never}
                loaderData={{
                  category: sampleDetail,
                  productsPage: {
                    content: sampleProducts,
                    totalElements: 2,
                    totalPages: 1,
                    number: 0,
                    size: 12,
                  },
                  productQuery: parseCategoryDetailProductQuery(
                    new URL("https://projectsale.vn/categories/mat-kinh"),
                  ),
                  facets: sampleFacets,
                  savedItems: null,
                  origin: "https://projectsale.vn",
                  productsLoadError: null,
                } as never}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/mat-kinh"] },
    );

    const { container } = render(<RouterProvider router={router} />);
    const script = container.querySelector('script[type="application/ld+json"]');
    expect(script).not.toBeNull();
    expect(script?.textContent).toContain("BreadcrumbList");
    expect(script?.textContent).toContain("ItemList");
    expect(script?.textContent).not.toContain("aggregateRating");
  });

  it("StorefrontHeader & StorefrontFooter render tree động trỏ /categories/:slug và fallback /categories khi rỗng", async () => {
    const user = userEvent.setup();
    const populatedRouter = createMemoryRouter(
      [
        {
          path: "*",
          element: (
            <>
              <StorefrontHeader user={null} categories={sampleTree} />
              <StorefrontFooter categories={sampleTree} />
            </>
          ),
        },
      ],
      { initialEntries: ["/"] },
    );
    render(<RouterProvider router={populatedRouter} />);

    await user.click(screen.getByRole("button", { name: "CATEGORY" }));
    const megaMenu = document.getElementById("category-menu");
    expect(megaMenu).not.toBeNull();
    expect(
      within(megaMenu!).getByRole("link", { name: "Mắt kính" }),
    ).toHaveAttribute("href", "/categories/mat-kinh");
    expect(
      within(megaMenu!).getByRole("link", { name: "Kính râm" }),
    ).toHaveAttribute("href", "/categories/kinh-ram");
    expect(
      within(megaMenu!).getByRole("link", { name: /Khám phá tất cả danh mục/ }),
    ).toHaveAttribute("href", "/categories");
    expect(
      within(megaMenu!)
        .getAllByRole("link")
        .some((link) => (link.getAttribute("href") ?? "").includes("/products?")),
    ).toBe(false);

    cleanup();
    const emptyRouter = createMemoryRouter(
      [
        {
          path: "*",
          element: (
            <>
              <StorefrontHeader user={null} categories={[]} />
              <StorefrontFooter categories={[]} />
            </>
          ),
        },
      ],
      { initialEntries: ["/"] },
    );
    render(<RouterProvider router={emptyRouter} />);

    await user.click(screen.getByRole("button", { name: "CATEGORY" }));
    const fallbackMenu = document.getElementById("category-menu");
    expect(fallbackMenu).not.toBeNull();
    expect(
      within(fallbackMenu!).getByRole("link", {
        name: "Khám phá tất cả danh mục →",
      }),
    ).toHaveAttribute("href", "/categories");
    expect(
      within(fallbackMenu!)
        .getAllByRole("link")
        .some((link) => (link.getAttribute("href") ?? "").includes("/products?")),
    ).toBe(false);

    const footerCategories = within(screen.getByRole("contentinfo")).getByRole(
      "region",
      { name: /^Danh mục$/ },
    );
    expect(
      within(footerCategories).getByRole("link", { name: "Tất cả danh mục" }),
    ).toHaveAttribute("href", "/categories");
  });
});

function LocationSpy() {
  const location = useLocation();
  return (
    <span data-testid="current-location">
      {location.pathname}
      {location.search}
    </span>
  );
}

describe("Phase 2 Edge Cases: Boundary, Error, Auth, SSR & In-page Filter Navigation", () => {
  it("resolveRequestOrigin, buildCategoryDetailMeta & buildCategoryDetailJsonLd xử lý an toàn URL/ảnh không hợp lệ và dữ liệu rỗng", () => {
    const proxiedReq = new Request("http://internal:3000/categories/mat-kinh", {
      headers: {
        "X-Forwarded-Host": "projectsale.vn, proxy.local",
        "X-Forwarded-Proto": "https, http",
      },
    });
    expect(resolveRequestOrigin(proxiedReq)).toBe("https://projectsale.vn");

    const unsafeProtoReq = new Request("https://projectsale.vn/categories", {
      headers: {
        "X-Forwarded-Host": "evil.example",
        "X-Forwarded-Proto": "javascript",
      },
    });
    expect(resolveRequestOrigin(unsafeProtoReq)).toBe("https://projectsale.vn");

    const encodedSlugCategory: CategoryDetail = {
      ...sampleLeafWithParentDetail,
      slug: "kinh ram&special",
      image_url: "javascript:alert(1)",
      meta_title: "   ",
      meta_description: null,
      breadcrumb: [],
    };
    const meta = buildCategoryDetailMeta({
      origin: "https://projectsale.vn",
      category: encodedSlugCategory,
      hasSubFilters: false,
    });
    expect(meta).toContainEqual({
      title: "Kính râm — Danh mục sản phẩm — ProjectSale",
    });
    expect(meta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/categories/kinh%20ram%26special",
    });
    expect(
      meta.some((item) => "property" in item && item.property === "og:image"),
    ).toBe(false);

    const emptyJsonLd = buildCategoryDetailJsonLd({
      origin: "https://projectsale.vn",
      category: encodedSlugCategory,
      products: [
        {
          ...sampleProducts[1]!,
          thumbnail_url: "   ",
        },
      ],
    });
    expect(emptyJsonLd[0]).toMatchObject({
      "@type": "BreadcrumbList",
      itemListElement: [
        { position: 1, name: "Trang chủ" },
        { position: 2, name: "Danh mục" },
        {
          position: 3,
          name: "Kính râm",
          item: "https://projectsale.vn/categories/kinh%20ram%26special",
        },
      ],
    });
    const itemList = emptyJsonLd[1] as {
      itemListElement: Array<Record<string, unknown>>;
    };
    expect(itemList.itemListElement[0]).not.toHaveProperty("image");

    expect(
      resolveSiblingCategories(
        { ...sampleLeafWithParentDetail, path: "" },
        sampleFacets.categories,
      ),
    ).toEqual([]);

    const deepSiblings = resolveSiblingCategories(
      {
        id: GRAND_ID,
        slug: "kinh-ram-phan-cuc",
        path: "/1/2/3/",
        parent_id: CHILD_ID,
        breadcrumb: [],
      },
      [
        ...sampleFacets.categories,
        {
          id: "77777777-7777-4777-8777-777777777777",
          slug: "kinh-ram-doi-mau",
          name: "Kính râm đổi màu",
          path: "/1/2/7/",
          depth: 2,
          count: 5,
        },
      ],
    );
    expect(deepSiblings.map((item) => item.slug)).toEqual([
      "kinh-ram-phan-cuc",
      "kinh-ram-doi-mau",
    ]);
  });

  it("categoryDetailLoader & categoriesLoader xử lý slug rỗng/503, lỗi savedItems/facets khi đăng nhập, forward Set-Cookie và lỗi listCategories", async () => {
    let emptySlugError: unknown;
    try {
      await categoryDetailLoader({
        request: new Request("https://projectsale.vn/categories/%20"),
        params: { slug: "   " },
        context: {} as never,
        url: new URL("https://projectsale.vn/categories/%20"),
        pattern: "/categories/:slug",
      });
    } catch (error) {
      emptySlugError = error;
    }
    expect(emptySlugError).toMatchObject({ init: { status: 404 } });

    categoryApi.getCategoryBySlug.mockRejectedValueOnce(new Error("ETIMEDOUT"));
    let error503: unknown;
    try {
      await categoryDetailLoader({
        request: new Request("https://projectsale.vn/categories/mat-kinh"),
        params: { slug: "mat-kinh" },
        context: {} as never,
        url: new URL("https://projectsale.vn/categories/mat-kinh"),
        pattern: "/categories/:slug",
      });
    } catch (error) {
      error503 = error;
    }
    expect(error503).toMatchObject({ init: { status: 503 } });

    categoryApi.getCategoryBySlug.mockResolvedValueOnce(sampleDetail);
    getAuthMock.mockResolvedValueOnce({
      user: { id: "u-2" } as never,
      isAuthenticated: true,
      client: { tag: "authed" },
      commit: (async () =>
        "ps_session=rotated; Path=/; HttpOnly") as unknown as () => Promise<null>,
    });
    productApi.getProductFacets.mockRejectedValueOnce(new Error("FACETS_503"));
    cartApi.getSavedItems.mockRejectedValueOnce(new Error("SAVED_TIMEOUT"));

    const rawRes = (await categoryDetailLoader({
      request: new Request(
        "https://projectsale.vn/categories/mat-kinh?brand=atelier-mira&gender=UNISEX&color=%C4%90en&faceTag=M%E1%BA%B7t%20tr%C3%B2n&minPrice=500000&maxPrice=2000000&inStock=true&q=solaris&page=2",
      ),
      params: { slug: "mat-kinh" },
      context: {} as never,
      url: new URL(
        "https://projectsale.vn/categories/mat-kinh?brand=atelier-mira&gender=UNISEX&color=%C4%90en&faceTag=M%E1%BA%B7t%20tr%C3%B2n&minPrice=500000&maxPrice=2000000&inStock=true&q=solaris&page=2",
      ),
      pattern: "/categories/:slug",
    })) as unknown as {
      data: {
        facets: ProductFacets;
        savedItems: unknown;
        productsLoadError: string | null;
      };
      init?: { headers?: Headers };
    };

    expect(rawRes.init?.headers?.get("Set-Cookie")).toBe(
      "ps_session=rotated; Path=/; HttpOnly",
    );
    const dataPayload = rawRes.data;
    expect(dataPayload.facets).toEqual(EMPTY_PRODUCT_FACETS);
    expect(dataPayload.savedItems).toEqual([]);
    expect(dataPayload.productsLoadError).toBeNull();
    expect(productApi.listProducts).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        category: "mat-kinh",
        brand: "atelier-mira",
        gender: "UNISEX",
        color: "Đen",
        faceTag: "Mặt tròn",
        minPrice: 500_000,
        maxPrice: 2_000_000,
        inStock: true,
        q: "solaris",
        page: 1,
      }),
      expect.anything(),
    );

    categoryApi.listCategories.mockRejectedValueOnce(new Error("CATEGORIES_503"));
    const dirErr = await categoriesLoader({
      request: new Request("https://projectsale.vn/categories"),
      params: {},
      context: {} as never,
      url: new URL("https://projectsale.vn/categories"),
      pattern: "/categories",
    });
    expect(dirErr.loadError).toBeTruthy();

    const dirRouter = createMemoryRouter(
      [
        {
          path: "/categories",
          element: (
            <StorefrontCategoryDirectory
              pageData={dirErr.pageData}
              tree={dirErr.tree}
              facets={dirErr.facets}
              query={dirErr.query}
              loadError={dirErr.loadError}
            />
          ),
        },
      ],
      { initialEntries: ["/categories"] },
    );
    render(<RouterProvider router={dirRouter} />);
    const dirAlert = screen.getByRole("alert");
    expect(dirAlert).toHaveTextContent("Tạm thời chưa thể tải danh sách danh mục");
    expect(
      within(dirAlert).getByRole("button", { name: "Thử lại" }),
    ).toBeInTheDocument();

    cleanup();
    const error503Router = createMemoryRouter(
      [
        {
          path: "*",
          element: (
            <CategoryDetailErrorBoundary
              params={{ slug: "mat-kinh" }}
              error={new Error("503 Service Unavailable")}
            />
          ),
        },
      ],
      { initialEntries: ["/categories/mat-kinh"] },
    );
    render(<RouterProvider router={error503Router} />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Không thể tải trang danh mục",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Quay lại danh sách danh mục" }),
    ).toHaveAttribute("href", "/categories");
  });

  it("StorefrontCategoryDetail xử lý trang vượt giới hạn, hoán đổi khoảng giá, leaf compact không ảnh, out-of-stock QuickAdd và Drawer cập nhật URL theo /categories/:slug", async () => {
    const outOfRangeRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={{
                  ...sampleLeafWithParentDetail,
                  image_url: null,
                }}
                facets={EMPTY_PRODUCT_FACETS}
                productsPage={{
                  content: [],
                  totalElements: 18,
                  totalPages: 2,
                  number: 98,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL(
                    "https://projectsale.vn/categories/kinh-ram?minPrice=2000000&maxPrice=500000&page=99",
                  ),
                )}
              />
            </CartProvider>
          ),
        },
      ],
      {
        initialEntries: [
          "/categories/kinh-ram?minPrice=2000000&maxPrice=500000&page=99",
        ],
      },
    );
    render(<RouterProvider router={outOfRangeRouter} />);

    expect(screen.getByTestId("category-hero")).toHaveAttribute(
      "data-hero-variant",
      "compact",
    );
    const siblingsNav = screen.getByTestId("category-siblings");
    expect(
      within(siblingsNav).getByRole("link", { name: "Tất cả Mắt kính" }),
    ).toHaveAttribute("href", "/categories/mat-kinh");
    expect(
      within(siblingsNav).getByRole("link", { name: /^Kính râm$/ }),
    ).toHaveAttribute("aria-current", "page");

    expect(screen.getByRole("status")).toHaveTextContent(
      /Khoảng giá đã được tự động điều chỉnh/,
    );
    const outOfRangeBox = screen.getByTestId("category-empty-filtered");
    expect(
      within(outOfRangeBox).getByRole("link", { name: "Quay về trang 1" }),
    ).toHaveAttribute(
      "href",
      "/categories/kinh-ram?minPrice=500000&maxPrice=2000000",
    );
    expect(
      within(outOfRangeBox).getByRole("link", { name: "Đặt lại bộ lọc" }),
    ).toHaveAttribute("href", "/categories/kinh-ram");

    cleanup();
    const interactiveRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <LocationSpy />
              <StorefrontCategoryDetail
                category={sampleDetail}
                facets={sampleFacets}
                productsPage={{
                  content: [sampleProducts[1]!],
                  totalElements: 1,
                  totalPages: 1,
                  number: 0,
                  size: 12,
                }}
                productQuery={parseCategoryDetailProductQuery(
                  new URL("https://projectsale.vn/categories/mat-kinh"),
                )}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/mat-kinh"] },
    );
    render(<RouterProvider router={interactiveRouter} />);

    const oosCard = document.querySelector<HTMLElement>(
      '[data-product-id="prod-2"]',
    )!;
    expect(within(oosCard).getByText("Tạm hết hàng")).toBeInTheDocument();
    expect(
      within(oosCard).getByRole("button", { name: "Hết hàng" }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: /Bộ lọc/i }));
    const drawer = screen.getByRole("dialog", { name: "Bộ lọc sản phẩm" });
    const materialToggle = within(drawer).getByRole("button", {
      name: /Chất liệu gọng/i,
    });
    if (materialToggle.getAttribute("aria-expanded") !== "true") {
      fireEvent.click(materialToggle);
    }
    fireEvent.click(within(drawer).getByLabelText(/Acetate/));
    await waitFor(() => {
      expect(screen.getByTestId("current-location").textContent).toBe(
        "/categories/mat-kinh?material=Acetate",
      );
    });

    const backdrop = document.querySelector<HTMLButtonElement>(
      ".plp-drawer-backdrop",
    )!;
    fireEvent.click(backdrop);
    expect(screen.queryByRole("dialog", { name: "Bộ lọc sản phẩm" })).toBeNull();
  });
});

