import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.API_BASE_URL = "http://localhost:8081/api/v1";
  process.env.SESSION_SECRET = "test-session-secret-at-least-32-characters";
});

import * as adminProductApi from "~/features/admin-products/api/product.api";
import type { ProductListItem } from "~/features/admin-products/api/product.types";
import * as productApi from "~/features/product/api/product.api";
import { PRODUCT_FIXTURES } from "~/features/product/api/product.fixture";
import * as httpServer from "~/lib/http.server";
import CompareRoute, {
  loader as compareLoader,
  meta as compareMeta,
} from "~/routes/compare";
import * as compareApi from "./api/compare.api";
import type { ComparePayload } from "./api/compare.types";

type RouteProps = ComponentProps<typeof CompareRoute>;
type RouteData = RouteProps["loaderData"];

const SUGGESTIONS: ProductListItem[] = [
  {
    id: "11111111-1111-4111-8111-000000000001",
    slug: "gong-tron-acetate",
    name: "Gọng kính tròn Acetate",
    thumbnail_url: "/landing/panel-shell-800.webp",
    secondary_image_url: null,
    color_swatches: [],
    quick_variants: [],
    min_price: 1_290_000,
    gender: "UNISEX",
    has_lens: false,
    warranty_months: 12,
    rating_avg: 4.8,
    review_count: 5,
    in_stock: true,
    variant_count: 3,
    status: "ACTIVE",
    brand: {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-000000000001",
      name: "Atelier Mira",
      slug: "atelier-mira",
    },
    category: {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000011",
      name: "Gọng kính tròn",
      slug: "gong-kinh-tron",
    },
    created_at: null,
    updated_at: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000002",
    slug: "gong-vuong-titanium",
    name: "Gọng kính vuông Titanium",
    thumbnail_url: "/landing/panel-boot-800.webp",
    secondary_image_url: null,
    color_swatches: [],
    quick_variants: [],
    min_price: 1_890_000,
    gender: "MALE",
    has_lens: true,
    warranty_months: 24,
    rating_avg: 4.9,
    review_count: 10,
    in_stock: true,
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
    created_at: null,
    updated_at: null,
  },
  {
    id: "11111111-1111-4111-8111-000000000003",
    slug: "kinh-ram-uv400",
    name: "Kính râm UV400 Polarized",
    thumbnail_url: "/landing/hero-800.webp",
    secondary_image_url: null,
    color_swatches: [],
    quick_variants: [],
    min_price: 2_190_000,
    gender: "UNISEX",
    has_lens: true,
    warranty_months: 12,
    rating_avg: 4.6,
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
      id: "bbbbbbbb-bbbb-4bbb-8bbb-000000000013",
      name: "Kính râm",
      slug: "kinh-ram",
    },
    created_at: null,
    updated_at: null,
  },
];

const SAMPLE_PAYLOAD: ComparePayload = {
  items: [
    {
      id: SUGGESTIONS[0]!.id,
      slug: "gong-tron-acetate",
      name: "Gọng kính tròn Acetate",
      thumbnail_url: "/landing/panel-shell-800.webp",
      min_price: 1_290_000,
      max_price: 1_590_000,
      gender: "UNISEX",
      has_lens: false,
      warranty_months: 12,
      rating_avg: 4.8,
      review_count: 5,
      in_stock: true,
      in_stock_variant_count: 2,
      total_variant_count: 3,
      face_tags: ["Mặt vuông"],
      brand: SUGGESTIONS[0]!.brand,
      category: SUGGESTIONS[0]!.category,
      options: {
        color: ["Đen"],
        size: ["48□20"],
        material: ["Acetate"],
        lens_option: ["Chỉ gọng"],
      },
    },
    {
      id: SUGGESTIONS[1]!.id,
      slug: "gong-vuong-titanium",
      name: "Gọng kính vuông Titanium",
      thumbnail_url: "/landing/panel-boot-800.webp",
      min_price: 1_890_000,
      max_price: 1_890_000,
      gender: "MALE",
      has_lens: true,
      warranty_months: 24,
      rating_avg: 4.9,
      review_count: 10,
      in_stock: true,
      in_stock_variant_count: 1,
      total_variant_count: 2,
      face_tags: ["Mặt tròn"],
      brand: SUGGESTIONS[1]!.brand,
      category: SUGGESTIONS[1]!.category,
      options: {
        color: ["Bạc"],
        size: ["52□18"],
        material: ["Titanium"],
        lens_option: ["Tròng chống ánh sáng xanh"],
      },
    },
  ],
  attributes: [
    {
      key: "price_range",
      label: "Khoảng giá",
      values: ["1.290.000 ₫ – 1.590.000 ₫", "1.890.000 ₫"],
      differs: true,
    },
    {
      key: "brand",
      label: "Thương hiệu",
      values: ["Atelier Mira", "Kuro Optics"],
      differs: true,
    },
    {
      key: "gender",
      label: "Giới tính",
      values: ["Unisex", "Unisex"],
      differs: false,
    },
  ],
  highlights: {
    lowest_price_slug: "gong-tron-acetate",
    highest_rated_slug: "gong-vuong-titanium",
    longest_warranty_slug: "gong-vuong-titanium",
    differing_count: 2,
    total_attribute_count: 3,
  },
};

function renderCompare(loaderData: RouteData, initialUrl = "/compare") {
  const props = { loaderData } as unknown as RouteProps;
  return render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <CompareRoute {...props} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(httpServer, "createPublicServerApi").mockReturnValue({} as never);
});

afterEach(() => {
  cleanup();
});

describe("/compare SSR loader and UI", () => {
  it("loads catalog suggestions in 0-slug empty state and emits indexable canonical meta", async () => {
    vi.spyOn(adminProductApi, "listProducts").mockResolvedValue({
      content: SUGGESTIONS,
      number: 0,
      size: 8,
      totalElements: 3,
      totalPages: 1,
    });

    const data = await compareLoader({
      request: new Request("https://projectsale.vn/compare"),
      context: {},
      params: {},
    } as never);

    expect(data.slugs).toEqual([]);
    expect(data.comparison).toBeNull();
    expect(data.suggestions).toHaveLength(3);

    const meta = compareMeta({ loaderData: data } as never);
    expect(meta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/compare",
    });
    expect(meta).not.toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });

    renderCompare(data, "/compare");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("link", { name: "So sánh nhanh 2 mẫu tiêu biểu" }),
    ).toHaveAttribute(
      "href",
      "/compare?slugs=gong-tron-acetate,gong-vuong-titanium",
    );
    expect(
      screen.getByRole("link", {
        name: "Chọn Gọng kính tròn Acetate để so sánh",
      }),
    ).toHaveAttribute("href", "/compare?slugs=gong-tron-acetate");
  });

  it("keeps 1 selected product and pairs quick-add suggestions in 1 click", async () => {
    vi.spyOn(productApi, "getProductDetail").mockResolvedValue(
      PRODUCT_FIXTURES[0]!,
    );
    vi.spyOn(adminProductApi, "listProducts").mockResolvedValue({
      content: SUGGESTIONS,
      number: 0,
      size: 8,
      totalElements: 3,
      totalPages: 1,
    });

    const data = await compareLoader({
      request: new Request(
        "https://projectsale.vn/compare?slugs=gong-tron-acetate",
      ),
      context: {},
      params: {},
    } as never);

    expect(data.slugs).toEqual(["gong-tron-acetate"]);
    expect(data.suggestions.map((item) => item.slug)).toEqual([
      "gong-vuong-titanium",
      "kinh-ram-uv400",
    ]);

    renderCompare(data, "/compare?slugs=gong-tron-acetate");
    expect(
      screen.getByRole("region", { name: "Sản phẩm đang chọn để so sánh" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", {
        name: "So sánh cùng Gọng kính vuông Titanium",
      }),
    ).toHaveAttribute(
      "href",
      "/compare?slugs=gong-tron-acetate,gong-vuong-titanium",
    );
  });

  it("renders comparison matrix with highlights, remove links, and diffOnly=1 filtering", async () => {
    vi.spyOn(compareApi, "fetchProductComparison").mockResolvedValue({
      ok: true,
      data: SAMPLE_PAYLOAD,
    });
    vi.spyOn(adminProductApi, "listProducts").mockResolvedValue({
      content: SUGGESTIONS,
      number: 0,
      size: 8,
      totalElements: 3,
      totalPages: 1,
    });

    const allRowsData = await compareLoader({
      request: new Request(
        "https://projectsale.vn/compare?slugs=gong-tron-acetate,gong-vuong-titanium",
      ),
      context: {},
      params: {},
    } as never);

    const meta = compareMeta({ loaderData: allRowsData } as never);
    expect(meta).toContainEqual({ name: "robots", content: "noindex, follow" });

    const firstRender = renderCompare(
      allRowsData,
      "/compare?slugs=gong-tron-acetate,gong-vuong-titanium",
    );

    expect(screen.getByText("Giá tốt nhất")).toBeInTheDocument();
    expect(screen.getByText("Đánh giá cao nhất")).toBeInTheDocument();
    expect(screen.getByText("Bảo hành dài nhất")).toBeInTheDocument();
    expect(screen.getByText("Khoảng giá")).toBeInTheDocument();
    expect(screen.getByText("Thương hiệu")).toBeInTheDocument();
    expect(screen.getByText("Giới tính")).toBeInTheDocument();

    const diffToggle = screen.getByRole("link", {
      name: "Chỉ hiện điểm khác biệt (2/3)",
    });
    expect(diffToggle).toHaveAttribute(
      "href",
      "/compare?slugs=gong-tron-acetate,gong-vuong-titanium&diffOnly=1",
    );

    expect(
      screen.getByRole("link", {
        name: "Bỏ Gọng kính tròn Acetate khỏi so sánh",
      }),
    ).toHaveAttribute("href", "/compare?slugs=gong-vuong-titanium");

    expect(
      screen.getByRole("link", {
        name: "Thêm Kính râm UV400 Polarized vào so sánh",
      }),
    ).toHaveAttribute(
      "href",
      "/compare?slugs=gong-tron-acetate,gong-vuong-titanium,kinh-ram-uv400",
    );

    firstRender.unmount();

    const diffOnlyData = await compareLoader({
      request: new Request(
        "https://projectsale.vn/compare?slugs=gong-tron-acetate,gong-vuong-titanium&diffOnly=1",
      ),
      context: {},
      params: {},
    } as never);

    renderCompare(
      diffOnlyData,
      "/compare?slugs=gong-tron-acetate,gong-vuong-titanium&diffOnly=1",
    );

    const table = screen.getByRole("table");
    expect(within(table).getByText("Khoảng giá")).toBeInTheDocument();
    expect(within(table).getByText("Thương hiệu")).toBeInTheDocument();
    expect(within(table).queryByText("Giới tính")).not.toBeInTheDocument();
  });

  it("renders graceful error state with recovery suggestions when backend returns 404", async () => {
    vi.spyOn(compareApi, "fetchProductComparison").mockResolvedValue({
      ok: false,
      status: 404,
      kind: "not_found",
      message: "Không tìm thấy sản phẩm",
    });
    vi.spyOn(adminProductApi, "listProducts").mockResolvedValue({
      content: SUGGESTIONS,
      number: 0,
      size: 8,
      totalElements: 3,
      totalPages: 1,
    });

    const data = await compareLoader({
      request: new Request(
        "https://projectsale.vn/compare?slugs=gong-tron-acetate,non-existent",
      ),
      context: {},
      params: {},
    } as never);

    expect(data.comparison).toBeNull();
    expect(data.compareError).toBe("Không tìm thấy sản phẩm");
    expect(data.suggestions).toHaveLength(3);

    renderCompare(
      data,
      "/compare?slugs=gong-tron-acetate,non-existent",
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Không tìm thấy sản phẩm",
    );
    expect(
      screen.getByRole("link", { name: "Đặt lại so sánh" }),
    ).toHaveAttribute("href", "/compare");
  });

  it("keeps storefront-compare.css isolated with zero :root overrides", () => {
    const css = readFileSync(
      resolve(__dirname, "styles/storefront-compare.css"),
      "utf-8",
    );
    expect(css).not.toMatch(/:root\s*\{/);
    expect(css).toContain("overflow-x: auto");
  });
});
