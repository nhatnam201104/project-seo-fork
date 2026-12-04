package com.projectsale.api.product.controller;

import com.projectsale.api.product.dto.ProductRequest;
import com.projectsale.api.product.dto.ProductResponse;
import com.projectsale.api.product.service.ProductService;
import com.projectsale.common.response.ApiResponse;
import jakarta.validation.Valid;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/products")
@RequiredArgsConstructor
public class ProductController {

  private final ProductService productService;

  @GetMapping
  public ApiResponse<List<ProductResponse.Item>> list(
      @RequestParam(name = "q", required = false) String query,
      @RequestParam(name = "category", required = false) String category,
      @RequestParam(name = "brand", required = false) String brand,
      @RequestParam(name = "minPrice", required = false) Long minPrice,
      @RequestParam(name = "maxPrice", required = false) Long maxPrice,
      @RequestParam(name = "gender", required = false) String gender,
      @RequestParam(name = "color", required = false) String color,
      @RequestParam(name = "material", required = false) String material,
      @RequestParam(name = "faceTag", required = false) String faceTag,
      @RequestParam(name = "inStock", required = false) Boolean inStock,
      @RequestParam(name = "status", required = false) String status,
      @RequestParam(name = "sort", required = false) String sort,
      @RequestParam(name = "page", defaultValue = "0") int page,
      @RequestParam(name = "size", defaultValue = "20") int size) {
    return ApiResponse.page(productService.list(
        query,
        category,
        brand,
        minPrice,
        maxPrice,
        gender,
        color,
        material,
        faceTag,
        inStock,
        status,
        sort,
        page,
        size));
  }

  @GetMapping("/facets")
  public ApiResponse<ProductResponse.Facets> facets() {
    return ApiResponse.ok(productService.getFacets());
  }

  @GetMapping("/compare")
  public ApiResponse<ProductResponse.ComparePayload> compare(
      @RequestParam(name = "slugs", required = false) List<String> slugs) {
    return ApiResponse.ok(productService.compareBySlugs(slugs));
  }

  @GetMapping("/id/{id}")
  public ApiResponse<ProductResponse.Detail> getById(@PathVariable UUID id) {
    return ApiResponse.ok(productService.getById(id));
  }

  @GetMapping("/{slug}/related")
  public ApiResponse<List<ProductResponse.Item>> related(
      @PathVariable String slug,
      @RequestParam(name = "limit", defaultValue = "8") int limit) {
    return ApiResponse.ok(productService.getRelated(slug, limit));
  }

  @GetMapping("/{slug}/reviews")
  public ApiResponse<ProductResponse.ReviewsPayload> reviews(
      @PathVariable String slug,
      @RequestParam(name = "rating", required = false) Integer rating,
      @RequestParam(name = "page", defaultValue = "0") int page,
      @RequestParam(name = "size", defaultValue = "5") int size) {
    ProductService.ReviewsPageResult result = productService.getReviews(slug, rating, page, size);
    return new ApiResponse<>(null, result.payload(), result.pagination());
  }

  @GetMapping("/{slug}")
  public ApiResponse<ProductResponse.Detail> getBySlug(@PathVariable String slug) {
    return ApiResponse.ok(productService.getBySlug(slug));
  }

  @PostMapping
  @PreAuthorize("hasRole('ADMIN')")
  public ResponseEntity<ApiResponse<ProductResponse.Detail>> create(
      @Valid @RequestBody ProductRequest.SaveProduct request) {
    ProductResponse.Detail created = productService.create(request);
    return ResponseEntity
        .created(URI.create("/api/v1/products/id/" + created.id()))
        .body(ApiResponse.ok(created));
  }

  @PutMapping("/{id}")
  @PreAuthorize("hasRole('ADMIN')")
  public ApiResponse<ProductResponse.Detail> update(
      @PathVariable UUID id, @Valid @RequestBody ProductRequest.SaveProduct request) {
    return ApiResponse.ok(productService.update(id, request));
  }

  @DeleteMapping("/{id}")
  @PreAuthorize("hasRole('ADMIN')")
  public ApiResponse<Void> delete(@PathVariable UUID id) {
    productService.delete(id);
    return ApiResponse.ok(null);
  }
}
