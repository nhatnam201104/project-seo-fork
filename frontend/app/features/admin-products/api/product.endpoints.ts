export const PRODUCT_ENDPOINTS = {
  collection: "/products",
  facets: "/products/facets",
  compare: "/products/compare",
  byId: (id: string) => `/products/id/${encodeURIComponent(id)}`,
  bySlug: (slug: string) => `/products/${encodeURIComponent(slug)}`,
  related: (slug: string) => `/products/${encodeURIComponent(slug)}/related`,
  reviews: (slug: string) => `/products/${encodeURIComponent(slug)}/reviews`,
  item: (id: string) => `/products/${encodeURIComponent(id)}`,
} as const;
