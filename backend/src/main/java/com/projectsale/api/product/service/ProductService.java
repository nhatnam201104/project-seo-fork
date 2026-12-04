package com.projectsale.api.product.service;

import com.projectsale.api.brand.repository.BrandRepository;
import com.projectsale.api.category.repository.CategoryRepository;
import com.projectsale.api.product.dto.ProductRequest;
import com.projectsale.api.product.dto.ProductResponse;
import com.projectsale.api.product.mapper.ProductMapper;
import com.projectsale.api.product.repository.ProductImageRepository;
import com.projectsale.api.product.repository.ProductRepository;
import com.projectsale.api.product.repository.ProductSpecifications;
import com.projectsale.api.product.repository.ProductVariantRepository;
import com.projectsale.api.review.repository.ReviewRepository;
import com.projectsale.common.exception.AppException;
import com.projectsale.common.exception.ErrorCode;
import com.projectsale.common.response.Pagination;
import com.projectsale.entity.Brand;
import com.projectsale.entity.Category;
import com.projectsale.entity.Product;
import com.projectsale.entity.ProductImage;
import com.projectsale.entity.ProductVariant;
import com.projectsale.entity.Review;
import com.projectsale.enums.ReviewStatusEnum;
import com.projectsale.enums.StatusEnum;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Normalizer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionOperations;

@Service
@RequiredArgsConstructor
public class ProductService {

  private static final String ADMIN_AUTHORITY = "ROLE_ADMIN";
  private static final int MAX_QUERY_LENGTH = 120;
  private static final int MIN_PAGE_SIZE = 1;
  private static final int MAX_PAGE_SIZE = 100;
  private static final int MAX_REVIEW_PAGE_SIZE = 50;
  private static final int MIN_RELATED_LIMIT = 1;
  private static final int MAX_RELATED_LIMIT = 12;
  private static final int MIN_COMPARE_SLUGS = 2;
  private static final int MAX_COMPARE_SLUGS = 4;
  private static final int MAX_SLUG_LENGTH = 220;
  private static final int MAX_MULTI_FILTER_VALUES = 10;
  private static final int MAX_COLOR_OR_MATERIAL_LENGTH = 60;
  private static final int MAX_FACE_TAG_LENGTH = 32;
  private static final int MAX_SLUG_RETRIES = 3;
  private static final int MAX_IMAGES = 20;
  private static final int MAX_VARIANTS = 50;
  private static final int MAX_FACE_TAGS = 10;
  private static final int MAX_WARRANTY_MONTHS = 120;
  private static final long MAX_PRICE = 9_999_999_999L;
  private static final int MAX_STOCK_QTY = 1_000_000;
  private static final Set<String> ALLOWED_GENDERS = Set.of("MALE", "FEMALE", "UNISEX");
  private static final List<String> GENDER_FACET_ORDER = List.of("UNISEX", "MALE", "FEMALE");
  private static final Pattern SAFE_IMAGE_URL = Pattern.compile("^(https?://|/)\\S*$");
  private static final Pattern SAFE_SKU = Pattern.compile("^[A-Za-z0-9._-]+$");
  private static final Pattern COMBINING_MARKS = Pattern.compile("\\p{InCombiningDiacriticalMarks}+");
  private static final BigDecimal ZERO_RATING = BigDecimal.ZERO.setScale(1, RoundingMode.HALF_UP);

  private static final Map<String, Sort> ALLOWED_SORTS = Map.of(
      "createdAt,desc", Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id")),
      "createdAt,asc", Sort.by(Sort.Order.asc("createdAt"), Sort.Order.asc("id")),
      "updatedAt,desc", Sort.by(Sort.Order.desc("updatedAt"), Sort.Order.desc("id")),
      "updatedAt,asc", Sort.by(Sort.Order.asc("updatedAt"), Sort.Order.asc("id")),
      "minPrice,asc", Sort.by(Sort.Order.asc("minPrice"), Sort.Order.asc("id")),
      "minPrice,desc", Sort.by(Sort.Order.desc("minPrice"), Sort.Order.desc("id")),
      "name,asc", Sort.by(Sort.Order.asc("name"), Sort.Order.asc("id")),
      "name,desc", Sort.by(Sort.Order.desc("name"), Sort.Order.desc("id")),
      "ratingAvg,desc", Sort.by(
          Sort.Order.desc("ratingAvg"),
          Sort.Order.desc("reviewCount"),
          Sort.Order.desc("id")));

  private final ProductRepository productRepository;
  private final ProductVariantRepository productVariantRepository;
  private final ProductImageRepository productImageRepository;
  private final ReviewRepository reviewRepository;
  private final BrandRepository brandRepository;
  private final CategoryRepository categoryRepository;
  private final ProductSlugGenerator slugGenerator;
  private final ProductMapper productMapper;
  private final TransactionOperations transactionOperations;

  public record ReviewsPageResult(
      ProductResponse.ReviewsPayload payload,
      Pagination pagination) {
  }

  @Transactional(readOnly = true)
  public Page<ProductResponse.Item> list(
      String query,
      String categoryParam,
      String brandParam,
      Long minPrice,
      Long maxPrice,
      String genderParam,
      String statusParam,
      String sortParam,
      int page,
      int size) {
    return list(
        query,
        categoryParam,
        brandParam,
        minPrice,
        maxPrice,
        genderParam,
        null,
        null,
        null,
        null,
        statusParam,
        sortParam,
        page,
        size);
  }

  @Transactional(readOnly = true)
  public Page<ProductResponse.Item> list(
      String query,
      String categoryParam,
      String brandParam,
      Long minPrice,
      Long maxPrice,
      String genderParam,
      String colorParam,
      String materialParam,
      String faceTagParam,
      Boolean inStock,
      String statusParam,
      String sortParam,
      int page,
      int size) {
    validatePagination(page, size);
    String normalizedQuery = normalizeQuery(query);
    validatePriceRange(minPrice, maxPrice);
    List<String> normalizedGenders = normalizeFilterGenders(genderParam);
    List<String> normalizedColors = normalizeMultiFilterValues(
        colorParam, MAX_COLOR_OR_MATERIAL_LENGTH, "Màu sắc lọc");
    List<String> normalizedMaterials = normalizeMultiFilterValues(
        materialParam, MAX_COLOR_OR_MATERIAL_LENGTH, "Chất liệu lọc");
    List<String> normalizedFaceTags = normalizeMultiFilterValues(
        faceTagParam, MAX_FACE_TAG_LENGTH, "Thẻ dáng mặt lọc");
    List<String> brandTokens = parseCommaTokens(brandParam, "Thương hiệu lọc");
    Sort sort = resolveSort(sortParam);
    boolean admin = isAdmin();
    StatusEnum effectiveStatus = resolveFilterStatus(admin, statusParam);
    PageRequest pageable = PageRequest.of(page, size, sort);

    String categoryPathPrefix = null;
    String normalizedCategory = normalizeOptional(categoryParam);
    if (normalizedCategory != null) {
      Optional<Category> targetCategory = findCategoryBySlugOrUuid(normalizedCategory);
      if (targetCategory.isEmpty() || (!admin && !isCategoryVisibleWithAncestors(targetCategory.get()))) {
        return Page.empty(pageable);
      }
      categoryPathPrefix = targetCategory.get().getPath();
    }

    Set<Long> brandInternalIds = null;
    if (!brandTokens.isEmpty()) {
      brandInternalIds = new LinkedHashSet<>();
      for (String token : brandTokens) {
        Optional<Brand> targetBrand = findBrandBySlugOrUuid(token);
        if (targetBrand.isPresent() && (admin || targetBrand.get().visible())) {
          brandInternalIds.add(targetBrand.get().getId());
        }
      }
      if (brandInternalIds.isEmpty()) {
        return Page.empty(pageable);
      }
    }

    BigDecimal minPriceDecimal = minPrice == null ? null : BigDecimal.valueOf(minPrice);
    BigDecimal maxPriceDecimal = maxPrice == null ? null : BigDecimal.valueOf(maxPrice);

    Page<Product> productPage = productRepository.findAll(
        ProductSpecifications.filter(
            normalizedQuery,
            categoryPathPrefix,
            brandInternalIds,
            minPriceDecimal,
            maxPriceDecimal,
            normalizedGenders,
            normalizedColors,
            normalizedMaterials,
            normalizedFaceTags,
            inStock,
            effectiveStatus,
            !admin),
        pageable);

    if (productPage.isEmpty()) {
      return Page.empty(pageable);
    }

    List<ProductResponse.Item> items = hydrateItems(productPage.getContent(), admin);
    return new PageImpl<>(items, pageable, productPage.getTotalElements());
  }

  @Transactional(readOnly = true)
  public ProductResponse.Facets getFacets() {
    List<Category> allCategories = categoryRepository.findAllByDeletedAtIsNull();
    Map<Long, Category> categoryById = allCategories.stream()
        .collect(Collectors.toMap(Category::getId, Function.identity()));

    List<Category> visibleCategories = allCategories.stream()
        .filter(category -> isCategoryVisibleWithAncestors(
            category, category.ancestorInternalIds(), categoryById))
        .sorted(Comparator
            .comparing(Category::getPath, Comparator.nullsLast(String::compareTo))
            .thenComparing(Category::getId))
        .toList();

    if (visibleCategories.isEmpty()) {
      return emptyFacets();
    }

    List<Long> visibleCategoryIds = visibleCategories.stream()
        .map(Category::getId)
        .toList();

    Map<Long, Long> directCountByCategoryId = new HashMap<>();
    for (ProductRepository.CategoryProductCount row :
        productRepository.countPublicProductsByVisibleCategoryIds(visibleCategoryIds)) {
      directCountByCategoryId.put(row.getCategoryId(), row.getProductCount());
    }

    List<ProductResponse.CategoryFacet> categoryFacets = new ArrayList<>(visibleCategories.size());
    for (Category category : visibleCategories) {
      String prefix = category.getPath();
      long rolledUpCount = 0L;
      for (Category candidate : visibleCategories) {
        if (prefix != null && candidate.getPath() != null && candidate.getPath().startsWith(prefix)) {
          rolledUpCount += directCountByCategoryId.getOrDefault(candidate.getId(), 0L);
        }
      }
      categoryFacets.add(new ProductResponse.CategoryFacet(
          category.getPublicId(),
          category.getSlug(),
          category.getName(),
          category.getPath(),
          Math.max(0, category.depth() - 1),
          rolledUpCount));
    }

    List<ProductResponse.BrandFacet> brandFacets = productRepository
        .findPublicBrandFacets(visibleCategoryIds)
        .stream()
        .map(row -> new ProductResponse.BrandFacet(
            UUID.fromString(row.getPublicId()),
            row.getSlug(),
            row.getName(),
            row.getProductCount()))
        .toList();

    List<ProductResponse.ValueFacet> colorFacets = mapValueFacets(
        productRepository.findPublicColorFacets(visibleCategoryIds));
    List<ProductResponse.ValueFacet> materialFacets = mapValueFacets(
        productRepository.findPublicMaterialFacets(visibleCategoryIds));
    List<ProductResponse.ValueFacet> faceTagFacets = mapValueFacets(
        productRepository.findPublicFaceTagFacets(visibleCategoryIds));

    Map<String, Long> genderCounts = new HashMap<>();
    for (ProductRepository.ValueFacetRow row :
        productRepository.findPublicGenderFacets(visibleCategoryIds)) {
      if (row.getFacetValue() != null) {
        genderCounts.put(row.getFacetValue().toUpperCase(Locale.ROOT), row.getFacetCount());
      }
    }
    List<ProductResponse.ValueFacet> genderFacets = new ArrayList<>(GENDER_FACET_ORDER.size());
    for (String gender : GENDER_FACET_ORDER) {
      long count = genderCounts.getOrDefault(gender, 0L);
      if (count > 0) {
        genderFacets.add(new ProductResponse.ValueFacet(gender, count));
      }
    }

    ProductRepository.PriceAndStockSummary summary =
        productRepository.findPublicPriceAndStockSummary(visibleCategoryIds);
    long totalCount = summary == null || summary.getTotalCount() == null
        ? 0L
        : summary.getTotalCount();
    long minPrice = totalCount == 0L || summary.getMinPrice() == null
        ? 0L
        : summary.getMinPrice().longValue();
    long maxPrice = totalCount == 0L || summary.getMaxPrice() == null
        ? 0L
        : summary.getMaxPrice().longValue();
    long inStockCount = totalCount == 0L || summary.getInStockCount() == null
        ? 0L
        : summary.getInStockCount();
    long outOfStockCount = Math.max(0L, totalCount - inStockCount);

    return new ProductResponse.Facets(
        List.copyOf(categoryFacets),
        brandFacets,
        colorFacets,
        materialFacets,
        faceTagFacets,
        List.copyOf(genderFacets),
        new ProductResponse.PriceRangeFacet(minPrice, maxPrice),
        new ProductResponse.StockFacet(inStockCount, outOfStockCount));
  }

  @Transactional(readOnly = true)
  public List<ProductResponse.Item> getRelated(String slug, int limit) {
    if (limit < MIN_RELATED_LIMIT || limit > MAX_RELATED_LIMIT) {
      throw AppException.validation("Số lượng sản phẩm liên quan phải trong khoảng từ 1 đến 12");
    }
    boolean admin = isAdmin();
    Product target = requireVisibleProductBySlug(slug, admin);

    List<Product> candidates = productRepository.findAll(
        ProductSpecifications.filter(
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            StatusEnum.ACTIVE,
            true,
            target.getId()));
    if (candidates.isEmpty()) {
      return List.of();
    }

    List<Long> candidateIds = candidates.stream().map(Product::getId).toList();
    List<Long> allProductIdsForTags = new ArrayList<>(candidateIds.size() + 1);
    allProductIdsForTags.add(target.getId());
    allProductIdsForTags.addAll(candidateIds);

    Map<Long, Set<String>> faceTagsByProductId = new HashMap<>();
    for (ProductRepository.ProductFaceTagRow row :
        productRepository.findFaceTagsByProductIds(allProductIdsForTags)) {
      if (row.getFaceTag() != null && !row.getFaceTag().isBlank()) {
        faceTagsByProductId
            .computeIfAbsent(row.getProductId(), key -> new HashSet<>())
            .add(normalizeNfcLower(row.getFaceTag().trim()));
      }
    }

    Set<Long> inStockProductIds = new HashSet<>();
    for (ProductVariantRepository.ProductVariantSummary summary :
        productVariantRepository.summarizeByProductIds(candidateIds)) {
      if (summary.getTotalStock() != null && summary.getTotalStock() > 0L) {
        inStockProductIds.add(summary.getProductId());
      }
    }

    Set<String> targetFaceTags = faceTagsByProductId.getOrDefault(target.getId(), Set.of());
    Long targetCategoryId = target.getCategory().getId();
    Long targetRootCategoryId = rootCategoryId(target.getCategory());
    Long targetBrandId = target.getBrand().getId();

    List<ScoredProduct> scored = new ArrayList<>(candidates.size());
    for (Product candidate : candidates) {
      int score = 0;
      if (Objects.equals(candidate.getCategory().getId(), targetCategoryId)) {
        score += 4;
      } else if (targetRootCategoryId != null
          && Objects.equals(rootCategoryId(candidate.getCategory()), targetRootCategoryId)) {
        score += 2;
      }
      Set<String> candidateTags = faceTagsByProductId.getOrDefault(candidate.getId(), Set.of());
      for (String tag : candidateTags) {
        if (targetFaceTags.contains(tag)) {
          score += 2;
        }
      }
      if (Objects.equals(candidate.getBrand().getId(), targetBrandId)) {
        score += 2;
      }
      if (inStockProductIds.contains(candidate.getId())) {
        score += 1;
      }
      scored.add(new ScoredProduct(candidate, score));
    }

    Comparator<ScoredProduct> relatedOrder = Comparator
        .comparingInt(ScoredProduct::score).reversed()
        .thenComparing(
            (ScoredProduct item) -> item.product().getRatingAvg() == null
                ? ZERO_RATING
                : item.product().getRatingAvg(),
            Comparator.reverseOrder())
        .thenComparing(
            (ScoredProduct item) -> item.product().getCreatedAt() == null
                ? Instant.EPOCH
                : item.product().getCreatedAt(),
            Comparator.reverseOrder())
        .thenComparing(
            (ScoredProduct item) -> item.product().getId(),
            Comparator.reverseOrder());
    scored.sort(relatedOrder);

    List<Product> selected = scored.stream()
        .limit(limit)
        .map(ScoredProduct::product)
        .toList();

    return hydrateItems(selected, false);
  }

  @Transactional(readOnly = true)
  public ReviewsPageResult getReviews(String slug, Integer rating, int page, int size) {
    if (rating != null && (rating < 1 || rating > 5)) {
      throw AppException.validation("Mức đánh giá lọc phải từ 1 đến 5 sao");
    }
    if (page < 0) {
      throw AppException.validation("Số trang phải lớn hơn hoặc bằng 0");
    }
    if (size < MIN_PAGE_SIZE || size > MAX_REVIEW_PAGE_SIZE) {
      throw AppException.validation("Kích thước trang đánh giá phải trong khoảng từ 1 đến 50");
    }
    boolean admin = isAdmin();
    Product product = requireVisibleProductBySlug(slug, admin);

    Map<String, Long> starCounts = new LinkedHashMap<>();
    for (int star = 5; star >= 1; star--) {
      starCounts.put(String.valueOf(star), 0L);
    }

    long totalReviews = 0L;
    long weightedSum = 0L;
    for (ReviewRepository.RatingCountRow row :
        reviewRepository.countPublishedByRating(product.getId())) {
      if (row.getRating() == null) {
        continue;
      }
      int star = row.getRating();
      if (star >= 1 && star <= 5) {
        long count = Math.max(0L, row.getReviewCount());
        starCounts.put(String.valueOf(star), count);
        totalReviews += count;
        weightedSum += (long) star * count;
      }
    }

    BigDecimal ratingAvg = totalReviews == 0L
        ? ZERO_RATING
        : BigDecimal.valueOf(weightedSum)
            .divide(BigDecimal.valueOf(totalReviews), 1, RoundingMode.HALF_UP);

    PageRequest pageable = PageRequest.of(page, size);
    Page<Review> reviewPage = rating == null
        ? reviewRepository.findByProductIdAndStatusOrderByCreatedAtDescIdDesc(
            product.getId(), ReviewStatusEnum.PUBLISHED, pageable)
        : reviewRepository.findByProductIdAndStatusAndRatingOrderByCreatedAtDescIdDesc(
            product.getId(), ReviewStatusEnum.PUBLISHED, rating.shortValue(), pageable);

    List<ProductResponse.ReviewItem> reviewItems = reviewPage.getContent().stream()
        .map(productMapper::toReviewItem)
        .toList();

    ProductResponse.ReviewsPayload payload = new ProductResponse.ReviewsPayload(
        ratingAvg,
        totalReviews,
        Collections.unmodifiableMap(starCounts),
        reviewItems);
    return new ReviewsPageResult(payload, Pagination.from(reviewPage));
  }

  @Transactional(readOnly = true)
  public ProductResponse.ComparePayload compareBySlugs(List<String> rawSlugs) {
    List<String> slugs = normalizeCompareSlugs(rawSlugs);
    List<Product> fetched = productRepository.findAllBySlugInAndDeletedAtIsNull(slugs);
    Map<String, Product> bySlug = new HashMap<>(fetched.size());
    for (Product product : fetched) {
      if (product.getSlug() != null) {
        bySlug.put(product.getSlug().trim().toLowerCase(Locale.ROOT), product);
      }
    }

    List<Product> matched = new ArrayList<>(slugs.size());
    Set<Long> ancestorIdSet = new LinkedHashSet<>();
    for (String slug : slugs) {
      Product product = bySlug.get(slug);
      if (product == null || !product.visible()) {
        throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
      }
      Brand brand = product.getBrand();
      Category category = product.getCategory();
      if (brand == null || !brand.visible() || category == null || !category.visible()) {
        throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
      }
      ancestorIdSet.addAll(category.ancestorInternalIds());
      matched.add(product);
    }

    Map<Long, Category> ancestorsById = ancestorIdSet.isEmpty()
        ? Map.of()
        : loadAncestorsMap(List.copyOf(ancestorIdSet));
    for (Product product : matched) {
      Category category = product.getCategory();
      if (!isCategoryVisibleWithAncestors(
          category, category.ancestorInternalIds(), ancestorsById)) {
        throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
      }
    }

    List<Long> productIds = matched.stream().map(Product::getId).toList();

    Map<Long, List<ProductVariant>> variantsByProductId = new HashMap<>();
    for (ProductVariant variant :
        productVariantRepository.findAllByProductIdInAndDeletedAtIsNullOrderByProductIdAscIdAsc(
            productIds)) {
      variantsByProductId
          .computeIfAbsent(variant.getProduct().getId(), key -> new ArrayList<>())
          .add(variant);
    }

    Map<Long, List<String>> faceTagsByProductId = new HashMap<>();
    List<ProductRepository.ProductFaceTagRow> faceTagRows =
        productRepository.findFaceTagsByProductIds(productIds);
    if (faceTagRows != null) {
      for (ProductRepository.ProductFaceTagRow row : faceTagRows) {
        if (row.getFaceTag() != null && !row.getFaceTag().isBlank()) {
          faceTagsByProductId
              .computeIfAbsent(row.getProductId(), key -> new ArrayList<>())
              .add(row.getFaceTag().trim());
        }
      }
    }

    List<Long> missingThumbIds = matched.stream()
        .filter(product -> product.getThumbnailUrl() == null || product.getThumbnailUrl().isBlank())
        .map(Product::getId)
        .toList();
    Map<Long, String> fallbackThumbnailByProductId = new HashMap<>();
    if (!missingThumbIds.isEmpty()) {
      for (ProductImage image :
          productImageRepository.findAllByProductIdInOrderByProductIdAscSortOrderAscIdAsc(
              missingThumbIds)) {
        if (image.getUrl() != null && !image.getUrl().isBlank()) {
          fallbackThumbnailByProductId.putIfAbsent(
              image.getProduct().getId(), image.getUrl().trim());
        }
      }
    }

    List<ProductResponse.CompareItem> items = new ArrayList<>(matched.size());
    for (Product product : matched) {
      String resolvedThumbnail =
          product.getThumbnailUrl() != null && !product.getThumbnailUrl().isBlank()
              ? product.getThumbnailUrl().trim()
              : fallbackThumbnailByProductId.get(product.getId());
      items.add(productMapper.toCompareItem(
          product,
          variantsByProductId.getOrDefault(product.getId(), List.of()),
          faceTagsByProductId.getOrDefault(product.getId(), List.of()),
          resolvedThumbnail));
    }

    return ProductComparisonBuilder.build(items);
  }

  private static List<String> normalizeCompareSlugs(List<String> rawSlugs) {
    if (rawSlugs == null || rawSlugs.isEmpty()) {
      throw AppException.validation("Cần chọn từ 2 đến 4 sản phẩm khác nhau để so sánh");
    }
    Set<String> uniqueSlugs = new LinkedHashSet<>();
    for (String raw : rawSlugs) {
      if (raw == null) {
        continue;
      }
      for (String token : raw.split(",")) {
        String normalized = token.trim().toLowerCase(Locale.ROOT);
        if (!normalized.isEmpty()) {
          if (normalized.length() > MAX_SLUG_LENGTH) {
            throw AppException.validation("Đường dẫn sản phẩm so sánh không hợp lệ");
          }
          uniqueSlugs.add(normalized);
        }
      }
    }
    if (uniqueSlugs.size() < MIN_COMPARE_SLUGS || uniqueSlugs.size() > MAX_COMPARE_SLUGS) {
      throw AppException.validation("Cần chọn từ 2 đến 4 sản phẩm khác nhau để so sánh");
    }
    return List.copyOf(uniqueSlugs);
  }

  @Transactional(readOnly = true)
  public ProductResponse.Detail getBySlug(String slug) {
    boolean admin = isAdmin();
    Product product = productRepository
        .findBySlugAndDeletedAtIsNull(slug)
        .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
    return toVisibleDetail(product, admin);
  }

  @Transactional(readOnly = true)
  public ProductResponse.Detail getById(UUID publicId) {
    boolean admin = isAdmin();
    Product product = productRepository
        .findByPublicIdAndDeletedAtIsNull(publicId)
        .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
    return toVisibleDetail(product, admin);
  }

  public ProductResponse.Detail create(ProductRequest.SaveProduct request) {
    NormalizedProductInput input = normalizeInput(request, true);
    for (int attempt = 0; attempt < MAX_SLUG_RETRIES; attempt++) {
      try {
        return transactionOperations.execute(status -> createInTransaction(input));
      } catch (DataIntegrityViolationException exception) {
        if (isSkuConstraintViolation(exception)) {
          throw new AppException(ErrorCode.PRODUCT_SKU_CONFLICT);
        }
        if (attempt == MAX_SLUG_RETRIES - 1) {
          throw new AppException(
              ErrorCode.CONFLICT,
              "Không thể tạo đường dẫn sản phẩm duy nhất, vui lòng thử lại");
        }
      }
    }

    throw new AppException(
        ErrorCode.CONFLICT,
        "Không thể tạo đường dẫn sản phẩm duy nhất, vui lòng thử lại");
  }

  private ProductResponse.Detail createInTransaction(NormalizedProductInput input) {
    Category category = categoryRepository
        .findByPublicIdAndDeletedAtIsNull(input.categoryId())
        .orElseThrow(() -> new AppException(ErrorCode.CATEGORY_NOT_FOUND));
    Brand brand = brandRepository
        .findByPublicIdAndDeletedAtIsNull(input.brandId())
        .orElseThrow(() -> new AppException(ErrorCode.BRAND_NOT_FOUND));

    assertNoGlobalSkuConflicts(input.variants());

    Product product = new Product();
    product.setCategory(category);
    product.setBrand(brand);
    product.setName(input.name());
    product.setSlug(slugGenerator.generateUnique(input.name(), productRepository::existsBySlug));
    product.setDescription(input.description());
    product.setMinPrice(computeMinPrice(input.variants()));
    product.setThumbnailUrl(resolveThumbnailUrl(input.thumbnailUrl(), input.images()));
    product.setRatingAvg(ZERO_RATING);
    product.setReviewCount(0);
    product.setWarrantyMonths(input.warrantyMonths());
    product.setGender(input.gender());
    product.setHasLens(input.hasLens());
    product.setFaceTags(new ArrayList<>(input.faceTags()));
    product.setMetaTitle(input.metaTitle());
    product.setMetaDescription(input.metaDescription());
    product.setOgImage(input.ogImage());
    product.setStatus(input.status());

    Product savedProduct = productRepository.saveAndFlush(product);

    List<ProductImage> savedImages = List.of();
    if (!input.images().isEmpty()) {
      List<ProductImage> imagesToSave = input.images().stream()
          .map(imageInput -> toImageEntity(savedProduct, imageInput))
          .toList();
      savedImages = productImageRepository.saveAllAndFlush(imagesToSave);
    }

    List<ProductVariant> variantsToSave = input.variants().stream()
        .map(variantInput -> toNewVariantEntity(savedProduct, variantInput))
        .toList();
    List<ProductVariant> savedVariants = productVariantRepository.saveAllAndFlush(variantsToSave);

    List<ProductResponse.CategoryCrumb> breadcrumb = buildCategoryBreadcrumb(category);
    return productMapper.toDetail(
        savedProduct,
        breadcrumb,
        List.copyOf(savedProduct.getFaceTags()),
        savedImages,
        savedVariants,
        true);
  }

  @Transactional
  public ProductResponse.Detail update(UUID publicId, ProductRequest.SaveProduct request) {
    NormalizedProductInput input = normalizeInput(request, false);
    Product product = productRepository
        .findByPublicIdAndDeletedAtIsNull(publicId)
        .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
    Category category = categoryRepository
        .findByPublicIdAndDeletedAtIsNull(input.categoryId())
        .orElseThrow(() -> new AppException(ErrorCode.CATEGORY_NOT_FOUND));
    Brand brand = brandRepository
        .findByPublicIdAndDeletedAtIsNull(input.brandId())
        .orElseThrow(() -> new AppException(ErrorCode.BRAND_NOT_FOUND));

    List<ProductVariant> existingVariants =
        productVariantRepository.findAllByProductIdOrderByIdAsc(product.getId());
    Map<UUID, ProductVariant> existingByPublicId = existingVariants.stream()
        .collect(Collectors.toMap(ProductVariant::getPublicId, Function.identity()));

    for (NormalizedVariantInput variantInput : input.variants()) {
      if (variantInput.id() != null && !existingByPublicId.containsKey(variantInput.id())) {
        throw new AppException(ErrorCode.PRODUCT_VARIANT_NOT_FOUND);
      }
    }

    assertNoGlobalSkuConflicts(input.variants());

    Instant now = Instant.now();
    product.setCategory(category);
    product.setBrand(brand);
    product.setName(input.name());
    product.setDescription(input.description());
    product.setMinPrice(computeMinPrice(input.variants()));
    product.setThumbnailUrl(resolveThumbnailUrl(input.thumbnailUrl(), input.images()));
    product.setWarrantyMonths(input.warrantyMonths());
    product.setGender(input.gender());
    product.setHasLens(input.hasLens());
    product.setMetaTitle(input.metaTitle());
    product.setMetaDescription(input.metaDescription());
    product.setOgImage(input.ogImage());
    product.setStatus(input.status());
    product.setUpdatedAt(now);

    List<String> currentFaceTags = new ArrayList<>(product.getFaceTags());
    if (!currentFaceTags.equals(input.faceTags())) {
      if (!currentFaceTags.isEmpty()) {
        product.getFaceTags().clear();
        productRepository.saveAndFlush(product);
      }
      if (!input.faceTags().isEmpty()) {
        product.getFaceTags().addAll(input.faceTags());
      }
    }

    Product savedProduct = productRepository.saveAndFlush(product);

    productImageRepository.deleteAllByProductId(savedProduct.getId());
    List<ProductImage> savedImages = List.of();
    if (!input.images().isEmpty()) {
      List<ProductImage> imagesToSave = input.images().stream()
          .map(imageInput -> toImageEntity(savedProduct, imageInput))
          .toList();
      savedImages = productImageRepository.saveAllAndFlush(imagesToSave);
    }

    Set<UUID> keptPublicIds = new HashSet<>();
    List<ProductVariant> activeVariants = new ArrayList<>(input.variants().size());
    List<ProductVariant> variantsToPersist = new ArrayList<>();

    for (NormalizedVariantInput variantInput : input.variants()) {
      if (variantInput.id() != null) {
        ProductVariant existing = existingByPublicId.get(variantInput.id());
        existing.setSku(variantInput.sku());
        existing.setColor(variantInput.color());
        existing.setSize(variantInput.size());
        existing.setMaterial(variantInput.material());
        existing.setLensOption(variantInput.lensOption());
        existing.setPrice(toPriceDecimal(variantInput.price()));
        existing.setStockQty(variantInput.stockQty());
        existing.setUpdatedAt(now);
        keptPublicIds.add(existing.getPublicId());
        activeVariants.add(existing);
        variantsToPersist.add(existing);
      } else {
        ProductVariant createdVariant = toNewVariantEntity(savedProduct, variantInput);
        activeVariants.add(createdVariant);
        variantsToPersist.add(createdVariant);
      }
    }

    for (ProductVariant existing : existingVariants) {
      if (!keptPublicIds.contains(existing.getPublicId())) {
        existing.setDeletedAt(now);
        existing.setUpdatedAt(now);
        variantsToPersist.add(existing);
      }
    }

    try {
      productVariantRepository.saveAllAndFlush(variantsToPersist);
    } catch (DataIntegrityViolationException exception) {
      if (isSkuConstraintViolation(exception)) {
        throw new AppException(ErrorCode.PRODUCT_SKU_CONFLICT);
      }
      throw exception;
    }

    List<ProductResponse.CategoryCrumb> breadcrumb = buildCategoryBreadcrumb(category);
    return productMapper.toDetail(
        savedProduct,
        breadcrumb,
        List.copyOf(savedProduct.getFaceTags()),
        savedImages,
        activeVariants,
        true);
  }

  @Transactional
  public void delete(UUID publicId) {
    Product product = productRepository
        .findByPublicIdAndDeletedAtIsNull(publicId)
        .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
    Instant now = Instant.now();
    product.setDeletedAt(now);
    product.setUpdatedAt(now);
    productRepository.save(product);

    List<ProductVariant> variants =
        productVariantRepository.findAllByProductIdOrderByIdAsc(product.getId());
    if (!variants.isEmpty()) {
      for (ProductVariant variant : variants) {
        variant.setDeletedAt(now);
        variant.setUpdatedAt(now);
      }
      productVariantRepository.saveAll(variants);
    }
  }

  private List<ProductResponse.Item> hydrateItems(List<Product> products, boolean admin) {
    if (products.isEmpty()) {
      return List.of();
    }
    List<Long> productIds = products.stream().map(Product::getId).toList();

    Map<Long, List<ProductVariant>> variantsByProductId = new HashMap<>();
    for (ProductVariant variant :
        productVariantRepository.findAllByProductIdInAndDeletedAtIsNullOrderByProductIdAscIdAsc(
            productIds)) {
      variantsByProductId
          .computeIfAbsent(variant.getProduct().getId(), key -> new ArrayList<>())
          .add(variant);
    }

    Map<Long, List<ProductImage>> imagesByProductId = new HashMap<>();
    for (ProductImage image :
        productImageRepository.findAllByProductIdInOrderByProductIdAscSortOrderAscIdAsc(
            productIds)) {
      imagesByProductId
          .computeIfAbsent(image.getProduct().getId(), key -> new ArrayList<>())
          .add(image);
    }

    List<ProductResponse.Item> items = new ArrayList<>(products.size());
    for (Product product : products) {
      items.add(productMapper.toItem(
          product,
          variantsByProductId.getOrDefault(product.getId(), List.of()),
          imagesByProductId.getOrDefault(product.getId(), List.of()),
          admin));
    }
    return items;
  }

  private Product requireVisibleProductBySlug(String slug, boolean admin) {
    Product product = productRepository
        .findBySlugAndDeletedAtIsNull(slug)
        .orElseThrow(() -> new AppException(ErrorCode.PRODUCT_NOT_FOUND));
    if (!admin) {
      Category category = product.getCategory();
      Brand brand = product.getBrand();
      List<Long> ancestorIds = category.ancestorInternalIds();
      Map<Long, Category> ancestorsById = loadAncestorsMap(ancestorIds);
      if (!product.visible()
          || !brand.visible()
          || !isCategoryVisibleWithAncestors(category, ancestorIds, ancestorsById)) {
        throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
      }
    }
    return product;
  }

  private ProductResponse.Detail toVisibleDetail(Product product, boolean admin) {
    Category category = product.getCategory();
    Brand brand = product.getBrand();
    List<Long> ancestorIds = category.ancestorInternalIds();
    Map<Long, Category> ancestorsById = loadAncestorsMap(ancestorIds);

    if (!admin) {
      if (!product.visible()
          || !brand.visible()
          || !isCategoryVisibleWithAncestors(category, ancestorIds, ancestorsById)) {
        throw new AppException(ErrorCode.PRODUCT_NOT_FOUND);
      }
    }

    List<ProductResponse.CategoryCrumb> breadcrumb =
        buildCategoryBreadcrumb(category, ancestorIds, ancestorsById);
    List<ProductImage> images =
        productImageRepository.findAllByProductIdOrderBySortOrderAscIdAsc(product.getId());
    List<ProductVariant> variants =
        productVariantRepository.findAllByProductIdOrderByIdAsc(product.getId());
    List<String> faceTags = List.copyOf(product.getFaceTags());

    return productMapper.toDetail(product, breadcrumb, faceTags, images, variants, admin);
  }

  private void assertNoGlobalSkuConflicts(List<NormalizedVariantInput> variants) {
    List<String> skus = variants.stream().map(NormalizedVariantInput::sku).toList();
    List<ProductVariantRepository.ExistingVariantSku> existingRows =
        productVariantRepository.findAllExistingSkus(skus);
    if (existingRows.isEmpty()) {
      return;
    }
    Map<String, String> existingPublicIdBySku = new HashMap<>();
    for (ProductVariantRepository.ExistingVariantSku row : existingRows) {
      existingPublicIdBySku.put(row.getSku(), row.getPublicId());
    }
    for (NormalizedVariantInput variant : variants) {
      String existingPublicId = existingPublicIdBySku.get(variant.sku());
      if (existingPublicId != null
          && (variant.id() == null || !existingPublicId.equals(variant.id().toString()))) {
        throw new AppException(
            ErrorCode.PRODUCT_SKU_CONFLICT,
            ErrorCode.PRODUCT_SKU_CONFLICT.defaultMessage(),
            "SKU trùng lặp: " + variant.sku());
      }
    }
  }

  private Optional<Category> findCategoryBySlugOrUuid(String rawValue) {
    UUID parsedUuid = parseUuidOrNull(rawValue);
    if (parsedUuid != null) {
      return categoryRepository.findByPublicIdAndDeletedAtIsNull(parsedUuid);
    }
    return categoryRepository.findBySlugAndDeletedAtIsNull(rawValue);
  }

  private Optional<Brand> findBrandBySlugOrUuid(String rawValue) {
    UUID parsedUuid = parseUuidOrNull(rawValue);
    if (parsedUuid != null) {
      return brandRepository.findByPublicIdAndDeletedAtIsNull(parsedUuid);
    }
    return brandRepository.findBySlugAndDeletedAtIsNull(rawValue);
  }

  private boolean isCategoryVisibleWithAncestors(Category category) {
    List<Long> ancestorIds = category.ancestorInternalIds();
    Map<Long, Category> ancestorsById = loadAncestorsMap(ancestorIds);
    return isCategoryVisibleWithAncestors(category, ancestorIds, ancestorsById);
  }

  private static boolean isCategoryVisibleWithAncestors(
      Category category,
      List<Long> ancestorIds,
      Map<Long, Category> ancestorsById) {
    if (!category.visible()) {
      return false;
    }
    for (Long ancestorId : ancestorIds) {
      Category ancestor = ancestorsById.get(ancestorId);
      if (ancestor == null || !ancestor.visible()) {
        return false;
      }
    }
    return true;
  }

  private Map<Long, Category> loadAncestorsMap(List<Long> ancestorIds) {
    if (ancestorIds.isEmpty()) {
      return Map.of();
    }
    return categoryRepository.findAllByIdIn(ancestorIds).stream()
        .collect(Collectors.toMap(Category::getId, Function.identity()));
  }

  private List<ProductResponse.CategoryCrumb> buildCategoryBreadcrumb(Category category) {
    List<Long> ancestorIds = category.ancestorInternalIds();
    Map<Long, Category> ancestorsById = loadAncestorsMap(ancestorIds);
    return buildCategoryBreadcrumb(category, ancestorIds, ancestorsById);
  }

  private List<ProductResponse.CategoryCrumb> buildCategoryBreadcrumb(
      Category category,
      List<Long> ancestorIds,
      Map<Long, Category> ancestorsById) {
    List<ProductResponse.CategoryCrumb> breadcrumb = new ArrayList<>(ancestorIds.size() + 1);
    for (Long ancestorId : ancestorIds) {
      Category ancestor = ancestorsById.get(ancestorId);
      if (ancestor != null) {
        breadcrumb.add(productMapper.toCategoryCrumb(ancestor));
      }
    }
    breadcrumb.add(productMapper.toCategoryCrumb(category));
    return breadcrumb;
  }

  private static ProductResponse.Facets emptyFacets() {
    return new ProductResponse.Facets(
        List.of(),
        List.of(),
        List.of(),
        List.of(),
        List.of(),
        List.of(),
        new ProductResponse.PriceRangeFacet(0L, 0L),
        new ProductResponse.StockFacet(0L, 0L));
  }

  private static List<ProductResponse.ValueFacet> mapValueFacets(
      List<ProductRepository.ValueFacetRow> rows) {
    if (rows == null || rows.isEmpty()) {
      return List.of();
    }
    return rows.stream()
        .filter(row -> row.getFacetValue() != null && !row.getFacetValue().isBlank())
        .map(row -> new ProductResponse.ValueFacet(row.getFacetValue().trim(), row.getFacetCount()))
        .toList();
  }

  private static Long rootCategoryId(Category category) {
    if (category == null) {
      return null;
    }
    List<Long> ancestors = category.ancestorInternalIds();
    if (!ancestors.isEmpty()) {
      return ancestors.get(0);
    }
    return category.getId();
  }

  private static String normalizeNfcLower(String value) {
    return Normalizer.normalize(value, Normalizer.Form.NFC).toLowerCase(Locale.ROOT);
  }

  private static ProductImage toImageEntity(Product product, NormalizedImageInput input) {
    ProductImage image = new ProductImage();
    image.setProduct(product);
    image.setUrl(input.url());
    image.setAlt(input.alt());
    image.setSortOrder(input.sortOrder());
    return image;
  }

  private static ProductVariant toNewVariantEntity(Product product, NormalizedVariantInput input) {
    ProductVariant variant = new ProductVariant();
    variant.setProduct(product);
    variant.setSku(input.sku());
    variant.setColor(input.color());
    variant.setSize(input.size());
    variant.setMaterial(input.material());
    variant.setLensOption(input.lensOption());
    variant.setPrice(toPriceDecimal(input.price()));
    variant.setStockQty(input.stockQty());
    return variant;
  }

  private static BigDecimal computeMinPrice(List<NormalizedVariantInput> variants) {
    long min = variants.stream()
        .mapToLong(NormalizedVariantInput::price)
        .min()
        .orElse(0L);
    return toPriceDecimal(min);
  }

  private static BigDecimal toPriceDecimal(long price) {
    return BigDecimal.valueOf(price).setScale(2, RoundingMode.UNNECESSARY);
  }

  private static String resolveThumbnailUrl(
      String explicitThumbnail, List<NormalizedImageInput> sortedImages) {
    if (explicitThumbnail != null) {
      return explicitThumbnail;
    }
    if (!sortedImages.isEmpty()) {
      return sortedImages.get(0).url();
    }
    return null;
  }

  private static boolean isSkuConstraintViolation(DataIntegrityViolationException exception) {
    Throwable cursor = exception;
    while (cursor != null) {
      String message = cursor.getMessage();
      if (message != null) {
        String lower = message.toLowerCase(Locale.ROOT);
        if (lower.contains("uk_product_variants_sku")
            || (lower.contains("product_variants") && lower.contains("sku"))) {
          return true;
        }
      }
      cursor = cursor.getCause();
    }
    return false;
  }

  private boolean isAdmin() {
    Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
    if (authentication == null || !authentication.isAuthenticated()) {
      return false;
    }
    return authentication.getAuthorities().stream()
        .anyMatch(authority -> ADMIN_AUTHORITY.equals(authority.getAuthority()));
  }

  private static void validatePagination(int page, int size) {
    if (page < 0) {
      throw AppException.validation("Số trang phải lớn hơn hoặc bằng 0");
    }
    if (size < MIN_PAGE_SIZE || size > MAX_PAGE_SIZE) {
      throw AppException.validation("Kích thước trang phải trong khoảng từ 1 đến 100");
    }
  }

  private static String normalizeQuery(String query) {
    if (query == null || query.isBlank()) {
      return null;
    }
    String trimmed = query.trim();
    if (trimmed.length() > MAX_QUERY_LENGTH) {
      throw AppException.validation("Từ khóa tìm kiếm tối đa 120 ký tự");
    }
    return trimmed;
  }

  private static void validatePriceRange(Long minPrice, Long maxPrice) {
    if (minPrice != null && (minPrice < 0 || minPrice > MAX_PRICE)) {
      throw AppException.validation("Giá tối thiểu phải từ 0 đến 9999999999");
    }
    if (maxPrice != null && (maxPrice < 0 || maxPrice > MAX_PRICE)) {
      throw AppException.validation("Giá tối đa phải từ 0 đến 9999999999");
    }
    if (minPrice != null && maxPrice != null && minPrice > maxPrice) {
      throw AppException.validation("Giá tối thiểu không được lớn hơn giá tối đa");
    }
  }

  private static List<String> parseCommaTokens(String raw, String fieldLabel) {
    String trimmed = normalizeOptional(raw);
    if (trimmed == null) {
      return List.of();
    }
    String[] parts = trimmed.split(",");
    Set<String> tokens = new LinkedHashSet<>();
    for (String part : parts) {
      String token = normalizeOptional(part);
      if (token != null) {
        tokens.add(token);
      }
    }
    if (tokens.size() > MAX_MULTI_FILTER_VALUES) {
      throw AppException.validation(fieldLabel + " chỉ hỗ trợ tối đa 10 giá trị");
    }
    return List.copyOf(tokens);
  }

  private static List<String> normalizeMultiFilterValues(
      String raw, int maxItemLength, String fieldLabel) {
    List<String> tokens = parseCommaTokens(raw, fieldLabel);
    if (tokens.isEmpty()) {
      return List.of();
    }
    List<String> normalized = new ArrayList<>(tokens.size());
    for (String token : tokens) {
      if (token.length() > maxItemLength) {
        throw AppException.validation(
            fieldLabel + " có giá trị vượt quá " + maxItemLength + " ký tự");
      }
      normalized.add(normalizeNfcLower(token));
    }
    return List.copyOf(normalized);
  }

  private static List<String> normalizeFilterGenders(String genderParam) {
    List<String> tokens = parseCommaTokens(genderParam, "Giới tính lọc");
    if (tokens.isEmpty()) {
      return List.of();
    }
    List<String> normalized = new ArrayList<>(tokens.size());
    for (String token : tokens) {
      String upper = token.toUpperCase(Locale.ROOT);
      if (!ALLOWED_GENDERS.contains(upper)) {
        throw AppException.validation("Giới tính lọc chỉ chấp nhận MALE, FEMALE hoặc UNISEX");
      }
      normalized.add(upper);
    }
    return List.copyOf(normalized);
  }

  private static String normalizeSingleGender(String genderParam) {
    String trimmed = normalizeOptional(genderParam);
    if (trimmed == null) {
      return null;
    }
    String upper = trimmed.toUpperCase(Locale.ROOT);
    if (!ALLOWED_GENDERS.contains(upper)) {
      throw AppException.validation("Giới tính lọc chỉ chấp nhận MALE, FEMALE hoặc UNISEX");
    }
    return upper;
  }

  private static Sort resolveSort(String sortParam) {
    if (sortParam == null || sortParam.isBlank()) {
      return ALLOWED_SORTS.get("createdAt,desc");
    }
    Sort sort = ALLOWED_SORTS.get(sortParam.trim());
    if (sort == null) {
      throw AppException.validation("Tham số sắp xếp không hợp lệ");
    }
    return sort;
  }

  private static StatusEnum resolveFilterStatus(boolean admin, String statusParam) {
    if (!admin) {
      return StatusEnum.ACTIVE;
    }
    if (statusParam == null || statusParam.isBlank()) {
      return null;
    }
    try {
      return StatusEnum.valueOf(statusParam.trim());
    } catch (IllegalArgumentException exception) {
      throw AppException.validation("Trạng thái sản phẩm chỉ chấp nhận ACTIVE hoặc INACTIVE");
    }
  }

  private static NormalizedProductInput normalizeInput(
      ProductRequest.SaveProduct request, boolean creating) {
    if (request == null) {
      throw AppException.validation("Dữ liệu sản phẩm không được để trống");
    }
    String name = normalizeOptional(request.name());
    if (name == null || name.length() > 200) {
      throw AppException.validation("Tên sản phẩm không hợp lệ");
    }
    if (request.categoryId() == null) {
      throw AppException.validation("Danh mục không được để trống");
    }
    if (request.brandId() == null) {
      throw AppException.validation("Thương hiệu không được để trống");
    }
    String description = normalizeOptional(request.description());
    if (description != null && description.length() > 10000) {
      throw AppException.validation("Mô tả sản phẩm tối đa 10000 ký tự");
    }
    String thumbnailUrl = normalizeOptional(request.thumbnailUrl());
    validateSafeUrl(thumbnailUrl, "Ảnh đại diện");

    int warrantyMonths = request.warrantyMonths() == null ? 0 : request.warrantyMonths();
    if (warrantyMonths < 0 || warrantyMonths > MAX_WARRANTY_MONTHS) {
      throw AppException.validation("Thời gian bảo hành phải từ 0 đến 120 tháng");
    }

    String gender = normalizeSingleGender(request.gender());
    boolean hasLens = Boolean.TRUE.equals(request.hasLens());

    List<String> faceTags = normalizeFaceTags(request.faceTags());

    String metaTitle = normalizeOptional(request.metaTitle());
    if (metaTitle != null && metaTitle.length() > 160) {
      throw AppException.validation("Meta title tối đa 160 ký tự");
    }
    String metaDescription = normalizeOptional(request.metaDescription());
    if (metaDescription != null && metaDescription.length() > 255) {
      throw AppException.validation("Meta description tối đa 255 ký tự");
    }
    String ogImage = normalizeOptional(request.ogImage());
    validateSafeUrl(ogImage, "OG image");

    StatusEnum status = request.status();
    if (status == null) {
      if (creating) {
        status = StatusEnum.ACTIVE;
      } else {
        throw AppException.validation("Trạng thái sản phẩm không được để trống");
      }
    }

    List<NormalizedImageInput> images = normalizeImages(request.images());
    List<NormalizedVariantInput> variants = normalizeVariants(request.variants(), creating);

    return new NormalizedProductInput(
        name,
        request.categoryId(),
        request.brandId(),
        description,
        thumbnailUrl,
        warrantyMonths,
        gender,
        hasLens,
        faceTags,
        metaTitle,
        metaDescription,
        ogImage,
        status,
        images,
        variants);
  }

  private static List<String> normalizeFaceTags(List<String> rawTags) {
    if (rawTags == null || rawTags.isEmpty()) {
      return List.of();
    }
    if (rawTags.size() > MAX_FACE_TAGS) {
      throw AppException.validation("Tối đa 10 thẻ dáng mặt");
    }
    List<String> normalized = new ArrayList<>();
    Set<String> seenKeys = new HashSet<>();
    for (String rawTag : rawTags) {
      String trimmed = normalizeOptional(rawTag);
      if (trimmed == null || trimmed.length() > 32) {
        throw AppException.validation("Mỗi thẻ dáng mặt phải không rỗng và tối đa 32 ký tự");
      }
      String key = foldForCaseAndAccentInsensitiveKey(trimmed);
      if (seenKeys.add(key)) {
        normalized.add(trimmed);
      }
    }
    return List.copyOf(normalized);
  }

  private static String foldForCaseAndAccentInsensitiveKey(String value) {
    String replaced = value.replace('đ', 'd').replace('Đ', 'D');
    String decomposed = Normalizer.normalize(replaced, Normalizer.Form.NFD);
    return COMBINING_MARKS.matcher(decomposed).replaceAll("").toLowerCase(Locale.ROOT);
  }

  private static List<NormalizedImageInput> normalizeImages(List<ProductRequest.ImageInput> rawImages) {
    if (rawImages == null || rawImages.isEmpty()) {
      return List.of();
    }
    if (rawImages.size() > MAX_IMAGES) {
      throw AppException.validation("Tối đa 20 ảnh sản phẩm");
    }
    List<IndexedImageInput> indexed = new ArrayList<>(rawImages.size());
    for (int i = 0; i < rawImages.size(); i++) {
      ProductRequest.ImageInput raw = rawImages.get(i);
      if (raw == null) {
        throw AppException.validation("Thông tin ảnh sản phẩm không hợp lệ");
      }
      String url = normalizeOptional(raw.url());
      if (url == null) {
        throw AppException.validation("Đường dẫn ảnh không được để trống");
      }
      validateSafeUrl(url, "Đường dẫn ảnh");
      String alt = normalizeOptional(raw.alt());
      if (alt != null && alt.length() > 160) {
        throw AppException.validation("Mô tả ảnh tối đa 160 ký tự");
      }
      int sortOrder = raw.sortOrder() == null ? i : raw.sortOrder();
      if (sortOrder < 0) {
        throw AppException.validation("Thứ tự ảnh phải lớn hơn hoặc bằng 0");
      }
      indexed.add(new IndexedImageInput(i, new NormalizedImageInput(url, alt, sortOrder)));
    }
    indexed.sort(Comparator
        .comparingInt((IndexedImageInput item) -> item.image().sortOrder())
        .thenComparingInt(IndexedImageInput::index));
    return indexed.stream().map(IndexedImageInput::image).toList();
  }

  private static List<NormalizedVariantInput> normalizeVariants(
      List<ProductRequest.VariantInput> rawVariants, boolean creating) {
    if (rawVariants == null || rawVariants.isEmpty()) {
      throw AppException.validation("Sản phẩm phải có ít nhất 1 biến thể");
    }
    if (rawVariants.size() > MAX_VARIANTS) {
      throw AppException.validation("Sản phẩm chỉ hỗ trợ tối đa 50 biến thể");
    }

    List<NormalizedVariantInput> normalized = new ArrayList<>(rawVariants.size());
    Set<String> seenSkus = new HashSet<>();
    Set<UUID> seenIds = new HashSet<>();
    Set<VariantCombinationKey> seenCombinations = new HashSet<>();

    for (ProductRequest.VariantInput raw : rawVariants) {
      if (raw == null) {
        throw AppException.validation("Thông tin biến thể không hợp lệ");
      }
      UUID variantId = creating ? null : raw.id();
      if (variantId != null && !seenIds.add(variantId)) {
        throw AppException.validation("Trùng mã định danh biến thể trong cùng yêu cầu");
      }
      String sku = normalizeOptional(raw.sku());
      if (sku == null || sku.length() > 64 || !SAFE_SKU.matcher(sku).matches()) {
        throw AppException.validation(
            "Mã SKU tối đa 64 ký tự và chỉ chấp nhận chữ cái, chữ số, dấu chấm, gạch dưới, gạch nối");
      }
      if (!seenSkus.add(sku)) {
        throw AppException.validation("Trùng mã SKU trong cùng yêu cầu: " + sku);
      }
      String color = normalizeOptional(raw.color());
      if (color != null && color.length() > 60) {
        throw AppException.validation("Màu sắc tối đa 60 ký tự");
      }
      String size = normalizeOptional(raw.size());
      if (size != null && size.length() > 30) {
        throw AppException.validation("Kích thước tối đa 30 ký tự");
      }
      String material = normalizeOptional(raw.material());
      if (material != null && material.length() > 60) {
        throw AppException.validation("Chất liệu tối đa 60 ký tự");
      }
      String lensOption = normalizeOptional(raw.lensOption());
      if (lensOption != null && lensOption.length() > 60) {
        throw AppException.validation("Tùy chọn tròng tối đa 60 ký tự");
      }
      if (raw.price() == null || raw.price() < 0 || raw.price() > MAX_PRICE) {
        throw AppException.validation("Giá biến thể phải từ 0 đến 9999999999");
      }
      if (raw.stockQty() == null || raw.stockQty() < 0 || raw.stockQty() > MAX_STOCK_QTY) {
        throw AppException.validation("Số lượng tồn kho phải từ 0 đến 1000000");
      }

      VariantCombinationKey combinationKey = new VariantCombinationKey(
          normalizeCombinationPart(color),
          normalizeCombinationPart(size),
          normalizeCombinationPart(material),
          normalizeCombinationPart(lensOption));
      if (!seenCombinations.add(combinationKey)) {
        throw AppException.validation(
            "Không được trùng tổ hợp thuộc tính biến thể (màu sắc, kích thước, chất liệu, tùy chọn tròng)");
      }

      normalized.add(new NormalizedVariantInput(
          variantId,
          sku,
          color,
          size,
          material,
          lensOption,
          raw.price(),
          raw.stockQty()));
    }
    return List.copyOf(normalized);
  }

  private static String normalizeCombinationPart(String value) {
    return value == null ? "" : value.toLowerCase(Locale.ROOT);
  }

  private static void validateSafeUrl(String url, String fieldLabel) {
    if (url != null && (url.length() > 255 || !SAFE_IMAGE_URL.matcher(url).matches())) {
      throw AppException.validation(
          fieldLabel + " phải bắt đầu bằng http://, https:// hoặc / và tối đa 255 ký tự");
    }
  }

  private static UUID parseUuidOrNull(String raw) {
    try {
      return UUID.fromString(raw);
    } catch (IllegalArgumentException exception) {
      return null;
    }
  }

  private static String normalizeOptional(String value) {
    if (value == null) {
      return null;
    }
    String trimmed = value.trim();
    return trimmed.isEmpty() ? null : trimmed;
  }

  private record ScoredProduct(Product product, int score) {
  }

  private record VariantCombinationKey(
      String color,
      String size,
      String material,
      String lensOption) {
  }

  private record IndexedImageInput(int index, NormalizedImageInput image) {
  }

  private record NormalizedImageInput(String url, String alt, int sortOrder) {
  }

  private record NormalizedVariantInput(
      UUID id,
      String sku,
      String color,
      String size,
      String material,
      String lensOption,
      long price,
      int stockQty) {
  }

  private record NormalizedProductInput(
      String name,
      UUID categoryId,
      UUID brandId,
      String description,
      String thumbnailUrl,
      int warrantyMonths,
      String gender,
      boolean hasLens,
      List<String> faceTags,
      String metaTitle,
      String metaDescription,
      String ogImage,
      StatusEnum status,
      List<NormalizedImageInput> images,
      List<NormalizedVariantInput> variants) {
  }
}
