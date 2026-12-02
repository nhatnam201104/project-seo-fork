#!/usr/bin/env bash
# Smoke test full stack ProjectSale + thu thập bằng chứng.
#
# Dùng trong .github/workflows/dev-smoke.yml (nhánh dev, PR vào main) và chạy được tại máy
# sau khi `docker compose -f deploy/docker-compose.ci.yml up -d --build --wait`.
#
# Env (tuỳ chọn):
#   BACKEND_URL    mặc định http://127.0.0.1:8081
#   FRONTEND_URL   mặc định http://127.0.0.1:3000
#   EVIDENCE_DIR   thư mục ghi bằng chứng, mặc định ./smoke-evidence
#   WAIT_SECONDS   thời gian tối đa chờ stack sẵn sàng, mặc định 180
#
# Kết quả trong $EVIDENCE_DIR:
#   results.json        từng check: tên, URL, HTTP status, thời gian, PASS/FAIL, lý do
#   summary.md          bảng Markdown (dùng cho GitHub Step Summary và comment PR)
#   responses/<id>.*    header + body (tối đa 64KB) của từng response
# Thoát mã 1 nếu có bất kỳ check nào FAIL.
set -uo pipefail

BACKEND_URL="${BACKEND_URL:-http://127.0.0.1:8081}"
FRONTEND_URL="${FRONTEND_URL:-http://127.0.0.1:3000}"
EVIDENCE_DIR="${EVIDENCE_DIR:-smoke-evidence}"
WAIT_SECONDS="${WAIT_SECONDS:-180}"

command -v curl >/dev/null || { echo "Thiếu curl" >&2; exit 2; }
command -v jq >/dev/null || { echo "Thiếu jq" >&2; exit 2; }

mkdir -p "$EVIDENCE_DIR/responses"
RESULTS="$EVIDENCE_DIR/results.ndjson"
: > "$RESULTS"

log() { printf '[smoke] %s\n' "$*"; }

wait_for() {
  local url="$1" deadline=$((SECONDS + WAIT_SECONDS))
  until curl -fsS -o /dev/null --max-time 5 "$url" 2>/dev/null; do
    if (( SECONDS >= deadline )); then
      log "Hết ${WAIT_SECONDS}s vẫn chưa sẵn sàng: $url"
      return 1
    fi
    sleep 3
  done
  log "Sẵn sàng: $url"
}

# record <id> <name> <url> <status> <time> <result> <reason>
record() {
  jq -cn --arg id "$1" --arg name "$2" --arg url "$3" --arg status "$4" \
    --arg time "$5" --arg result "$6" --arg reason "$7" \
    '{id:$id,name:$name,url:$url,status:($status|tonumber? // 0),time_s:($time|tonumber? // 0),result:$result,reason:$reason}' \
    >> "$RESULTS"
  printf '[smoke] %-4s %-45s %s %s\n' "$6" "$2" "$4" "${7:+- $7}"
}

# check <id> <name> <url> <expected_status> [assertion...]
# Assertion:
#   json-up          body là JSON {"status":"UP"}
#   json-ok          body là JSON ApiResponse không có error
#   html-title       HTML có <title> không rỗng
#   html-desc        HTML có <meta name="description" content="..."> không rỗng
#   contains:<text>  body chứa đoạn text
#   location:<text>  header Location chứa text (dùng với 3xx)
check() {
  local id="$1" name="$2" url="$3" expected="$4"
  shift 4
  local body="$EVIDENCE_DIR/responses/$id.body" headers="$EVIDENCE_DIR/responses/$id.headers"
  local -a extra_headers=()
  local -a assertions=()
  local arg
  for arg in "$@"; do
    case "$arg" in
      header:*)
        extra_headers+=(-H "${arg#header:}") ;;
      *)
        assertions+=("$arg") ;;
    esac
  done
  local meta status time reason=""
  meta=$(curl -sS --max-time 30 -o "$body.full" -D "$headers" \
    -H 'User-Agent: projectsale-smoke-test/1.0' \
    "${extra_headers[@]+"${extra_headers[@]}"}" \
    -w '%{http_code} %{time_total}' "$url" 2>"$body.err") || true
  status="${meta%% *}"
  time="${meta##* }"
  [[ -z "$status" ]] && status=0
  head -c 65536 "$body.full" > "$body" 2>/dev/null || : > "$body"

  if [[ "$status" == "000" || "$status" == "0" ]]; then
    reason="không kết nối được: $(tr -d '\n' < "$body.err")"
  elif (( status >= 500 )); then
    reason="lỗi server ${status}"
  elif [[ "$status" != "$expected" ]]; then
    reason="mong đợi ${expected}, nhận ${status}"
  else
    local a h1_count
    for a in "${assertions[@]+"${assertions[@]}"}"; do
      case "$a" in
        json-up)
          jq -e '.status == "UP"' "$body.full" >/dev/null 2>&1 || reason="health không phải UP" ;;
        json-ok)
          jq -e 'type == "object" and (.error == null)' "$body.full" >/dev/null 2>&1 \
            || reason="không phải ApiResponse hợp lệ hoặc có error" ;;
        json-brands-page)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array") and (.pagination != null)' "$body.full" >/dev/null 2>&1 \
            || reason="không phải ApiResponse phân trang Brand hợp lệ" ;;
        json-brands-active-only)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array") and (.data | all(.status == "ACTIVE"))' "$body.full" >/dev/null 2>&1 \
            || reason="lộ brand không ACTIVE cho truy cập ẩn danh" ;;
        json-categories-page)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array") and (.pagination != null)' "$body.full" >/dev/null 2>&1 \
            || reason="không phải ApiResponse phân trang Category hợp lệ" ;;
        json-categories-tree)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array")' "$body.full" >/dev/null 2>&1 \
            || reason="không phải ApiResponse cây Category hợp lệ" ;;
        json-categories-active-only)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array") and (.data | all(.status == "ACTIVE"))' "$body.full" >/dev/null 2>&1 \
            || reason="lộ category không ACTIVE cho truy cập ẩn danh" ;;
        json-products-page)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array") and (.data | length == 12) and (.pagination.totalElements >= 12) and (.pagination.totalPages >= 2) and (.data | all(.status == "ACTIVE" and (has("total_stock") | not) and (.color_swatches | type == "array") and (.quick_variants | type == "array") and (.quick_variants | all(has("stock_qty") | not))))' "$body.full" >/dev/null 2>&1 \
            || reason="không phải ApiResponse phân trang Product công khai hợp lệ hoặc lộ total_stock/stock_qty" ;;
        json-products-instock)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array") and (.data | length >= 1) and (.data | all(.in_stock == true and (has("total_stock") | not)))' "$body.full" >/dev/null 2>&1 \
            || reason="lọc inStock=true không hợp lệ hoặc có sản phẩm hết hàng" ;;
        json-products-facets)
          jq -e 'type == "object" and (.error == null) and (.data | type == "object" and (.categories | type == "array") and (.brands | type == "array") and (.colors | type == "array") and (.materials | type == "array") and (.face_tags | type == "array") and (.genders | type == "array") and (.price_range | type == "object" and has("min") and has("max")) and (.stock | type == "object" and has("in_stock_count") and has("out_of_stock_count")))' "$body.full" >/dev/null 2>&1 \
            || reason="payload /api/v1/products/facets thiếu 1 trong 8 nhóm lọc" ;;
        json-products-related)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array") and (.data | length >= 1) and (.data | all(.slug != "gong-kinh-tron-acetate-titanium" and (has("total_stock") | not) and (.quick_variants | all(has("stock_qty") | not))))' "$body.full" >/dev/null 2>&1 \
            || reason="danh sách sản phẩm liên quan không hợp lệ hoặc lộ tồn kho" ;;
        json-product-reviews)
          jq -e 'type == "object" and (.error == null) and (.data.total_reviews == 5) and (.data.star_counts["5"] == 4) and (.data.star_counts["4"] == 1) and (.data.items | type == "array" and length == 5) and (.data.items | all((.user | has("email") | not) and (.user | has("phone") | not)))' "$body.full" >/dev/null 2>&1 \
            || reason="payload reviews không đúng 5 đánh giá PUBLISHED hoặc lộ PII" ;;
        json-product-reviews-4star)
          jq -e 'type == "object" and (.error == null) and (.data.total_reviews == 5) and (.data.items | type == "array" and length == 1) and (.data.items | all(.rating == 4))' "$body.full" >/dev/null 2>&1 \
            || reason="lọc reviews theo rating=4 không chính xác" ;;
        json-products-page2)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array") and (.data | length >= 1) and (.pagination.page == 1)' "$body.full" >/dev/null 2>&1 \
            || reason="phân trang Product trang 2 không hợp lệ" ;;
        json-products-active-only)
          jq -e 'type == "object" and (.error == null) and (.data | type == "array") and (.data | all(.status == "ACTIVE" and (has("total_stock") | not)))' "$body.full" >/dev/null 2>&1 \
            || reason="lộ product không ACTIVE hoặc total_stock cho truy cập ẩn danh" ;;
        json-product-detail)
          jq -e 'type == "object" and (.error == null) and (.data.slug == "gong-kinh-tron-acetate-titanium") and (.data.variants | type == "array" and length >= 1) and (.data.variants | all(has("stock_qty") | not))' "$body.full" >/dev/null 2>&1 \
            || reason="chi tiết Product công khai không hợp lệ hoặc lộ stock_qty" ;;
        json-cart-summary)
          jq -e 'type == "object" and (.error == null) and (.data.total_quantity == 0) and (.data.can_checkout == false)' "$body.full" >/dev/null 2>&1 \
            || reason="không phải ApiResponse CartSummary hợp lệ" ;;
        json-cart-detail)
          jq -e 'type == "object" and (.error == null) and (.data.items | type == "array") and (.data.can_checkout == false)' "$body.full" >/dev/null 2>&1 \
            || reason="không phải ApiResponse CartDetail hợp lệ" ;;
        json-error)
          jq -e 'type == "object" and (.error != null)' "$body.full" >/dev/null 2>&1 \
            || reason="thiếu envelope error chuẩn" ;;
        html-title)
          grep -qiE '<title>[^<[:space:]][^<]*</title>' "$body.full" || reason="thiếu <title>" ;;
        html-desc)
          grep -qiE '<meta[^>]+(name="description"[^>]+content="[^"]+"|content="[^"]+"[^>]+name="description")' "$body.full" \
            || reason="thiếu meta description" ;;
        html-canonical)
          grep -qiE '<link[^>]+rel="canonical"' "$body.full" || reason="thiếu link canonical" ;;
        html-og-title)
          grep -qiE '<meta[^>]+(property="og:title"[^>]+content="[^"]+"|content="[^"]+"[^>]+property="og:title")' "$body.full" \
            || reason="thiếu meta og:title" ;;
        html-h1)
          grep -qiE '<h1([[:space:]>])' "$body.full" || reason="thiếu thẻ h1" ;;
        html-single-h1)
          h1_count=$(grep -oiE '<h1([[:space:]>])' "$body.full" | wc -l | tr -d '[:space:]')
          [[ "$h1_count" == "1" ]] || reason="số thẻ h1 phải là 1, thực tế ${h1_count}" ;;
        html-noindex)
          grep -qiE '<meta[^>]+(name="robots"[^>]+content="noindex,\s*nofollow"|content="noindex,\s*nofollow"[^>]+name="robots")' "$body.full" \
            || reason="thiếu meta robots noindex, nofollow" ;;
        header-contains:*)
          local hspec="${a#header-contains:}"
          local hname="${hspec%%:*}"
          local hval="${hspec#*:}"
          grep -qiE "^${hname}:.*${hval}" "$headers" || reason="header ${hname} không chứa ${hval}" ;;
        contains:*)
          grep -qF -- "${a#contains:}" "$body.full" || reason="không thấy \"${a#contains:}\"" ;;
        location:*)
          grep -qiE "^location:.*${a#location:}" "$headers" || reason="Location không chứa ${a#location:}" ;;
      esac
      [[ -n "$reason" ]] && break
    done
  fi
  rm -f "$body.full" "$body.err"

  if [[ -z "$reason" ]]; then
    record "$id" "$name" "$url" "$status" "$time" PASS ""
  else
    record "$id" "$name" "$url" "$status" "$time" FAIL "$reason"
  fi
}

check_post_json() {
  local id="$1" name="$2" url="$3" payload="$4" expected="$5"
  local body="$EVIDENCE_DIR/responses/$id.body" headers="$EVIDENCE_DIR/responses/$id.headers"
  local meta status time reason=""
  meta=$(curl -sS --max-time 30 -X POST -H 'Content-Type: application/json' \
    -H 'User-Agent: projectsale-smoke-test/1.0' \
    -d "$payload" -o "$body.full" -D "$headers" \
    -w '%{http_code} %{time_total}' "$url" 2>"$body.err") || true
  status="${meta%% *}"
  time="${meta##* }"
  [[ -z "$status" ]] && status=0
  head -c 65536 "$body.full" > "$body" 2>/dev/null || : > "$body"

  if [[ "$status" == "000" || "$status" == "0" ]]; then
    reason="không kết nối được: $(tr -d '\n' < "$body.err")"
  elif (( status >= 500 )); then
    reason="lỗi server ${status}"
  elif [[ "$status" != "$expected" ]]; then
    reason="mong đợi ${expected}, nhận ${status}"
  fi
  rm -f "$body.full" "$body.err"

  if [[ -z "$reason" ]]; then
    record "$id" "$name" "$url" "$status" "$time" PASS ""
  else
    record "$id" "$name" "$url" "$status" "$time" FAIL "$reason"
  fi
}

log "Backend:  $BACKEND_URL"
log "Frontend: $FRONTEND_URL"
ready=1
wait_for "$BACKEND_URL/actuator/health" || ready=0
wait_for "$FRONTEND_URL/healthz" || ready=0
(( ready )) || log "Stack chưa sẵn sàng, vẫn chạy check để ghi lại bằng chứng lỗi."

# --- Backend: health (MySQL + Redis), API công khai, security ---------------------------
# Lưu ý: các endpoint catalog mẫu (/api/v1/products, /categories, /brands) và trang /products
# đã gỡ bỏ ở feature/24 để xây lại theo kiến trúc mới; bổ sung lại smoke check khi API/storefront hoàn thiện.
check be-health         "BE health (MySQL+Redis)"          "$BACKEND_URL/actuator/health" 200 json-up
check be-readiness      "BE readiness"                     "$BACKEND_URL/actuator/health/readiness" 200 json-up
check be-openapi        "BE OpenAPI /v3/api-docs"          "$BACKEND_URL/v3/api-docs" 200 contains:openapi contains:/api/v1/brands contains:/api/v1/categories contains:/api/v1/products contains:/api/v1/cart
check be-cart-summary-guest "BE GET /api/v1/cart/summary guest" "$BACKEND_URL/api/v1/cart/summary" 200 "header:X-Cart-Token: 550e8400-e29b-41d4-a716-446655440000" json-cart-summary
check be-cart-guest     "BE GET /api/v1/cart guest"        "$BACKEND_URL/api/v1/cart" 200 "header:X-Cart-Token: 550e8400-e29b-41d4-a716-446655440000" json-cart-detail
check be-cart-bad-token "BE GET /api/v1/cart token sai trả 400" "$BACKEND_URL/api/v1/cart" 400 "header:X-Cart-Token: invalid-cart-token" json-error
check_post_json be-cart-merge-anon "BE POST /api/v1/cart/merge chặn ẩn danh" "$BACKEND_URL/api/v1/cart/merge" '{}' 401
check be-cart-saved-anon "BE GET /api/v1/cart/saved chặn ẩn danh" "$BACKEND_URL/api/v1/cart/saved" 401
check_post_json be-cart-saved-post-anon "BE POST /api/v1/cart/saved chặn ẩn danh" "$BACKEND_URL/api/v1/cart/saved" '{"product_id":"11111111-1111-4111-8111-000000000001"}' 401
check be-brands-public  "BE GET /api/v1/brands công khai"  "$BACKEND_URL/api/v1/brands" 200 json-brands-page
check be-brands-public-scope "BE GET /api/v1/brands?status=INACTIVE ẩn danh" "$BACKEND_URL/api/v1/brands?status=INACTIVE" 200 json-brands-active-only
check_post_json be-brands-post-anon "BE POST /api/v1/brands chặn ẩn danh" "$BACKEND_URL/api/v1/brands" '{"name":"Smoke"}' 401
check be-categories-public "BE GET /api/v1/categories công khai" "$BACKEND_URL/api/v1/categories" 200 json-categories-page
check be-categories-tree "BE GET /api/v1/categories/tree công khai" "$BACKEND_URL/api/v1/categories/tree" 200 json-categories-tree
check be-categories-public-scope "BE GET /api/v1/categories?status=INACTIVE ẩn danh" "$BACKEND_URL/api/v1/categories?status=INACTIVE" 200 json-categories-active-only
check_post_json be-categories-post-anon "BE POST /api/v1/categories chặn ẩn danh" "$BACKEND_URL/api/v1/categories" '{"name":"Smoke"}' 401
check be-products-public "BE GET /api/v1/products công khai (trang 1)" "$BACKEND_URL/api/v1/products?size=12" 200 json-products-page
check be-products-page2 "BE GET /api/v1/products phân trang trang 2" "$BACKEND_URL/api/v1/products?page=1&size=12" 200 json-products-page2
check be-products-public-scope "BE GET /api/v1/products?status=INACTIVE ẩn danh" "$BACKEND_URL/api/v1/products?status=INACTIVE" 200 json-products-active-only
check be-products-detail "BE GET /api/v1/products/{slug} công khai" "$BACKEND_URL/api/v1/products/gong-kinh-tron-acetate-titanium" 200 json-product-detail
check be-products-inactive-404 "BE GET /api/v1/products/{inactive-slug} chặn ẩn danh" "$BACKEND_URL/api/v1/products/san-pham-nhap-noi-bo-01" 404 json-error
check be-products-instock "BE GET /api/v1/products?inStock=true" "$BACKEND_URL/api/v1/products?inStock=true&size=12" 200 json-products-instock
check be-products-filter-mat-face "BE GET /api/v1/products lọc material + faceTag" "$BACKEND_URL/api/v1/products?material=Acetate&faceTag=M%E1%BA%B7t%20tr%C3%B2n" 200 json-products-active-only
check be-products-facets "BE GET /api/v1/products/facets công khai" "$BACKEND_URL/api/v1/products/facets" 200 json-products-facets
check be-products-related "BE GET /api/v1/products/{slug}/related công khai" "$BACKEND_URL/api/v1/products/gong-kinh-tron-acetate-titanium/related?limit=4" 200 json-products-related
check be-products-reviews "BE GET /api/v1/products/{slug}/reviews công khai" "$BACKEND_URL/api/v1/products/gong-kinh-tron-acetate-titanium/reviews" 200 json-product-reviews
check be-products-reviews-4star "BE GET /api/v1/products/{slug}/reviews?rating=4" "$BACKEND_URL/api/v1/products/gong-kinh-tron-acetate-titanium/reviews?rating=4" 200 json-product-reviews-4star
check be-products-related-inactive-404 "BE GET /api/v1/products/{inactive}/related chặn ẩn danh" "$BACKEND_URL/api/v1/products/san-pham-nhap-noi-bo-01/related" 404 json-error
check be-products-reviews-inactive-404 "BE GET /api/v1/products/{inactive}/reviews chặn ẩn danh" "$BACKEND_URL/api/v1/products/san-pham-nhap-noi-bo-01/reviews" 404 json-error
check_post_json be-products-post-anon "BE POST /api/v1/products chặn ẩn danh" "$BACKEND_URL/api/v1/products" '{"name":"Smoke"}' 401
check be-me-anon        "BE /auth/me chặn khi chưa đăng nhập" "$BACKEND_URL/api/v1/auth/me" 401
check be-actuator-env   "BE /actuator/env không công khai" "$BACKEND_URL/actuator/env" 401

# --- Frontend: SSR + SEO + bảo vệ route --------------------------------------------------
check fe-healthz        "FE /healthz"                      "$FRONTEND_URL/healthz" 200 json-up
check fe-home           "FE / (SSR + SEO)"                 "$FRONTEND_URL/" 200 html-title html-desc "contains:CART (0)"
check fe-cart           "FE /cart (SSR + noindex + no-store)" "$FRONTEND_URL/cart" 200 html-title html-desc html-noindex html-single-h1 header-contains:cache-control:no-store
check fe-brands         "FE /brands (SSR + SEO)"           "$FRONTEND_URL/brands" 200 html-title html-desc html-canonical html-h1
check fe-categories     "FE /categories (SSR + SEO)"       "$FRONTEND_URL/categories" 200 html-title html-desc html-canonical html-og-title html-single-h1
check fe-categories-detail "FE /categories/:slug (SSR + SEO + In-page PLP)" "$FRONTEND_URL/categories/gong-kinh" 200 html-title html-desc html-canonical html-og-title html-single-h1 contains:gong-kinh-tron-acetate-titanium
check fe-categories-leaf   "FE /categories/:slug lá (SSR + SEO)" "$FRONTEND_URL/categories/gong-kinh-tron" 200 html-title html-desc html-canonical html-og-title html-single-h1 contains:gong-kinh-tron-acetate-titanium
check fe-categories-404 "FE /categories/:slug không tồn tại trả 404" "$FRONTEND_URL/categories/non-existent-slug-smoke" 404
check fe-products       "FE /products (SSR + SEO)"         "$FRONTEND_URL/products" 200 html-title html-desc html-canonical html-og-title html-single-h1 contains:gong-kinh-tron-acetate-titanium
check fe-products-detail "FE /products/:slug (SSR + SEO)"  "$FRONTEND_URL/products/gong-kinh-tron-acetate-titanium" 200 html-title html-desc html-canonical html-og-title html-single-h1
check fe-products-404   "FE /products/:slug không tồn tại trả 404" "$FRONTEND_URL/products/non-existent-slug-smoke" 404
check fe-products-inactive-404 "FE /products/:slug INACTIVE trả 404" "$FRONTEND_URL/products/san-pham-nhap-noi-bo-01" 404
check fe-login          "FE /login"                        "$FRONTEND_URL/login" 200 html-title
check fe-register       "FE /register"                     "$FRONTEND_URL/register" 200 html-title
check fe-account-anon   "FE /account chuyển về login"      "$FRONTEND_URL/account" 302 location:/login
check fe-admin-brands-anon "FE /admin/brands chuyển về login" "$FRONTEND_URL/admin/brands" 302 location:/login
check fe-admin-cat-anon "FE /admin/categories chuyển về login" "$FRONTEND_URL/admin/categories" 302 location:/login
check fe-admin-products-anon "FE /admin/products chuyển về login" "$FRONTEND_URL/admin/products" 302 location:/login
check fe-404            "FE trang không tồn tại trả 404"   "$FRONTEND_URL/__smoke-not-found__" 404

# --- Tổng hợp -----------------------------------------------------------------------------
jq -s '{generated_at:(now|todate), backend_url:$be, frontend_url:$fe,
        total:length, passed:(map(select(.result=="PASS"))|length),
        failed:(map(select(.result=="FAIL"))|length), checks:.}' \
  --arg be "$BACKEND_URL" --arg fe "$FRONTEND_URL" "$RESULTS" > "$EVIDENCE_DIR/results.json"
rm -f "$RESULTS"

total=$(jq '.total' "$EVIDENCE_DIR/results.json")
failed=$(jq '.failed' "$EVIDENCE_DIR/results.json")
passed=$(jq '.passed' "$EVIDENCE_DIR/results.json")

{
  if (( failed == 0 )); then
    echo "### ✅ Smoke test PASS: ${passed}/${total} check"
  else
    echo "### ❌ Smoke test FAIL: ${failed}/${total} check lỗi"
  fi
  echo
  echo "| Kết quả | Check | HTTP | Thời gian (s) | Ghi chú |"
  echo "| :-: | :-- | :-: | --: | :-- |"
  jq -r '.checks[] | "| \(if .result=="PASS" then "✅" else "❌" end) | \(.name) | \(.status) | \(.time_s) | \(.reason | gsub("\\|"; "/")) |"' \
    "$EVIDENCE_DIR/results.json"
} > "$EVIDENCE_DIR/summary.md"

cat "$EVIDENCE_DIR/summary.md"
(( failed == 0 ))
