import axios from "axios";
import type { ApiEnvelope } from "./api-response";

/**
 * Lỗi chuẩn hoá của ứng dụng. Component / service / route chỉ làm việc với
 * `ApiError`, KHÔNG phụ thuộc trực tiếp vào `AxiosError`.
 *
 * Shape bám theo envelope lỗi backend:
 *   { error: { message, detailMessage? }, data: null, pagination: null }
 *
 * `correlationId` đọc từ response header `X-Correlation-Id` (không nằm trong body).
 */
export type ApiError = {
  status: number;
  message: string;
  /** Chi tiết kỹ thuật tuỳ chọn từ backend (vd: lỗi từng field gộp lại). */
  detailMessage?: string;
  correlationId?: string;
  retryAfter?: number;
  /**
   * `true` khi response không mang thông điệp từ envelope lỗi của backend
   * (vd: 404/405 trần do endpoint chưa tồn tại) và `message` chỉ là chuỗi mặc định phía client.
   */
  bare?: boolean;
  aborted?: boolean;
  cause?: unknown;
};

function detectAbortError(
  error: unknown,
  signal?: AbortSignal,
  depth = 0,
): boolean {
  if (signal?.aborted) {
    return true;
  }
  if (depth > 3) {
    return false;
  }
  if (axios.isCancel(error)) {
    return true;
  }
  if (axios.isAxiosError(error) && error.code === "ERR_CANCELED") {
    return true;
  }
  if (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "CanceledError")
  ) {
    return true;
  }
  if (typeof error === "object" && error !== null) {
    if ("aborted" in error && error.aborted === true) {
      return true;
    }
    if ("code" in error && error.code === "ERR_CANCELED") {
      return true;
    }
    if (
      "name" in error &&
      (error.name === "AbortError" || error.name === "CanceledError")
    ) {
      return true;
    }
    if ("cause" in error && error.cause !== undefined) {
      return detectAbortError(error.cause, undefined, depth + 1);
    }
  }
  return false;
}

export function isAbortError(error: unknown, signal?: AbortSignal): boolean {
  return detectAbortError(error, signal, 0);
}

export function createAbortError(cause?: unknown): DOMException {
  if (cause instanceof DOMException && cause.name === "AbortError") {
    return cause;
  }
  return new DOMException("Yêu cầu đã bị huỷ.", "AbortError");
}

export function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value
  );
}

/** Chuyển bất kỳ lỗi nào (Axios / network / timeout / abort) về ApiError. */
export function mapAxiosError(error: unknown): ApiError {
  // Retried requests may already have passed through the response interceptor.
  if (isApiError(error) && !axios.isAxiosError(error)) return error;
  if (isAbortError(error)) {
    return {
      status: 0,
      message: "Yêu cầu đã bị huỷ.",
      aborted: true,
      cause: error,
    };
  }

  if (!axios.isAxiosError(error)) {
    return {
      status: 0,
      message: "Đã xảy ra lỗi không xác định.",
      cause: error,
    };
  }

  if (error.code === "ECONNABORTED") {
    return { status: 0, message: "Yêu cầu quá thời gian chờ.", cause: error };
  }

  if (!error.response) {
    return {
      status: 0,
      message: "Không thể kết nối đến máy chủ.",
      cause: error,
    };
  }

  const envelope = (error.response.data ?? {}) as Partial<ApiEnvelope<unknown>> & { message?: string; retryAfter?: number };
  const retryHeader = Number(error.response.headers?.["retry-after"] ?? envelope.retryAfter);
  const correlationId = error.response.headers?.["x-correlation-id"] as
    | string
    | undefined;

  const serverMessage = envelope.error?.message ?? envelope.message;
  const hasServerMessage = typeof serverMessage === "string" && serverMessage.trim() !== "";

  return {
    status: error.response.status,
    message: hasServerMessage ? serverMessage : defaultMessageFor(error.response.status),
    bare: hasServerMessage ? undefined : true,
    detailMessage: envelope.error?.detailMessage,
    correlationId,
    retryAfter: Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : undefined,
    cause: error,
  };
}

function defaultMessageFor(status: number): string {
  switch (status) {
    case 400:
      return "Dữ liệu không hợp lệ.";
    case 401:
      return "Bạn cần đăng nhập để tiếp tục.";
    case 403:
      return "Bạn không có quyền thực hiện thao tác này.";
    case 404:
      return "Không tìm thấy tài nguyên.";
    case 409:
      return "Dữ liệu bị xung đột.";
    case 422:
      return "Yêu cầu không thể xử lý.";
    case 429:
      return "Bạn thao tác quá nhanh, vui lòng thử lại sau.";
    default:
      return status >= 500 ? "Lỗi hệ thống, vui lòng thử lại sau." : "Yêu cầu thất bại.";
  }
}
