package com.projectsale.api.product.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.projectsale.api.auth.security.JwtAuthenticationFilter;
import com.projectsale.api.auth.security.JwtService;
import com.projectsale.api.auth.security.RateLimitingFilter;
import com.projectsale.api.auth.security.dto.AccessTokenClaims;
import com.projectsale.api.auth.security.oauth2.OAuth2LoginFailureHandler;
import com.projectsale.api.auth.security.oauth2.OAuth2LoginProperties;
import com.projectsale.api.auth.security.oauth2.OAuth2LoginSuccessHandler;
import com.projectsale.api.auth.service.CustomOidcUserService;
import com.projectsale.api.auth.service.OAuth2LoginCodeService;
import com.projectsale.api.product.dto.ProductResponse;
import com.projectsale.api.product.service.ProductService;
import com.projectsale.api.user.repository.UserRepository;
import com.projectsale.common.config.PublicEndpoints;
import com.projectsale.common.config.RestAuthenticationEntryPoint;
import com.projectsale.common.config.SecurityConfig;
import com.projectsale.common.exception.ApiExceptionHandler;
import com.projectsale.common.exception.AppException;
import com.projectsale.common.exception.ErrorCode;
import com.projectsale.common.web.ClientRequestResolver;
import com.projectsale.common.web.ProxyProperties;
import com.projectsale.entity.User;
import com.projectsale.enums.RolesEnum;
import com.projectsale.enums.StatusEnum;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(
    controllers = ProductController.class,
    properties = {
        "spring.config.import=",
        "spring.security.oauth2.client.registration.google.client-id=test-client-id",
        "spring.security.oauth2.client.registration.google.client-secret=test-client-secret",
        "app.oauth2.frontend-base-url=http://localhost:5173"
    },
    excludeAutoConfiguration =
        org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration.class)
@Import({
    SecurityConfig.class,
    JwtAuthenticationFilter.class,
    RateLimitingFilter.class,
    ClientRequestResolver.class,
    RestAuthenticationEntryPoint.class,
    OAuth2LoginSuccessHandler.class,
    OAuth2LoginFailureHandler.class,
    ApiExceptionHandler.class
})
@EnableConfigurationProperties({ProxyProperties.class, OAuth2LoginProperties.class})
class ProductControllerSecurityTest {

  private static final UUID CATEGORY_ID = UUID.fromString("bbbbbbbb-bbbb-4bbb-8bbb-000000000011");
  private static final UUID BRAND_ID = UUID.fromString("aaaaaaaa-aaaa-4aaa-8aaa-000000000001");

  @Autowired
  private MockMvc mvc;

  @MockitoBean
  private ProductService productService;
  @MockitoBean
  private JwtService jwtService;
  @MockitoBean
  private UserRepository userRepository;
  @MockitoBean
  private CustomOidcUserService oidcUserService;
  @MockitoBean
  private OAuth2LoginCodeService oauth2LoginCodeService;

  @Test
  void publicEndpointsWhitelistOnlyProductGetRoutesAndNeverAll() {
    assertThat(PublicEndpoints.PUBLIC_GET)
        .contains(
            "/api/v1/products",
            "/api/v1/products/facets",
            "/api/v1/products/*",
            "/api/v1/products/*/related",
            "/api/v1/products/*/reviews",
            "/api/v1/products/id/*");
    assertThat(PublicEndpoints.all())
        .doesNotContain(
            "/api/v1/products",
            "/api/v1/products/facets",
            "/api/v1/products/*",
            "/api/v1/products/*/related",
            "/api/v1/products/*/reviews",
            "/api/v1/products/id/*");
  }

  @Test
  void anonymousCanReadPublicProductsWithoutExposingStockFields() throws Exception {
    UUID id = UUID.randomUUID();
    ProductResponse.Item publicItem = sampleItem(id, null);
    ProductResponse.Detail publicDetail = sampleDetail(id, null);

    when(productService.list(
        null, null, null, null, null, null, null, null, null, null, null, null, 0, 20))
        .thenReturn(new PageImpl<>(List.of(publicItem), PageRequest.of(0, 20), 1));
    when(productService.getBySlug("gong-kinh-tron-acetate-titanium")).thenReturn(publicDetail);
    when(productService.getById(id)).thenReturn(publicDetail);

    String listJson = mvc.perform(get("/api/v1/products"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.error").doesNotExist())
        .andExpect(jsonPath("$.data[0].id").value(id.toString()))
        .andExpect(jsonPath("$.data[0].secondary_image_url").value("/landing/panel-boot-800.webp"))
        .andExpect(jsonPath("$.data[0].min_price").value(1290000))
        .andExpect(jsonPath("$.data[0].has_lens").value(false))
        .andExpect(jsonPath("$.data[0].warranty_months").value(12))
        .andExpect(jsonPath("$.data[0].in_stock").value(true))
        .andExpect(jsonPath("$.data[0].variant_count").value(2))
        .andExpect(jsonPath("$.data[0].total_stock").doesNotExist())
        .andExpect(jsonPath("$.data[0].color_swatches[0].color").value("Đen hổ phách"))
        .andExpect(jsonPath("$.data[0].color_swatches[0].image_url").value("/landing/panel-shell-800.webp"))
        .andExpect(jsonPath("$.data[0].color_swatches[0].in_stock").value(true))
        .andExpect(jsonPath("$.data[0].quick_variants[0].sku").value("PS-TEST-001"))
        .andExpect(jsonPath("$.data[0].quick_variants[0].in_stock").value(true))
        .andExpect(jsonPath("$.data[0].quick_variants[0].stock_qty").doesNotExist())
        .andExpect(jsonPath("$.pagination.totalElements").value(1))
        .andReturn()
        .getResponse()
        .getContentAsString();
    assertThat(listJson).doesNotContain("\"total_stock\"");
    assertThat(listJson).doesNotContain("\"stock_qty\"");

    String detailJson = mvc.perform(get("/api/v1/products/gong-kinh-tron-acetate-titanium"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.slug").value("gong-kinh-tron-acetate-titanium"))
        .andExpect(jsonPath("$.data.options.lens_option[0]").value("Chỉ gọng"))
        .andExpect(jsonPath("$.data.variants[0].in_stock").value(true))
        .andExpect(jsonPath("$.data.variants[0].stock_qty").doesNotExist())
        .andReturn()
        .getResponse()
        .getContentAsString();
    assertThat(detailJson).doesNotContain("\"stock_qty\"");

    String byIdJson = mvc.perform(get("/api/v1/products/id/{id}", id))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.id").value(id.toString()))
        .andExpect(jsonPath("$.data.variants[0].stock_qty").doesNotExist())
        .andReturn()
        .getResponse()
        .getContentAsString();
    assertThat(byIdJson).doesNotContain("\"stock_qty\"");
  }

  @Test
  void anonymousCanReadFacetsRelatedReviewsAndExtendedFilterParams() throws Exception {
    UUID productId = UUID.randomUUID();
    ProductResponse.Item relatedItem = sampleItem(productId, null);

    when(productService.list(
        "tron",
        "gong-kinh",
        "atelier-mira,kuro-optics",
        500000L,
        2000000L,
        "UNISEX,MALE",
        "Đen hổ phách",
        "Acetate",
        "Mặt tròn",
        Boolean.TRUE,
        null,
        "minPrice,asc",
        1,
        12))
        .thenReturn(new PageImpl<>(List.of(relatedItem), PageRequest.of(1, 12), 13));

    mvc.perform(get("/api/v1/products")
            .param("q", "tron")
            .param("category", "gong-kinh")
            .param("brand", "atelier-mira,kuro-optics")
            .param("minPrice", "500000")
            .param("maxPrice", "2000000")
            .param("gender", "UNISEX,MALE")
            .param("color", "Đen hổ phách")
            .param("material", "Acetate")
            .param("faceTag", "Mặt tròn")
            .param("inStock", "true")
            .param("sort", "minPrice,asc")
            .param("page", "1")
            .param("size", "12"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data[0].id").value(productId.toString()))
        .andExpect(jsonPath("$.pagination.page").value(1));

    ProductResponse.Facets facets = new ProductResponse.Facets(
        List.of(new ProductResponse.CategoryFacet(
            CATEGORY_ID, "gong-kinh", "Gọng kính", "/1/", 0, 10L)),
        List.of(new ProductResponse.BrandFacet(
            BRAND_ID, "atelier-mira", "Atelier Mira", 4L)),
        List.of(new ProductResponse.ValueFacet("Đen hổ phách", 2L)),
        List.of(new ProductResponse.ValueFacet("Acetate", 7L)),
        List.of(new ProductResponse.ValueFacet("Mặt tròn", 8L)),
        List.of(new ProductResponse.ValueFacet("UNISEX", 12L)),
        new ProductResponse.PriceRangeFacet(490000L, 3290000L),
        new ProductResponse.StockFacet(17L, 1L));
    when(productService.getFacets()).thenReturn(facets);

    mvc.perform(get("/api/v1/products/facets"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.error").doesNotExist())
        .andExpect(jsonPath("$.data.categories[0].depth").value(0))
        .andExpect(jsonPath("$.data.brands[0].slug").value("atelier-mira"))
        .andExpect(jsonPath("$.data.colors[0].value").value("Đen hổ phách"))
        .andExpect(jsonPath("$.data.materials[0].value").value("Acetate"))
        .andExpect(jsonPath("$.data.face_tags[0].value").value("Mặt tròn"))
        .andExpect(jsonPath("$.data.genders[0].value").value("UNISEX"))
        .andExpect(jsonPath("$.data.price_range.min").value(490000))
        .andExpect(jsonPath("$.data.stock.in_stock_count").value(17))
        .andExpect(jsonPath("$.data.stock.out_of_stock_count").value(1));

    when(productService.getRelated("gong-kinh-tron-acetate-titanium", 4))
        .thenReturn(List.of(relatedItem));
    String relatedJson = mvc.perform(
            get("/api/v1/products/gong-kinh-tron-acetate-titanium/related").param("limit", "4"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data[0].slug").value("gong-kinh-tron-acetate-titanium"))
        .andExpect(jsonPath("$.pagination").doesNotExist())
        .andReturn()
        .getResponse()
        .getContentAsString();
    assertThat(relatedJson).doesNotContain("\"total_stock\"");
    assertThat(relatedJson).doesNotContain("\"stock_qty\"");

    UUID reviewId = UUID.randomUUID();
    UUID authorId = UUID.randomUUID();
    java.util.Map<String, Long> starCounts = new java.util.LinkedHashMap<>();
    starCounts.put("5", 4L);
    starCounts.put("4", 1L);
    starCounts.put("3", 0L);
    starCounts.put("2", 0L);
    starCounts.put("1", 0L);
    ProductResponse.ReviewsPayload reviewsPayload = new ProductResponse.ReviewsPayload(
        BigDecimal.valueOf(4.8),
        5L,
        starCounts,
        List.of(new ProductResponse.ReviewItem(
            reviewId,
            5,
            "Gọng kính rất nhẹ.",
            Instant.parse("2026-11-25T09:30:00Z"),
            new ProductResponse.ReviewAuthor(authorId, "Nguyễn Minh Anh"))));
    when(productService.getReviews("gong-kinh-tron-acetate-titanium", null, 0, 5))
        .thenReturn(new ProductService.ReviewsPageResult(
            reviewsPayload, new com.projectsale.common.response.Pagination(0, 5, 5L, 1)));

    String reviewsJson = mvc.perform(get("/api/v1/products/gong-kinh-tron-acetate-titanium/reviews"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.rating_avg").value(4.8))
        .andExpect(jsonPath("$.data.total_reviews").value(5))
        .andExpect(jsonPath("$.data.star_counts['5']").value(4))
        .andExpect(jsonPath("$.data.items[0].id").value(reviewId.toString()))
        .andExpect(jsonPath("$.data.items[0].user.full_name").value("Nguyễn Minh Anh"))
        .andExpect(jsonPath("$.pagination.totalElements").value(5))
        .andReturn()
        .getResponse()
        .getContentAsString();
    assertThat(reviewsJson).doesNotContain("\"email\"");
    assertThat(reviewsJson).doesNotContain("\"phone\"");

    when(productService.getReviews("gong-kinh-tron-acetate-titanium", 6, 0, 5))
        .thenThrow(AppException.validation("Mức đánh giá lọc phải từ 1 đến 5 sao"));
    mvc.perform(get("/api/v1/products/gong-kinh-tron-acetate-titanium/reviews").param("rating", "6"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error.message").isNotEmpty());

    when(productService.getRelated("san-pham-nhap-noi-bo-01", 8))
        .thenThrow(new AppException(ErrorCode.PRODUCT_NOT_FOUND));
    mvc.perform(get("/api/v1/products/san-pham-nhap-noi-bo-01/related"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.error.message").value(ErrorCode.PRODUCT_NOT_FOUND.defaultMessage()));
  }

  @Test
  void anonymousAndRoleUserAreRejectedOnProductMutations() throws Exception {
    UUID id = UUID.randomUUID();
    String payload = validCreatePayload();

    mvc.perform(post("/api/v1/products")
            .contentType(MediaType.APPLICATION_JSON)
            .content(payload))
        .andExpect(status().isUnauthorized());

    mvc.perform(put("/api/v1/products/{id}", id)
            .contentType(MediaType.APPLICATION_JSON)
            .content(payload))
        .andExpect(status().isUnauthorized());

    mvc.perform(delete("/api/v1/products/{id}", id))
        .andExpect(status().isUnauthorized());

    stubAuthenticatedToken("user-token", RolesEnum.USER);

    mvc.perform(post("/api/v1/products")
            .header(HttpHeaders.AUTHORIZATION, "Bearer user-token")
            .contentType(MediaType.APPLICATION_JSON)
            .content(payload))
        .andExpect(status().isForbidden());

    mvc.perform(put("/api/v1/products/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer user-token")
            .contentType(MediaType.APPLICATION_JSON)
            .content(payload))
        .andExpect(status().isForbidden());

    mvc.perform(delete("/api/v1/products/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer user-token"))
        .andExpect(status().isForbidden());

    verifyNoInteractions(productService);
  }

  @Test
  void roleAdminCanCreateUpdateDeleteAndReceivesStockQtyAndProperErrorEnvelopes() throws Exception {
    stubAuthenticatedToken("admin-token", RolesEnum.ADMIN);
    UUID id = UUID.randomUUID();
    ProductResponse.Detail adminDetail = sampleDetail(id, 12);

    when(productService.create(any())).thenReturn(adminDetail);
    when(productService.update(eq(id), any())).thenReturn(adminDetail);
    doNothing().when(productService).delete(id);

    mvc.perform(post("/api/v1/products")
            .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token")
            .contentType(MediaType.APPLICATION_JSON)
            .content(validCreatePayload()))
        .andExpect(status().isCreated())
        .andExpect(header().string(HttpHeaders.LOCATION, "/api/v1/products/id/" + id))
        .andExpect(jsonPath("$.data.id").value(id.toString()))
        .andExpect(jsonPath("$.data.variants[0].stock_qty").value(12));

    mvc.perform(put("/api/v1/products/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token")
            .contentType(MediaType.APPLICATION_JSON)
            .content(validCreatePayload()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.slug").value("gong-kinh-tron-acetate-titanium"));

    mvc.perform(delete("/api/v1/products/{id}", id)
            .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.error").doesNotExist())
        .andExpect(jsonPath("$.data").doesNotExist());

    verify(productService).delete(id);

    UUID missingId = UUID.randomUUID();
    doThrow(new AppException(ErrorCode.PRODUCT_SKU_CONFLICT,
        ErrorCode.PRODUCT_SKU_CONFLICT.defaultMessage(),
        "SKU trùng lặp: PS-DUP"))
        .when(productService)
        .create(any());
    doThrow(new AppException(ErrorCode.PRODUCT_NOT_FOUND))
        .when(productService)
        .delete(missingId);

    mvc.perform(post("/api/v1/products")
            .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token")
            .contentType(MediaType.APPLICATION_JSON)
            .content(validCreatePayload()))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.error.message").value(ErrorCode.PRODUCT_SKU_CONFLICT.defaultMessage()))
        .andExpect(jsonPath("$.error.detailMessage").value("SKU trùng lặp: PS-DUP"));

    mvc.perform(delete("/api/v1/products/{id}", missingId)
            .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.error.message").value(ErrorCode.PRODUCT_NOT_FOUND.defaultMessage()));

    mvc.perform(post("/api/v1/products")
            .header(HttpHeaders.AUTHORIZATION, "Bearer admin-token")
            .contentType(MediaType.APPLICATION_JSON)
            .content("{\"name\":\"\",\"category_id\":\"" + CATEGORY_ID + "\",\"brand_id\":\"" + BRAND_ID + "\",\"variants\":[]}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error.message").isNotEmpty());
  }

  @Test
  void anonymousCanCompareProductsWithSnakeCasePayloadAndGets400Or404OnInvalidRequests()
      throws Exception {
    UUID firstId = UUID.randomUUID();
    UUID secondId = UUID.randomUUID();
    ProductResponse.ComparePayload comparePayload = new ProductResponse.ComparePayload(
        List.of(
            new ProductResponse.CompareItem(
                firstId,
                "gong-kinh-tron-acetate-titanium",
                "Gọng kính tròn Acetate – Titanium",
                "/landing/panel-shell-800.webp",
                1290000L,
                1590000L,
                "UNISEX",
                false,
                12,
                new BigDecimal("4.8"),
                5,
                true,
                2,
                3,
                List.of("Mặt vuông"),
                new ProductResponse.BrandSummary(BRAND_ID, "Atelier Mira", "atelier-mira"),
                new ProductResponse.CategorySummary(CATEGORY_ID, "Gọng kính tròn", "gong-kinh-tron"),
                new ProductResponse.Options(
                    List.of("Đen"), List.of("48□20"), List.of("Acetate"), List.of("Chỉ gọng"))),
            new ProductResponse.CompareItem(
                secondId,
                "gong-kinh-vuong-titanium",
                "Gọng kính vuông Titanium",
                "/landing/panel-boot-800.webp",
                1890000L,
                1890000L,
                "MALE",
                true,
                24,
                new BigDecimal("4.9"),
                10,
                true,
                1,
                1,
                List.of("Mặt tròn"),
                new ProductResponse.BrandSummary(BRAND_ID, "Kuro Optics", "kuro-optics"),
                new ProductResponse.CategorySummary(CATEGORY_ID, "Gọng kính vuông", "gong-kinh-vuong"),
                new ProductResponse.Options(
                    List.of("Bạc"), List.of("52□18"), List.of("Titanium"), List.of("Tròng râm")))),
        List.of(
            new ProductResponse.CompareAttributeRow(
                "price_range",
                "Khoảng giá",
                List.of("1.290.000 ₫ – 1.590.000 ₫", "1.890.000 ₫"),
                true)),
        new ProductResponse.CompareHighlights(
            "gong-kinh-tron-acetate-titanium",
            "gong-kinh-vuong-titanium",
            "gong-kinh-vuong-titanium",
            1,
            13));

    when(productService.compareBySlugs(List.of("gong-kinh-tron-acetate-titanium", "gong-kinh-vuong-titanium")))
        .thenReturn(comparePayload);
    when(productService.compareBySlugs(List.of("only-one")))
        .thenThrow(AppException.validation("Cần chọn từ 2 đến 4 sản phẩm khác nhau để so sánh"));
    when(productService.compareBySlugs(List.of("gong-kinh-tron-acetate-titanium", "missing-slug")))
        .thenThrow(new AppException(ErrorCode.PRODUCT_NOT_FOUND));

    String compareJson = mvc.perform(get("/api/v1/products/compare")
            .param("slugs", "gong-kinh-tron-acetate-titanium,gong-kinh-vuong-titanium"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.error").doesNotExist())
        .andExpect(jsonPath("$.data.items[0].id").value(firstId.toString()))
        .andExpect(jsonPath("$.data.items[0].slug").value("gong-kinh-tron-acetate-titanium"))
        .andExpect(jsonPath("$.data.items[0].thumbnail_url").value("/landing/panel-shell-800.webp"))
        .andExpect(jsonPath("$.data.items[0].min_price").value(1290000))
        .andExpect(jsonPath("$.data.items[0].max_price").value(1590000))
        .andExpect(jsonPath("$.data.items[0].has_lens").value(false))
        .andExpect(jsonPath("$.data.items[0].warranty_months").value(12))
        .andExpect(jsonPath("$.data.items[0].rating_avg").value(4.8))
        .andExpect(jsonPath("$.data.items[0].review_count").value(5))
        .andExpect(jsonPath("$.data.items[0].in_stock").value(true))
        .andExpect(jsonPath("$.data.items[0].in_stock_variant_count").value(2))
        .andExpect(jsonPath("$.data.items[0].total_variant_count").value(3))
        .andExpect(jsonPath("$.data.items[0].face_tags[0]").value("Mặt vuông"))
        .andExpect(jsonPath("$.data.items[0].options.lens_option[0]").value("Chỉ gọng"))
        .andExpect(jsonPath("$.data.attributes[0].key").value("price_range"))
        .andExpect(jsonPath("$.data.attributes[0].differs").value(true))
        .andExpect(jsonPath("$.data.highlights.lowest_price_slug").value("gong-kinh-tron-acetate-titanium"))
        .andExpect(jsonPath("$.data.highlights.highest_rated_slug").value("gong-kinh-vuong-titanium"))
        .andExpect(jsonPath("$.data.highlights.longest_warranty_slug").value("gong-kinh-vuong-titanium"))
        .andExpect(jsonPath("$.data.highlights.differing_count").value(1))
        .andExpect(jsonPath("$.data.highlights.total_attribute_count").value(13))
        .andReturn()
        .getResponse()
        .getContentAsString();
    assertThat(compareJson).doesNotContain("\"total_stock\"");
    assertThat(compareJson).doesNotContain("\"stock_qty\"");

    mvc.perform(get("/api/v1/products/compare")
            .param("slugs", "only-one"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.error.message").isNotEmpty());

    mvc.perform(get("/api/v1/products/compare")
            .param("slugs", "gong-kinh-tron-acetate-titanium")
            .param("slugs", "missing-slug"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.error.message").value(ErrorCode.PRODUCT_NOT_FOUND.defaultMessage()));
  }

  private void stubAuthenticatedToken(String token, RolesEnum role) {
    UUID userId = UUID.randomUUID();
    when(jwtService.verifyAccessToken(token))
        .thenReturn(new AccessTokenClaims(
            userId, role.name(), UUID.randomUUID(), UUID.randomUUID(), Instant.now().plusSeconds(900)));
    User user = mock(User.class);
    when(user.getPublicId()).thenReturn(userId);
    when(user.isActive()).thenReturn(true);
    when(user.getRole()).thenReturn(role);
    when(userRepository.findByPublicId(userId)).thenReturn(Optional.of(user));
  }

  private static String validCreatePayload() {
    return """
        {
          "name": "Gọng kính tròn Acetate – Titanium",
          "category_id": "%s",
          "brand_id": "%s",
          "description": "Mô tả chi tiết",
          "thumbnail_url": "/landing/panel-shell-800.webp",
          "warranty_months": 12,
          "gender": "UNISEX",
          "has_lens": false,
          "face_tags": ["Mặt vuông"],
          "status": "ACTIVE",
          "images": [
            {
              "url": "/landing/panel-shell-800.webp",
              "alt": "Ảnh chính",
              "sort_order": 0
            }
          ],
          "variants": [
            {
              "sku": "PS-TEST-001",
              "color": "Đen",
              "size": "48□20",
              "material": "Acetate",
              "lens_option": "Chỉ gọng",
              "price": 1290000,
              "stock_qty": 12
            }
          ]
        }
        """.formatted(CATEGORY_ID, BRAND_ID);
  }

  private static ProductResponse.Item sampleItem(UUID id, Long totalStock) {
    return new ProductResponse.Item(
        id,
        "gong-kinh-tron-acetate-titanium",
        "Gọng kính tròn Acetate – Titanium",
        "/landing/panel-shell-800.webp",
        "/landing/panel-boot-800.webp",
        1290000L,
        "UNISEX",
        false,
        12,
        BigDecimal.valueOf(4.8),
        0,
        true,
        2L,
        totalStock,
        StatusEnum.ACTIVE,
        new ProductResponse.BrandSummary(BRAND_ID, "Atelier Mira", "atelier-mira"),
        new ProductResponse.CategorySummary(CATEGORY_ID, "Gọng kính tròn", "gong-kinh-tron"),
        List.of(new ProductResponse.ColorSwatch(
            "Đen hổ phách", "/landing/panel-shell-800.webp", true)),
        List.of(new ProductResponse.QuickVariant(
            UUID.randomUUID(),
            "PS-TEST-001",
            "Đen hổ phách",
            "48□20",
            "Acetate",
            "Chỉ gọng",
            1290000L,
            true)),
        Instant.parse("2026-11-20T12:00:00Z"),
        Instant.parse("2026-11-20T12:00:00Z"));
  }

  private static ProductResponse.Detail sampleDetail(UUID id, Integer stockQty) {
    return new ProductResponse.Detail(
        id,
        "gong-kinh-tron-acetate-titanium",
        "Gọng kính tròn Acetate – Titanium",
        "Mô tả chi tiết",
        1290000L,
        "UNISEX",
        false,
        12,
        BigDecimal.valueOf(4.8),
        0,
        "/landing/panel-shell-800.webp",
        List.of("Mặt vuông"),
        "Gọng kính tròn Acetate – Titanium — ProjectSale",
        "Mô tả SEO",
        "/landing/panel-shell-800.webp",
        StatusEnum.ACTIVE,
        new ProductResponse.BrandSummary(BRAND_ID, "Atelier Mira", "atelier-mira"),
        new ProductResponse.CategoryDetail(
            CATEGORY_ID,
            "Gọng kính tròn",
            "gong-kinh-tron",
            List.of(
                new ProductResponse.CategoryCrumb(UUID.randomUUID(), "Gọng kính", "gong-kinh"),
                new ProductResponse.CategoryCrumb(CATEGORY_ID, "Gọng kính tròn", "gong-kinh-tron"))),
        new ProductResponse.Options(
            List.of("Đen"),
            List.of("48□20"),
            List.of("Acetate"),
            List.of("Chỉ gọng")),
        List.of(new ProductResponse.ImageItem(
            UUID.randomUUID(), "/landing/panel-shell-800.webp", "Ảnh chính", 0)),
        List.of(new ProductResponse.VariantItem(
            UUID.randomUUID(),
            "PS-TEST-001",
            "Đen",
            "48□20",
            "Acetate",
            "Chỉ gọng",
            1290000L,
            true,
            stockQty)),
        Instant.parse("2026-11-20T12:00:00Z"),
        Instant.parse("2026-11-20T12:00:00Z"));
  }
}
