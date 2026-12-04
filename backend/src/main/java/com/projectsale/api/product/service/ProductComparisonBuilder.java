package com.projectsale.api.product.service;

import com.projectsale.api.product.dto.ProductResponse;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.text.Normalizer;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.function.Function;
import java.util.regex.Pattern;

public final class ProductComparisonBuilder {

  private static final String EMPTY_VALUE = "—";
  private static final Pattern WHITESPACE = Pattern.compile("\\s+");

  private ProductComparisonBuilder() {
  }

  public static ProductResponse.ComparePayload build(List<ProductResponse.CompareItem> rawItems) {
    List<ProductResponse.CompareItem> items = rawItems == null ? List.of() : List.copyOf(rawItems);

    List<ProductResponse.CompareAttributeRow> attributes = List.of(
        buildRow("price_range", "Khoảng giá", items,
            item -> formatPriceRange(item.minPrice(), item.maxPrice())),
        buildRow("brand", "Thương hiệu", items,
            item -> formatOptionalText(item.brand() == null ? null : item.brand().name())),
        buildRow("category", "Danh mục", items,
            item -> formatOptionalText(item.category() == null ? null : item.category().name())),
        buildRow("gender", "Giới tính", items,
            item -> formatGender(item.gender())),
        buildRow("materials", "Chất liệu", items,
            item -> formatList(item.options() == null ? null : item.options().material())),
        buildRow("colors", "Màu sắc", items,
            item -> formatList(item.options() == null ? null : item.options().color())),
        buildRow("sizes", "Kích thước", items,
            item -> formatList(item.options() == null ? null : item.options().size())),
        buildRow("lens_options", "Tùy chọn tròng", items,
            item -> formatList(item.options() == null ? null : item.options().lensOption())),
        buildRow("has_lens", "Có tròng sẵn", items,
            item -> item.hasLens() ? "Có" : "Không"),
        buildRow("face_tags", "Dáng mặt phù hợp", items,
            item -> formatList(item.faceTags())),
        buildRow("warranty_months", "Bảo hành", items,
            item -> formatWarranty(item.warrantyMonths())),
        buildRow("rating", "Đánh giá", items,
            item -> formatRating(item.ratingAvg(), item.reviewCount())),
        buildRow("availability", "Tình trạng kho", items,
            item -> formatAvailability(
                item.inStock(), item.inStockVariantCount(), item.totalVariantCount())));

    int differingCount = (int) attributes.stream()
        .filter(ProductResponse.CompareAttributeRow::differs)
        .count();

    ProductResponse.CompareHighlights highlights = new ProductResponse.CompareHighlights(
        resolveLowestPriceSlug(items),
        resolveHighestRatedSlug(items),
        resolveLongestWarrantySlug(items),
        differingCount,
        attributes.size());

    return new ProductResponse.ComparePayload(items, attributes, highlights);
  }

  public static String formatVnd(long amount) {
    DecimalFormatSymbols symbols = new DecimalFormatSymbols(Locale.ROOT);
    symbols.setGroupingSeparator('.');
    DecimalFormat formatter = new DecimalFormat("#,##0", symbols);
    return formatter.format(amount) + " ₫";
  }

  public static String formatPriceRange(long minPrice, long maxPrice) {
    if (maxPrice > minPrice) {
      return formatVnd(minPrice) + " – " + formatVnd(maxPrice);
    }
    return formatVnd(minPrice);
  }

  private static ProductResponse.CompareAttributeRow buildRow(
      String key,
      String label,
      List<ProductResponse.CompareItem> items,
      Function<ProductResponse.CompareItem, String> extractor) {
    List<String> values = items.stream().map(extractor).toList();
    return new ProductResponse.CompareAttributeRow(key, label, values, hasDifference(values));
  }

  private static boolean hasDifference(List<String> values) {
    if (values.size() < 2) {
      return false;
    }
    Set<String> normalized = new HashSet<>();
    for (String value : values) {
      normalized.add(normalizeForDiff(value));
    }
    return normalized.size() > 1;
  }

  private static String normalizeForDiff(String value) {
    if (value == null) {
      return "";
    }
    String collapsed = WHITESPACE.matcher(value.trim()).replaceAll(" ");
    return Normalizer.normalize(collapsed, Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
  }

  private static String formatOptionalText(String value) {
    if (value == null) {
      return EMPTY_VALUE;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? EMPTY_VALUE : trimmed;
  }

  private static String formatGender(String gender) {
    String trimmed = formatOptionalText(gender);
    if (EMPTY_VALUE.equals(trimmed)) {
      return EMPTY_VALUE;
    }
    return switch (trimmed.toUpperCase(Locale.ROOT)) {
      case "UNISEX" -> "Unisex";
      case "MALE" -> "Nam";
      case "FEMALE" -> "Nữ";
      default -> trimmed;
    };
  }

  private static String formatList(List<String> values) {
    if (values == null || values.isEmpty()) {
      return EMPTY_VALUE;
    }
    List<String> cleaned = values.stream()
        .filter(item -> item != null && !item.isBlank())
        .map(String::trim)
        .toList();
    return cleaned.isEmpty() ? EMPTY_VALUE : String.join(", ", cleaned);
  }

  private static String formatWarranty(int warrantyMonths) {
    if (warrantyMonths <= 0) {
      return "Không bảo hành";
    }
    return warrantyMonths + " tháng";
  }

  private static String formatRating(BigDecimal ratingAvg, int reviewCount) {
    if (reviewCount <= 0) {
      return "Chưa có đánh giá";
    }
    BigDecimal normalized = (ratingAvg == null ? BigDecimal.ZERO : ratingAvg)
        .setScale(1, RoundingMode.HALF_UP);
    return normalized.toPlainString() + "/5 (" + reviewCount + " đánh giá)";
  }

  private static String formatAvailability(
      boolean inStock, int inStockVariantCount, int totalVariantCount) {
    if (!inStock || inStockVariantCount <= 0) {
      return "Tạm hết hàng";
    }
    if (totalVariantCount > 0) {
      return "Còn hàng (" + inStockVariantCount + "/" + totalVariantCount + " phiên bản)";
    }
    return "Còn hàng";
  }

  private static String resolveLowestPriceSlug(List<ProductResponse.CompareItem> items) {
    if (items.isEmpty()) {
      return null;
    }
    long minPrice = Long.MAX_VALUE;
    String winnerSlug = null;
    int tieCount = 0;
    for (ProductResponse.CompareItem item : items) {
      long price = item.minPrice();
      if (price < minPrice) {
        minPrice = price;
        winnerSlug = item.slug();
        tieCount = 1;
      } else if (price == minPrice) {
        tieCount++;
      }
    }
    return tieCount == 1 ? winnerSlug : null;
  }

  private static String resolveHighestRatedSlug(List<ProductResponse.CompareItem> items) {
    BigDecimal bestRating = null;
    int bestReviewCount = -1;
    String winnerSlug = null;
    int tieCount = 0;

    for (ProductResponse.CompareItem item : items) {
      if (item.reviewCount() <= 0) {
        continue;
      }
      BigDecimal rating = item.ratingAvg() == null ? BigDecimal.ZERO : item.ratingAvg();
      if (bestRating == null) {
        bestRating = rating;
        bestReviewCount = item.reviewCount();
        winnerSlug = item.slug();
        tieCount = 1;
        continue;
      }
      int ratingCmp = rating.compareTo(bestRating);
      if (ratingCmp > 0 || (ratingCmp == 0 && item.reviewCount() > bestReviewCount)) {
        bestRating = rating;
        bestReviewCount = item.reviewCount();
        winnerSlug = item.slug();
        tieCount = 1;
      } else if (ratingCmp == 0 && item.reviewCount() == bestReviewCount) {
        tieCount++;
      }
    }
    return tieCount == 1 ? winnerSlug : null;
  }

  private static String resolveLongestWarrantySlug(List<ProductResponse.CompareItem> items) {
    if (items.isEmpty()) {
      return null;
    }
    int maxWarranty = 0;
    String winnerSlug = null;
    int tieCount = 0;
    for (ProductResponse.CompareItem item : items) {
      int warranty = item.warrantyMonths();
      if (warranty <= 0) {
        continue;
      }
      if (warranty > maxWarranty) {
        maxWarranty = warranty;
        winnerSlug = item.slug();
        tieCount = 1;
      } else if (warranty == maxWarranty) {
        tieCount++;
      }
    }
    return tieCount == 1 ? winnerSlug : null;
  }
}
