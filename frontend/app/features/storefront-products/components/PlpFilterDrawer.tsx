import { useEffect, useRef, useState } from "react";
import type {
  ProductFacets,
  ProductGender,
} from "~/features/admin-products/api/product.types";
import { swatchColorFor } from "~/features/product/lib/product-color";
import {
  STOREFRONT_PRODUCT_GENDER_OPTIONS,
  toggleMultiValue,
  type StorefrontProductQuery,
} from "../lib/storefront-product-query";

interface PlpFilterDrawerProps {
  readonly open: boolean;
  readonly query: StorefrontProductQuery;
  readonly facets: ProductFacets;
  readonly totalElements: number;
  readonly hideCategorySection?: boolean;
  readonly onClose: () => void;
  readonly onUpdateQuery: (
    overrides: Partial<{
      category: string;
      brands: string[];
      genders: ProductGender[];
      colors: string[];
      materials: string[];
      faceTags: string[];
      minPrice: number | null;
      maxPrice: number | null;
      inStock: boolean | null;
      page: number;
    }>,
  ) => void;
  readonly onResetAll: () => void;
}

type AccordionKey =
  | "category"
  | "color"
  | "material"
  | "faceTag"
  | "brand"
  | "gender"
  | "price"
  | "stock";

const PRICE_DEBOUNCE_MS = 350;

function formatPlaceholderPrice(value: number): string {
  return value > 0 ? value.toLocaleString("vi-VN") : "0";
}

function genderDisplayLabel(value: string): string {
  return (
    STOREFRONT_PRODUCT_GENDER_OPTIONS.find(
      (option) => option.value === value.toUpperCase(),
    )?.label ?? value
  );
}

function parseOptionalNonNegInt(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  if (!/^\d+$/.test(cleaned)) return null;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function PlpFilterDrawer({
  open,
  query,
  facets,
  totalElements,
  hideCategorySection = false,
  onClose,
  onUpdateQuery,
  onResetAll,
}: PlpFilterDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const priceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [expanded, setExpanded] = useState<Record<AccordionKey, boolean>>({
    category: true,
    color: true,
    material: true,
    faceTag: query.faceTags.length > 0,
    brand: query.brands.length > 0,
    gender: query.genders.length > 0,
    price: query.minPrice !== null || query.maxPrice !== null,
    stock: query.inStock !== null,
  });

  const [minText, setMinText] = useState(
    query.minPrice !== null ? String(query.minPrice) : "",
  );
  const [maxText, setMaxText] = useState(
    query.maxPrice !== null ? String(query.maxPrice) : "",
  );

  useEffect(() => {
    setMinText(query.minPrice !== null ? String(query.minPrice) : "");
  }, [query.minPrice]);

  useEffect(() => {
    setMaxText(query.maxPrice !== null ? String(query.maxPrice) : "");
  }, [query.maxPrice]);

  useEffect(() => {
    return () => {
      if (priceTimerRef.current) {
        clearTimeout(priceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeBtnRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  const toggleGroup = (key: AccordionKey) => {
    setExpanded((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const schedulePriceUpdate = (nextMinText: string, nextMaxText: string) => {
    if (priceTimerRef.current) {
      clearTimeout(priceTimerRef.current);
    }
    priceTimerRef.current = setTimeout(() => {
      const nextMin = parseOptionalNonNegInt(nextMinText);
      const nextMax = parseOptionalNonNegInt(nextMaxText);
      if (nextMin !== query.minPrice || nextMax !== query.maxPrice) {
        onUpdateQuery({ minPrice: nextMin, maxPrice: nextMax, page: 1 });
      }
    }, PRICE_DEBOUNCE_MS);
  };

  const commitPriceNow = () => {
    if (priceTimerRef.current) {
      clearTimeout(priceTimerRef.current);
    }
    const nextMin = parseOptionalNonNegInt(minText);
    const nextMax = parseOptionalNonNegInt(maxText);
    if (nextMin !== query.minPrice || nextMax !== query.maxPrice) {
      onUpdateQuery({ minPrice: nextMin, maxPrice: nextMax, page: 1 });
    }
  };

  const hasColorSelected = (value: string) =>
    query.colors.some(
      (item) => item.normalize("NFC").toLowerCase() === value.normalize("NFC").toLowerCase(),
    );
  const hasMaterialSelected = (value: string) =>
    query.materials.some(
      (item) => item.normalize("NFC").toLowerCase() === value.normalize("NFC").toLowerCase(),
    );
  const hasFaceTagSelected = (value: string) =>
    query.faceTags.some(
      (item) => item.normalize("NFC").toLowerCase() === value.normalize("NFC").toLowerCase(),
    );
  const hasBrandSelected = (slug: string) =>
    query.brands.some((item) => item.toLowerCase() === slug.toLowerCase());
  const hasGenderSelected = (value: string) =>
    query.genders.includes(value.toUpperCase() as ProductGender);

  const totalStockCount =
    facets.stock.in_stock_count + facets.stock.out_of_stock_count;

  if (!open) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        className="plp-drawer-backdrop"
        aria-label="Đóng bộ lọc"
        tabIndex={-1}
        onClick={onClose}
      />
      <aside
        id="plp-filter-drawer"
        className="plp-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="plp-drawer-heading"
      >
        <div className="plp-drawer__head">
          <h2 className="plp-drawer__title" id="plp-drawer-heading">
            Bộ lọc sản phẩm
          </h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="plp-drawer__close"
            aria-label="Đóng bộ lọc"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="plp-drawer__body">
          {!hideCategorySection ? (
            <div className="plp-acc">
              <button
                type="button"
                className="plp-acc__trigger"
                aria-expanded={expanded.category}
                aria-controls="plp-acc-category"
                onClick={() => toggleGroup("category")}
              >
                <span>1. Danh mục</span>
                <span aria-hidden="true">{expanded.category ? "−" : "+"}</span>
              </button>
              <div
                id="plp-acc-category"
                className="plp-acc__panel"
                hidden={!expanded.category}
              >
                <ul className="plp-opt-list">
                  <li>
                    <label className="plp-check">
                      <span className="plp-check__left">
                        <input
                          type="radio"
                          name="plp-category"
                          value=""
                          checked={query.category === ""}
                          onChange={() =>
                            onUpdateQuery({ category: "", page: 1 })
                          }
                        />
                        <span>Tất cả danh mục</span>
                      </span>
                      {totalStockCount > 0 ? (
                        <span className="plp-check__count">
                          {totalStockCount.toLocaleString("vi-VN")}
                        </span>
                      ) : null}
                    </label>
                  </li>
                  {facets.categories.map((cat) => (
                    <li
                      key={cat.id}
                      style={
                        cat.depth > 0
                          ? { paddingLeft: `${Math.min(cat.depth, 3) * 14}px` }
                          : undefined
                      }
                    >
                      <label className="plp-check">
                        <span className="plp-check__left">
                          <input
                            type="radio"
                            name="plp-category"
                            value={cat.slug}
                            checked={query.category === cat.slug}
                            onChange={() =>
                              onUpdateQuery({ category: cat.slug, page: 1 })
                            }
                          />
                          <span>{cat.name}</span>
                        </span>
                        <span className="plp-check__count">
                          {cat.count.toLocaleString("vi-VN")}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          <div className="plp-acc">
            <button
              type="button"
              className="plp-acc__trigger"
              aria-expanded={expanded.color}
              aria-controls="plp-acc-color"
              onClick={() => toggleGroup("color")}
            >
              <span>{hideCategorySection ? "1. Màu sắc" : "2. Màu sắc"}</span>
              <span aria-hidden="true">{expanded.color ? "−" : "+"}</span>
            </button>
            <div
              id="plp-acc-color"
              className="plp-acc__panel"
              hidden={!expanded.color}
            >
              {facets.colors.length === 0 ? (
                <p className="plp-acc__empty">Chưa có tùy chọn màu sắc.</p>
              ) : (
                <ul className="plp-opt-list">
                  {facets.colors.map((item) => (
                    <li key={item.value}>
                      <label className="plp-check">
                        <span className="plp-check__left">
                          <input
                            type="checkbox"
                            value={item.value}
                            checked={hasColorSelected(item.value)}
                            onChange={() =>
                              onUpdateQuery({
                                colors: toggleMultiValue(
                                  query.colors,
                                  item.value,
                                ),
                                page: 1,
                              })
                            }
                          />
                          <span
                            className="plp-check__swatch"
                            style={{
                              backgroundColor: swatchColorFor(item.value),
                            }}
                            aria-hidden="true"
                          />
                          <span>{item.value}</span>
                        </span>
                        <span className="plp-check__count">
                          {item.count.toLocaleString("vi-VN")}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="plp-acc">
            <button
              type="button"
              className="plp-acc__trigger"
              aria-expanded={expanded.material}
              aria-controls="plp-acc-material"
              onClick={() => toggleGroup("material")}
            >
              <span>
                {hideCategorySection ? "2. Chất liệu gọng" : "3. Chất liệu gọng"}
              </span>
              <span aria-hidden="true">{expanded.material ? "−" : "+"}</span>
            </button>
            <div
              id="plp-acc-material"
              className="plp-acc__panel"
              hidden={!expanded.material}
            >
              {facets.materials.length === 0 ? (
                <p className="plp-acc__empty">Chưa có tùy chọn chất liệu.</p>
              ) : (
                <ul className="plp-opt-list">
                  {facets.materials.map((item) => (
                    <li key={item.value}>
                      <label className="plp-check">
                        <span className="plp-check__left">
                          <input
                            type="checkbox"
                            value={item.value}
                            checked={hasMaterialSelected(item.value)}
                            onChange={() =>
                              onUpdateQuery({
                                materials: toggleMultiValue(
                                  query.materials,
                                  item.value,
                                ),
                                page: 1,
                              })
                            }
                          />
                          <span>{item.value}</span>
                        </span>
                        <span className="plp-check__count">
                          {item.count.toLocaleString("vi-VN")}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="plp-acc">
            <button
              type="button"
              className="plp-acc__trigger"
              aria-expanded={expanded.faceTag}
              aria-controls="plp-acc-faceTag"
              onClick={() => toggleGroup("faceTag")}
            >
              <span>
                {hideCategorySection
                  ? "3. Phù hợp dáng mặt"
                  : "4. Phù hợp dáng mặt"}
              </span>
              <span aria-hidden="true">{expanded.faceTag ? "−" : "+"}</span>
            </button>
            <div
              id="plp-acc-faceTag"
              className="plp-acc__panel"
              hidden={!expanded.faceTag}
            >
              {facets.face_tags.length === 0 ? (
                <p className="plp-acc__empty">Chưa có tùy chọn dáng mặt.</p>
              ) : (
                <ul className="plp-opt-list">
                  {facets.face_tags.map((item) => (
                    <li key={item.value}>
                      <label className="plp-check">
                        <span className="plp-check__left">
                          <input
                            type="checkbox"
                            value={item.value}
                            checked={hasFaceTagSelected(item.value)}
                            onChange={() =>
                              onUpdateQuery({
                                faceTags: toggleMultiValue(
                                  query.faceTags,
                                  item.value,
                                ),
                                page: 1,
                              })
                            }
                          />
                          <span>{item.value}</span>
                        </span>
                        <span className="plp-check__count">
                          {item.count.toLocaleString("vi-VN")}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="plp-acc">
            <button
              type="button"
              className="plp-acc__trigger"
              aria-expanded={expanded.brand}
              aria-controls="plp-acc-brand"
              onClick={() => toggleGroup("brand")}
            >
              <span>
                {hideCategorySection ? "4. Thương hiệu" : "5. Thương hiệu"}
              </span>
              <span aria-hidden="true">{expanded.brand ? "−" : "+"}</span>
            </button>
            <div
              id="plp-acc-brand"
              className="plp-acc__panel"
              hidden={!expanded.brand}
            >
              {facets.brands.length === 0 ? (
                <p className="plp-acc__empty">Chưa có thương hiệu.</p>
              ) : (
                <ul className="plp-opt-list">
                  {facets.brands.map((item) => (
                    <li key={item.id}>
                      <label className="plp-check">
                        <span className="plp-check__left">
                          <input
                            type="checkbox"
                            value={item.slug}
                            checked={hasBrandSelected(item.slug)}
                            onChange={() =>
                              onUpdateQuery({
                                brands: toggleMultiValue(
                                  query.brands,
                                  item.slug,
                                ),
                                page: 1,
                              })
                            }
                          />
                          <span>{item.name}</span>
                        </span>
                        <span className="plp-check__count">
                          {item.count.toLocaleString("vi-VN")}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="plp-acc">
            <button
              type="button"
              className="plp-acc__trigger"
              aria-expanded={expanded.gender}
              aria-controls="plp-acc-gender"
              onClick={() => toggleGroup("gender")}
            >
              <span>
                {hideCategorySection ? "5. Giới tính" : "6. Giới tính"}
              </span>
              <span aria-hidden="true">{expanded.gender ? "−" : "+"}</span>
            </button>
            <div
              id="plp-acc-gender"
              className="plp-acc__panel"
              hidden={!expanded.gender}
            >
              <ul className="plp-opt-list">
                {(facets.genders.length > 0
                  ? facets.genders
                  : STOREFRONT_PRODUCT_GENDER_OPTIONS.map((option) => ({
                      value: option.value,
                      count: 0,
                    }))
                ).map((item) => {
                  const normalized = item.value.toUpperCase() as ProductGender;
                  return (
                    <li key={item.value}>
                      <label className="plp-check">
                        <span className="plp-check__left">
                          <input
                            type="checkbox"
                            value={normalized}
                            checked={hasGenderSelected(normalized)}
                            onChange={() =>
                              onUpdateQuery({
                                genders: toggleMultiValue(
                                  query.genders,
                                  normalized,
                                ),
                                page: 1,
                              })
                            }
                          />
                          <span>{genderDisplayLabel(normalized)}</span>
                        </span>
                        {item.count > 0 ? (
                          <span className="plp-check__count">
                            {item.count.toLocaleString("vi-VN")}
                          </span>
                        ) : null}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <div className="plp-acc">
            <button
              type="button"
              className="plp-acc__trigger"
              aria-expanded={expanded.price}
              aria-controls="plp-acc-price"
              onClick={() => toggleGroup("price")}
            >
              <span>
                {hideCategorySection
                  ? "6. Khoảng giá (VND)"
                  : "7. Khoảng giá (VND)"}
              </span>
              <span aria-hidden="true">{expanded.price ? "−" : "+"}</span>
            </button>
            <div
              id="plp-acc-price"
              className="plp-acc__panel"
              hidden={!expanded.price}
            >
              <div className="plp-price-grid">
                <input
                  className="plp-price-input"
                  type="number"
                  min={0}
                  step={50000}
                  value={minText}
                  placeholder={`Từ ${formatPlaceholderPrice(facets.price_range.min)}`}
                  aria-label="Giá tối thiểu"
                  onChange={(event) => {
                    const nextVal = event.target.value;
                    setMinText(nextVal);
                    schedulePriceUpdate(nextVal, maxText);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitPriceNow();
                    }
                  }}
                />
                <input
                  className="plp-price-input"
                  type="number"
                  min={0}
                  step={50000}
                  value={maxText}
                  placeholder={`Đến ${formatPlaceholderPrice(facets.price_range.max || 5_000_000)}`}
                  aria-label="Giá tối đa"
                  onChange={(event) => {
                    const nextVal = event.target.value;
                    setMaxText(nextVal);
                    schedulePriceUpdate(minText, nextVal);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitPriceNow();
                    }
                  }}
                />
              </div>
            </div>
          </div>

          <div className="plp-acc">
            <button
              type="button"
              className="plp-acc__trigger"
              aria-expanded={expanded.stock}
              aria-controls="plp-acc-stock"
              onClick={() => toggleGroup("stock")}
            >
              <span>
                {hideCategorySection
                  ? "7. Tình trạng kho"
                  : "8. Tình trạng kho"}
              </span>
              <span aria-hidden="true">{expanded.stock ? "−" : "+"}</span>
            </button>
            <div
              id="plp-acc-stock"
              className="plp-acc__panel"
              hidden={!expanded.stock}
            >
              <ul className="plp-opt-list">
                <li>
                  <label className="plp-check">
                    <span className="plp-check__left">
                      <input
                        type="radio"
                        name="plp-in-stock"
                        value=""
                        checked={query.inStock === null}
                        onChange={() =>
                          onUpdateQuery({ inStock: null, page: 1 })
                        }
                      />
                      <span>Tất cả</span>
                    </span>
                    <span className="plp-check__count">
                      {totalStockCount.toLocaleString("vi-VN")}
                    </span>
                  </label>
                </li>
                <li>
                  <label className="plp-check">
                    <span className="plp-check__left">
                      <input
                        type="radio"
                        name="plp-in-stock"
                        value="true"
                        checked={query.inStock === true}
                        onChange={() =>
                          onUpdateQuery({ inStock: true, page: 1 })
                        }
                      />
                      <span>Còn hàng</span>
                    </span>
                    <span className="plp-check__count">
                      {facets.stock.in_stock_count.toLocaleString("vi-VN")}
                    </span>
                  </label>
                </li>
                <li>
                  <label className="plp-check">
                    <span className="plp-check__left">
                      <input
                        type="radio"
                        name="plp-in-stock"
                        value="false"
                        checked={query.inStock === false}
                        onChange={() =>
                          onUpdateQuery({ inStock: false, page: 1 })
                        }
                      />
                      <span>Tạm hết hàng</span>
                    </span>
                    <span className="plp-check__count">
                      {facets.stock.out_of_stock_count.toLocaleString("vi-VN")}
                    </span>
                  </label>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="plp-drawer__foot">
          <button
            type="button"
            className="wl-btn-ghost"
            onClick={onResetAll}
          >
            Đặt lại
          </button>
          <button
            type="button"
            className="wl-btn-primary"
            onClick={onClose}
          >
            Xem {totalElements.toLocaleString("vi-VN")} sản phẩm
          </button>
        </div>
      </aside>
    </>
  );
}
