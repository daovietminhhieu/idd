#!/usr/bin/env bash

set -Eeuo pipefail

BASE_URL="${BASE_URL:-http://localhost:4000/api/v1}"

echo "=========================================="
echo " RECEIPT APPROVAL - READ ONLY PREFLIGHT"
echo "=========================================="
echo "API: $BASE_URL"
echo

# Kiểm tra công cụ cần thiết
for cmd in curl jq; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "[FAIL] Chưa cài đặt: $cmd"
    exit 1
  fi
done

# Gọi API và tách HTTP status khỏi response body
HTTP_STATUS=""
RESPONSE_BODY=""

api_request() {
  local method="$1"
  local endpoint="$2"
  local token="${3:-}"
  local payload="${4:-}"

  local raw

  if [[ -n "$token" ]]; then
    if [[ -n "$payload" ]]; then
      raw=$(curl -sS --connect-timeout 5 --max-time 30 \
        -X "$method" \
        -H "Authorization: Bearer $token" \
        -H "Content-Type: application/json" \
        -d "$payload" \
        -w $'\n%{http_code}' \
        "$BASE_URL$endpoint") || {
          echo "[FAIL] Không thể kết nối API: $endpoint"
          exit 1
        }
    else
      raw=$(curl -sS --connect-timeout 5 --max-time 30 \
        -X "$method" \
        -H "Authorization: Bearer $token" \
        -H "Content-Type: application/json" \
        -w $'\n%{http_code}' \
        "$BASE_URL$endpoint") || {
          echo "[FAIL] Không thể kết nối API: $endpoint"
          exit 1
        }
    fi
  else
    raw=$(curl -sS --connect-timeout 5 --max-time 30 \
      -X "$method" \
      -H "Content-Type: application/json" \
      ${payload:+-d "$payload"} \
      -w $'\n%{http_code}' \
      "$BASE_URL$endpoint") || {
        echo "[FAIL] Không thể kết nối API: $endpoint"
        exit 1
      }
  fi

  HTTP_STATUS="${raw##*$'\n'}"
  RESPONSE_BODY="${raw%$'\n'*}"
}

check_success() {
  local label="$1"

  if [[ "$HTTP_STATUS" =~ ^2[0-9][0-9]$ ]] &&
     jq -e '.success == true' >/dev/null 2>&1 <<< "$RESPONSE_BODY"; then
    echo "[PASS] $label - HTTP $HTTP_STATUS"
    return 0
  fi

  echo "[FAIL] $label - HTTP $HTTP_STATUS"
  jq . <<< "$RESPONSE_BODY" 2>/dev/null || echo "$RESPONSE_BODY"
  return 1
}

# 1. Health check
echo
echo "========== 1. HEALTH CHECK =========="

api_request GET "/health"
check_success "Server và database"

jq '.data' <<< "$RESPONSE_BODY"

# 2. Login
echo
echo "========== 2. LOGIN =========="

read -rp "Username: " USERNAME
read -rsp "Password: " PASSWORD
echo

LOGIN_PAYLOAD=$(jq -n \
  --arg username "$USERNAME" \
  --arg password "$PASSWORD" \
  '{username: $username, password: $password}')

api_request POST "/auth/login" "" "$LOGIN_PAYLOAD"
check_success "Login"

ACCESS_TOKEN=$(jq -r '.data.accessToken // empty' <<< "$RESPONSE_BODY")

if [[ -z "$ACCESS_TOKEN" ]]; then
  echo "[FAIL] Không tìm thấy data.accessToken"
  exit 1
fi

echo "[PASS] Đã lấy access token"
unset PASSWORD LOGIN_PAYLOAD

echo
echo "Thông tin tài khoản đăng nhập:"
jq '{
  username: .data.user.username,
  fullName: .data.user.fullName,
  roles: .data.user.roles,
  permissions: .data.user.permissions,
  expiresIn: .data.expiresIn
}' <<< "$RESPONSE_BODY"

# 3. Auth me
echo
echo "========== 3. AUTH ME =========="

api_request GET "/auth/me" "$ACCESS_TOKEN"
check_success "Xác thực access token"

jq '.data.user | {
  id,
  username,
  roles,
  permissions
}' <<< "$RESPONSE_BODY"

# 4. Check permission
echo
echo "========== 4. PERMISSION CHECK =========="

HAS_READ=$(jq -r \
  '.data.user.permissions // [] | index("receipts.read") != null' \
  <<< "$RESPONSE_BODY")

if [[ "$HAS_READ" != "true" ]]; then
  echo "[FAIL] Tài khoản không có quyền receipts.read"
  exit 1
fi

echo "[PASS] Có quyền receipts.read"

# 5. Pending approvals
echo
echo "========== 5. PENDING APPROVALS =========="

api_request GET "/receipt-approvals" "$ACCESS_TOKEN"

if ! check_success "Lấy danh sách phiếu chờ duyệt"; then
  exit 1
fi

echo
echo "Dữ liệu danh sách phiếu:"
jq '.data' <<< "$RESPONSE_BODY"

# 6. Optional detail
echo
echo "========== 6. RECEIPT DETAIL =========="

read -rp "Nhập Receipt ID để xem chi tiết (Enter để bỏ qua): " RECEIPT_ID

if [[ -n "$RECEIPT_ID" ]]; then
  api_request GET "/receipt-approvals/$RECEIPT_ID" "$ACCESS_TOKEN"

  if check_success "Lấy chi tiết phiếu"; then
    jq '.data' <<< "$RESPONSE_BODY"
  else
    echo "[WARN] Không lấy được chi tiết phiếu."
  fi
else
  echo "[SKIP] Bỏ qua kiểm tra chi tiết."
fi

unset ACCESS_TOKEN

echo
echo "=========================================="
echo " PREFLIGHT COMPLETED"
echo " Không có dữ liệu nghiệp vụ nào bị thay đổi."
echo "=========================================="
