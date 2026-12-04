import type { RefObject } from "react";
import { Link } from "react-router";
import type {
  ProductDetail,
  ProductVariant,
  VariantAttribute,
} from "~/features/product/api/product.types";
import {
  formatProductPrice,
  formatProductRating,
} from "~/features/product/lib/product-format";
import type {
  SelectionState,
  VariantChoice,
} from "~/features/product/lib/product-variant";
import { QuantityStepper } from "~/features/cart/components/QuantityStepper";
import { buildCompareHref } from "~/features/storefront-compare/lib/compare-query";
import { ProductOptionGroups } from "./ProductOptionGroups";
import { ProductStars } from "./ProductStars";

type ProductBuyBoxProps = {
  product: ProductDetail;
  choice: VariantChoice;
  selection: SelectionState;
  quantity: number;
  adding?: boolean;
  isSaved: boolean;
  wishBusy?: boolean;
  compareHref?: string;
  actionsRef?: RefObject<HTMLDivElement | null>;
  onPick: (attr: VariantAttribute, value: string) => void;
  onQuantityChange: (quantity: number) => void;
  onAddToCart: (variant: ProductVariant, quantity: number) => void;
  onToggleWishlist: () => void;
};

export function ProductBuyBox({
  product,
  choice,
  selection,
  quantity,
  adding = false,
  isSaved,
  wishBusy = false,
  compareHref,
  actionsRef,
  onPick,
  onQuantityChange,
  onAddToCart,
  onToggleWishlist,
}: ProductBuyBoxProps) {
  const resolvedCompareHref = compareHref ?? buildCompareHref([product.slug]);
  const ratingLabel = formatProductRating(product.rating_avg);
  const hasReviews = product.review_count > 0;

  const addCurrentVariant = () => {
    if (selection.variant && selection.inStock && !adding) {
      onAddToCart(selection.variant, quantity);
    }
  };

  let stockLabel = "Còn hàng";
  let hint = "";
  let buttonLabel = "Thêm vào giỏ hàng";
  if (!selection.variant) {
    stockLabel = "Hết hàng";
    hint = "Sản phẩm tạm hết hàng.";
    buttonLabel = "Hết hàng";
  } else if (!selection.inStock) {
    stockLabel = "Hết hàng";
    hint = "Tổ hợp này đã hết hàng. Hãy chọn màu hoặc kích cỡ khác.";
    buttonLabel = "Hết hàng";
  }

  const warrantyCommitment =
    product.warranty_months > 0
      ? `Bảo hành chính hãng ${product.warranty_months} tháng`
      : "Kiểm định chính hãng tại ProjectSale";

  return (
    <section className="pdp-buybox" aria-labelledby={`${product.id}-title`}>
      <p className="pdp-buybox__brand">
        <Link to={`/brands/${encodeURIComponent(product.brand.slug)}`}>
          {product.brand.name}
        </Link>
      </p>

      <h1 className="pdp-buybox__title" id={`${product.id}-title`}>
        {product.name}
      </h1>

      <div className="pdp-buybox__rating">
        {hasReviews ? (
          <>
            <ProductStars
              rating={product.rating_avg}
              label={`Đánh giá ${ratingLabel}`}
            />
            <strong>{ratingLabel}</strong>
            <a className="pdp-buybox__review-link" href="#product-reviews">
              {product.review_count.toLocaleString("vi-VN")} đánh giá
            </a>
          </>
        ) : (
          <span className="pdp-buybox__rating-empty">Chưa có đánh giá</span>
        )}
      </div>

      <div className="pdp-buybox__price-row">
        <p className="pdp-buybox__price">
          {selection.variant ? null : (
            <span className="pdp-buybox__price-prefix">Từ </span>
          )}
          <span>
            {formatProductPrice(selection.variant?.price ?? product.min_price)}
          </span>
        </p>

        <div className="pdp-buybox__stock-wrap">
          <span
            className={
              selection.inStock
                ? "pdp-stock-pill"
                : "pdp-stock-pill pdp-stock-pill--out"
            }
            aria-live="polite"
          >
            {stockLabel}
          </span>
          {selection.variant ? (
            <span className="pdp-buybox__sku">
              Mã sản phẩm: {selection.variant.sku}
            </span>
          ) : null}
        </div>
      </div>

      <ProductOptionGroups
        product={product}
        choice={choice}
        unselectable={selection.unselectable}
        onPick={onPick}
      />

      <div className="pdp-buybox__actions" ref={actionsRef}>
        <QuantityStepper
          value={quantity}
          min={1}
          max={99}
          disabled={!selection.inStock || adding}
          variant="buybox"
          ariaLabel="Số lượng"
          onChange={onQuantityChange}
        />

        <button
          type="button"
          className="wl-btn-primary pdp-buybox__add"
          disabled={!selection.inStock || adding}
          aria-disabled={!selection.inStock || adding}
          aria-busy={adding}
          onClick={addCurrentVariant}
        >
          {adding ? "Đang thêm..." : buttonLabel}
        </button>

        <button
          type="button"
          className="pdp-wish-btn"
          aria-pressed={isSaved}
          aria-label={
            isSaved
              ? "Bỏ lưu sản phẩm yêu thích"
              : "Lưu sản phẩm yêu thích"
          }
          disabled={wishBusy}
          onClick={onToggleWishlist}
        >
          {isSaved ? "♥" : "♡"}
        </button>
      </div>

      {hint ? (
        <p className="pdp-buybox__hint" aria-live="polite">
          {hint}
        </p>
      ) : null}

      <div className="pdp-buybox__compare-wrap">
        <Link
          className="pdp-buybox__compare-link"
          to={resolvedCompareHref}
        >
          So sánh sản phẩm
        </Link>
      </div>

      <ul className="pdp-trust" aria-label="Cam kết tin cậy">
        <li>
          <span className="pdp-trust__dot" aria-hidden="true">
            ✓
          </span>
          <span>Miễn phí vận chuyển toàn quốc</span>
        </li>
        <li>
          <span className="pdp-trust__dot" aria-hidden="true">
            ✓
          </span>
          <span>{warrantyCommitment}</span>
        </li>
        <li>
          <span className="pdp-trust__dot" aria-hidden="true">
            ✓
          </span>
          <span>Đổi trả linh hoạt trong 30 ngày</span>
        </li>
        <li>
          <span className="pdp-trust__dot" aria-hidden="true">
            ✓
          </span>
          <span>Hỗ trợ đo mắt &amp; cắt tròng theo đơn</span>
        </li>
      </ul>
    </section>
  );
}
