import { useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";
import type { ProductListItem } from "~/features/admin-products/api/product.types";
import { useOptionalCart } from "~/features/cart/context/CartProvider";
import type {
  ProductDetail,
  ProductImage,
  ProductReviewsPage,
  ProductVariant,
  VariantAttribute,
} from "~/features/product/api/product.types";
import {
  initialChoice,
  resolveSelection,
  type VariantChoice,
} from "~/features/product/lib/product-variant";
import { useNotificationStore } from "~/stores/notification.store";
import { ProductAccordion } from "./ProductAccordion";
import { ProductBreadcrumb } from "./ProductBreadcrumb";
import { ProductBuyBox } from "./ProductBuyBox";
import { ProductFitGuide } from "./ProductFitGuide";
import { ProductGallery } from "./ProductGallery";
import { ProductLightbox } from "./ProductLightbox";
import { ProductRelatedCarousel } from "./ProductRelatedCarousel";
import { ProductReviews } from "./ProductReviews";
import { ProductStickyCtaBar } from "./ProductStickyCtaBar";
import { ProductStorytelling } from "./ProductStorytelling";
import "./product.css";

type ProductDetailPageProps = {
  product: ProductDetail;
  reviews: ProductReviewsPage;
  relatedProducts?: readonly ProductListItem[];
  activeReviewRating?: number | null;
  initialSaved?: boolean;
  compareHref?: string;
  onAddToCart: (variant: ProductVariant, quantity: number) => void;
  onSelectReviewRating?: (rating: number | null) => void;
  onSelectReviewPage?: (page: number) => void;
  adding?: boolean;
};

export function ProductDetailPage({
  product,
  reviews,
  relatedProducts = [],
  activeReviewRating = null,
  initialSaved = false,
  compareHref,
  onAddToCart,
  onSelectReviewRating,
  onSelectReviewPage,
  adding = false,
}: ProductDetailPageProps) {
  const cart = useOptionalCart();
  const pushToast = useNotificationStore((s) => s.push);
  const location = useLocation();

  const [choice, setChoice] = useState<VariantChoice>(() =>
    initialChoice(product),
  );
  const [quantity, setQuantity] = useState(1);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [wishBusy, setWishBusy] = useState(false);
  const buyboxActionsRef = useRef<HTMLDivElement | null>(null);

  const selection = resolveSelection(product, choice);

  const galleryImages = useMemo<readonly ProductImage[]>(() => {
    if (product.images.length > 0) return product.images;
    const thumb = product.thumbnail_url?.trim();
    if (thumb) {
      return [
        {
          id: `${product.id}-thumb`,
          url: thumb,
          alt: product.name,
          sort_order: 0,
        },
      ];
    }
    return [];
  }, [product.id, product.images, product.name, product.thumbnail_url]);

  const isSaved =
    cart && cart.savedItems !== null
      ? cart.isProductSaved(product.id)
      : initialSaved;

  const pick = (attr: VariantAttribute, value: string) => {
    setChoice((current) => ({ ...current, [attr]: value }));
  };

  const handleToggleWishlist = async () => {
    if (wishBusy) return;
    const currentPath = `${location.pathname}${location.search}`;
    if (!cart || !cart.isAuthenticated) {
      pushToast("info", "Đăng nhập để lưu sản phẩm yêu thích.", {
        label: "Đăng nhập",
        to: `/login?redirectTo=${encodeURIComponent(currentPath || `/products/${product.slug}`)}`,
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
    const result = await cart.saveProduct(
      product.id,
      selection.variant?.id ?? null,
      currentPath || `/products/${product.slug}`,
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
          `/login?redirectTo=${encodeURIComponent(currentPath || `/products/${product.slug}`)}`,
      });
    } else if (result.error) {
      pushToast("error", result.error);
    }
  };

  return (
    <div className="sf-product pdp-page pdp-main">
      <div className="wl-container">
        <ProductBreadcrumb
          category={product.category}
          productName={product.name}
        />

        <div className="pdp-hero-grid">
          <ProductGallery
            images={galleryImages}
            productName={product.name}
            onOpenLightbox={setLightboxIndex}
          />

          <ProductBuyBox
            product={product}
            choice={choice}
            selection={selection}
            quantity={quantity}
            adding={adding}
            isSaved={isSaved}
            wishBusy={wishBusy}
            compareHref={compareHref}
            actionsRef={buyboxActionsRef}
            onPick={pick}
            onQuantityChange={setQuantity}
            onAddToCart={onAddToCart}
            onToggleWishlist={() => void handleToggleWishlist()}
          />
        </div>

        <section
          className="pdp-section pdp-details-grid"
          aria-label="Tư vấn chọn size và thông tin chi tiết"
        >
          <ProductFitGuide
            product={product}
            selectedSize={selection.variant?.size ?? choice.size}
          />
          <ProductAccordion
            product={product}
            selectedVariant={selection.variant}
          />
        </section>

        <ProductStorytelling productId={product.id} />

        <ProductRelatedCarousel
          productId={product.id}
          products={relatedProducts}
        />

        <ProductReviews
          product={product}
          reviews={reviews}
          activeRating={activeReviewRating}
          onSelectRating={onSelectReviewRating}
          onSelectPage={onSelectReviewPage}
        />
      </div>

      <ProductStickyCtaBar
        product={product}
        selection={selection}
        quantity={quantity}
        adding={adding}
        sentinelRef={buyboxActionsRef}
        onAddToCart={onAddToCart}
      />

      <ProductLightbox
        images={galleryImages}
        productName={product.name}
        activeIndex={lightboxIndex}
        onChangeIndex={setLightboxIndex}
        onClose={() => setLightboxIndex(null)}
      />
    </div>
  );
}
