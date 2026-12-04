import { z } from "zod";

const idSchema = z.string().trim().min(1);
const slugSchema = z.string().trim().min(1).max(220);
const nameSchema = z.string().trim().min(1);
const dongSchema = z.number().int().nonnegative();
const ratingSchema = z.number().min(0).max(5);

export const compareBrandSummarySchema = z.object({
  id: idSchema,
  name: nameSchema,
  slug: slugSchema,
});

export const compareCategorySummarySchema = z.object({
  id: idSchema,
  name: nameSchema,
  slug: slugSchema,
});

export const compareOptionsSchema = z.object({
  color: z.array(nameSchema),
  size: z.array(nameSchema),
  material: z.array(nameSchema),
  lens_option: z.array(nameSchema),
});

export const compareItemSchema = z.object({
  id: idSchema,
  slug: slugSchema,
  name: z.string().trim().min(1).max(200),
  thumbnail_url: z.string().nullable(),
  min_price: dongSchema,
  max_price: dongSchema,
  gender: z.string().nullable(),
  has_lens: z.boolean(),
  warranty_months: z.number().int().nonnegative(),
  rating_avg: ratingSchema,
  review_count: z.number().int().nonnegative(),
  in_stock: z.boolean(),
  in_stock_variant_count: z.number().int().nonnegative(),
  total_variant_count: z.number().int().nonnegative(),
  face_tags: z.array(nameSchema),
  brand: compareBrandSummarySchema,
  category: compareCategorySummarySchema,
  options: compareOptionsSchema,
});

export const compareAttributeRowSchema = z.object({
  key: z.string().trim().min(1),
  label: z.string().trim().min(1),
  values: z.array(z.string()),
  differs: z.boolean(),
});

export const compareHighlightsSchema = z.object({
  lowest_price_slug: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  highest_rated_slug: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  longest_warranty_slug: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .transform((value) => value ?? null),
  differing_count: z.number().int().nonnegative(),
  total_attribute_count: z.number().int().nonnegative(),
});

export const comparePayloadSchema = z
  .object({
    items: z.array(compareItemSchema).min(2).max(4),
    attributes: z.array(compareAttributeRowSchema),
    highlights: compareHighlightsSchema,
  })
  .superRefine((payload, ctx) => {
    const itemCount = payload.items.length;
    payload.attributes.forEach((row, index) => {
      if (row.values.length !== itemCount) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["attributes", index, "values"],
          message: `Expected ${itemCount} values for attribute "${row.key}"`,
        });
      }
    });
  });
