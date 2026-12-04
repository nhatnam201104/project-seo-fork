import { useState } from "react";
import { Link, useLocation } from "react-router";
import type {
  ProductListItem,
  ProductQuickVariant,
} from "~/features/admin-products/api/product.types";
import {
  isValidProductImageUrl,
  productInitials,
} from "~/features/admin-products/lib/product-meta";
import { useOptionalCart } from "~/features/cart/context/CartProvider";
import { swatchColorFor } from "~/features/product/lib/product-color";
import { formatProductSize } from "~/features/product/lib/product-format";
import { buildCompareHref } from "~/features/storefront-compare/lib/compare-query";
import { formatVnd } from "~/lib/format";
import { useNotificationStore } from "~/stores/notification.store";

interface ProductCardProps {
  readonly product: ProductListItem;
  readonly headingLevel?: "h2" | "h3";
  readonly eagerImage?: boolean;
  readonly highPriorityImage?: boolean;
  readonly initialSaved?: boolean;
  readonly showQuickAdd?: boolean;
  readonly showWishlist?: boolean;
  readonly showRating?: boolean;
  readonly showCompare?: boolean;
  readonly hideInStockBadge?: boolean;
}

function quickVariantLabel(
  variant: ProductQuickVariant,
  hasMultipleLens: boolean,
): string {
  const parts: string[] = [];
  if (variant.size) {
    parts.push(formatProductSize(variant.size));
  }
  if (variant.lens_option && (hasMultipleLens || !variant.size)) {
    parts.push(variant.lens_option);
  }
  if (parts.length === 0 && variant.color) {
    parts.push(variant.color);
  }
  return parts.join(" · ") || variant.sku;
}

export function ProductCard({
  product,
  headingLevel = "h2",
  eagerImage = false,
  highPriorityImage = false,
  initialSaved = false,
  showQuickAdd = true,
  showWishlist = true,
  showRating = true,
  showCompare = true,
  hideInStockBadge = false,
}: ProductCardProps) {
  const cart = useOptionalCart();
  const pushToast = useNotificationStore((s) => s.push);
  const location = useLocation();

  const swatches = product.color_swatches ?? [];
  const quickVariants = product.quick_variants ?? [];

  const [selectedColor, setSelectedColor] = useState<string | null>(
    () => swatches[0]?.color ?? null,
  );
  const [swatchLocked, setSwatchLocked] = useState(false);
  const [failedUrls, setFailedUrls] = useState<Readonly<Record<string, boolean>>>({});
  const [quickOpen, setQuickOpen] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [wishBusy, setWishBusy] = useState(false);

  const activeSwatch =
    swatches.find((swatch) => swatch.color === selectedColor) ?? swatches[0] ?? null;

  const primaryUrl =
    (swatchLocked && activeSwatch?.image_url?.trim()) ||
    product.thumbnail_url?.trim() ||
    activeSwatch?.image_url?.trim() ||
    "";

  const secondaryUrl = product.secondary_image_url?.trim() ?? "";

  const canShowPrimary =
    isValidProductImageUrl(primaryUrl) && !failedUrls[primaryUrl];
  const canShowSecondary =
    !swatchLocked &&
    Boolean(secondaryUrl) &&
    secondaryUrl !== primaryUrl &&
    isValidProductImageUrl(secondaryUrl) &&
    !failedUrls[secondaryUrl];

  const matchingColorVariants = selectedColor
    ? quickVariants.filter((variant) => variant.color === selectedColor)
    : quickVariants;

  const displayedVariants =
    matchingColorVariants.length > 0 ? matchingColorVariants : quickVariants;
  const inStockDisplayed = displayedVariants.filter((variant) => variant.in_stock);
  const anyQuickInStock = quickVariants.some((variant) => variant.in_stock);
  const canQuickAdd = product.in_stock && anyQuickInStock;

  const activePrice =
    inStockDisplayed[0]?.price ??
    displayedVariants[0]?.price ??
    product.min_price;

  const distinctLensOptions = new Set(
    displayedVariants.map((variant) => variant.lens_option ?? ""),
  );
  const hasMultipleLens = distinctLensOptions.size > 1;

  const isSaved =
    cart && cart.isAuthenticated && cart.savedItems !== null
      ? cart.isProductSaved(product.id)
      : initialSaved;

  const detailHref = `/products/${encodeURIComponent(product.slug)}`;
  const currentPath = `${location.pathname}${location.search}`;

  const markFailed = (url: string) => {
    setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  const addVariantToCart = async (variant: ProductQuickVariant) => {
    if (!cart || addingId) return;
    setAddingId(variant.id);
    const result = await cart.addItem(variant.id, 1);
    setAddingId(null);
    if (result.ok) {
      setQuickOpen(false);
      pushToast("success", "Đã thêm vào giỏ", {
        label: "Xem giỏ",
        onClick: () => cart.openDrawer(),
        to: "/cart",
      });
    } else if (result.error) {
      pushToast("error", result.error);
    }
  };

  const handleQuickButtonClick = () => {
    if (!canQuickAdd || addingId) return;
    if (displayedVariants.length === 1 && inStockDisplayed.length === 1) {
      void addVariantToCart(inStockDisplayed[0]!);
      return;
    }
    if (inStockDisplayed.length === 1 && displayedVariants.every((v) => v.in_stock)) {
      void addVariantToCart(inStockDisplayed[0]!);
      return;
    }
    setQuickOpen((open) => !open);
  };

  const handleWishlistClick = async () => {
    if (wishBusy) return;
    if (!cart || !cart.isAuthenticated) {
      pushToast("info", "Đăng nhập để lưu sản phẩm yêu thích.", {
        label: "Đăng nhập",
        to: `/login?redirectTo=${encodeURIComponent(currentPath || "/products")}`,
      });
      return;
    }
    setWishBusy(true);
    if (isSaved) {
      const result = await cart.removeSavedItem(product.id);
      setWishBusy(false);
      if (result.ok) {
        pushToast("info", "Đã bỏ khỏi danh sách yêu thích");
      }
      return;
    }
    const preferredVariantId =
      inStockDisplayed[0]?.id ?? displayedVariants[0]?.id ?? null;
    const result = await cart.saveProduct(
      product.id,
      preferredVariantId,
      currentPath || "/products",
    );
    setWishBusy(false);
    if (result.ok) {
      pushToast("success", "Đã lưu vào danh sách yêu thích", {
        label: "Xem mục đã lưu",
        to: "/account?tab=saved",
      });
    } else if (result.requiresAuth) {
      pushToast("info", "Đăng nhập để lưu sản phẩm yêu thích.", {
        label: "Đăng nhập",
        to:
          result.redirectTo ??
          `/login?redirectTo=${encodeURIComponent(currentPath || "/products")}`,
      });
    } else if (result.error) {
      pushToast("error", result.error);
    }
  };

  const HeadingTag = headingLevel;

  return (
    <article className="plp-card" data-product-id={product.id}>
      <div className="plp-card__media-wrap">
        <Link
          className="plp-card__media-link"
          to={detailHref}
          aria-label={product.name}
        >
          {canShowPrimary ? (
            <img
              className="plp-card__img plp-card__img--primary"
              src={primaryUrl}
              alt={product.name}
              width={800}
              height={600}
              loading={eagerImage ? "eager" : "lazy"}
              fetchPriority={highPriorityImage ? "high" : undefined}
              onError={() => markFailed(primaryUrl)}
            />
          ) : (
            <span className="plp-card__initials" aria-hidden="true">
              {productInitials(product.name)}
            </span>
          )}
          {canShowSecondary ? (
            <img
              className="plp-card__img plp-card__img--secondary"
              src={secondaryUrl}
              alt=""
              aria-hidden="true"
              width={800}
              height={600}
              loading="lazy"
              onError={() => markFailed(secondaryUrl)}
            />
          ) : null}
        </Link>

        {!hideInStockBadge || !product.in_stock ? (
          <span
            className={
              product.in_stock
                ? "plp-card__badge"
                : "plp-card__badge plp-card__badge--out"
            }
          >
            {product.in_stock
              ? "Còn hàng"
              : hideInStockBadge
                ? "Tạm hết hàng"
                : "Hết hàng"}
          </span>
        ) : null}

        {showWishlist ? (
          <button
            type="button"
            className="plp-card__wish"
            aria-pressed={isSaved}
            aria-label={
              isSaved
                ? `Bỏ lưu yêu thích ${product.name}`
                : `Lưu yêu thích ${product.name}`
            }
            disabled={wishBusy}
            onClick={() => void handleWishlistClick()}
          >
            {isSaved ? "♥" : "♡"}
          </button>
        ) : null}
      </div>

      <div className="plp-card__body">
        <div
          className="plp-card__swatches"
          role={swatches.length > 0 ? "group" : undefined}
          aria-label={swatches.length > 0 ? `Màu sắc ${product.name}` : undefined}
        >
          {swatches.map((swatch) => {
            const active = swatch.color === (activeSwatch?.color ?? null);
            return (
              <button
                key={swatch.color}
                type="button"
                className="plp-swatch"
                aria-pressed={active}
                aria-label={`Màu ${swatch.color}`}
                title={swatch.color}
                onClick={() => {
                  setSelectedColor(swatch.color);
                  setSwatchLocked(true);
                }}
              >
                <span
                  className="plp-swatch__dot"
                  style={{ backgroundColor: swatchColorFor(swatch.color) }}
                />
              </button>
            );
          })}
        </div>

        <p className="plp-card__brand">
          <Link to={`/brands/${encodeURIComponent(product.brand.slug)}`}>
            {product.brand.name}
          </Link>
          <span aria-hidden="true"> · </span>
          <span>{product.category.name}</span>
        </p>

        <HeadingTag className="plp-card__title">
          <Link to={detailHref}>{product.name}</Link>
        </HeadingTag>

        <div className="plp-card__meta-row">
          <p className="plp-card__price">{formatVnd(activePrice)}</p>
          {showRating ? (
            <span className="plp-card__rating">
              {product.review_count > 0 ? (
                <>
                  <span className="plp-card__star" aria-hidden="true">
                    ★
                  </span>{" "}
                  {product.rating_avg.toFixed(1)} ({product.review_count})
                </>
              ) : (
                "Chưa có đánh giá"
              )}
            </span>
          ) : null}
        </div>

        {showQuickAdd ? (
          <div className="plp-card__quick-wrap">
            {canQuickAdd ? (
              <>
                <button
                  type="button"
                  className="plp-card__quick-btn"
                  aria-expanded={displayedVariants.length > 1 ? quickOpen : undefined}
                  aria-busy={Boolean(addingId)}
                  disabled={Boolean(addingId)}
                  onClick={handleQuickButtonClick}
                >
                  {addingId ? "Đang thêm..." : "+ Thêm nhanh"}
                </button>

                {quickOpen && displayedVariants.length > 1 ? (
                  <div
                    className="plp-quick-panel"
                    role="region"
                    aria-label={`Chọn nhanh biến thể ${product.name}`}
                  >
                    <div className="plp-quick-panel__head">
                      <span>
                        {selectedColor ? `Màu ${selectedColor}` : "Chọn kích cỡ gọng"}
                      </span>
                      <button
                        type="button"
                        className="plp-quick-panel__close"
                        aria-label="Đóng chọn nhanh"
                        onClick={() => setQuickOpen(false)}
                      >
                        ×
                      </button>
                    </div>
                    <div className="plp-quick-panel__sizes">
                      {displayedVariants.map((variant) => (
                        <button
                          key={variant.id}
                          type="button"
                          className="plp-quick-size"
                          disabled={!variant.in_stock || Boolean(addingId)}
                          onClick={() => void addVariantToCart(variant)}
                        >
                          {quickVariantLabel(variant, hasMultipleLens)}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </>
            ) : (
              <button type="button" className="plp-card__quick-btn" disabled>
                Hết hàng
              </button>
            )}
          </div>
        ) : null}

        {showCompare ? (
          <div className="plp-card__compare-row">
            <Link
              className="plp-card__compare-link"
              to={buildCompareHref([product.slug])}
              aria-label={`So sánh ${product.name}`}
            >
              So sánh
            </Link>
          </div>
        ) : null}
      </div>
    </article>
  );
}
