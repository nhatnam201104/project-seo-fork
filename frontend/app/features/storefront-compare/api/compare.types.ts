import type { z } from "zod";
import type {
  compareAttributeRowSchema,
  compareBrandSummarySchema,
  compareCategorySummarySchema,
  compareHighlightsSchema,
  compareItemSchema,
  compareOptionsSchema,
  comparePayloadSchema,
} from "../validation/compare.schema";

export type CompareBrandSummary = z.infer<typeof compareBrandSummarySchema>;
export type CompareCategorySummary = z.infer<typeof compareCategorySummarySchema>;
export type CompareOptions = z.infer<typeof compareOptionsSchema>;
export type CompareItem = z.infer<typeof compareItemSchema>;
export type CompareAttributeRow = z.infer<typeof compareAttributeRowSchema>;
export type CompareHighlights = z.infer<typeof compareHighlightsSchema>;
export type ComparePayload = z.infer<typeof comparePayloadSchema>;

export type CompareFetchErrorKind =
  | "validation"
  | "not_found"
  | "server"
  | "invalid_payload";

export type CompareFetchResult =
  | {
      readonly ok: true;
      readonly data: ComparePayload;
    }
  | {
      readonly ok: false;
      readonly status: number;
      readonly kind: CompareFetchErrorKind;
      readonly message: string;
    };
