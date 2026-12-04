package com.projectsale.api.product.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.projectsale.api.brand.repository.BrandRepository;
import com.projectsale.api.category.repository.CategoryRepository;
import com.projectsale.api.product.dto.ProductRequest;
import com.projectsale.api.product.dto.ProductResponse;
import com.projectsale.api.product.mapper.ProductMapper;
import com.projectsale.api.product.repository.ProductImageRepository;
import com.projectsale.api.product.repository.ProductRepository;
import com.projectsale.api.product.repository.ProductVariantRepository;
import com.projectsale.api.review.repository.ReviewRepository;
import com.projectsale.common.exception.AppException;
import com.projectsale.common.exception.ErrorCode;
import com.projectsale.entity.Brand;
import com.projectsale.entity.Category;
import com.projectsale.entity.Product;
import com.projectsale.entity.ProductImage;
import com.projectsale.entity.ProductVariant;
import com.projectsale.entity.Review;
import com.projectsale.entity.User;
import com.projectsale.enums.ReviewStatusEnum;
import com.projectsale.enums.StatusEnum;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.transaction.support.TransactionOperations;

class ProductServiceTest {

  private ProductRepository productRepository;
  private ProductVariantRepository productVariantRepository;
  private ProductImageRepository productImageRepository;
  private ReviewRepository reviewRepository;
  private BrandRepository brandRepository;
  private CategoryRepository categoryRepository;
  private ProductService productService;

  @BeforeEach
  void setUp() {
    productRepository = mock(ProductRepository.class);
    productVariantRepository = mock(ProductVariantRepository.class);
    productImageRepository = mock(ProductImageRepository.class);
    reviewRepository = mock(ReviewRepository.class);
    brandRepository = mock(BrandRepository.class);
    categoryRepository = mock(CategoryRepository.class);
    productService = new ProductService(
        productRepository,
        productVariantRepository,
        productImageRepository,
        reviewRepository,
        brandRepository,
        categoryRepository,
        new ProductSlugGenerator(),
        new ProductMapper(),
        TransactionOperations.withoutTransaction());
    SecurityContextHolder.clearContext();
  }

  @AfterEach
  void tearDown() {
    SecurityContextHolder.clearContext();
  }

  @Test
  void listValidatesPaginationQueryPriceRangeGenderSortAndAdminStatus() {
    assertThatThrownBy(() -> productService.list(
        null, null, null, null, null, null, null, null, -1, 20))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.list(
        null, null, null, null, null, null, null, null, 0, 0))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.list(
        null, null, null, null, null, null, null, null, 0, 101))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.list(
        "a".repeat(121), null, null, null, null, null, null, null, 0, 20))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.list(
        null, null, null, -1L, null, null, null, null, 0, 20))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.list(
        null, null, null, 500000L, 200000L, null, null, null, 0, 20))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.list(
        null, null, null, null, null, "ALIEN", null, null, 0, 20))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.list(
        null, null, null, null, null, null, null, "price,asc", 0, 20))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    authenticateAs("ROLE_ADMIN");
    assertThatThrownBy(() -> productService.list(
        null, null, null, null, null, null, "DRAFT", null, 0, 20))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);
  }

  @Test
  @SuppressWarnings("unchecked")
  void listPublicHidesTotalStockIgnoresStatusParamAndAppliesDeterministicTieBreakerSort() {
    Brand brand = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Category category = category(2L, "/1/2/", "Gọng kính tròn", "gong-kinh-tron", StatusEnum.ACTIVE);
    Product product = product(10L, brand, category, "Gọng kính tròn", "gong-kinh-tron", StatusEnum.ACTIVE);
    ProductVariant v1 = variant(101L, product, "PS-1", "Đen hổ phách", "48□20", "Acetate", "Chỉ gọng", 1290000L, 10);
    ProductVariant v2 = variant(102L, product, "PS-2", "Đen hổ phách", "50□20", "Acetate", "Chỉ gọng", 1390000L, 5);
    ProductVariant v3 = variant(103L, product, "PS-3", "Xám khói", "48□20", "Titanium", "Chỉ gọng", 1490000L, 10);
    ProductVariant v4 = variant(104L, product, "PS-4", "Xám khói", "50□20", "Titanium", "Chỉ gọng", 1590000L, 0);
    ProductImage img1 = image(201L, product, "/landing/panel-shell-800.webp", "Ảnh Đen hổ phách góc chính", 0);
    ProductImage img2 = image(202L, product, "/landing/panel-boot-800.webp", "Ảnh Xám khói góc nghiêng", 1);

    when(productRepository.findAll(any(Specification.class), any(Pageable.class)))
        .thenReturn(new PageImpl<>(List.of(product)));
    when(productVariantRepository.findAllByProductIdInAndDeletedAtIsNullOrderByProductIdAscIdAsc(List.of(10L)))
        .thenReturn(List.of(v1, v2, v3, v4));
    when(productImageRepository.findAllByProductIdInOrderByProductIdAscSortOrderAscIdAsc(List.of(10L)))
        .thenReturn(List.of(img1, img2));

    Page<ProductResponse.Item> page = productService.list(
        null, null, null, null, null, null, "INACTIVE", "minPrice,asc", 0, 12);

    assertThat(page.getContent()).singleElement().satisfies(item -> {
      assertThat(item.slug()).isEqualTo("gong-kinh-tron");
      assertThat(item.inStock()).isTrue();
      assertThat(item.variantCount()).isEqualTo(4L);
      assertThat(item.totalStock()).isNull();
      assertThat(item.secondaryImageUrl()).isEqualTo("/landing/panel-boot-800.webp");
      assertThat(item.colorSwatches()).hasSize(2);
      assertThat(item.colorSwatches().get(0).color()).isEqualTo("Đen hổ phách");
      assertThat(item.colorSwatches().get(0).imageUrl()).isEqualTo("/landing/panel-shell-800.webp");
      assertThat(item.colorSwatches().get(0).inStock()).isTrue();
      assertThat(item.colorSwatches().get(1).color()).isEqualTo("Xám khói");
      assertThat(item.colorSwatches().get(1).imageUrl()).isEqualTo("/landing/panel-boot-800.webp");
      assertThat(item.quickVariants()).hasSize(4);
    });

    verify(productVariantRepository, times(1))
        .findAllByProductIdInAndDeletedAtIsNullOrderByProductIdAscIdAsc(List.of(10L));
    verify(productImageRepository, times(1))
        .findAllByProductIdInOrderByProductIdAscSortOrderAscIdAsc(List.of(10L));

    ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);
    verify(productRepository).findAll(any(Specification.class), pageableCaptor.capture());
    assertThat(pageableCaptor.getValue().getSort())
        .isEqualTo(Sort.by(Sort.Order.asc("minPrice"), Sort.Order.asc("id")));
  }

  @Test
  @SuppressWarnings("unchecked")
  void listAdminExposesTotalStockAndEmptyFilterLookupReturnsEmptyPage() {
    authenticateAs("ROLE_ADMIN");
    Brand brand = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Category category = category(2L, "/1/2/", "Gọng kính tròn", "gong-kinh-tron", StatusEnum.ACTIVE);
    Product product = product(10L, brand, category, "Nháp", "nhap-01", StatusEnum.INACTIVE);
    ProductVariant v1 = variant(101L, product, "PS-1", "Đen", "48□20", "Acetate", "Chỉ gọng", 1290000L, 10);
    ProductVariant v2 = variant(102L, product, "PS-2", "Xám", "50□20", "Titanium", "Chỉ gọng", 1390000L, 5);

    when(productRepository.findAll(any(Specification.class), any(Pageable.class)))
        .thenReturn(new PageImpl<>(List.of(product)));
    when(productVariantRepository.findAllByProductIdInAndDeletedAtIsNullOrderByProductIdAscIdAsc(List.of(10L)))
        .thenReturn(List.of(v1, v2));
    when(productImageRepository.findAllByProductIdInOrderByProductIdAscSortOrderAscIdAsc(List.of(10L)))
        .thenReturn(List.of());

    Page<ProductResponse.Item> adminPage = productService.list(
        null, null, null, null, null, null, "INACTIVE", null, 0, 20);
    assertThat(adminPage.getContent()).singleElement().satisfies(item -> {
      assertThat(item.status()).isEqualTo(StatusEnum.INACTIVE);
      assertThat(item.totalStock()).isEqualTo(15L);
    });

    when(categoryRepository.findBySlugAndDeletedAtIsNull("missing-cat")).thenReturn(Optional.empty());
    Page<ProductResponse.Item> emptyByCat = productService.list(
        null, "missing-cat", null, null, null, null, null, null, 0, 20);
    assertThat(emptyByCat.getContent()).isEmpty();
  }

  @Test
  @SuppressWarnings("unchecked")
  void listSupportsMultiValueFiltersAndValidatesLimits() {
    Brand brand1 = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Brand brand2 = brand(2L, "Kuro Optics", "kuro-optics", StatusEnum.ACTIVE);
    Category cat = category(2L, "/1/2/", "Gọng kính tròn", "gong-kinh-tron", StatusEnum.ACTIVE);
    Product p = product(10L, brand1, cat, "Gọng tròn", "gong-tron", StatusEnum.ACTIVE);

    when(brandRepository.findBySlugAndDeletedAtIsNull("atelier-mira")).thenReturn(Optional.of(brand1));
    when(brandRepository.findBySlugAndDeletedAtIsNull("kuro-optics")).thenReturn(Optional.of(brand2));
    when(productRepository.findAll(any(Specification.class), any(Pageable.class)))
        .thenReturn(new PageImpl<>(List.of(p)));
    when(productVariantRepository.findAllByProductIdInAndDeletedAtIsNullOrderByProductIdAscIdAsc(List.of(10L)))
        .thenReturn(List.of(variant(1L, p, "PS-1", "Đen", "48□20", "Acetate", null, 1290000L, 3)));
    when(productImageRepository.findAllByProductIdInOrderByProductIdAscSortOrderAscIdAsc(List.of(10L)))
        .thenReturn(List.of());

    Page<ProductResponse.Item> result = productService.list(
        null, null, "atelier-mira,kuro-optics", 500000L, 2000000L,
        "UNISEX,MALE", "Đen,Xám", "Acetate,Titanium", "Mặt tròn,Mặt vuông",
        Boolean.TRUE, null, null, 0, 12);
    assertThat(result.getContent()).hasSize(1);
    assertThat(result.getContent().get(0).secondaryImageUrl()).isNull();
    assertThat(result.getContent().get(0).colorSwatches().get(0).imageUrl())
        .isEqualTo("/landing/panel-shell-800.webp");

    assertThatThrownBy(() -> productService.list(
        null, null, null, null, null, null,
        "c1,c2,c3,c4,c5,c6,c7,c8,c9,c10,c11", null, null, null, null, null, 0, 12))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.list(
        null, null, null, null, null, null,
        null, null, "a".repeat(33), null, null, null, 0, 12))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.list(
        null, null, null, null, 10_000_000_000L, null,
        null, null, null, null, null, null, 0, 12))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);
  }

  @Test
  void getFacetsRollsUpVisibleCategoriesExcludesHiddenAncestorsAndReturnsAllEightGroups() {
    Category root = category(1L, "/1/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    Category child = category(11L, "/1/11/", "Gọng kính tròn", "gong-kinh-tron", StatusEnum.ACTIVE);
    Category hiddenRoot = category(2L, "/2/", "Ẩn", "an", StatusEnum.INACTIVE);
    Category hiddenChild = category(21L, "/2/21/", "Con của ẩn", "con-an", StatusEnum.ACTIVE);

    when(categoryRepository.findAllByDeletedAtIsNull())
        .thenReturn(List.of(root, child, hiddenRoot, hiddenChild));
    when(productRepository.countPublicProductsByVisibleCategoryIds(List.of(1L, 11L)))
        .thenReturn(List.of(catCount(1L, 2L), catCount(11L, 5L)));
    UUID brandUuid = UUID.randomUUID();
    when(productRepository.findPublicBrandFacets(List.of(1L, 11L)))
        .thenReturn(List.of(brandFacetRow(brandUuid.toString(), "atelier-mira", "Atelier Mira", 4L)));
    when(productRepository.findPublicColorFacets(List.of(1L, 11L)))
        .thenReturn(List.of(valueFacetRow("Đen hổ phách", 3L)));
    when(productRepository.findPublicMaterialFacets(List.of(1L, 11L)))
        .thenReturn(List.of(valueFacetRow("Acetate", 5L)));
    when(productRepository.findPublicFaceTagFacets(List.of(1L, 11L)))
        .thenReturn(List.of(valueFacetRow("Mặt tròn", 6L)));
    when(productRepository.findPublicGenderFacets(List.of(1L, 11L)))
        .thenReturn(List.of(valueFacetRow("FEMALE", 2L), valueFacetRow("UNISEX", 5L)));
    when(productRepository.findPublicPriceAndStockSummary(List.of(1L, 11L)))
        .thenReturn(priceAndStock(7L, BigDecimal.valueOf(490000L), BigDecimal.valueOf(3290000L), 6L));

    ProductResponse.Facets facets = productService.getFacets();

    assertThat(facets.categories()).hasSize(2);
    assertThat(facets.categories().get(0).slug()).isEqualTo("gong-kinh");
    assertThat(facets.categories().get(0).depth()).isEqualTo(0);
    assertThat(facets.categories().get(0).count()).isEqualTo(7L);
    assertThat(facets.categories().get(1).slug()).isEqualTo("gong-kinh-tron");
    assertThat(facets.categories().get(1).depth()).isEqualTo(1);
    assertThat(facets.categories().get(1).count()).isEqualTo(5L);
    assertThat(facets.brands()).singleElement().satisfies(b -> {
      assertThat(b.id()).isEqualTo(brandUuid);
      assertThat(b.count()).isEqualTo(4L);
    });
    assertThat(facets.colors()).extracting(ProductResponse.ValueFacet::value).containsExactly("Đen hổ phách");
    assertThat(facets.materials()).extracting(ProductResponse.ValueFacet::value).containsExactly("Acetate");
    assertThat(facets.faceTags()).extracting(ProductResponse.ValueFacet::value).containsExactly("Mặt tròn");
    assertThat(facets.genders()).extracting(ProductResponse.ValueFacet::value).containsExactly("UNISEX", "FEMALE");
    assertThat(facets.priceRange().min()).isEqualTo(490000L);
    assertThat(facets.priceRange().max()).isEqualTo(3290000L);
    assertThat(facets.stock().inStockCount()).isEqualTo(6L);
    assertThat(facets.stock().outOfStockCount()).isEqualTo(1L);
  }

  @Test
  @SuppressWarnings("unchecked")
  void getRelatedScoresCandidatesExcludesSelfAndNeverExposesTotalStock() {
    Brand brand1 = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Brand brand2 = brand(2L, "Kuro Optics", "kuro-optics", StatusEnum.ACTIVE);
    Category root1 = category(1L, "/1/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    Category cat11 = category(11L, "/1/11/", "Gọng tròn", "gong-tron", StatusEnum.ACTIVE);
    Category cat12 = category(12L, "/1/12/", "Gọng vuông", "gong-vuong", StatusEnum.ACTIVE);
    Category cat21 = category(21L, "/2/21/", "Kính mát", "kinh-mat", StatusEnum.ACTIVE);

    Product target = product(10L, brand1, cat11, "Target", "target-slug", StatusEnum.ACTIVE);
    Product bestMatch = product(11L, brand1, cat11, "Best", "best-slug", StatusEnum.ACTIVE);
    Product mediumMatch = product(12L, brand2, cat12, "Medium", "medium-slug", StatusEnum.ACTIVE);
    Product lowMatch = product(13L, brand2, cat21, "Low", "low-slug", StatusEnum.ACTIVE);

    when(productRepository.findBySlugAndDeletedAtIsNull("target-slug")).thenReturn(Optional.of(target));
    when(categoryRepository.findAllByIdIn(List.of(1L))).thenReturn(List.of(root1));
    when(productRepository.findAll(any(Specification.class)))
        .thenReturn(List.of(lowMatch, mediumMatch, bestMatch));
    when(productRepository.findFaceTagsByProductIds(List.of(10L, 13L, 12L, 11L)))
        .thenReturn(List.of(
            faceTagRow(10L, "Mặt tròn"),
            faceTagRow(11L, "Mặt tròn"),
            faceTagRow(12L, "Mặt tròn")));
    when(productVariantRepository.summarizeByProductIds(List.of(13L, 12L, 11L)))
        .thenReturn(List.of(summary(11L, 1L, 5L), summary(12L, 1L, 0L), summary(13L, 1L, 2L)));
    when(productVariantRepository.findAllByProductIdInAndDeletedAtIsNullOrderByProductIdAscIdAsc(List.of(11L, 12L)))
        .thenReturn(List.of(
            variant(101L, bestMatch, "SKU-B", "Đen", "48□20", "Acetate", null, 1290000L, 5),
            variant(102L, mediumMatch, "SKU-M", "Xám", "50□20", "Titanium", null, 1490000L, 0)));
    when(productImageRepository.findAllByProductIdInOrderByProductIdAscSortOrderAscIdAsc(List.of(11L, 12L)))
        .thenReturn(List.of());

    authenticateAs("ROLE_ADMIN");
    List<ProductResponse.Item> related = productService.getRelated("target-slug", 2);

    assertThat(related).extracting(ProductResponse.Item::slug).containsExactly("best-slug", "medium-slug");
    assertThat(related).allSatisfy(item -> assertThat(item.totalStock()).isNull());

    assertThatThrownBy(() -> productService.getRelated("target-slug", 0))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);
    assertThatThrownBy(() -> productService.getRelated("target-slug", 13))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);
  }

  @Test
  void getReviewsReturnsOnlyPublishedPreservesOverallStarCountsAndValidatesRating() {
    Brand activeBrand = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Category rootCat = category(1L, "/1/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    Category leafCat = category(11L, "/1/11/", "Gọng tròn", "gong-tron", StatusEnum.ACTIVE);
    Product activeProduct = product(10L, activeBrand, leafCat, "Gọng tròn", "gong-tron", StatusEnum.ACTIVE);

    when(productRepository.findBySlugAndDeletedAtIsNull("gong-tron")).thenReturn(Optional.of(activeProduct));
    when(categoryRepository.findAllByIdIn(List.of(1L))).thenReturn(List.of(rootCat));
    when(reviewRepository.countPublishedByRating(10L))
        .thenReturn(List.of(ratingCount((short) 5, 4L), ratingCount((short) 4, 1L)));

    User reviewer = new User();
    UUID reviewerId = UUID.randomUUID();
    reviewer.setPublicId(reviewerId);
    reviewer.setFullName("Trần Quốc Bảo");
    reviewer.setEmail("secret@example.com");

    Review review4 = mock(Review.class);
    UUID reviewId = UUID.randomUUID();
    when(review4.getPublicId()).thenReturn(reviewId);
    when(review4.getRating()).thenReturn((short) 4);
    when(review4.getContent()).thenReturn("Thiết kế tinh tế.");
    when(review4.getCreatedAt()).thenReturn(Instant.parse("2026-11-21T10:20:00Z"));
    when(review4.getUser()).thenReturn(reviewer);

    when(reviewRepository.findByProductIdAndStatusAndRatingOrderByCreatedAtDescIdDesc(
        10L, ReviewStatusEnum.PUBLISHED, (short) 4, org.springframework.data.domain.PageRequest.of(0, 5)))
        .thenReturn(new PageImpl<>(List.of(review4), org.springframework.data.domain.PageRequest.of(0, 5), 1));

    ProductService.ReviewsPageResult result = productService.getReviews("gong-tron", 4, 0, 5);

    assertThat(result.payload().ratingAvg()).isEqualByComparingTo(new BigDecimal("4.8"));
    assertThat(result.payload().totalReviews()).isEqualTo(5L);
    assertThat(result.payload().starCounts())
        .containsEntry("5", 4L)
        .containsEntry("4", 1L)
        .containsEntry("3", 0L)
        .containsEntry("2", 0L)
        .containsEntry("1", 0L);
    assertThat(result.payload().items()).singleElement().satisfies(item -> {
      assertThat(item.id()).isEqualTo(reviewId);
      assertThat(item.rating()).isEqualTo(4);
      assertThat(item.user().id()).isEqualTo(reviewerId);
      assertThat(item.user().fullName()).isEqualTo("Trần Quốc Bảo");
    });
    assertThat(result.pagination().totalElements()).isEqualTo(1L);

    assertThatThrownBy(() -> productService.getReviews("gong-tron", 0, 0, 5))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);
    assertThatThrownBy(() -> productService.getReviews("gong-tron", 6, 0, 5))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);
    assertThatThrownBy(() -> productService.getReviews("gong-tron", null, 0, 51))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);
  }

  @Test
  void getBySlugPublicReturnsBreadcrumbOptionsWithoutStockQtyAndBlocksHiddenResources() {
    Brand activeBrand = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Category rootCat = category(1L, "/1/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    Category leafCat = category(2L, "/1/2/", "Gọng kính tròn", "gong-kinh-tron", StatusEnum.ACTIVE);
    Product activeProduct = product(
        10L, activeBrand, leafCat, "Gọng kính tròn", "gong-kinh-tron", StatusEnum.ACTIVE);
    activeProduct.setFaceTags(new ArrayList<>(List.of("Mặt vuông", "Mặt tròn")));

    ProductImage img = image(100L, activeProduct, "/landing/panel-shell-800.webp", "Ảnh 1", 0);
    ProductVariant v1 = variant(
        201L, activeProduct, "PS-1", "Đen", "48□20", "Acetate", null, 1290000L, 5);
    ProductVariant v2 = variant(
        202L, activeProduct, "PS-2", "Xám", "50□20", "Titanium", null, 1590000L, 0);

    when(productRepository.findBySlugAndDeletedAtIsNull("gong-kinh-tron"))
        .thenReturn(Optional.of(activeProduct));
    when(categoryRepository.findAllByIdIn(List.of(1L))).thenReturn(List.of(rootCat));
    when(productImageRepository.findAllByProductIdOrderBySortOrderAscIdAsc(10L))
        .thenReturn(List.of(img));
    when(productVariantRepository.findAllByProductIdOrderByIdAsc(10L))
        .thenReturn(List.of(v1, v2));

    ProductResponse.Detail detail = productService.getBySlug("gong-kinh-tron");
    assertThat(detail.category().breadcrumb())
        .extracting(ProductResponse.CategoryCrumb::slug)
        .containsExactly("gong-kinh", "gong-kinh-tron");
    assertThat(detail.options().color()).containsExactly("Đen", "Xám");
    assertThat(detail.options().lensOption()).isEmpty();
    assertThat(detail.variants()).hasSize(2);
    assertThat(detail.variants().get(0).inStock()).isTrue();
    assertThat(detail.variants().get(0).stockQty()).isNull();
    assertThat(detail.variants().get(1).inStock()).isFalse();
    assertThat(detail.variants().get(1).stockQty()).isNull();

    Product inactiveProduct = product(
        11L, activeBrand, leafCat, "Ẩn", "an-01", StatusEnum.INACTIVE);
    when(productRepository.findBySlugAndDeletedAtIsNull("an-01"))
        .thenReturn(Optional.of(inactiveProduct));
    assertThatThrownBy(() -> productService.getBySlug("an-01"))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.PRODUCT_NOT_FOUND);

    Category inactiveRoot = category(1L, "/1/", "Gọng kính", "gong-kinh", StatusEnum.INACTIVE);
    when(categoryRepository.findAllByIdIn(List.of(1L))).thenReturn(List.of(inactiveRoot));
    assertThatThrownBy(() -> productService.getBySlug("gong-kinh-tron"))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.PRODUCT_NOT_FOUND);

    authenticateAs("ROLE_ADMIN");
    when(productImageRepository.findAllByProductIdOrderBySortOrderAscIdAsc(11L)).thenReturn(List.of());
    when(productVariantRepository.findAllByProductIdOrderByIdAsc(11L)).thenReturn(List.of(v1));
    ProductResponse.Detail adminDetail = productService.getBySlug("an-01");
    assertThat(adminDetail.status()).isEqualTo(StatusEnum.INACTIVE);
    assertThat(adminDetail.variants().get(0).stockQty()).isEqualTo(5);
  }

  @Test
  void createGeneratesUniqueSlugComputesMinPriceFallsBackThumbnailAndDeduplicatesFaceTags() {
    Brand brand = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Category rootCat = category(1L, "/1/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    Category leafCat = category(2L, "/1/2/", "Gọng kính tròn", "gong-kinh-tron", StatusEnum.ACTIVE);

    when(categoryRepository.findByPublicIdAndDeletedAtIsNull(leafCat.getPublicId()))
        .thenReturn(Optional.of(leafCat));
    when(brandRepository.findByPublicIdAndDeletedAtIsNull(brand.getPublicId()))
        .thenReturn(Optional.of(brand));
    when(categoryRepository.findAllByIdIn(List.of(1L))).thenReturn(List.of(rootCat));
    when(productVariantRepository.findAllExistingSkus(any())).thenReturn(List.of());
    when(productRepository.existsBySlug("gong-kinh-tron")).thenReturn(true);
    when(productRepository.existsBySlug("gong-kinh-tron-2")).thenReturn(false);

    when(productRepository.saveAndFlush(any(Product.class))).thenAnswer(inv -> {
      Product entity = inv.getArgument(0);
      entity.setId(50L);
      entity.setPublicId(UUID.randomUUID());
      Instant now = Instant.now();
      entity.setCreatedAt(now);
      entity.setUpdatedAt(now);
      return entity;
    });
    when(productImageRepository.saveAllAndFlush(any())).thenAnswer(inv -> {
      List<ProductImage> list = inv.getArgument(0);
      long seq = 1L;
      for (ProductImage img : list) {
        img.setId(seq++);
        img.setPublicId(UUID.randomUUID());
      }
      return list;
    });
    when(productVariantRepository.saveAllAndFlush(any())).thenAnswer(inv -> {
      List<ProductVariant> list = inv.getArgument(0);
      long seq = 1L;
      for (ProductVariant v : list) {
        v.setId(seq++);
        v.setPublicId(UUID.randomUUID());
      }
      return list;
    });

    ProductRequest.SaveProduct request = new ProductRequest.SaveProduct(
        "  Gọng kính tròn  ",
        leafCat.getPublicId(),
        brand.getPublicId(),
        "Mô tả sản phẩm",
        "   ",
        12,
        "unisex",
        false,
        List.of("Mặt vuông", "mặt vuông", "Mat Vuong", "Mặt tròn"),
        "Meta title",
        "Meta desc",
        null,
        null,
        List.of(
            new ProductRequest.ImageInput("/landing/hero-800.webp", "Ảnh 2", 2),
            new ProductRequest.ImageInput("/landing/panel-shell-800.webp", "Ảnh 1", 0)),
        List.of(
            new ProductRequest.VariantInput(null, "PS-NEW-2", "Xám", "50", "Titanium", "Chỉ gọng", 1890000L, 4),
            new ProductRequest.VariantInput(null, "PS-NEW-1", "Đen", "48", "Acetate", "Chỉ gọng", 1290000L, 10)));

    ProductResponse.Detail created = productService.create(request);

    assertThat(created.slug()).isEqualTo("gong-kinh-tron-2");
    assertThat(created.status()).isEqualTo(StatusEnum.ACTIVE);
    assertThat(created.minPrice()).isEqualTo(1290000L);
    assertThat(created.thumbnailUrl()).isEqualTo("/landing/panel-shell-800.webp");
    assertThat(created.gender()).isEqualTo("UNISEX");
    assertThat(created.faceTags()).containsExactly("Mặt vuông", "Mặt tròn");
    assertThat(created.variants()).hasSize(2);
    assertThat(created.variants().get(0).stockQty()).isEqualTo(4);
  }

  @Test
  void createRejectsDuplicateCombinationGlobalSkuConflictAndRetriesOnlySlugCollisions() {
    Brand brand = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Category category = category(2L, "/2/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);

    ProductRequest.SaveProduct dupComboRequest = new ProductRequest.SaveProduct(
        "Gọng kính",
        category.getPublicId(),
        brand.getPublicId(),
        null,
        null,
        12,
        "UNISEX",
        false,
        List.of(),
        null,
        null,
        null,
        StatusEnum.ACTIVE,
        List.of(),
        List.of(
            new ProductRequest.VariantInput(null, "SKU-A", "Đen", "48", "Acetate", null, 1000000L, 5),
            new ProductRequest.VariantInput(null, "SKU-B", "đen", "48", "acetate", " ", 1200000L, 5)));

    assertThatThrownBy(() -> productService.create(dupComboRequest))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    when(categoryRepository.findByPublicIdAndDeletedAtIsNull(category.getPublicId()))
        .thenReturn(Optional.of(category));
    when(brandRepository.findByPublicIdAndDeletedAtIsNull(brand.getPublicId()))
        .thenReturn(Optional.of(brand));
    when(productVariantRepository.findAllExistingSkus(List.of("SKU-CONFLICT")))
        .thenReturn(List.of(existingSku("SKU-CONFLICT", UUID.randomUUID().toString())));

    ProductRequest.SaveProduct skuConflictRequest = validRequest(
        category.getPublicId(), brand.getPublicId(), "SKU-CONFLICT", StatusEnum.ACTIVE);

    assertThatThrownBy(() -> productService.create(skuConflictRequest))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.PRODUCT_SKU_CONFLICT);

    when(productVariantRepository.findAllExistingSkus(List.of("SKU-RACE")))
        .thenReturn(List.of());
    when(productRepository.existsBySlug(any())).thenReturn(false);
    when(productRepository.saveAndFlush(any(Product.class)))
        .thenThrow(new DataIntegrityViolationException("Duplicate entry for key 'uk_products_slug'"));

    ProductRequest.SaveProduct slugRetryRequest = validRequest(
        category.getPublicId(), brand.getPublicId(), "SKU-RACE", StatusEnum.ACTIVE);

    assertThatThrownBy(() -> productService.create(slugRetryRequest))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.CONFLICT);
    verify(productRepository, times(3)).saveAndFlush(any(Product.class));
  }

  @Test
  @SuppressWarnings("unchecked")
  void updateKeepsSlugImmutableSyncsVariantsSoftDeletesRemovedAndReordersFaceTagsSafely() {
    Brand brand = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Category category = category(2L, "/2/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    Product existing = product(
        10L, brand, category, "Tên cũ", "slug-co-dinh", StatusEnum.ACTIVE);
    existing.setFaceTags(new ArrayList<>(List.of("Mặt tròn", "Mặt vuông")));

    ProductVariant kept = variant(
        101L, existing, "SKU-KEEP", "Đen", "48", "Acetate", null, 1500000L, 10);
    ProductVariant removed = variant(
        102L, existing, "SKU-DROP", "Xám", "50", "Acetate", null, 1200000L, 4);

    when(productRepository.findByPublicIdAndDeletedAtIsNull(existing.getPublicId()))
        .thenReturn(Optional.of(existing));
    when(categoryRepository.findByPublicIdAndDeletedAtIsNull(category.getPublicId()))
        .thenReturn(Optional.of(category));
    when(brandRepository.findByPublicIdAndDeletedAtIsNull(brand.getPublicId()))
        .thenReturn(Optional.of(brand));
    when(productVariantRepository.findAllByProductIdOrderByIdAsc(10L))
        .thenReturn(List.of(kept, removed));
    when(productVariantRepository.findAllExistingSkus(List.of("SKU-KEEP", "SKU-ADDED")))
        .thenReturn(List.of(existingSku("SKU-KEEP", kept.getPublicId().toString())));
    when(productRepository.saveAndFlush(any(Product.class))).thenAnswer(inv -> inv.getArgument(0));
    when(productImageRepository.saveAllAndFlush(any())).thenAnswer(inv -> inv.getArgument(0));
    when(productVariantRepository.saveAllAndFlush(any())).thenAnswer(inv -> {
      List<ProductVariant> list = inv.getArgument(0);
      for (ProductVariant v : list) {
        if (v.getPublicId() == null) {
          v.setPublicId(UUID.randomUUID());
        }
      }
      return list;
    });

    ProductRequest.SaveProduct updateRequest = new ProductRequest.SaveProduct(
        "Tên mới hoàn toàn",
        category.getPublicId(),
        brand.getPublicId(),
        "Mô tả mới",
        "/landing/hero-800.webp",
        24,
        "MALE",
        true,
        List.of("Mặt vuông", "Mặt tròn"),
        "Meta mới",
        "Desc mới",
        "/landing/hero-800.webp",
        StatusEnum.INACTIVE,
        List.of(new ProductRequest.ImageInput("/landing/hero-800.webp", "Ảnh mới", 0)),
        List.of(
            new ProductRequest.VariantInput(kept.getPublicId(), "SKU-KEEP", "Đen", "48", "Acetate", null, 1800000L, 6),
            new ProductRequest.VariantInput(null, "SKU-ADDED", "Nâu", "50", "Titanium", null, 1400000L, 8)));

    ProductResponse.Detail updated = productService.update(existing.getPublicId(), updateRequest);

    assertThat(updated.slug()).isEqualTo("slug-co-dinh");
    assertThat(updated.name()).isEqualTo("Tên mới hoàn toàn");
    assertThat(updated.status()).isEqualTo(StatusEnum.INACTIVE);
    assertThat(updated.minPrice()).isEqualTo(1400000L);
    assertThat(updated.faceTags()).containsExactly("Mặt vuông", "Mặt tròn");
    assertThat(updated.variants()).hasSize(2);
    assertThat(removed.getDeletedAt()).isNotNull();
    verify(productRepository, times(2)).saveAndFlush(existing);
    verify(productImageRepository).deleteAllByProductId(10L);

    ProductRequest.SaveProduct nullStatusRequest = validRequest(
        category.getPublicId(), brand.getPublicId(), "SKU-KEEP", null);
    assertThatThrownBy(() -> productService.update(existing.getPublicId(), nullStatusRequest))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    ProductRequest.SaveProduct unknownVariantRequest = new ProductRequest.SaveProduct(
        "Tên",
        category.getPublicId(),
        brand.getPublicId(),
        null,
        null,
        0,
        null,
        false,
        List.of(),
        null,
        null,
        null,
        StatusEnum.ACTIVE,
        List.of(),
        List.of(new ProductRequest.VariantInput(
            UUID.randomUUID(), "SKU-FOREIGN", "Đen", "48", "Acetate", null, 1000000L, 2)));
    assertThatThrownBy(() -> productService.update(existing.getPublicId(), unknownVariantRequest))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.PRODUCT_VARIANT_NOT_FOUND);
  }

  @Test
  void deleteSoftDeletesProductAndCascadesToActiveVariants() {
    Brand brand = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Category category = category(2L, "/2/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    Product product = product(10L, brand, category, "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    ProductVariant v1 = variant(101L, product, "SKU-1", "Đen", "48", "Acetate", null, 1000000L, 5);
    ProductVariant v2 = variant(102L, product, "SKU-2", "Xám", "50", "Acetate", null, 1200000L, 3);

    when(productRepository.findByPublicIdAndDeletedAtIsNull(product.getPublicId()))
        .thenReturn(Optional.of(product));
    when(productVariantRepository.findAllByProductIdOrderByIdAsc(10L))
        .thenReturn(List.of(v1, v2));

    productService.delete(product.getPublicId());

    assertThat(product.getDeletedAt()).isNotNull();
    assertThat(v1.getDeletedAt()).isNotNull();
    assertThat(v2.getDeletedAt()).isNotNull();
    verify(productRepository).save(product);
    verify(productVariantRepository).saveAll(List.of(v1, v2));

    UUID missingId = UUID.randomUUID();
    when(productRepository.findByPublicIdAndDeletedAtIsNull(missingId)).thenReturn(Optional.empty());
    assertThatThrownBy(() -> productService.delete(missingId))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.PRODUCT_NOT_FOUND);
    verify(productRepository, never()).deleteById(any());
  }

  @Test
  void compareBySlugsSplitsDeduplicatesPreservesOrderAndMapsVariantsAndHighlights() {
    Brand brand1 = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Brand brand2 = brand(2L, "Kuro Optics", "kuro-optics", StatusEnum.ACTIVE);
    Category rootCat = category(1L, "/1/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    Category cat1 = category(11L, "/1/11/", "Gọng tròn", "gong-tron", StatusEnum.ACTIVE);
    Category cat2 = category(12L, "/1/12/", "Gọng vuông", "gong-vuong", StatusEnum.ACTIVE);

    Product p1 = product(10L, brand1, cat1, "Gọng kính tròn", "gong-tron", StatusEnum.ACTIVE);
    p1.setWarrantyMonths(12);
    p1.setRatingAvg(new BigDecimal("4.7"));
    p1.setReviewCount(5);

    Product p2 = product(20L, brand2, cat2, "Gọng kính vuông", "gong-vuong", StatusEnum.ACTIVE);
    p2.setWarrantyMonths(24);
    p2.setRatingAvg(new BigDecimal("4.9"));
    p2.setReviewCount(8);
    p2.setGender("MALE");
    p2.setHasLens(true);
    p2.setThumbnailUrl("   ");

    Product p3 = product(30L, brand1, cat1, "Gọng kính mảnh", "gong-manh", StatusEnum.ACTIVE);
    p3.setWarrantyMonths(6);
    p3.setRatingAvg(new BigDecimal("4.2"));
    p3.setReviewCount(2);

    when(productRepository.findAllBySlugInAndDeletedAtIsNull(List.of("gong-vuong", "gong-tron", "gong-manh")))
        .thenReturn(List.of(p3, p1, p2));
    when(categoryRepository.findAllByIdIn(List.of(1L))).thenReturn(List.of(rootCat));
    when(productVariantRepository.findAllByProductIdInAndDeletedAtIsNullOrderByProductIdAscIdAsc(
        List.of(20L, 10L, 30L)))
        .thenReturn(List.of(
            variant(201L, p2, "SKU-2A", "Bạc", "52□18", "Titanium", "Tròng râm", 1890000L, 4),
            variant(202L, p2, "SKU-2B", "Đen", "52□18", "Titanium", "Tròng râm", 2190000L, 0),
            variant(101L, p1, "SKU-1A", "Đen", "48□20", "Acetate", "Chỉ gọng", 1290000L, 5),
            variant(102L, p1, "SKU-1B", "Xám", "50□20", "Acetate", "Chỉ gọng", 1490000L, 3),
            variant(301L, p3, "SKU-3A", "Vàng", "46□21", "Kim loại", null, 990000L, 0)));
    when(productRepository.findFaceTagsByProductIds(List.of(20L, 10L, 30L)))
        .thenReturn(List.of(
            faceTagRow(20L, "Mặt tròn"),
            faceTagRow(10L, "Mặt vuông"),
            faceTagRow(10L, "Mặt trái xoan")));
    when(productImageRepository.findAllByProductIdInOrderByProductIdAscSortOrderAscIdAsc(List.of(20L)))
        .thenReturn(List.of(image(501L, p2, "/landing/panel-boot-800.webp", "Fallback", 0)));

    ProductResponse.ComparePayload payload = productService.compareBySlugs(
        List.of("  GONG-VUONG , gong-tron ", "gong-vuong", " , ", "gong-manh"));

    assertThat(payload.items())
        .extracting(ProductResponse.CompareItem::slug)
        .containsExactly("gong-vuong", "gong-tron", "gong-manh");

    ProductResponse.CompareItem first = payload.items().get(0);
    assertThat(first.minPrice()).isEqualTo(1890000L);
    assertThat(first.maxPrice()).isEqualTo(2190000L);
    assertThat(first.inStock()).isTrue();
    assertThat(first.inStockVariantCount()).isEqualTo(1);
    assertThat(first.totalVariantCount()).isEqualTo(2);
    assertThat(first.thumbnailUrl()).isEqualTo("/landing/panel-boot-800.webp");
    assertThat(first.faceTags()).containsExactly("Mặt tròn");
    assertThat(first.options().color()).containsExactly("Bạc", "Đen");

    ProductResponse.CompareItem third = payload.items().get(2);
    assertThat(third.inStock()).isFalse();
    assertThat(third.inStockVariantCount()).isEqualTo(0);
    assertThat(third.totalVariantCount()).isEqualTo(1);

    assertThat(payload.attributes()).hasSize(13);
    assertThat(payload.highlights().lowestPriceSlug()).isEqualTo("gong-manh");
    assertThat(payload.highlights().highestRatedSlug()).isEqualTo("gong-vuong");
    assertThat(payload.highlights().longestWarrantySlug()).isEqualTo("gong-vuong");
    assertThat(payload.highlights().totalAttributeCount()).isEqualTo(13);
  }

  @Test
  void compareBySlugsValidatesSlugCountAndEnforcesPublicActiveOnlyVisibility() {
    assertThatThrownBy(() -> productService.compareBySlugs(null))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.compareBySlugs(List.of("  ", ",")))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.compareBySlugs(List.of("only-one,ONLY-ONE")))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    assertThatThrownBy(() -> productService.compareBySlugs(List.of("a,b,c,d,e")))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.VALIDATION_ERROR);

    Brand activeBrand = brand(1L, "Atelier Mira", "atelier-mira", StatusEnum.ACTIVE);
    Brand inactiveBrand = brand(2L, "Hidden Brand", "hidden-brand", StatusEnum.INACTIVE);
    Category rootCat = category(1L, "/1/", "Gọng kính", "gong-kinh", StatusEnum.ACTIVE);
    Category hiddenRootCat = category(2L, "/2/", "Ẩn", "an", StatusEnum.INACTIVE);
    Category visibleCat = category(11L, "/1/11/", "Gọng tròn", "gong-tron", StatusEnum.ACTIVE);
    Category childOfHiddenCat = category(21L, "/2/21/", "Con ẩn", "con-an", StatusEnum.ACTIVE);

    Product active = product(10L, activeBrand, visibleCat, "Active", "active-a", StatusEnum.ACTIVE);
    Product inactive = product(11L, activeBrand, visibleCat, "Draft", "draft-b", StatusEnum.INACTIVE);
    Product hiddenBrandProduct = product(12L, inactiveBrand, visibleCat, "HiddenBrand", "hidden-brand-p", StatusEnum.ACTIVE);
    Product hiddenCatProduct = product(13L, activeBrand, childOfHiddenCat, "HiddenCat", "hidden-cat-p", StatusEnum.ACTIVE);

    when(productRepository.findAllBySlugInAndDeletedAtIsNull(List.of("active-a", "missing-b")))
        .thenReturn(List.of(active));
    assertThatThrownBy(() -> productService.compareBySlugs(List.of("active-a", "missing-b")))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.PRODUCT_NOT_FOUND);

    authenticateAs("ROLE_ADMIN");
    when(productRepository.findAllBySlugInAndDeletedAtIsNull(List.of("active-a", "draft-b")))
        .thenReturn(List.of(active, inactive));
    assertThatThrownBy(() -> productService.compareBySlugs(List.of("active-a", "draft-b")))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.PRODUCT_NOT_FOUND);

    when(productRepository.findAllBySlugInAndDeletedAtIsNull(List.of("active-a", "hidden-brand-p")))
        .thenReturn(List.of(active, hiddenBrandProduct));
    assertThatThrownBy(() -> productService.compareBySlugs(List.of("active-a", "hidden-brand-p")))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.PRODUCT_NOT_FOUND);

    when(productRepository.findAllBySlugInAndDeletedAtIsNull(List.of("active-a", "hidden-cat-p")))
        .thenReturn(List.of(active, hiddenCatProduct));
    when(categoryRepository.findAllByIdIn(List.of(1L, 2L)))
        .thenReturn(List.of(rootCat, hiddenRootCat));
    assertThatThrownBy(() -> productService.compareBySlugs(List.of("active-a", "hidden-cat-p")))
        .isInstanceOf(AppException.class)
        .extracting("errorCode")
        .isEqualTo(ErrorCode.PRODUCT_NOT_FOUND);
  }

  private static void authenticateAs(String authority) {
    SecurityContextHolder.getContext().setAuthentication(
        new UsernamePasswordAuthenticationToken(
            UUID.randomUUID(), null, List.of(new SimpleGrantedAuthority(authority))));
  }

  private static ProductRequest.SaveProduct validRequest(
      UUID categoryId, UUID brandId, String sku, StatusEnum status) {
    return new ProductRequest.SaveProduct(
        "Gọng kính mới",
        categoryId,
        brandId,
        "Mô tả",
        "/landing/panel-shell-800.webp",
        12,
        "UNISEX",
        false,
        List.of("Mặt tròn"),
        null,
        null,
        null,
        status,
        List.of(),
        List.of(new ProductRequest.VariantInput(null, sku, "Đen", "48", "Acetate", null, 1200000L, 5)));
  }

  private static Brand brand(Long id, String name, String slug, StatusEnum status) {
    Brand brand = new Brand();
    brand.setId(id);
    brand.setPublicId(UUID.randomUUID());
    brand.setName(name);
    brand.setSlug(slug);
    brand.setStatus(status);
    Instant now = Instant.parse("2026-11-01T08:00:00Z");
    brand.setCreatedAt(now);
    brand.setUpdatedAt(now);
    return brand;
  }

  private static Category category(
      Long id, String path, String name, String slug, StatusEnum status) {
    Category category = new Category();
    category.setId(id);
    category.setPublicId(UUID.randomUUID());
    category.setPath(path);
    category.setName(name);
    category.setSlug(slug);
    category.setStatus(status);
    Instant now = Instant.parse("2026-11-01T09:00:00Z");
    category.setCreatedAt(now);
    category.setUpdatedAt(now);
    return category;
  }

  private static Product product(
      Long id, Brand brand, Category category, String name, String slug, StatusEnum status) {
    Product product = new Product();
    product.setId(id);
    product.setPublicId(UUID.randomUUID());
    product.setBrand(brand);
    product.setCategory(category);
    product.setName(name);
    product.setSlug(slug);
    product.setMinPrice(BigDecimal.valueOf(1290000L));
    product.setRatingAvg(BigDecimal.valueOf(4.8));
    product.setReviewCount(0);
    product.setWarrantyMonths(12);
    product.setGender("UNISEX");
    product.setHasLens(false);
    product.setThumbnailUrl("/landing/panel-shell-800.webp");
    product.setStatus(status);
    Instant now = Instant.parse("2026-11-20T12:00:00Z");
    product.setCreatedAt(now);
    product.setUpdatedAt(now);
    return product;
  }

  private static ProductImage image(
      Long id, Product product, String url, String alt, int sortOrder) {
    ProductImage image = new ProductImage();
    image.setId(id);
    image.setPublicId(UUID.randomUUID());
    image.setProduct(product);
    image.setUrl(url);
    image.setAlt(alt);
    image.setSortOrder(sortOrder);
    return image;
  }

  private static ProductVariant variant(
      Long id,
      Product product,
      String sku,
      String color,
      String size,
      String material,
      String lensOption,
      long price,
      int stockQty) {
    ProductVariant variant = new ProductVariant();
    variant.setId(id);
    variant.setPublicId(UUID.randomUUID());
    variant.setProduct(product);
    variant.setSku(sku);
    variant.setColor(color);
    variant.setSize(size);
    variant.setMaterial(material);
    variant.setLensOption(lensOption);
    variant.setPrice(BigDecimal.valueOf(price));
    variant.setStockQty(stockQty);
    return variant;
  }

  private static ProductVariantRepository.ProductVariantSummary summary(
      Long productId, long variantCount, Long totalStock) {
    return new ProductVariantRepository.ProductVariantSummary() {
      @Override
      public Long getProductId() {
        return productId;
      }

      @Override
      public long getVariantCount() {
        return variantCount;
      }

      @Override
      public Long getTotalStock() {
        return totalStock;
      }
    };
  }

  private static ProductVariantRepository.ExistingVariantSku existingSku(
      String sku, String publicId) {
    return new ProductVariantRepository.ExistingVariantSku() {
      @Override
      public String getSku() {
        return sku;
      }

      @Override
      public String getPublicId() {
        return publicId;
      }
    };
  }

  private static ProductRepository.CategoryProductCount catCount(Long categoryId, long count) {
    return new ProductRepository.CategoryProductCount() {
      @Override
      public Long getCategoryId() {
        return categoryId;
      }

      @Override
      public long getProductCount() {
        return count;
      }
    };
  }

  private static ProductRepository.BrandFacetRow brandFacetRow(
      String publicId, String slug, String name, long count) {
    return new ProductRepository.BrandFacetRow() {
      @Override
      public String getPublicId() {
        return publicId;
      }

      @Override
      public String getSlug() {
        return slug;
      }

      @Override
      public String getName() {
        return name;
      }

      @Override
      public long getProductCount() {
        return count;
      }
    };
  }

  private static ProductRepository.ValueFacetRow valueFacetRow(String value, long count) {
    return new ProductRepository.ValueFacetRow() {
      @Override
      public String getFacetValue() {
        return value;
      }

      @Override
      public long getFacetCount() {
        return count;
      }
    };
  }

  private static ProductRepository.PriceAndStockSummary priceAndStock(
      long totalCount, BigDecimal minPrice, BigDecimal maxPrice, long inStockCount) {
    return new ProductRepository.PriceAndStockSummary() {
      @Override
      public Long getTotalCount() {
        return totalCount;
      }

      @Override
      public BigDecimal getMinPrice() {
        return minPrice;
      }

      @Override
      public BigDecimal getMaxPrice() {
        return maxPrice;
      }

      @Override
      public Long getInStockCount() {
        return inStockCount;
      }
    };
  }

  private static ProductRepository.ProductFaceTagRow faceTagRow(Long productId, String faceTag) {
    return new ProductRepository.ProductFaceTagRow() {
      @Override
      public Long getProductId() {
        return productId;
      }

      @Override
      public String getFaceTag() {
        return faceTag;
      }
    };
  }

  private static ReviewRepository.RatingCountRow ratingCount(Short rating, long count) {
    return new ReviewRepository.RatingCountRow() {
      @Override
      public Short getRating() {
        return rating;
      }

      @Override
      public long getReviewCount() {
        return count;
      }
    };
  }
}
