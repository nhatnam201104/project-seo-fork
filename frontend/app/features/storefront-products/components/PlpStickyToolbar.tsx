import { useEffect, useRef, useState, type RefObject } from "react";
import {
  STOREFRONT_PRODUCT_SORT_OPTIONS,
  type StorefrontProductQuery,
  type StorefrontProductSort,
} from "../lib/storefront-product-query";

interface PlpStickyToolbarProps {
  readonly query: StorefrontProductQuery;
  readonly totalElements: number;
  readonly activeFilterCount: number;
  readonly drawerOpen: boolean;
  readonly filterButtonRef: RefObject<HTMLButtonElement | null>;
  readonly onOpenDrawer: () => void;
  readonly onSearchChange: (q: string) => void;
  readonly onSortChange: (sort: StorefrontProductSort) => void;
  readonly sortOptions?: ReadonlyArray<{
    readonly value: StorefrontProductSort;
    readonly label: string;
  }>;
  readonly searchPlaceholder?: string;
  readonly searchAriaLabel?: string;
}

const SEARCH_DEBOUNCE_MS = 350;

export function PlpStickyToolbar({
  query,
  totalElements,
  activeFilterCount,
  drawerOpen,
  filterButtonRef,
  onOpenDrawer,
  onSearchChange,
  onSortChange,
  sortOptions = STOREFRONT_PRODUCT_SORT_OPTIONS,
  searchPlaceholder = "Tìm gọng kính, mã SKU, thương hiệu...",
  searchAriaLabel = "Tìm kiếm sản phẩm",
}: PlpStickyToolbarProps) {
  const [searchText, setSearchText] = useState(query.q);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setSearchText(query.q);
  }, [query.q]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleInput = (nextValue: string) => {
    setSearchText(nextValue);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      const cleaned = nextValue.trim();
      if (cleaned !== query.q) {
        onSearchChange(cleaned);
      }
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    const cleaned = searchText.trim();
    if (cleaned !== query.q) {
      onSearchChange(cleaned);
    }
  };

  return (
    <section
      className="plp-toolbar"
      aria-label="Thanh công cụ lọc và sắp xếp"
    >
      <div className="wl-container plp-toolbar__inner">
        <div className="plp-toolbar__left">
          <button
            ref={filterButtonRef}
            type="button"
            className="plp-filter-btn"
            aria-expanded={drawerOpen}
            aria-controls="plp-filter-drawer"
            onClick={onOpenDrawer}
          >
            <span>Bộ lọc</span>
            {activeFilterCount > 0 ? (
              <span className="plp-filter-btn__badge">{activeFilterCount}</span>
            ) : null}
          </button>
          <p className="plp-toolbar__count" aria-live="polite">
            {totalElements.toLocaleString("vi-VN")} sản phẩm
          </p>
        </div>

        <div className="plp-toolbar__right">
          <form
            className="plp-search"
            role="search"
            aria-label={searchAriaLabel}
            onSubmit={handleSubmit}
          >
            <svg
              className="plp-search__icon"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <label className="sr-only" htmlFor="plp-search-input">
              {searchAriaLabel}
            </label>
            <input
              id="plp-search-input"
              name="q"
              className="plp-search__input"
              type="search"
              maxLength={120}
              value={searchText}
              onChange={(event) => handleInput(event.target.value)}
              placeholder={searchPlaceholder}
            />
          </form>

          <div className="plp-sort">
            <label className="plp-sort__label" htmlFor="plp-sort-select">
              Sắp xếp
            </label>
            <select
              id="plp-sort-select"
              className="plp-sort__select"
              aria-label="Sắp xếp sản phẩm"
              value={query.sort}
              onChange={(event) =>
                onSortChange(event.target.value as StorefrontProductSort)
              }
            >
              {sortOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </section>
  );
}
