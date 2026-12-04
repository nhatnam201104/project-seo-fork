import type { RouteConfig } from "@react-router/dev/routes";
import { index, layout, route } from "@react-router/dev/routes";

export default [
  // Trang chủ = landing page campaign (editorial, không phụ thuộc backend)
  index("routes/landing.tsx"),

  layout("layouts/client-layout.tsx", [
    // Auth — minh hoạ httpOnly session-cookie bridge
    route("login", "routes/login.tsx"),
    route("register", "routes/register.tsx"),
    route("verify", "routes/verify.tsx"),

    // Trang cần đăng nhập — minh hoạ requireUser()
    route("account", "routes/account.tsx"),
    route("account/profile", "routes/account.profile.tsx"),
    route("account/addresses", "routes/account.addresses.tsx"),
    route("account/addresses/new", "routes/account.addresses.new.tsx"),
    route("account/addresses/:id", "routes/account.addresses.$id.tsx"),

    // Trang khung chính sách (link từ footer); slug lạ → 404
    route("policies/:slug", "routes/policies.$slug.tsx"),
    route("brands", "routes/brands.tsx"),
    route("brands/:slug", "routes/brands.$slug.tsx"),
    route("categories", "routes/categories.tsx"),
    route("categories/:slug", "routes/categories.$slug.tsx"),
    route("products", "routes/products.tsx"),
    route("products/:slug", "routes/products.$slug.tsx"),
    route("compare", "routes/compare.tsx"),
    route("cart", "routes/cart.tsx"),
  ]),

  route("api/cart", "routes/api.cart.tsx"),
  route("logout", "routes/logout.tsx"),
  // Đăng nhập Google: bắt đầu vòng OAuth và nhận mã trao tay từ backend.
  route("auth/google", "routes/auth.google.tsx"),
  route("auth/google/callback", "routes/auth.google.callback.tsx"),

  layout("layouts/admin-layout.tsx", [
    // admin-layout bảo vệ bằng requireAdmin; các route nối API thật cũng gọi requireAdmin trong loader/action.
    route("admin", "routes/admin.tsx"),
    route("admin/products", "routes/admin.products.tsx"),
    route("admin/orders", "routes/admin.orders.tsx"),
    route("admin/categories", "routes/admin.categories.tsx"),
    route("admin/brands", "routes/admin.brands.tsx"),
    route("admin/catalog", "routes/admin.catalog.tsx"),
    route("admin/promotions", "routes/admin.promotions.tsx"),
    route("admin/blog", "routes/admin.blog.tsx"),
    route("admin/reviews", "routes/admin.reviews.tsx"),
    route("admin/users", "routes/admin.users.tsx"),
  ]),
] satisfies RouteConfig;
