package com.projectsale.api.product.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.projectsale.enums.StatusEnum;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class ProductResponse {

  private ProductResponse() {
  }

  public record BrandSummary(
      UUID id,
      String name,
      String slug) {
  }

  public record CategoryCrumb(
      UUID id,
      String name,
      String slug) {
  }

  public record CategorySummary(
      UUID id,
      String name,
      String slug) {
  }

  public record CategoryDetail(
      UUID id,
      String name,
      String slug,
      List<CategoryCrumb> breadcrumb) {
  }

  public record Options(
      List<String> color,
      List<String> size,
      List<String> material,
      @JsonProperty("lens_option") List<String> lensOption) {
  }

  public record ImageItem(
      UUID id,
      String url,
      String alt,
      @JsonProperty("sort_order") int sortOrder) {
  }

  public record VariantItem(
      UUID id,
      String sku,
      String color,
      String size,
      String material,
      @JsonProperty("lens_option") String lensOption,
      long price,
      @JsonProperty("in_stock") boolean inStock,
      @JsonProperty("stock_qty") @JsonInclude(JsonInclude.Include.NON_NULL) Integer stockQty) {
  }

  public record ColorSwatch(
      String color,
      @JsonProperty("image_url") String imageUrl,
      @JsonProperty("in_stock") boolean inStock) {
  }

  public record QuickVariant(
      UUID id,
      String sku,
      String color,
      String size,
      String material,
      @JsonProperty("lens_option") String lensOption,
      long price,
      @JsonProperty("in_stock") boolean inStock) {
  }

  public record Item(
      UUID id,
      String slug,
      String name,
      @JsonProperty("thumbnail_url") String thumbnailUrl,
      @JsonProperty("secondary_image_url") String secondaryImageUrl,
      @JsonProperty("min_price") long minPrice,
      String gender,
      @JsonProperty("has_lens") boolean hasLens,
      @JsonProperty("warranty_months") int warrantyMonths,
      @JsonProperty("rating_avg") BigDecimal ratingAvg,
      @JsonProperty("review_count") int reviewCount,
      @JsonProperty("in_stock") boolean inStock,
      @JsonProperty("variant_count") long variantCount,
      @JsonProperty("total_stock") @JsonInclude(JsonInclude.Include.NON_NULL) Long totalStock,
      StatusEnum status,
      BrandSummary brand,
      CategorySummary category,
      @JsonProperty("color_swatches") List<ColorSwatch> colorSwatches,
      @JsonProperty("quick_variants") List<QuickVariant> quickVariants,
      @JsonProperty("created_at") Instant createdAt,
      @JsonProperty("updated_at") Instant updatedAt) {
  }

  public record Detail(
      UUID id,
      String slug,
      String name,
      String description,
      @JsonProperty("min_price") long minPrice,
      String gender,
      @JsonProperty("has_lens") boolean hasLens,
      @JsonProperty("warranty_months") int warrantyMonths,
      @JsonProperty("rating_avg") BigDecimal ratingAvg,
      @JsonProperty("review_count") int reviewCount,
      @JsonProperty("thumbnail_url") String thumbnailUrl,
      @JsonProperty("face_tags") List<String> faceTags,
      @JsonProperty("meta_title") String metaTitle,
      @JsonProperty("meta_description") String metaDescription,
      @JsonProperty("og_image") String ogImage,
      StatusEnum status,
      BrandSummary brand,
      CategoryDetail category,
      Options options,
      List<ImageItem> images,
      List<VariantItem> variants,
      @JsonProperty("created_at") Instant createdAt,
      @JsonProperty("updated_at") Instant updatedAt) {
  }

  public record CategoryFacet(
      UUID id,
      String slug,
      String name,
      String path,
      int depth,
      long count) {
  }

  public record BrandFacet(
      UUID id,
      String slug,
      String name,
      long count) {
  }

  public record ValueFacet(
      String value,
      long count) {
  }

  public record PriceRangeFacet(
      long min,
      long max) {
  }

  public record StockFacet(
      @JsonProperty("in_stock_count") long inStockCount,
      @JsonProperty("out_of_stock_count") long outOfStockCount) {
  }

  public record Facets(
      List<CategoryFacet> categories,
      List<BrandFacet> brands,
      List<ValueFacet> colors,
      List<ValueFacet> materials,
      @JsonProperty("face_tags") List<ValueFacet> faceTags,
      List<ValueFacet> genders,
      @JsonProperty("price_range") PriceRangeFacet priceRange,
      StockFacet stock) {
  }

  public record ReviewAuthor(
      UUID id,
      @JsonProperty("full_name") String fullName) {
  }

  public record ReviewItem(
      UUID id,
      int rating,
      String content,
      @JsonProperty("created_at") Instant createdAt,
      ReviewAuthor user) {
  }

  public record ReviewsPayload(
      @JsonProperty("rating_avg") BigDecimal ratingAvg,
      @JsonProperty("total_reviews") long totalReviews,
      @JsonProperty("star_counts") Map<String, Long> starCounts,
      List<ReviewItem> items) {
  }

  public record CompareItem(
      UUID id,
      String slug,
      String name,
      @JsonProperty("thumbnail_url") String thumbnailUrl,
      @JsonProperty("min_price") long minPrice,
      @JsonProperty("max_price") long maxPrice,
      String gender,
      @JsonProperty("has_lens") boolean hasLens,
      @JsonProperty("warranty_months") int warrantyMonths,
      @JsonProperty("rating_avg") BigDecimal ratingAvg,
      @JsonProperty("review_count") int reviewCount,
      @JsonProperty("in_stock") boolean inStock,
      @JsonProperty("in_stock_variant_count") int inStockVariantCount,
      @JsonProperty("total_variant_count") int totalVariantCount,
      @JsonProperty("face_tags") List<String> faceTags,
      BrandSummary brand,
      CategorySummary category,
      Options options) {
  }

  public record CompareAttributeRow(
      String key,
      String label,
      List<String> values,
      boolean differs) {
  }

  public record CompareHighlights(
      @JsonProperty("lowest_price_slug") String lowestPriceSlug,
      @JsonProperty("highest_rated_slug") String highestRatedSlug,
      @JsonProperty("longest_warranty_slug") String longestWarrantySlug,
      @JsonProperty("differing_count") int differingCount,
      @JsonProperty("total_attribute_count") int totalAttributeCount) {
  }

  public record ComparePayload(
      List<CompareItem> items,
      List<CompareAttributeRow> attributes,
      CompareHighlights highlights) {
  }
}
