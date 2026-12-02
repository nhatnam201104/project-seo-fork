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
import { createMemoryRouter, RouterProvider } from "react-router";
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

const productApiMock = vi.hoisted(() => ({
  listProducts: vi.fn(),
  getProductFacets: vi.fn(),
}));

const cartApiMock = vi.hoisted(() => ({
  getSavedItems: vi.fn(),
}));

const createPublicServerApiMock = vi.hoisted(() => vi.fn(() => ({})));
const commitMock = vi.hoisted(() => vi.fn(async () => null as string | null));
const getAuthMock = vi.hoisted(() =>
  vi.fn(async () => ({
    user: null as { id: string } | null,
    isAuthenticated: false,
    client: {} as never,
    commit: commitMock,
  })),
);

vi.mock("~/features/admin-categories/api/category.api", () => categoryApi);
vi.mock("~/features/admin-products/api/product.api", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("~/features/admin-products/api/product.api")
    >();
  return {
    ...actual,
    listProducts: productApiMock.listProducts,
    getProductFacets: productApiMock.getProductFacets,
  };
});
vi.mock("~/features/cart/api/cart.api", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("~/features/cart/api/cart.api")>();
  return {
    ...actual,
    getSavedItems: cartApiMock.getSavedItems,
  };
});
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
import { serializeJsonLd } from "~/features/product/lib/json-ld";
import { StorefrontCategoryDetail } from "~/features/storefront-categories/components/StorefrontCategoryDetail";
import { StorefrontCategoryDirectory } from "~/features/storefront-categories/components/StorefrontCategoryDirectory";
import {
  buildCategoryCountMap,
  buildCategoryDetailJsonLd,
  buildCategoryDetailMeta,
  buildCategoryListMeta,
  buildCategoryProductsHref,
  CATEGORY_PRODUCT_SORT_OPTIONS,
  countCategoryActiveFilters,
  hasCategorySubFilters,
  isValidCategoryImageUrl,
  parseCategoryProductQuery,
  parseStorefrontCategoryQuery,
  resolveRequestOrigin,
  resolveSiblingCategories,
} from "~/features/storefront-categories/lib/storefront-category-query";
import { links as rootLinks, loader as rootLoader } from "~/root";
import {
  loader as categoriesLoader,
  meta as categoriesMeta,
} from "~/routes/categories";
import {
  ErrorBoundary as CategoryDetailErrorBoundary,
  loader as categoryDetailLoader,
  meta as categoryDetailMeta,
} from "~/routes/categories.$slug";

const ROOT_ID = "11111111-1111-4111-8111-000000000001";
const CHILD_ID = "22222222-2222-4222-8222-000000000002";
const SIBLING_ID = "22222222-2222-4222-8222-000000000003";
const GRAND_ID = "33333333-3333-4333-8333-000000000004";
const ROOT_LEAF_ID = "44444444-4444-4444-8444-000000000005";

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
  product_count: 2,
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
  name: "Kính cận",
  slug: "kinh-can",
  parent_id: ROOT_ID,
  path: "/1/3/",
  depth: 2,
  image_url: null,
  meta_title: null,
  meta_description: "Gọng kính cận nhẹ nhàng đeo cả ngày.",
  status: "ACTIVE",
  product_count: 9,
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

const sampleLeafWithParent: CategoryDetail = {
  ...sampleChildItem,
  breadcrumb: [
    { id: ROOT_ID, name: "Mắt kính", slug: "mat-kinh" },
    { id: CHILD_ID, name: "Kính râm", slug: "kinh-ram" },
  ],
  children: [],
};

const sampleRootLeaf: CategoryDetail = {
  id: ROOT_LEAF_ID,
  name: "Phụ kiện chăm sóc",
  slug: "phu-kien-cham-soc",
  parent_id: null,
  path: "/4/",
  depth: 1,
  image_url: null,
  meta_title: null,
  meta_description: "Khăn lau và hộp đựng kính tối giản.",
  status: "ACTIVE",
  product_count: 0,
  created_at: "2026-12-01T02:30:00Z",
  updated_at: "2026-12-01T03:30:00Z",
  breadcrumb: [
    { id: ROOT_LEAF_ID, name: "Phụ kiện chăm sóc", slug: "phu-kien-cham-soc" },
  ],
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
      count: 6,
    },
    {
      id: SIBLING_ID,
      slug: "kinh-can",
      name: "Kính cận",
      path: "/1/3/",
      depth: 1,
      count: 9,
    },
    {
      id: GRAND_ID,
      slug: "kinh-ram-phan-cuc",
      name: "Kính râm phân cực",
      path: "/1/2/3/",
      depth: 2,
      count: 3,
    },
  ],
  brands: [
    {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
      slug: "atelier-mira",
      name: "Atelier Mira",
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
  face_tags: [{ value: "Mặt tròn", count: 8 }],
  genders: [
    { value: "UNISEX", count: 12 },
    { value: "MALE", count: 4 },
  ],
  price_range: { min: 490_000, max: 3_290_000 },
  stock: { in_stock_count: 17, out_of_stock_count: 1 },
};

const sampleProducts: ProductListItem[] = [
  {
    id: "99999999-9999-4999-8999-000000000001",
    slug: "kinh-ram-acetate-uv400",
    name: "Kính râm Acetate UV400",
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
        sku: "KR-48",
        color: "Đen hổ phách",
        size: "48□20",
        material: "Acetate",
        lens_option: "Chống UV400",
        price: 1_290_000,
        in_stock: true,
      },
    ],
    min_price: 1_290_000,
    gender: "UNISEX",
    has_lens: true,
    warranty_months: 12,
    rating_avg: 4.9,
    review_count: 12,
    in_stock: true,
    variant_count: 3,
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
    created_at: "2026-11-20T12:00:00Z",
    updated_at: "2026-11-20T12:00:00Z",
  },
  {
    id: "99999999-9999-4999-8999-000000000002",
    slug: "kinh-ram-titanium-nhe",
    name: "Kính râm Titanium siêu nhẹ",
    thumbnail_url: "/landing/panel-boot-800.webp",
    secondary_image_url: null,
    color_swatches: [],
    quick_variants: [],
    min_price: 1_890_000,
    gender: "MALE",
    has_lens: true,
    warranty_months: 12,
    rating_avg: 4.5,
    review_count: 4,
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
    created_at: "2026-11-19T12:00:00Z",
    updated_at: "2026-11-19T12:00:00Z",
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  productApiMock.listProducts.mockResolvedValue({
    content: sampleProducts,
    totalElements: 2,
    totalPages: 1,
    number: 0,
    size: 12,
  });
  productApiMock.getProductFacets.mockResolvedValue(sampleFacets);
  cartApiMock.getSavedItems.mockResolvedValue([]);
  getAuthMock.mockResolvedValue({
    user: null,
    isAuthenticated: false,
    client: {} as never,
    commit: commitMock,
  });
});

afterEach(() => {
  cleanup();
});

describe("storefront-categories query, rolled-up counts, siblings & Technical SEO", () => {
  it("chuẩn hóa tham số query 1-based sang 0-based và đặt fallback an toàn", () => {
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
  });

  it("buildCategoryCountMap và resolveSiblingCategories tính cộng gộp và lọc anh em O(N) chính xác", () => {
    const countMap = buildCategoryCountMap([
      { slug: " mat-kinh ", count: 18 },
      { slug: "kinh-ram", count: -3 },
      { slug: "kinh-can", count: 9 },
    ]);
    expect(countMap.get("mat-kinh")).toBe(18);
    expect(countMap.get("kinh-ram")).toBe(0);
    expect(countMap.get("kinh-can")).toBe(9);

    expect(
      resolveSiblingCategories(sampleDetail, sampleFacets.categories),
    ).toEqual([]);

    expect(
      resolveSiblingCategories(sampleRootLeaf, sampleFacets.categories),
    ).toEqual([]);

    const siblings = resolveSiblingCategories(
      sampleLeafWithParent,
      sampleFacets.categories,
    );
    expect(siblings.map((item) => item.slug)).toEqual(["kinh-ram", "kinh-can"]);
  });

  it("parseCategoryProductQuery khóa category slug, loại ratingAvg,desc và xây href giữ route /categories/:slug", () => {
    expect(
      CATEGORY_PRODUCT_SORT_OPTIONS.some(
        (opt) => opt.value === "ratingAvg,desc",
      ),
    ).toBe(false);
    expect(CATEGORY_PRODUCT_SORT_OPTIONS).toHaveLength(5);

    const defaultQuery = parseCategoryProductQuery(
      new URL(
        "https://projectsale.vn/categories/kinh-ram?category=hack&sort=ratingAvg,desc",
      ),
      "kinh-ram",
    );
    expect(defaultQuery.category).toBe("kinh-ram");
    expect(defaultQuery.sort).toBe("createdAt,desc");
    expect(hasCategorySubFilters(defaultQuery)).toBe(false);
    expect(countCategoryActiveFilters(defaultQuery)).toBe(0);

    const filteredQuery = parseCategoryProductQuery(
      new URL(
        "https://projectsale.vn/categories/kinh-ram?brand=atelier-mira&color=%C4%90en%20h%E1%BB%95%20ph%C3%A1ch&inStock=true&sort=minPrice,asc&page=2",
      ),
      "kinh-ram",
    );
    expect(hasCategorySubFilters(filteredQuery)).toBe(true);
    expect(countCategoryActiveFilters(filteredQuery)).toBe(3);

    const nextHref = buildCategoryProductsHref("kinh-ram", filteredQuery, {
      page: 3,
    });
    expect(nextHref).toContain("/categories/kinh-ram?");
    expect(nextHref).not.toContain("category=");
    expect(nextHref).toContain("brand=atelier-mira");
    expect(nextHref).toContain("page=3");
  });

  it("xuất đúng title, description, canonical, OpenGraph và noindex, follow cho /categories và /categories/:slug", () => {
    const defaultMeta = buildCategoryListMeta({
      origin: "https://projectsale.vn",
      q: "",
      sort: "name,asc",
      page: 1,
    });
    expect(defaultMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/categories",
    });
    expect(
      defaultMeta.some((item) => "name" in item && item.name === "robots"),
    ).toBe(false);

    const filteredMeta = buildCategoryListMeta({
      origin: "https://projectsale.vn",
      q: "Kính râm",
      sort: "name,desc",
      page: 1,
    });
    expect(filteredMeta).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });

    const detailCleanMeta = buildCategoryDetailMeta({
      origin: "https://projectsale.vn",
      category: sampleDetail,
      hasSubFilters: false,
    });
    expect(detailCleanMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/categories/mat-kinh",
    });
    expect(
      detailCleanMeta.some((item) => "name" in item && item.name === "robots"),
    ).toBe(false);

    const detailFilteredMeta = buildCategoryDetailMeta({
      origin: "https://projectsale.vn",
      category: sampleLeafWithParent,
      hasSubFilters: true,
    });
    expect(detailFilteredMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/categories/kinh-ram",
    });
    expect(detailFilteredMeta).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });
  });

  it("buildCategoryDetailJsonLd xuất BreadcrumbList + ItemList hợp lệ, không chứa aggregateRating và thoát XSS", () => {
    const blocks = buildCategoryDetailJsonLd({
      origin: "https://projectsale.vn",
      category: sampleLeafWithParent,
      products: [
        { ...sampleProducts[0]!, name: "Kính </script> & <img />" },
      ],
    });
    const raw = serializeJsonLd(blocks);
    expect(raw).toContain('"@type":"BreadcrumbList"');
    expect(raw).toContain('"@type":"ItemList"');
    expect(raw).toContain("https://projectsale.vn/categories/kinh-ram");
    expect(raw).toContain(
      "https://projectsale.vn/products/kinh-ram-acetate-uv400",
    );
    expect(raw).not.toContain("aggregateRating");
    expect(raw).not.toContain("</script>");
    expect(raw).toContain("\\u003c/script\\u003e");
  });
});

describe("routes/categories, routes/categories.$slug & root.tsx SSR loaders", () => {
  it("root.tsx links() nạp Cormorant Garamond và Be Vietnam Pro", () => {
    const linkDescriptors = rootLinks();
    const hrefs = linkDescriptors
      .map((item) => ("href" in item ? String(item.href) : ""))
      .join(" ");
    expect(hrefs).toContain("Cormorant+Garamond");
    expect(hrefs).toContain("Be+Vietnam+Pro");
  });

  it("loader /categories gọi listCategories, getCategoryTree và getProductFacets khi không lọc, bỏ tree khi lọc và fallback facets an toàn", async () => {
    const pageData = {
      content: [sampleCategoryItem],
      totalElements: 1,
      totalPages: 1,
      number: 0,
      size: 12,
    };
    categoryApi.listCategories.mockResolvedValue(pageData);
    categoryApi.getCategoryTree.mockResolvedValue(sampleTree);
    productApiMock.getProductFacets.mockRejectedValueOnce(
      new Error("FACETS_DOWN"),
    );

    const unfiltered = await categoriesLoader({
      request: new Request("https://projectsale.vn/categories"),
      params: {},
      context: {} as never,
      url: new URL("https://projectsale.vn/categories"),
      pattern: "/categories",
    });

    expect(createPublicServerApiMock).toHaveBeenCalledOnce();
    expect(categoryApi.listCategories).toHaveBeenCalledWith(
      expect.anything(),
      { q: undefined, sort: "name,asc", page: 0, size: 12 },
      expect.anything(),
    );
    expect(categoryApi.getCategoryTree).toHaveBeenCalledOnce();
    expect(productApiMock.getProductFacets).toHaveBeenCalledOnce();
    expect(unfiltered.tree).toEqual(sampleTree);
    expect(unfiltered.facets).toEqual(EMPTY_PRODUCT_FACETS);
    expect(unfiltered.loadError).toBeNull();

    vi.clearAllMocks();
    categoryApi.listCategories.mockResolvedValue(pageData);
    productApiMock.getProductFacets.mockResolvedValue(sampleFacets);

    const filtered = await categoriesLoader({
      request: new Request("https://projectsale.vn/categories?q=kinh&page=2"),
      params: {},
      context: {} as never,
      url: new URL("https://projectsale.vn/categories?q=kinh&page=2"),
      pattern: "/categories",
    });

    expect(categoryApi.getCategoryTree).not.toHaveBeenCalled();
    expect(filtered.tree).toEqual([]);
    const routeMeta = categoriesMeta({ loaderData: filtered } as never);
    expect(routeMeta).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });
  });

  it("loader /categories xử lý lỗi backend êm ái thay vì crash 500", async () => {
    categoryApi.listCategories.mockRejectedValue(new Error("ECONNREFUSED"));
    categoryApi.getCategoryTree.mockRejectedValue(new Error("ECONNREFUSED"));

    const res = await categoriesLoader({
      request: new Request("https://projectsale.vn/categories"),
      params: {},
      context: {} as never,
      url: new URL("https://projectsale.vn/categories"),
      pattern: "/categories",
    });

    expect(res.pageData.content).toEqual([]);
    expect(res.tree).toEqual([]);
    expect(res.loadError).toBeTruthy();
  });

  it("loader /categories/:slug tải sản phẩm, facets, savedItems, xử lý lỗi listProducts êm ái và ném 404 khi không tồn tại", async () => {
    categoryApi.getCategoryBySlug.mockResolvedValueOnce(sampleLeafWithParent);
    getAuthMock.mockResolvedValueOnce({
      user: { id: "user-1" },
      isAuthenticated: true,
      client: {} as never,
      commit: commitMock,
    });
    cartApiMock.getSavedItems.mockResolvedValueOnce([
      { product_id: sampleProducts[0]!.id },
    ]);

    const ok = await categoryDetailLoader({
      request: new Request(
        "https://projectsale.vn/categories/kinh-ram?brand=atelier-mira&sort=minPrice,asc",
      ),
      params: { slug: "kinh-ram" },
      context: {} as never,
      url: new URL(
        "https://projectsale.vn/categories/kinh-ram?brand=atelier-mira&sort=minPrice,asc",
      ),
      pattern: "/categories/:slug",
    });

    expect(ok.category.slug).toBe("kinh-ram");
    expect(productApiMock.listProducts).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        category: "kinh-ram",
        brand: "atelier-mira",
        sort: "minPrice,asc",
      }),
      expect.anything(),
    );
    expect(ok.savedProductIds).toEqual([sampleProducts[0]!.id]);
    expect(ok.siblingCategories.map((item) => item.slug)).toEqual([
      "kinh-ram",
      "kinh-can",
    ]);
    expect(ok.loadError).toBeNull();

    const filteredMeta = categoryDetailMeta({ loaderData: ok } as never);
    expect(filteredMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/categories/kinh-ram",
    });
    expect(filteredMeta).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });

    categoryApi.getCategoryBySlug.mockResolvedValueOnce(sampleLeafWithParent);
    productApiMock.listProducts.mockRejectedValueOnce(new Error("TIMEOUT"));
    const partialError = await categoryDetailLoader({
      request: new Request("https://projectsale.vn/categories/kinh-ram"),
      params: { slug: "kinh-ram" },
      context: {} as never,
      url: new URL("https://projectsale.vn/categories/kinh-ram"),
      pattern: "/categories/:slug",
    });
    expect(partialError.loadError).toBeTruthy();
    expect(partialError.pageData.content).toEqual([]);

    categoryApi.getCategoryBySlug.mockRejectedValueOnce({
      status: 404,
      message: "Không tìm thấy danh mục",
    });
    let thrown: unknown;
    try {
      await categoryDetailLoader({
        request: new Request("https://projectsale.vn/categories/hidden-child"),
        params: { slug: "hidden-child" },
        context: {} as never,
        url: new URL("https://projectsale.vn/categories/hidden-child"),
        pattern: "/categories/:slug",
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toMatchObject({ init: { status: 404 } });
    expect(categoryDetailMeta({ loaderData: undefined } as never)).toEqual([
      { title: "Không tìm thấy danh mục — ProjectSale" },
      { name: "robots", content: "noindex, follow" },
    ]);
  });

  it("root loader nạp navCategories trên storefront, bỏ qua trên /admin/* và fallback [] khi API lỗi", async () => {
    categoryApi.getCategoryTree.mockResolvedValueOnce(sampleTree);

    const homeRes = await rootLoader({
      request: new Request("https://projectsale.vn/"),
      params: {},
      context: {} as never,
      url: new URL("https://projectsale.vn/"),
      pattern: "/",
    });
    expect(homeRes.data.navCategories).toEqual(sampleTree);

    vi.clearAllMocks();
    const adminRes = await rootLoader({
      request: new Request("https://projectsale.vn/admin/categories"),
      params: {},
      context: {} as never,
      url: new URL("https://projectsale.vn/admin/categories"),
      pattern: "/admin/categories",
    });
    expect(categoryApi.getCategoryTree).not.toHaveBeenCalled();
    expect(adminRes.data.navCategories).toEqual([]);

    vi.clearAllMocks();
    categoryApi.getCategoryTree.mockRejectedValueOnce(new Error("ETIMEDOUT"));
    const fallbackRes = await rootLoader({
      request: new Request("https://projectsale.vn/"),
      params: {},
      context: {} as never,
      url: new URL("https://projectsale.vn/"),
      pattern: "/",
    });
    expect(fallbackRes.data.navCategories).toEqual([]);
  });
});

describe("StorefrontCategoryDirectory (/categories v6 Final)", () => {
  it("render Unified Grouped Showcase mặc định không trùng lặp lưới phẳng, dùng số lượng cộng gộp và sạch thông số kỹ thuật thô", () => {
    const countMap = buildCategoryCountMap(sampleFacets.categories);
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
              query={{
                q: "",
                sort: "name,asc",
                page: 1,
                apiPage: 0,
                size: 12,
              }}
              categoryCountMap={countMap}
              loadError={null}
            />
          ),
        },
      ],
      { initialEntries: ["/categories"] },
    );

    const { container } = render(<RouterProvider router={router} />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Danh mục sản phẩm" }),
    ).toBeInTheDocument();
    const showcase = screen.getByTestId("category-grouped-showcase");
    expect(showcase).toBeInTheDocument();
    expect(screen.getAllByTestId("category-group").length).toBeGreaterThan(0);
    expect(screen.queryByTestId("category-flat-grid")).not.toBeInTheDocument();

    expect(screen.getByText(/18\s*sản phẩm/i)).toBeInTheDocument();
    const kinhRamLink = within(showcase)
      .getAllByRole("link", { name: /Kính râm/i })
      .find((el) => el.getAttribute("href") === "/categories/kinh-ram");
    expect(kinhRamLink).toBeDefined();
    expect(
      screen.getByRole("link", { name: /Kính râm phân cực/i }),
    ).toHaveAttribute("href", "/categories/kinh-ram-phan-cuc");

    const text = container.textContent ?? "";
    expect(text).not.toContain("CATEGORY DIRECTORY / PROJECTSALE");
    expect(text).not.toContain("TAXONOMY / CÂY PHÂN CẤP");
    expect(text).not.toContain("sản phẩm liên kết");
    expect(text).not.toMatch(/Cấp\s*\d+/);
    expect(
      screen.queryByRole("navigation", { name: "Phân trang danh mục" }),
    ).not.toBeInTheDocument();
  });

  it("chuyển sang lưới phẳng khi tìm kiếm/đổi sort, fallback ảnh lỗi, ẩn phân trang khi totalPages <= 1 và hiển thị rỗng/lỗi tách biệt", () => {
    const countMap = buildCategoryCountMap(sampleFacets.categories);
    const filteredGridRouter = createMemoryRouter(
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
              query={{
                q: "kính",
                sort: "name,asc",
                page: 1,
                apiPage: 0,
                size: 12,
              }}
              categoryCountMap={countMap}
              loadError={null}
            />
          ),
        },
      ],
      { initialEntries: ["/categories?q=k%C3%ADnh"] },
    );

    render(<RouterProvider router={filteredGridRouter} />);
    expect(
      screen.queryByTestId("category-grouped-showcase"),
    ).not.toBeInTheDocument();
    const flatGrid = screen.getByTestId("category-flat-grid");
    expect(flatGrid).toBeInTheDocument();
    expect(flatGrid.textContent ?? "").not.toMatch(/Cấp\s*\d+/);
    expect(flatGrid.textContent ?? "").not.toContain("/mat-kinh");
    expect(
      screen.getByRole("navigation", { name: "Phân trang danh mục" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Trang sau/ })).toHaveAttribute(
      "href",
      "/categories?q=k%C3%ADnh&page=2",
    );

    const thumbImg = screen.getByRole("img", { name: "Mắt kính" });
    fireEvent.error(thumbImg);
    expect(screen.queryByRole("img", { name: "Mắt kính" })).toBeNull();
    expect(screen.getByText("MK")).toBeInTheDocument();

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
              tree={[]}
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
    expect(
      screen.getByText("Không tìm thấy danh mục phù hợp"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Đặt lại bộ lọc" }),
    ).toHaveAttribute("href", "/categories");

    cleanup();
    const errorRouter = createMemoryRouter(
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
              tree={[]}
              query={{
                q: "",
                sort: "name,asc",
                page: 1,
                apiPage: 0,
                size: 12,
              }}
              loadError="Không thể tải danh mục lúc này."
            />
          ),
        },
      ],
      { initialEntries: ["/categories"] },
    );
    render(<RouterProvider router={errorRouter} />);
    const alert = screen.getByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeInTheDocument();
  });
});

describe("StorefrontCategoryDetail (/categories/:slug v6 Final + In-page PLP)", () => {
  it("render Hero split có ảnh (collapse compact khi ảnh lỗi), dải danh mục con với số lượng cộng gộp và sạch UI cũ", () => {
    const countMap = buildCategoryCountMap(sampleFacets.categories);
    const router = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleDetail}
                pageData={{
                  content: sampleProducts,
                  totalElements: 18,
                  totalPages: 2,
                  number: 0,
                  size: 12,
                }}
                query={parseCategoryProductQuery(
                  new URL("https://projectsale.vn/categories/mat-kinh"),
                  "mat-kinh",
                )}
                facets={sampleFacets}
                categoryCountMap={countMap}
                siblingCategories={[]}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/mat-kinh"] },
    );

    const { container } = render(<RouterProvider router={router} />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Mắt kính" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("navigation", { name: "Breadcrumb" }),
    ).toBeInTheDocument();

    const hero = screen.getByTestId("category-hero");
    expect(hero).toHaveAttribute("data-layout", "split");
    const heroImg = within(hero).getByRole("img", { name: "Mắt kính" });

    const childrenStrip = screen.getByTestId("category-children-strip");
    expect(
      within(childrenStrip).getByRole("link", { name: /Kính râm/i }),
    ).toHaveAttribute("href", "/categories/kinh-ram");
    expect(
      screen.queryByTestId("category-sibling-pills"),
    ).not.toBeInTheDocument();

    const pageText = container.textContent ?? "";
    expect(pageText).not.toContain("CATEGORY / PROJECTSALE");
    expect(pageText).not.toContain("Điều hướng nhanh");
    expect(pageText).not.toContain("Danh mục con trực tiếp");
    expect(pageText).not.toContain("sản phẩm liên kết");
    expect(pageText).not.toMatch(/Slug:/i);
    expect(pageText).not.toMatch(/Cấp\s*\d+/);

    fireEvent.error(heroImg);
    expect(hero).toHaveAttribute("data-layout", "compact");
    expect(within(hero).queryByRole("img")).not.toBeInTheDocument();
  });

  it("danh mục lá có cha ẩn danh mục con và hiển thị pill cùng cấp có aria-current=page; danh mục lá gốc ẩn cả hai", () => {
    const countMap = buildCategoryCountMap(sampleFacets.categories);
    const siblings = resolveSiblingCategories(
      sampleLeafWithParent,
      sampleFacets.categories,
    );

    const leafRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleLeafWithParent}
                pageData={{
                  content: sampleProducts,
                  totalElements: 2,
                  totalPages: 1,
                  number: 0,
                  size: 12,
                }}
                query={parseCategoryProductQuery(
                  new URL("https://projectsale.vn/categories/kinh-ram"),
                  "kinh-ram",
                )}
                facets={sampleFacets}
                categoryCountMap={countMap}
                siblingCategories={siblings}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/kinh-ram"] },
    );

    render(<RouterProvider router={leafRouter} />);
    expect(
      screen.queryByTestId("category-children-strip"),
    ).not.toBeInTheDocument();
    const siblingNav = screen.getByTestId("category-sibling-pills");
    expect(
      within(siblingNav).getByRole("link", { name: /Tất cả Mắt kính/i }),
    ).toHaveAttribute("href", "/categories/mat-kinh");
    expect(
      within(siblingNav).getByRole("link", { name: /Kính râm/i }),
    ).toHaveAttribute("aria-current", "page");
    expect(
      within(siblingNav).getByRole("link", { name: /Kính cận/i }),
    ).toHaveAttribute("href", "/categories/kinh-can");

    cleanup();
    const rootLeafRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleRootLeaf}
                pageData={{
                  content: [],
                  totalElements: 0,
                  totalPages: 0,
                  number: 0,
                  size: 12,
                }}
                query={parseCategoryProductQuery(
                  new URL(
                    "https://projectsale.vn/categories/phu-kien-cham-soc",
                  ),
                  "phu-kien-cham-soc",
                )}
                facets={sampleFacets}
                categoryCountMap={countMap}
                siblingCategories={[]}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/phu-kien-cham-soc"] },
    );

    render(<RouterProvider router={rootLeafRouter} />);
    expect(screen.getByTestId("category-hero")).toHaveAttribute(
      "data-layout",
      "compact",
    );
    expect(
      screen.queryByTestId("category-children-strip"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("category-sibling-pills"),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Xem tất cả sản phẩm" }),
    ).toHaveAttribute("href", "/products");
  });

  it("hỗ trợ In-page PLP đầy đủ: Drawer ẩn Danh mục, backdrop là button, ProductCard không sao và không badge Còn hàng, chips và pagination giữ /categories/:slug", async () => {
    const query = parseCategoryProductQuery(
      new URL(
        "https://projectsale.vn/categories/kinh-ram?brand=atelier-mira&page=1",
      ),
      "kinh-ram",
    );

    const router = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleLeafWithParent}
                pageData={{
                  content: sampleProducts,
                  totalElements: 24,
                  totalPages: 2,
                  number: 0,
                  size: 12,
                }}
                query={query}
                facets={sampleFacets}
                categoryCountMap={buildCategoryCountMap(
                  sampleFacets.categories,
                )}
                siblingCategories={resolveSiblingCategories(
                  sampleLeafWithParent,
                  sampleFacets.categories,
                )}
              />
            </CartProvider>
          ),
        },
      ],
      {
        initialEntries: [
          "/categories/kinh-ram?brand=atelier-mira&page=1",
        ],
      },
    );

    render(<RouterProvider router={router} />);

    const toolbar = screen.getByRole("region", {
      name: "Thanh công cụ lọc và sắp xếp",
    });
    const sortOptions = within(toolbar).getAllByRole("option");
    expect(
      sortOptions.some((opt) => (opt as HTMLOptionElement).value === "ratingAvg,desc"),
    ).toBe(false);

    const clearChip = screen.getByRole("link", {
      name: /Xóa bộ lọc Thương hiệu: Atelier Mira/i,
    });
    expect(clearChip).toHaveAttribute("href", "/categories/kinh-ram");
    expect(
      screen.getByRole("link", { name: /Xóa tất cả/i }),
    ).toHaveAttribute("href", "/categories/kinh-ram");

    const grid = screen.getByTestId("category-product-grid");
    expect(grid.textContent ?? "").not.toContain("★");
    expect(within(grid).queryByText("Còn hàng")).not.toBeInTheDocument();
    expect(within(grid).getByText("Tạm hết hàng")).toBeInTheDocument();

    const pagination = screen.getByRole("navigation", {
      name: "Phân trang sản phẩm",
    });
    expect(
      within(pagination).getByRole("link", { name: "2" }),
    ).toHaveAttribute(
      "href",
      "/categories/kinh-ram?brand=atelier-mira&page=2",
    );

    const filterButton = screen.getByRole("button", { name: /Bộ lọc/i });
    fireEvent.click(filterButton);
    const drawer = screen.getByRole("dialog", { name: "Bộ lọc sản phẩm" });
    expect(
      within(drawer).queryByText(/^\s*(1\.\s*)?Danh mục\s*$/i),
    ).not.toBeInTheDocument();
    expect(within(drawer).getByText(/Màu sắc/i)).toBeInTheDocument();
    expect(within(drawer).getByText(/Khoảng giá/i)).toBeInTheDocument();

    const backdrop = document.querySelector(".plp-drawer-backdrop");
    expect(backdrop).not.toBeNull();
    expect(backdrop?.tagName).toBe("BUTTON");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByRole("dialog", { name: "Bộ lọc sản phẩm" }),
      ).not.toBeInTheDocument();
    });
  });

  it("tách biệt lọc rỗng, danh mục rỗng có parent, lỗi API role=alert và ErrorBoundary 404 ấm áp", () => {
    const filteredEmptyRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleLeafWithParent}
                pageData={{
                  content: [],
                  totalElements: 0,
                  totalPages: 0,
                  number: 0,
                  size: 12,
                }}
                query={parseCategoryProductQuery(
                  new URL(
                    "https://projectsale.vn/categories/kinh-ram?color=V%C3%A0ng",
                  ),
                  "kinh-ram",
                )}
                facets={sampleFacets}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/kinh-ram?color=V%C3%A0ng"] },
    );

    render(<RouterProvider router={filteredEmptyRouter} />);
    expect(
      screen.getByRole("link", { name: "Đặt lại bộ lọc" }),
    ).toHaveAttribute("href", "/categories/kinh-ram");
    expect(
      screen.queryByRole("navigation", { name: "Phân trang sản phẩm" }),
    ).not.toBeInTheDocument();

    cleanup();
    const emptyWithParentRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleLeafWithParent}
                pageData={{
                  content: [],
                  totalElements: 0,
                  totalPages: 0,
                  number: 0,
                  size: 12,
                }}
                query={parseCategoryProductQuery(
                  new URL("https://projectsale.vn/categories/kinh-ram"),
                  "kinh-ram",
                )}
                facets={sampleFacets}
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/kinh-ram"] },
    );

    render(<RouterProvider router={emptyWithParentRouter} />);
    expect(
      screen.getByRole("link", { name: "Xem tất cả sản phẩm" }),
    ).toHaveAttribute("href", "/products");
    expect(
      screen.getByRole("link", { name: "Quay lại Mắt kính" }),
    ).toHaveAttribute("href", "/categories/mat-kinh");

    cleanup();
    const errorRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={sampleLeafWithParent}
                pageData={{
                  content: [],
                  totalElements: 0,
                  totalPages: 0,
                  number: 0,
                  size: 12,
                }}
                query={parseCategoryProductQuery(
                  new URL("https://projectsale.vn/categories/kinh-ram"),
                  "kinh-ram",
                )}
                facets={sampleFacets}
                loadError="Không thể tải danh sách sản phẩm trong danh mục."
              />
            </CartProvider>
          ),
        },
      ],
      { initialEntries: ["/categories/kinh-ram"] },
    );

    render(<RouterProvider router={errorRouter} />);
    const alert = screen.getByRole("alert");
    expect(alert).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Thử lại" })).toBeInTheDocument();

    cleanup();
    const errorBoundaryRouter = createMemoryRouter(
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
    const { container } = render(<RouterProvider router={errorBoundaryRouter} />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Không tìm thấy danh mục" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Quay lại danh sách danh mục" }),
    ).toHaveAttribute("href", "/categories");
    expect(container.textContent ?? "").not.toContain("DANH MỤC / 404");
  });
});

describe("Warm Minimalist Optical v6 Final CSS tokens, A11y & Zero-Comments Invariants", () => {
  it("storefront-categories.css dùng token --wmo-*, khung min(1760px, 100%), không override :root, không IBM Plex Mono và 0 comment", () => {
    const css = readFileSync(
      resolve(
        __dirname,
        "../../../app/features/storefront-categories/styles/storefront-categories.css",
      ),
      "utf-8",
    );
    expect(css).not.toMatch(/:root\s*\{/);
    expect(css).toContain("--wmo-bg-page");
    expect(css).toContain("--wmo-bg-warm");
    expect(css).toContain("--wmo-ink-primary");
    expect(css).toContain("--wmo-accent");
    expect(css).toContain("--wmo-radius-hero");
    expect(css).toContain("--wmo-radius-card");
    expect(css).toContain("--wmo-radius-pill");
    expect(css).toContain("min(1760px, 100%)");
    expect(css).toContain("Cormorant Garamond");
    expect(css).toContain("Be Vietnam Pro");
    expect(css).toContain("prefers-reduced-motion");
    expect(css).not.toContain("IBM Plex Mono");
    expect(css).not.toMatch(/\/\*[\s\S]*?\*\//);
  });

  it("các module category mới/sửa có 0 comment, 0 clickable div và 0 useEffect flicker", () => {
    const files = [
      "../../../app/features/storefront-categories/lib/storefront-category-query.ts",
      "../../../app/features/storefront-categories/components/CategoryThumbnail.tsx",
      "../../../app/features/storefront-categories/components/StorefrontCategoryDirectory.tsx",
      "../../../app/features/storefront-categories/components/StorefrontCategoryDetail.tsx",
    ];
    for (const rel of files) {
      const content = readFileSync(resolve(__dirname, rel), "utf-8");
      expect(content).not.toMatch(/^\s*\/\//m);
      expect(content).not.toMatch(/\/\*[\s\S]*?\*\//);
      expect(content).not.toMatch(/<div[^>]*onClick=/);
      expect(content).not.toMatch(/\buseEffect\b/);
    }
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

describe("Phase 2 Edge-Case & Resilience Tests", () => {
  it("chuẩn hóa boundary query: đảo minPrice/maxPrice, cắt q > 120 ký tự, ép page âm/size quá lớn", () => {
    const longQ = "a".repeat(150);
    const catQuery = parseStorefrontCategoryQuery(
      new URL(`https://projectsale.vn/categories?q=${longQ}&page=-5&size=0`),
    );
    expect(catQuery.q).toHaveLength(120);
    expect(catQuery.page).toBe(1);
    expect(catQuery.apiPage).toBe(0);
    expect(catQuery.size).toBe(12);

    const swapped = parseCategoryProductQuery(
      new URL(
        "https://projectsale.vn/categories/kinh-ram?minPrice=2500000&maxPrice=900000&page=-2&size=999",
      ),
      " kinh-ram ",
    );
    expect(swapped.category).toBe("kinh-ram");
    expect(swapped.minPrice).toBe(900_000);
    expect(swapped.maxPrice).toBe(2_500_000);
    expect(swapped.priceRangeSwapped).toBe(true);
    expect(swapped.page).toBe(1);
    expect(swapped.size).toBe(12);

    const badPrices = parseCategoryProductQuery(
      new URL("https://projectsale.vn/categories/kinh-ram?minPrice=abc&maxPrice=-100"),
      "kinh-ram",
    );
    expect(badPrices.minPrice).toBeNull();
    expect(badPrices.maxPrice).toBeNull();
    expect(badPrices.priceRangeSwapped).toBe(false);
  });

  it("resolveSiblingCategories lọc chính xác nhánh depth 3 và xử lý path rỗng/không hợp lệ", () => {
    const depth3Target: CategoryDetail = {
      ...sampleLeafWithParent,
      id: GRAND_ID,
      name: "Kính râm phân cực",
      slug: "kinh-ram-phan-cuc",
      parent_id: CHILD_ID,
      path: "/1/2/3/",
      depth: 3,
    };
    const depth3Facets = [
      ...sampleFacets.categories,
      {
        id: "33333333-3333-4333-8333-000000000009",
        slug: "kinh-ram-guong",
        name: "Kính râm tráng gương",
        path: "/1/2/4/",
        depth: 2,
        count: 4,
      },
      {
        id: "33333333-3333-4333-8333-000000000010",
        slug: "kinh-can-chong-anh-sang-xanh",
        name: "Kính cận chống ánh sáng xanh",
        path: "/1/3/5/",
        depth: 2,
        count: 7,
      },
    ];

    const siblings = resolveSiblingCategories(depth3Target, depth3Facets);
    expect(siblings.map((item) => item.slug)).toEqual([
      "kinh-ram-phan-cuc",
      "kinh-ram-guong",
    ]);

    expect(
      resolveSiblingCategories(
        { ...depth3Target, path: "" },
        depth3Facets,
      ),
    ).toEqual([]);
  });

  it("chặn URL ảnh XSS, fallback SEO meta/JSON-LD khi thiếu field và resolveRequestOrigin tôn trọng proxy hợp lệ", () => {
    expect(isValidCategoryImageUrl("javascript:alert(1)")).toBe(false);
    expect(isValidCategoryImageUrl("data:image/svg+xml,<svg/>")).toBe(false);
    expect(isValidCategoryImageUrl("   ")).toBe(false);
    expect(isValidCategoryImageUrl("/images/categories/kinh-ram.webp")).toBe(true);

    const noMetaCategory: CategoryDetail = {
      ...sampleRootLeaf,
      image_url: "javascript:alert(1)",
      meta_title: "   ",
      meta_description: null,
      breadcrumb: [],
    };
    const meta = buildCategoryDetailMeta({
      origin: "https://projectsale.vn",
      category: noMetaCategory,
      hasSubFilters: false,
    });
    expect(meta).toContainEqual({
      title: "Phụ kiện chăm sóc — Danh mục sản phẩm — ProjectSale",
    });
    expect(meta.some((d) => "property" in d && d.property === "og:image")).toBe(false);

    const jsonLd = buildCategoryDetailJsonLd({
      origin: "https://projectsale.vn",
      category: noMetaCategory,
      products: [],
    });
    expect(jsonLd).toHaveLength(2);
    expect(
      (jsonLd[0] as { itemListElement: Array<{ name: string }> }).itemListElement.map(
        (x) => x.name,
      ),
    ).toEqual(["Trang chủ", "Danh mục", "Phụ kiện chăm sóc"]);

    const proxiedReq = new Request("http://internal:3000/categories", {
      headers: {
        "X-Forwarded-Host": "projectsale.vn, proxy.internal",
        "X-Forwarded-Proto": "https",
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
  });

  it("categoryDetailLoader chịu lỗi auth/savedItems hết hạn, giữ Set-Cookie commit, trả 503 khi API sập và ErrorBoundary 503 ấm áp", async () => {
    categoryApi.getCategoryBySlug.mockResolvedValueOnce(sampleLeafWithParent);
    getAuthMock.mockResolvedValueOnce({
      user: { id: "user-1" },
      isAuthenticated: true,
      client: {} as never,
      commit: vi.fn(async () => "ps_session=rotated; Path=/; HttpOnly"),
    });
    cartApiMock.getSavedItems.mockRejectedValueOnce(new Error("401_EXPIRED"));

    const res = (await categoryDetailLoader({
      request: new Request("https://projectsale.vn/categories/kinh-ram"),
      params: { slug: "kinh-ram" },
      context: {} as never,
      url: new URL("https://projectsale.vn/categories/kinh-ram"),
      pattern: "/categories/:slug",
    })) as unknown as {
      data: { savedProductIds: string[]; loadError: string | null };
      init?: { headers?: Headers };
    };

    expect(res.data.savedProductIds).toEqual([]);
    expect(res.data.loadError).toBeNull();
    expect(res.init?.headers?.get("Set-Cookie")).toContain("ps_session=rotated");

    let blankSlugError: unknown;
    try {
      await categoryDetailLoader({
        request: new Request("https://projectsale.vn/categories/%20%20"),
        params: { slug: "   " },
        context: {} as never,
        url: new URL("https://projectsale.vn/categories/%20%20"),
        pattern: "/categories/:slug",
      });
    } catch (err) {
      blankSlugError = err;
    }
    expect(blankSlugError).toMatchObject({ init: { status: 404 } });

    categoryApi.getCategoryBySlug.mockRejectedValueOnce(new Error("ECONNREFUSED"));
    let upstream503Error: unknown;
    try {
      await categoryDetailLoader({
        request: new Request("https://projectsale.vn/categories/kinh-ram"),
        params: { slug: "kinh-ram" },
        context: {} as never,
        url: new URL("https://projectsale.vn/categories/kinh-ram"),
        pattern: "/categories/:slug",
      });
    } catch (err) {
      upstream503Error = err;
    }
    expect(upstream503Error).toMatchObject({ init: { status: 503 } });

    const error503Router = createMemoryRouter(
      [
        {
          path: "*",
          element: (
            <CategoryDetailErrorBoundary
              params={{ slug: "kinh-ram" }}
              error={{
                status: 503,
                statusText: "Service Unavailable",
                data: { message: "Upstream down" },
                internal: false,
              }}
            />
          ),
        },
      ],
      { initialEntries: ["/categories/kinh-ram"] },
    );
    const { container } = render(<RouterProvider router={error503Router} />);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Không thể tải trang danh mục" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Quay lại danh sách danh mục" }),
    ).toHaveAttribute("href", "/categories");
  });

  it("StorefrontCategoryDetail hiển thị notice đổi khoảng giá, trạng thái trang vượt giới hạn, chặn ảnh XSS và giữ URL /categories/:slug khi sort", async () => {
    const user = userEvent.setup();
    const swappedOutOfRangeQuery = parseCategoryProductQuery(
      new URL(
        "https://projectsale.vn/categories/kinh-ram?minPrice=2000000&maxPrice=500000&page=9",
      ),
      "kinh-ram",
    );

    const outOfRangeRouter = createMemoryRouter(
      [
        {
          path: "/categories/:slug",
          element: (
            <CartProvider isAuthenticated={false}>
              <StorefrontCategoryDetail
                category={{
                  ...sampleLeafWithParent,
                  image_url: "javascript:alert(1)",
                }}
                pageData={{
                  content: [],
                  totalElements: 24,
                  totalPages: 2,
                  number: 8,
                  size: 12,
                }}
                query={swappedOutOfRangeQuery}
                facets={sampleFacets}
                categoryCountMap={buildCategoryCountMap(sampleFacets.categories)}
                siblingCategories={resolveSiblingCategories(
                  sampleLeafWithParent,
                  sampleFacets.categories,
                )}
              />
            </CartProvider>
          ),
        },
      ],
      {
        initialEntries: [
          "/categories/kinh-ram?minPrice=2000000&maxPrice=500000&page=9",
        ],
      },
    );

    render(<RouterProvider router={outOfRangeRouter} />);

    const hero = screen.getByTestId("category-hero");
    expect(hero).toHaveAttribute("data-layout", "compact");
    expect(within(hero).queryByRole("img")).not.toBeInTheDocument();

    expect(screen.getByRole("status")).toHaveTextContent(
      /Khoảng giá đã được tự động điều chỉnh/i,
    );
    expect(
      screen.getByText("Trang bạn yêu cầu vượt quá danh sách hiện có"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Quay về trang 1" }),
    ).toHaveAttribute(
      "href",
      "/categories/kinh-ram?minPrice=500000&maxPrice=2000000",
    );

    const sortSelect = screen.getByLabelText("Sắp xếp sản phẩm");
    await user.selectOptions(sortSelect, "minPrice,asc");
    await waitFor(() => {
      expect(outOfRangeRouter.state.location.pathname).toBe("/categories/kinh-ram");
      expect(outOfRangeRouter.state.location.search).toContain("sort=minPrice%2Casc");
    });
  });

  it("StorefrontCategoryDirectory chuyển sang flat grid khi đổi sort và hiển thị empty state mặc định không có nút Đặt lại bộ lọc", () => {
    const sortOnlyRouter = createMemoryRouter(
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
              query={{
                q: "",
                sort: "createdAt,desc",
                page: 1,
                apiPage: 0,
                size: 12,
              }}
              categoryCountMap={buildCategoryCountMap(sampleFacets.categories)}
              loadError={null}
            />
          ),
        },
      ],
      { initialEntries: ["/categories?sort=createdAt,desc"] },
    );

    render(<RouterProvider router={sortOnlyRouter} />);
    expect(
      screen.queryByTestId("category-grouped-showcase"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("category-flat-grid")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Đặt lại" })).toHaveAttribute(
      "href",
      "/categories",
    );

    cleanup();
    const emptyUnfilteredRouter = createMemoryRouter(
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
              tree={[]}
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

    render(<RouterProvider router={emptyUnfilteredRouter} />);
    expect(
      screen.getByText("Chưa có danh mục nào đang hiển thị"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Đặt lại bộ lọc" }),
    ).not.toBeInTheDocument();
  });
});

