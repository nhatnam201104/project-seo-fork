import { describe, expect, it } from "vitest";
import {
  addCompareSlug,
  buildCompareHref,
  buildCompareMeta,
  MAX_COMPARE_ITEMS,
  MIN_COMPARE_ITEMS,
  parseCompareSlugs,
  parseDiffOnly,
  removeCompareSlug,
} from "./compare-query";

describe("compare-query helpers", () => {
  it("parses comma-separated and repeated slugs, normalizes, deduplicates, and caps at 4", () => {
    expect(MIN_COMPARE_ITEMS).toBe(2);
    expect(MAX_COMPARE_ITEMS).toBe(4);

    const params = new URLSearchParams();
    params.append("slugs", "  Gong-A , gong-b ");
    params.append("slugs", "GONG-A");
    params.append("slugs", " , gong-c,gong-d,gong-e");

    expect(parseCompareSlugs(params)).toEqual([
      "gong-a",
      "gong-b",
      "gong-c",
      "gong-d",
    ]);

    expect(
      parseCompareSlugs(new URL("https://projectsale.vn/compare?slugs= , ")),
    ).toEqual([]);
  });

  it("parses diffOnly for 1 and true and rejects other values", () => {
    expect(parseDiffOnly(new URLSearchParams("diffOnly=1"))).toBe(true);
    expect(parseDiffOnly(new URLSearchParams("diffOnly=true"))).toBe(true);
    expect(parseDiffOnly(new URLSearchParams("diffOnly=TRUE"))).toBe(true);
    expect(parseDiffOnly(new URLSearchParams("diffOnly=0"))).toBe(false);
    expect(parseDiffOnly(new URLSearchParams("diffOnly=false"))).toBe(false);
    expect(parseDiffOnly(new URLSearchParams())).toBe(false);
  });

  it("adds and removes slugs cleanly while enforcing dedup and max-4 cap", () => {
    expect(addCompareSlug(["a", "b"], "C")).toEqual(["a", "b", "c"]);
    expect(addCompareSlug(["a", "b"], "A")).toEqual(["a", "b"]);
    expect(addCompareSlug(["a", "b", "c", "d"], "e")).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(addCompareSlug(["a"], "   ")).toEqual(["a"]);

    expect(removeCompareSlug(["a", "b", "c"], "B")).toEqual(["a", "c"]);
    expect(removeCompareSlug(["a"], "a")).toEqual([]);
  });

  it("builds deterministic compare hrefs with optional diffOnly", () => {
    expect(buildCompareHref([])).toBe("/compare");
    expect(buildCompareHref([], { diffOnly: true })).toBe("/compare");
    expect(buildCompareHref(["Gong-A", "gong-b", "gong-a"])).toBe(
      "/compare?slugs=gong-a,gong-b",
    );
    expect(buildCompareHref(["a", "b"], { diffOnly: true })).toBe(
      "/compare?slugs=a,b&diffOnly=1",
    );
  });

  it("builds SEO meta with canonical /compare and noindex, follow when slugs are non-empty", () => {
    const emptyMeta = buildCompareMeta({
      slugs: [],
      siteUrl: "https://projectsale.vn/",
    });
    expect(emptyMeta).toContainEqual({
      title: "So sánh sản phẩm mắt kính — ProjectSale",
    });
    expect(emptyMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/compare",
    });
    expect(emptyMeta).not.toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });

    const activeMeta = buildCompareMeta({
      slugs: ["gong-tron", "gong-vuong"],
      itemNames: ["Gọng tròn Acetate", "Gọng vuông Titanium"],
      siteUrl: "https://projectsale.vn",
    });
    expect(activeMeta).toContainEqual({
      title: "So sánh Gọng tròn Acetate vs Gọng vuông Titanium — ProjectSale",
    });
    expect(activeMeta).toContainEqual({
      tagName: "link",
      rel: "canonical",
      href: "https://projectsale.vn/compare",
    });
    expect(activeMeta).toContainEqual({
      name: "robots",
      content: "noindex, follow",
    });
  });
});
