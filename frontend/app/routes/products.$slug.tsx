import { useEffect, useMemo, useState } from "react";
import { data, isRouteErrorResponse, Link, useNavigate } from "react-router";
import type { Route } from "./+types/products.$slug";
import { ProductDetailPage } from "~/components/storefront/product/ProductDetailPage";
import * as adminProductApi from "~/features/admin-products/api/product.api";
import type { ProductListItem } from "~/features/admin-products/api/product.types";
import * as cartApi from "~/features/cart/api/cart.api";
import type { SavedItem } from "~/features/cart/api/cart.types";
import { useOptionalCart } from "~/features/cart/context/CartProvider";
import {
  DEFAULT_REVIEW_PAGE_SIZE,
  getProductDetail,
  getProductReviews,
} from "~/features/product/api/product.api";
import {
  emptyProductReviewsPage,
  type ProductReviewsPage,
  type ProductVariant,
} from "~/features/product/api/product.types";
import {
  buildPdpJsonLd,
  serializeJsonLd,
} from "~/features/product/lib/json-ld";
import {
  buildProductMeta,
  buildProductNotFoundMeta,
} from "~/features/product/lib/product-meta";
import { resolveRequestOrigin } from "~/features/storefront-brands/lib/storefront-brand-query";
import { buildCompareHref } from "~/features/storefront-compare/lib/compare-query";
import { getAuth } from "~/lib/auth.server";
import { createPublicServerApi } from "~/lib/http.server";
import { useNotificationStore } from "~/stores/notification.store";
import "~/components/storefront/product/product.css";

const SAVED_TIMEOUT_MS = 2000;
const RELATED_LIMIT = 8;

function createTimedSignal(requestSignal: AbortSignal): AbortSignal {
  if (typeof AbortSignal.timeout !== "function") {
    return requestSignal;
  }
  const timeoutSignal = AbortSignal.timeout(SAVED_TIMEOUT_MS);
  return typeof AbortSignal.any === "function"
    ? AbortSignal.any([requestSignal, timeoutSignal])
    : timeoutSignal;
}

function parseReviewRatingParam(raw: string | null): number | null {
  if (!raw) return null;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 5) {
    return parsed;
  }
  return null;
}

function parseReviewPageParam(raw: string | null): number {
  if (!raw) return 1;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;
}

export function meta({ loaderData }: Route.MetaArgs) {
  if (!loaderData?.product) {
    return buildProductNotFoundMeta();
  }
  return buildProductMeta({
    origin: loaderData.origin,
    product: loaderData.product,
  });
}

export async function loader({ params, request, context }: Route.LoaderArgs) {
  const slug = params.slug?.trim() ?? "";
  if (!slug) {
    throw data(null, { status: 404 });
  }

  const url = new URL(request.url);
  const reviewRating = parseReviewRatingParam(
    url.searchParams.get("reviewRating"),
  );
  const reviewPage = parseReviewPageParam(url.searchParams.get("reviewPage"));
  const api = createPublicServerApi(request, context);
  const authPromise = getAuth(request, context);

  let product;
  try {
    product = await getProductDetail(api, slug, request.signal);
  } catch {
    throw data(null, { status: 503 });
  }

  if (!product) {
    throw data(null, { status: 404 });
  }

  const auth = await authPromise;

  const relatedPromise: Promise<ProductListItem[]> = adminProductApi
    .getRelatedProducts(api, slug, RELATED_LIMIT, request.signal)
    .catch(() => [] as ProductListItem[]);

  const reviewsPromise: Promise<ProductReviewsPage> = getProductReviews(
    api,
    slug,
    {
      rating: reviewRating ?? undefined,
      page: reviewPage - 1,
      size: DEFAULT_REVIEW_PAGE_SIZE,
    },
    request.signal,
  ).catch(() => emptyProductReviewsPage(DEFAULT_REVIEW_PAGE_SIZE));

  const savedPromise: Promise<SavedItem[] | null> = auth.isAuthenticated
    ? cartApi
        .getSavedItems(auth.client, createTimedSignal(request.signal))
        .catch(() => [] as SavedItem[])
    : Promise.resolve(null);

  const [relatedProducts, reviews, savedItems] = await Promise.all([
    relatedPromise,
    reviewsPromise,
    savedPromise,
  ]);

  const headers = new Headers();
  const sessionCookie =
    typeof auth.commit === "function" ? await auth.commit() : null;
  if (sessionCookie) {
    headers.append("Set-Cookie", sessionCookie);
  }

  const payload = {
    product,
    relatedProducts,
    reviews,
    reviewRating,
    reviewPage,
    savedItems,
    origin: resolveRequestOrigin(request),
  };

  return headers.getSetCookie().length > 0
    ? data(payload, { headers })
    : payload;
}

export default function ProductDetailRoute({
  loaderData,
}: Route.ComponentProps) {
  const cart = useOptionalCart();
  const pushToast = useNotificationStore((s) => s.push);
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);

  const { product, relatedProducts, reviews, reviewRating, savedItems, origin } =
    loaderData;

  useEffect(() => {
    if (cart && savedItems !== null) {
      cart.hydrateSavedItems(savedItems);
    }
  }, [cart, savedItems]);

  const initialSaved = useMemo(
    () =>
      (savedItems ?? []).some((item) => item.product_id === product.id),
    [savedItems, product.id],
  );

  const jsonLdBlocks = useMemo(
    () => buildPdpJsonLd({ origin, product }),
    [origin, product],
  );

  const handleAddToCart = async (variant: ProductVariant, quantity: number) => {
    if (!cart || adding) return;
    setAdding(true);
    const result = await cart.addItem(variant.id, quantity);
    setAdding(false);
    if (result.ok) {
      pushToast("success", "Đã thêm vào giỏ", {
        label: "Xem giỏ",
        onClick: () => cart.openDrawer(),
        to: "/cart",
      });
    } else if (result.error) {
      pushToast("error", result.error);
    }
  };

  const buildReviewHref = (rating: number | null, page: number): string => {
    const params = new URLSearchParams();
    if (rating !== null) params.set("reviewRating", String(rating));
    if (page > 1) params.set("reviewPage", String(page));
    const qs = params.toString();
    const base = `/products/${encodeURIComponent(product.slug)}`;
    return qs ? `${base}?${qs}` : base;
  };

  return (
    <>
      {jsonLdBlocks.map((block, index) => (
        <script
          key={index}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(block) }}
        />
      ))}
      <ProductDetailPage
        key={product.id}
        product={product}
        reviews={reviews}
        relatedProducts={relatedProducts}
        activeReviewRating={reviewRating}
        initialSaved={initialSaved}
        compareHref={buildCompareHref([product.slug])}
        onAddToCart={(variant, quantity) =>
          void handleAddToCart(variant, quantity)
        }
        onSelectReviewRating={(rating) =>
          void navigate(buildReviewHref(rating, 1), {
            preventScrollReset: true,
          })
        }
        onSelectReviewPage={(page) =>
          void navigate(buildReviewHref(reviewRating, page), {
            preventScrollReset: true,
          })
        }
        adding={adding}
      />
    </>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const isNotFound = isRouteErrorResponse(error) && error.status === 404;

  return (
    <section className="sf-product" aria-labelledby="product-error-title">
      <div className="wl-container">
        <div className="sf-product__state">
          <p className="pdp-buybox__brand">
            {isNotFound ? "SẢN PHẨM / 404" : "SẢN PHẨM / LỖI TẠM THỜI"}
          </p>
          <h1 id="product-error-title">
            {isNotFound
              ? "Không tìm thấy sản phẩm"
              : "Không thể tải trang sản phẩm"}
          </h1>
          <p>
            {isNotFound
              ? "Sản phẩm bạn đang tìm không tồn tại hoặc đã bị gỡ khỏi cửa hàng."
              : "Hệ thống đang bận. Vui lòng thử lại sau."}
          </p>
          <div className="sf-product__state-actions">
            <Link className="wl-btn-primary" to="/products">
              Xem tất cả sản phẩm
            </Link>
            <Link className="wl-btn-ghost" to="/">
              Về trang chủ
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
