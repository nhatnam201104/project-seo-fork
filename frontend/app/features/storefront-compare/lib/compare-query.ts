import type { MetaDescriptor } from "react-router";

export const MIN_COMPARE_ITEMS = 2;
export const MAX_COMPARE_ITEMS = 4;

export const DEFAULT_COMPARE_DESCRIPTION =
  "So sánh chi tiết từ 2 đến 4 mẫu gọng kính và kính mát chính hãng tại ProjectSale theo khoảng giá, chất liệu, kích thước, dáng mặt phù hợp và thời hạn bảo hành.";

const MAX_SLUG_LENGTH = 220;

function toSearchParams(input: URLSearchParams | URL): URLSearchParams {
  return input instanceof URL ? input.searchParams : input;
}

function normalizeSlugToken(raw: string): string {
  return raw.trim().toLowerCase().slice(0, MAX_SLUG_LENGTH);
}

export function normalizeCompareSlugs(rawValues: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of rawValues) {
    for (const part of raw.split(",")) {
      const normalized = normalizeSlugToken(part);
      if (!normalized || seen.has(normalized)) {
        continue;
      }
      seen.add(normalized);
      result.push(normalized);
      if (result.length >= MAX_COMPARE_ITEMS) {
        return result;
      }
    }
  }

  return result;
}

export function parseCompareSlugs(input: URLSearchParams | URL): string[] {
  const searchParams = toSearchParams(input);
  return normalizeCompareSlugs(searchParams.getAll("slugs"));
}

export function parseDiffOnly(input: URLSearchParams | URL): boolean {
  const searchParams = toSearchParams(input);
  const raw = searchParams.get("diffOnly")?.trim().toLowerCase() ?? "";
  return raw === "1" || raw === "true";
}

export function buildCompareHref(
  slugs: readonly string[],
  options?: { readonly diffOnly?: boolean },
): string {
  const normalized = normalizeCompareSlugs(slugs);
  if (normalized.length === 0) {
    return "/compare";
  }

  const encodedSlugs = normalized
    .map((slug) => encodeURIComponent(slug))
    .join(",");
  const suffix = options?.diffOnly ? "&diffOnly=1" : "";
  return `/compare?slugs=${encodedSlugs}${suffix}`;
}

export function addCompareSlug(
  currentSlugs: readonly string[],
  slug: string,
): string[] {
  const normalizedCurrent = normalizeCompareSlugs(currentSlugs);
  const candidate = normalizeSlugToken(slug);
  if (!candidate) {
    return normalizedCurrent;
  }
  if (
    normalizedCurrent.includes(candidate) ||
    normalizedCurrent.length >= MAX_COMPARE_ITEMS
  ) {
    return normalizedCurrent;
  }
  return [...normalizedCurrent, candidate];
}

export function removeCompareSlug(
  currentSlugs: readonly string[],
  slug: string,
): string[] {
  const normalizedCurrent = normalizeCompareSlugs(currentSlugs);
  const target = normalizeSlugToken(slug);
  if (!target) {
    return normalizedCurrent;
  }
  return normalizedCurrent.filter((item) => item !== target);
}

function truncateDescription(text: string, max = 160): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, max - 1).trimEnd()}…`;
}

export function buildCompareMeta(params: {
  readonly slugs: readonly string[];
  readonly itemNames?: readonly string[];
  readonly siteUrl: string;
}): MetaDescriptor[] {
  const { slugs, itemNames = [], siteUrl } = params;
  const cleanOrigin = siteUrl.replace(/\/+$/, "");
  const canonical = cleanOrigin ? `${cleanOrigin}/compare` : "/compare";
  const cleanNames = itemNames
    .map((name) => name.trim())
    .filter((name) => name.length > 0);

  let title: string;
  let description: string;

  if (cleanNames.length >= MIN_COMPARE_ITEMS) {
    const joined = cleanNames.join(" vs ");
    title =
      joined.length > 84
        ? `So sánh ${cleanNames.length} sản phẩm mắt kính — ProjectSale`
        : `So sánh ${joined} — ProjectSale`;
    description = truncateDescription(
      `So sánh thông số ${cleanNames.join(", ")} về khoảng giá, chất liệu, kích thước, dáng mặt phù hợp và chế độ bảo hành tại ProjectSale.`,
    );
  } else if (cleanNames.length === 1) {
    title = `So sánh ${cleanNames[0]} — Chọn thêm sản phẩm — ProjectSale`;
    description = DEFAULT_COMPARE_DESCRIPTION;
  } else {
    title = "So sánh sản phẩm mắt kính — ProjectSale";
    description = DEFAULT_COMPARE_DESCRIPTION;
  }

  const descriptors: MetaDescriptor[] = [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: canonical },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: canonical },
  ];

  if (slugs.length > 0) {
    descriptors.push({ name: "robots", content: "noindex, follow" });
  }

  return descriptors;
}
