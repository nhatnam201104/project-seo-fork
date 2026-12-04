package com.projectsale.api.product.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.projectsale.api.product.dto.ProductResponse;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class ProductComparisonBuilderTest {

  @Test
  void buildGeneratesAllThirteenRowsAccurateDiffsAndStrictHighlights() {
    ProductResponse.CompareItem first = item(
        "gong-tron-acetate",
        "Gọng kính tròn Acetate",
        1_290_000L,
        1_590_000L,
        "UNISEX",
        false,
        12,
        new BigDecimal("4.8"),
        5,
        true,
        2,
        3,
        List.of("Mặt vuông", "Mặt trái xoan"),
        "Atelier Mira",
        "Gọng kính tròn",
        new ProductResponse.Options(
            List.of("Đen hổ phách", "Xám khói"),
            List.of("48□20", "50□20"),
            List.of("Acetate"),
            List.of("Chỉ gọng", "Tròng chống ánh sáng xanh")));

    ProductResponse.CompareItem second = item(
        "gong-vuong-titanium",
        "Gọng kính vuông Titanium",
        1_890_000L,
        1_890_000L,
        "MALE",
        true,
        24,
        new BigDecimal("4.9"),
        12,
        false,
        0,
        2,
        List.of("Mặt tròn"),
        "Kuro Optics",
        "Gọng kính vuông",
        new ProductResponse.Options(
            List.of("Bạc"),
            List.of("52□18"),
            List.of("Titanium"),
            List.of()));

    ProductResponse.ComparePayload payload = ProductComparisonBuilder.build(List.of(first, second));

    assertThat(payload.items()).containsExactly(first, second);
    assertThat(payload.attributes()).extracting(ProductResponse.CompareAttributeRow::key)
        .containsExactly(
            "price_range",
            "brand",
            "category",
            "gender",
            "materials",
            "colors",
            "sizes",
            "lens_options",
            "has_lens",
            "face_tags",
            "warranty_months",
            "rating",
            "availability");
    assertThat(payload.attributes()).extracting(ProductResponse.CompareAttributeRow::label)
        .containsExactly(
            "Khoảng giá",
            "Thương hiệu",
            "Danh mục",
            "Giới tính",
            "Chất liệu",
            "Màu sắc",
            "Kích thước",
            "Tùy chọn tròng",
            "Có tròng sẵn",
            "Dáng mặt phù hợp",
            "Bảo hành",
            "Đánh giá",
            "Tình trạng kho");

    Map<String, ProductResponse.CompareAttributeRow> byKey = payload.attributes().stream()
        .collect(Collectors.toMap(ProductResponse.CompareAttributeRow::key, Function.identity()));

    assertThat(byKey.get("price_range").values())
        .containsExactly("1.290.000 ₫ – 1.590.000 ₫", "1.890.000 ₫");
    assertThat(byKey.get("brand").values()).containsExactly("Atelier Mira", "Kuro Optics");
    assertThat(byKey.get("category").values()).containsExactly("Gọng kính tròn", "Gọng kính vuông");
    assertThat(byKey.get("gender").values()).containsExactly("Unisex", "Nam");
    assertThat(byKey.get("materials").values()).containsExactly("Acetate", "Titanium");
    assertThat(byKey.get("colors").values()).containsExactly("Đen hổ phách, Xám khói", "Bạc");
    assertThat(byKey.get("sizes").values()).containsExactly("48□20, 50□20", "52□18");
    assertThat(byKey.get("lens_options").values())
        .containsExactly("Chỉ gọng, Tròng chống ánh sáng xanh", "—");
    assertThat(byKey.get("has_lens").values()).containsExactly("Không", "Có");
    assertThat(byKey.get("face_tags").values()).containsExactly("Mặt vuông, Mặt trái xoan", "Mặt tròn");
    assertThat(byKey.get("warranty_months").values()).containsExactly("12 tháng", "24 tháng");
    assertThat(byKey.get("rating").values())
        .containsExactly("4.8/5 (5 đánh giá)", "4.9/5 (12 đánh giá)");
    assertThat(byKey.get("availability").values())
        .containsExactly("Còn hàng (2/3 phiên bản)", "Tạm hết hàng");

    assertThat(payload.attributes()).allSatisfy(row -> assertThat(row.differs()).isTrue());

    assertThat(payload.highlights().lowestPriceSlug()).isEqualTo("gong-tron-acetate");
    assertThat(payload.highlights().highestRatedSlug()).isEqualTo("gong-vuong-titanium");
    assertThat(payload.highlights().longestWarrantySlug()).isEqualTo("gong-vuong-titanium");
    assertThat(payload.highlights().differingCount()).isEqualTo(13);
    assertThat(payload.highlights().totalAttributeCount()).isEqualTo(13);
  }

  @Test
  void buildHandlesIdenticalValuesTiesZeroReviewsAndReviewCountTieBreaker() {
    ProductResponse.CompareItem a = item(
        "model-a",
        "Mẫu A",
        1_290_000L,
        1_290_000L,
        "FEMALE",
        false,
        12,
        new BigDecimal("4.8"),
        4,
        true,
        1,
        1,
        List.of("Mặt tròn"),
        "Atelier Mira",
        "Gọng kính tròn",
        new ProductResponse.Options(
            List.of("Đen"),
            List.of("48□20"),
            List.of("  Acetate "),
            List.of("Chỉ gọng")));

    ProductResponse.CompareItem b = item(
        "model-b",
        "Mẫu B",
        1_290_000L,
        1_290_000L,
        "female",
        false,
        12,
        new BigDecimal("4.80"),
        9,
        true,
        1,
        1,
        List.of("mặt   tròn"),
        "atelier mira",
        "Gọng kính tròn",
        new ProductResponse.Options(
            List.of("đen"),
            List.of("48□20"),
            List.of("acetate"),
            List.of("Chỉ gọng")));

    ProductResponse.ComparePayload payload = ProductComparisonBuilder.build(List.of(a, b));
    Map<String, ProductResponse.CompareAttributeRow> byKey = payload.attributes().stream()
        .collect(Collectors.toMap(ProductResponse.CompareAttributeRow::key, Function.identity()));

    assertThat(byKey.get("brand").differs()).isFalse();
    assertThat(byKey.get("gender").differs()).isFalse();
    assertThat(byKey.get("gender").values()).containsExactly("Nữ", "Nữ");
    assertThat(byKey.get("materials").differs()).isFalse();
    assertThat(byKey.get("face_tags").differs()).isFalse();
    assertThat(byKey.get("rating").differs()).isTrue();

    assertThat(payload.highlights().lowestPriceSlug()).isNull();
    assertThat(payload.highlights().longestWarrantySlug()).isNull();
    assertThat(payload.highlights().highestRatedSlug()).isEqualTo("model-b");
    assertThat(payload.highlights().differingCount()).isEqualTo(1);
    assertThat(payload.highlights().totalAttributeCount()).isEqualTo(13);

    ProductResponse.CompareItem unreviewed1 = item(
        "no-rev-1", "Chưa đánh giá 1", 990_000L, 990_000L, null, false, 0,
        BigDecimal.ZERO, 0, false, 0, 0, List.of(), "Brand", "Cat",
        new ProductResponse.Options(List.of(), List.of(), List.of(), List.of()));
    ProductResponse.CompareItem unreviewed2 = item(
        "no-rev-2", "Chưa đánh giá 2", 990_000L, 990_000L, null, false, 0,
        BigDecimal.ZERO, 0, false, 0, 0, List.of(), "Brand", "Cat",
        new ProductResponse.Options(List.of(), List.of(), List.of(), List.of()));

    ProductResponse.ComparePayload noReviewPayload =
        ProductComparisonBuilder.build(List.of(unreviewed1, unreviewed2));
    Map<String, ProductResponse.CompareAttributeRow> noRevByKey = noReviewPayload.attributes().stream()
        .collect(Collectors.toMap(ProductResponse.CompareAttributeRow::key, Function.identity()));

    assertThat(noRevByKey.get("rating").values())
        .containsExactly("Chưa có đánh giá", "Chưa có đánh giá");
    assertThat(noRevByKey.get("warranty_months").values())
        .containsExactly("Không bảo hành", "Không bảo hành");
    assertThat(noRevByKey.get("availability").values())
        .containsExactly("Tạm hết hàng", "Tạm hết hàng");
    assertThat(noReviewPayload.highlights().lowestPriceSlug()).isNull();
    assertThat(noReviewPayload.highlights().highestRatedSlug()).isNull();
    assertThat(noReviewPayload.highlights().longestWarrantySlug()).isNull();
    assertThat(noReviewPayload.highlights().differingCount()).isEqualTo(0);

    ProductResponse.CompareItem fullTie1 = item(
        "tie-1", "Tie 1", 1_000_000L, 1_000_000L, "UNISEX", false, 12,
        new BigDecimal("4.5"), 7, true, 2, 2, List.of(), "Brand", "Cat",
        new ProductResponse.Options(List.of(), List.of(), List.of(), List.of()));
    ProductResponse.CompareItem fullTie2 = item(
        "tie-2", "Tie 2", 1_500_000L, 1_500_000L, "UNISEX", false, 12,
        new BigDecimal("4.5"), 7, true, 2, 2, List.of(), "Brand", "Cat",
        new ProductResponse.Options(List.of(), List.of(), List.of(), List.of()));

    ProductResponse.ComparePayload fullTiePayload =
        ProductComparisonBuilder.build(List.of(fullTie1, fullTie2));
    assertThat(fullTiePayload.highlights().lowestPriceSlug()).isEqualTo("tie-1");
    assertThat(fullTiePayload.highlights().highestRatedSlug()).isNull();
    assertThat(fullTiePayload.highlights().longestWarrantySlug()).isNull();
  }

  private static ProductResponse.CompareItem item(
      String slug,
      String name,
      long minPrice,
      long maxPrice,
      String gender,
      boolean hasLens,
      int warrantyMonths,
      BigDecimal ratingAvg,
      int reviewCount,
      boolean inStock,
      int inStockVariantCount,
      int totalVariantCount,
      List<String> faceTags,
      String brandName,
      String categoryName,
      ProductResponse.Options options) {
    return new ProductResponse.CompareItem(
        UUID.randomUUID(),
        slug,
        name,
        "/landing/panel-shell-800.webp",
        minPrice,
        maxPrice,
        gender,
        hasLens,
        warrantyMonths,
        ratingAvg,
        reviewCount,
        inStock,
        inStockVariantCount,
        totalVariantCount,
        faceTags,
        new ProductResponse.BrandSummary(UUID.randomUUID(), brandName, "brand-slug"),
        new ProductResponse.CategorySummary(UUID.randomUUID(), categoryName, "category-slug"),
        options);
  }
}
