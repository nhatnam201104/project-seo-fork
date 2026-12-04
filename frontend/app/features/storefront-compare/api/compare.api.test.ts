import { describe, expect, it, vi } from "vitest";
import type { ApiError, AxiosInstance } from "~/core/api";
import { fetchProductComparison } from "./compare.api";
import type { ComparePayload } from "./compare.types";

const SAMPLE_COMPARE_PAYLOAD: ComparePayload = {
  items: [
    {
      id: "11111111-1111-4111-8111-000000000001",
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
      face_tags: ["Mặt vuông", "Mặt trái xoan"],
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
      options: {
        color: ["Đen hổ phách"],
        size: ["48□20"],
        material: ["Acetate"],
        lens_option: ["Chỉ gọng"],
      },
    },
    {
      id: "11111111-1111-4111-8111-000000000002",
      slug: "gong-vuong-titanium",
      name: "Gọng kính vuông Titanium",
      thumbnail_url: "/landing/panel-boot-800.webp",
      min_price: 1_890_000,
      max_price: 1_890_000,
      gender: "MALE",
      has_lens: true,
      warranty_months: 24,
      rating_avg: 4.9,
      review_count: 9,
      in_stock: true,
      in_stock_variant_count: 1,
      total_variant_count: 2,
      face_tags: ["Mặt tròn"],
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
  ],
  highlights: {
    lowest_price_slug: "gong-tron-acetate",
    highest_rated_slug: "gong-vuong-titanium",
    longest_warranty_slug: "gong-vuong-titanium",
    differing_count: 2,
    total_attribute_count: 2,
  },
};

function mockClient(getImpl: ReturnType<typeof vi.fn>): AxiosInstance {
  return { get: getImpl } as unknown as AxiosInstance;
}

describe("fetchProductComparison", () => {
  it("validates payload with Zod and calls GET /products/compare?slugs=...", async () => {
    const get = vi.fn().mockResolvedValue({
      data: { error: null, data: SAMPLE_COMPARE_PAYLOAD, pagination: null },
    });

    const result = await fetchProductComparison(mockClient(get), [
      " GONG-TRON-ACETATE ",
      "gong-vuong-titanium",
    ]);

    expect(get).toHaveBeenCalledWith("/products/compare", {
      params: { slugs: "gong-tron-acetate,gong-vuong-titanium" },
      signal: undefined,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.items).toHaveLength(2);
      expect(result.data.highlights.lowest_price_slug).toBe("gong-tron-acetate");
    }
  });

  it("short-circuits with typed 400 validation error when fewer than 2 unique slugs", async () => {
    const get = vi.fn();
    const result = await fetchProductComparison(mockClient(get), [
      "gong-tron-acetate",
      "GONG-TRON-ACETATE",
    ]);

    expect(get).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      ok: false,
      status: 400,
      kind: "validation",
    });
  });

  it("returns typed 400 and 404 errors from backend API responses", async () => {
    const badReq: ApiError = {
      status: 400,
      message: "Cần chọn từ 2 đến 4 sản phẩm khác nhau để so sánh",
    };
    const res400 = await fetchProductComparison(
      mockClient(vi.fn().mockRejectedValue(badReq)),
      ["a", "b"],
    );
    expect(res400).toEqual({
      ok: false,
      status: 400,
      kind: "validation",
      message: "Cần chọn từ 2 đến 4 sản phẩm khác nhau để so sánh",
    });

    const notFound: ApiError = {
      status: 404,
      message: "Không tìm thấy sản phẩm",
    };
    const res404 = await fetchProductComparison(
      mockClient(vi.fn().mockRejectedValue(notFound)),
      ["a", "missing"],
    );
    expect(res404).toEqual({
      ok: false,
      status: 404,
      kind: "not_found",
      message: "Không tìm thấy sản phẩm",
    });
  });

  it("returns invalid_payload when attribute values length mismatches items length", async () => {
    const brokenPayload = {
      ...SAMPLE_COMPARE_PAYLOAD,
      attributes: [
        {
          key: "brand",
          label: "Thương hiệu",
          values: ["Atelier Mira"],
          differs: false,
        },
      ],
    };
    const get = vi.fn().mockResolvedValue({
      data: { error: null, data: brokenPayload, pagination: null },
    });

    const result = await fetchProductComparison(mockClient(get), ["a", "b"]);
    expect(result).toMatchObject({
      ok: false,
      status: 502,
      kind: "invalid_payload",
    });
  });
});
