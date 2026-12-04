import {
  isApiError,
  rethrowIfAborted,
  unwrapData,
  type ApiEnvelope,
  type AxiosInstance,
} from "~/core/api";
import { PRODUCT_ENDPOINTS } from "~/features/admin-products/api/product.endpoints";
import {
  MAX_COMPARE_ITEMS,
  MIN_COMPARE_ITEMS,
  normalizeCompareSlugs,
} from "../lib/compare-query";
import { comparePayloadSchema } from "../validation/compare.schema";
import type { CompareFetchResult } from "./compare.types";

export type FetchProductComparisonOptions = {
  readonly signal?: AbortSignal;
};

export async function fetchProductComparison(
  client: AxiosInstance,
  slugs: readonly string[],
  options: FetchProductComparisonOptions = {},
): Promise<CompareFetchResult> {
  const normalized = normalizeCompareSlugs(slugs);
  if (
    normalized.length < MIN_COMPARE_ITEMS ||
    normalized.length > MAX_COMPARE_ITEMS
  ) {
    return {
      ok: false,
      status: 400,
      kind: "validation",
      message: "Cần chọn từ 2 đến 4 sản phẩm khác nhau để so sánh.",
    };
  }

  try {
    const res = await client.get<ApiEnvelope<unknown>>(
      PRODUCT_ENDPOINTS.compare,
      {
        params: { slugs: normalized.join(",") },
        signal: options.signal,
      },
    );
    const raw = unwrapData(res.data);
    const parsed = comparePayloadSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        status: 502,
        kind: "invalid_payload",
        message: "Dữ liệu so sánh từ hệ thống không hợp lệ. Vui lòng thử lại.",
      };
    }

    return {
      ok: true,
      data: parsed.data,
    };
  } catch (error) {
    rethrowIfAborted(error, options.signal);

    if (isApiError(error)) {
      if (error.status === 400) {
        return {
          ok: false,
          status: 400,
          kind: "validation",
          message:
            error.message ||
            "Cần chọn từ 2 đến 4 sản phẩm khác nhau để so sánh.",
        };
      }
      if (error.status === 404) {
        return {
          ok: false,
          status: 404,
          kind: "not_found",
          message:
            error.message ||
            "Một hoặc nhiều sản phẩm đã chọn không tồn tại hoặc đã ngừng kinh doanh.",
        };
      }
      return {
        ok: false,
        status: error.status || 503,
        kind: "server",
        message:
          error.message ||
          "Hệ thống đang bận khi tải bảng so sánh. Vui lòng thử lại sau giây lát.",
      };
    }

    return {
      ok: false,
      status: 503,
      kind: "server",
      message:
        "Không thể kết nối máy chủ để tải bảng so sánh. Vui lòng thử lại sau.",
    };
  }
}
