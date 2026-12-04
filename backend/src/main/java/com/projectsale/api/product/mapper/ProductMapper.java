package com.projectsale.api.product.mapper;

import com.projectsale.api.product.dto.ProductResponse;
import com.projectsale.entity.Brand;
import com.projectsale.entity.Category;
import com.projectsale.entity.Product;
import com.projectsale.entity.ProductImage;
import com.projectsale.entity.ProductVariant;
import com.projectsale.entity.Review;
import com.projectsale.entity.User;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;

@Component
public class ProductMapper {

  private static final BigDecimal ZERO_RATING = BigDecimal.ZERO.setScale(1, RoundingMode.HALF_UP);

  public ProductResponse.Item toItem(
      Product product,
      List<ProductVariant> variants,
      List<ProductImage> images,
      boolean admin) {
    Brand brand = product.getBrand();
    Category category = product.getCategory();
    List<ProductVariant> safeVariants = variants == null ? List.of() : variants;
    List<ProductImage> safeImages = images == null ? List.of() : images;

    long variantCount = safeVariants.size();
    long totalStock = 0L;
    for (ProductVariant variant : safeVariants) {
      totalStock += Math.max(0, variant.getStockQty());
    }

    String secondaryImageUrl = resolveSecondaryImageUrl(product.getThumbnailUrl(), safeImages);
    List<ProductResponse.ColorSwatch> colorSwatches =
        buildColorSwatches(product.getThumbnailUrl(), safeVariants, safeImages);
    List<ProductResponse.QuickVariant> quickVariants = safeVariants.stream()
        .map(variant -> new ProductResponse.QuickVariant(
            variant.getPublicId(),
            variant.getSku(),
            variant.getColor(),
            variant.getSize(),
            variant.getMaterial(),
            variant.getLensOption(),
            toPriceLong(variant.getPrice()),
            variant.getStockQty() > 0))
        .toList();

    return new ProductResponse.Item(
        product.getPublicId(),
        product.getSlug(),
        product.getName(),
        product.getThumbnailUrl(),
        secondaryImageUrl,
        toPriceLong(product.getMinPrice()),
        product.getGender(),
        product.isHasLens(),
        product.getWarrantyMonths() == null ? 0 : product.getWarrantyMonths(),
        product.getRatingAvg() == null ? ZERO_RATING : product.getRatingAvg(),
        product.getReviewCount(),
        totalStock > 0,
        variantCount,
        admin ? totalStock : null,
        product.getStatus(),
        new ProductResponse.BrandSummary(brand.getPublicId(), brand.getName(), brand.getSlug()),
        new ProductResponse.CategorySummary(
            category.getPublicId(), category.getName(), category.getSlug()),
        colorSwatches,
        quickVariants,
        product.getCreatedAt(),
        product.getUpdatedAt());
  }

  public ProductResponse.ReviewItem toReviewItem(Review review) {
    User user = review.getUser();
    ProductResponse.ReviewAuthor author = user == null
        ? null
        : new ProductResponse.ReviewAuthor(user.getPublicId(), user.getFullName());
    return new ProductResponse.ReviewItem(
        review.getPublicId(),
        review.getRating(),
        review.getContent(),
        review.getCreatedAt(),
        author);
  }

  public ProductResponse.CategoryCrumb toCategoryCrumb(Category category) {
    return new ProductResponse.CategoryCrumb(
        category.getPublicId(),
        category.getName(),
        category.getSlug());
  }

  public ProductResponse.CompareItem toCompareItem(
      Product product,
      List<ProductVariant> variants,
      List<String> faceTags,
      String resolvedThumbnailUrl) {
    Brand brand = product.getBrand();
    Category category = product.getCategory();
    List<ProductVariant> safeVariants = variants == null ? List.of() : variants;

    int totalVariantCount = safeVariants.size();
    int inStockVariantCount = 0;
    long minPrice = Long.MAX_VALUE;
    long maxPrice = Long.MIN_VALUE;

    for (ProductVariant variant : safeVariants) {
      if (variant.getStockQty() > 0) {
        inStockVariantCount++;
      }
      long price = toPriceLong(variant.getPrice());
      if (price < minPrice) {
        minPrice = price;
      }
      if (price > maxPrice) {
        maxPrice = price;
      }
    }

    if (safeVariants.isEmpty()) {
      long fallbackPrice = toPriceLong(product.getMinPrice());
      minPrice = fallbackPrice;
      maxPrice = fallbackPrice;
    }

    List<String> safeFaceTags = faceTags == null
        ? List.of()
        : faceTags.stream()
            .filter(tag -> tag != null && !tag.isBlank())
            .map(String::trim)
            .distinct()
            .toList();

    String thumbnail = resolvedThumbnailUrl != null && !resolvedThumbnailUrl.isBlank()
        ? resolvedThumbnailUrl.trim()
        : product.getThumbnailUrl();

    return new ProductResponse.CompareItem(
        product.getPublicId(),
        product.getSlug(),
        product.getName(),
        thumbnail,
        minPrice,
        maxPrice,
        product.getGender(),
        product.isHasLens(),
        product.getWarrantyMonths() == null ? 0 : product.getWarrantyMonths(),
        product.getRatingAvg() == null ? ZERO_RATING : product.getRatingAvg(),
        product.getReviewCount(),
        inStockVariantCount > 0,
        inStockVariantCount,
        totalVariantCount,
        safeFaceTags,
        new ProductResponse.BrandSummary(brand.getPublicId(), brand.getName(), brand.getSlug()),
        new ProductResponse.CategorySummary(
            category.getPublicId(), category.getName(), category.getSlug()),
        extractOptions(safeVariants));
  }

  public ProductResponse.Detail toDetail(
      Product product,
      List<ProductResponse.CategoryCrumb> breadcrumb,
      List<String> faceTags,
      List<ProductImage> images,
      List<ProductVariant> variants,
      boolean admin) {
    Brand brand = product.getBrand();
    Category category = product.getCategory();
    List<ProductImage> safeImages = images == null ? List.of() : images;
    List<ProductVariant> safeVariants = variants == null ? List.of() : variants;
    List<ProductResponse.ImageItem> imageItems = safeImages.stream()
        .map(image -> new ProductResponse.ImageItem(
            image.getPublicId(),
            image.getUrl(),
            image.getAlt(),
            image.getSortOrder()))
        .toList();
    List<ProductResponse.VariantItem> variantItems = safeVariants.stream()
        .map(variant -> new ProductResponse.VariantItem(
            variant.getPublicId(),
            variant.getSku(),
            variant.getColor(),
            variant.getSize(),
            variant.getMaterial(),
            variant.getLensOption(),
            toPriceLong(variant.getPrice()),
            variant.getStockQty() > 0,
            admin ? variant.getStockQty() : null))
        .toList();

    return new ProductResponse.Detail(
        product.getPublicId(),
        product.getSlug(),
        product.getName(),
        product.getDescription(),
        toPriceLong(product.getMinPrice()),
        product.getGender(),
        product.isHasLens(),
        product.getWarrantyMonths() == null ? 0 : product.getWarrantyMonths(),
        product.getRatingAvg() == null ? ZERO_RATING : product.getRatingAvg(),
        product.getReviewCount(),
        product.getThumbnailUrl(),
        faceTags == null ? List.of() : List.copyOf(faceTags),
        product.getMetaTitle(),
        product.getMetaDescription(),
        product.getOgImage(),
        product.getStatus(),
        new ProductResponse.BrandSummary(brand.getPublicId(), brand.getName(), brand.getSlug()),
        new ProductResponse.CategoryDetail(
            category.getPublicId(),
            category.getName(),
            category.getSlug(),
            breadcrumb == null ? List.of() : List.copyOf(breadcrumb)),
        extractOptions(safeVariants),
        imageItems,
        variantItems,
        product.getCreatedAt(),
        product.getUpdatedAt());
  }

  private static String resolveSecondaryImageUrl(
      String rawThumbnailUrl, List<ProductImage> images) {
    String normalizedThumb = rawThumbnailUrl == null ? "" : rawThumbnailUrl.trim();
    for (ProductImage image : images) {
      if (image.getUrl() == null) {
        continue;
      }
      String candidate = image.getUrl().trim();
      if (!candidate.isEmpty() && !candidate.equals(normalizedThumb)) {
        return candidate;
      }
    }
    return null;
  }

  private static List<ProductResponse.ColorSwatch> buildColorSwatches(
      String thumbnailUrl,
      List<ProductVariant> variants,
      List<ProductImage> images) {
    Map<String, Boolean> inStockByColor = new LinkedHashMap<>();
    for (ProductVariant variant : variants) {
      String rawColor = variant.getColor();
      if (rawColor == null || rawColor.isBlank()) {
        continue;
      }
      String trimmedColor = rawColor.trim();
      boolean variantInStock = variant.getStockQty() > 0;
      inStockByColor.merge(trimmedColor, variantInStock, (existing, current) -> existing || current);
    }
    if (inStockByColor.isEmpty()) {
      return List.of();
    }

    List<ProductResponse.ColorSwatch> swatches = new ArrayList<>(inStockByColor.size());
    int idx = 0;
    for (Map.Entry<String, Boolean> entry : inStockByColor.entrySet()) {
      String color = entry.getKey();
      String imageUrl = resolveSwatchImageUrl(color, idx, thumbnailUrl, images);
      swatches.add(new ProductResponse.ColorSwatch(color, imageUrl, entry.getValue()));
      idx++;
    }
    return List.copyOf(swatches);
  }

  private static String resolveSwatchImageUrl(
      String color,
      int index,
      String thumbnailUrl,
      List<ProductImage> images) {
    String normalizedColor = normalizeNfcLower(color);
    for (ProductImage image : images) {
      if (image.getAlt() != null && image.getUrl() != null && !image.getUrl().isBlank()) {
        String normalizedAlt = normalizeNfcLower(image.getAlt());
        if (normalizedAlt.contains(normalizedColor)) {
          return image.getUrl().trim();
        }
      }
    }
    if (!images.isEmpty()) {
      ProductImage fallback = images.get(index % images.size());
      if (fallback.getUrl() != null && !fallback.getUrl().isBlank()) {
        return fallback.getUrl().trim();
      }
    }
    return thumbnailUrl;
  }

  private static String normalizeNfcLower(String value) {
    return Normalizer.normalize(value, Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
  }

  private static ProductResponse.Options extractOptions(List<ProductVariant> variants) {
    Set<String> colors = new LinkedHashSet<>();
    Set<String> sizes = new LinkedHashSet<>();
    Set<String> materials = new LinkedHashSet<>();
    Set<String> lensOptions = new LinkedHashSet<>();
    for (ProductVariant variant : variants) {
      addIfPresent(colors, variant.getColor());
      addIfPresent(sizes, variant.getSize());
      addIfPresent(materials, variant.getMaterial());
      addIfPresent(lensOptions, variant.getLensOption());
    }
    return new ProductResponse.Options(
        List.copyOf(colors),
        List.copyOf(sizes),
        List.copyOf(materials),
        List.copyOf(lensOptions));
  }

  private static void addIfPresent(Set<String> target, String value) {
    if (value != null && !value.isBlank()) {
      target.add(value.trim());
    }
  }

  private static long toPriceLong(BigDecimal value) {
    return value == null ? 0L : value.longValue();
  }
}
