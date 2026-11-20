#!/usr/bin/env bash
set -Eeuo pipefail

API="http://localhost:4000/api/v1"

RECEIPT_ID="00c44eda-a0f2-48ee-9f03-f9e9312c7216"
LINE_ID="5862df44-f985-45a3-aead-d4f5381cfbda"
ITEM_ID="55eb7d88-434d-463e-92fa-9cc4d766f4fc"
ASSET_ID="1c69d217-6872-45f6-b006-de4b64ce0175"

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

BODY_FILE="$TMP_DIR/body.json"

PASS=0
FAIL=0

pass() {
  echo "[PASS] $1"
  PASS=$((PASS + 1))
}

fail() {
  echo "[FAIL] $1"
  FAIL=$((FAIL + 1))
  exit 1
}

request() {
  local method="$1"
  local path="$2"
  local data="${3:-}"

  if [[ -n "$data" ]]; then
    HTTP_CODE=$(curl -sS \
      -o "$BODY_FILE" \
      -w "%{http_code}" \
      -X "$method" \
      "$API$path" \
      -H "Authorization: Bearer $TOKEN" \
      -H "Content-Type: application/json" \
      -d "$data")
  else
    HTTP_CODE=$(curl -sS \
      -o "$BODY_FILE" \
      -w "%{http_code}" \
      -X "$method" \
      "$API$path" \
      -H "Authorization: Bearer $TOKEN")
  fi
}

expect_200() {
  local description="$1"
  [[ "$HTTP_CODE" == "200" ]] || {
    cat "$BODY_FILE" | jq . 2>/dev/null || cat "$BODY_FILE"
    fail "$description - HTTP $HTTP_CODE"
  }
  pass "$description"
}

echo "=========================================="
echo " RECEIPT APPROVAL - EXECUTION TEST"
echo "=========================================="

echo
echo "API: $API"

# --------------------------------------------------
# 1. LOGIN
# --------------------------------------------------

echo
echo "========== 1. LOGIN =========="

read -r -p "Username: " USERNAME
read -r -s -p "Password: " PASSWORD
echo

LOGIN_DATA=$(jq -n \
  --arg username "$USERNAME" \
  --arg password "$PASSWORD" \
  '{username:$username,password:$password}')

HTTP_CODE=$(curl -sS \
  -o "$BODY_FILE" \
  -w "%{http_code}" \
  -X POST "$API/auth/login" \
  -H "Content-Type: application/json" \
  -d "$LOGIN_DATA")

unset PASSWORD LOGIN_DATA

[[ "$HTTP_CODE" == "200" ]] || {
  cat "$BODY_FILE" | jq . 2>/dev/null || cat "$BODY_FILE"
  fail "Login thất bại"
}

TOKEN=$(jq -r '.data.accessToken // empty' "$BODY_FILE")
[[ -n "$TOKEN" ]] || fail "Không lấy được access token"

pass "Đăng nhập admin"

# --------------------------------------------------
# 2. CHECK PERMISSIONS
# --------------------------------------------------

echo
echo "========== 2. PERMISSIONS =========="

request GET "/auth/me"
expect_200 "Auth me"

jq -e '
  (.data.user.permissions | index("receipts.approve")) != null
  and (.data.user.permissions | index("inventory.read")) != null
' "$BODY_FILE" >/dev/null || fail "Thiếu quyền duyệt phiếu hoặc đọc tồn kho"

pass "Có quyền receipts.approve và inventory.read"

# --------------------------------------------------
# 3. READ BASELINE
# --------------------------------------------------

echo
echo "========== 3. BASELINE =========="

request GET "/receipt-approvals/$RECEIPT_ID"
expect_200 "Lấy chi tiết phiếu trước khi duyệt"

RECEIPT_BEFORE=$(jq -c '.data' "$BODY_FILE")

[[ "$(jq -r '.status' <<< "$RECEIPT_BEFORE")" == "PENDING_APPROVAL" ]] \
  || fail "Phiếu không còn ở trạng thái PENDING_APPROVAL"

[[ "$(jq -r '.approval // empty' <<< "$RECEIPT_BEFORE")" == "" ]] \
  || fail "Phiếu đã có Approval"

jq -e --arg line "$LINE_ID" '
  any(.lines[]; .id == $line
    and .item.trackingMode == "SERIALIZED"
    and .receivedQty == "1")
' <<< "$RECEIPT_BEFORE" >/dev/null \
  || fail "Dữ liệu ReceiptLine không đúng fixture dự kiến"

pass "Phiếu đang chờ duyệt, có đúng dòng SERIALIZED cần kiểm thử"

request GET "/inventory/serial-assets/$ASSET_ID"
expect_200 "Lấy SerialAsset trước khi duyệt"

ASSET_BEFORE=$(jq -c '.data' "$BODY_FILE")

[[ "$(jq -r '.status' <<< "$ASSET_BEFORE")" == "PENDING_INSPECTION" ]] \
  || fail "SerialAsset không ở trạng thái PENDING_INSPECTION"

jq -e 'any(.inspections[]; .status == "PASSED")' \
  <<< "$ASSET_BEFORE" >/dev/null \
  || fail "SerialAsset chưa có Inspection PASSED"

BASELINE_TX_COUNT=$(jq \
  --arg line "$LINE_ID" \
  '[.transactions[] | select(
    .type == "RECEIPT" and .receiptLine.id == $line
  )] | length' <<< "$ASSET_BEFORE")

[[ "$BASELINE_TX_COUNT" == "0" ]] \
  || fail "Đã tồn tại giao dịch RECEIPT cho SerialAsset này"

pass "SerialAsset đã PASSED và chưa có giao dịch RECEIPT"

request GET "/inventory/balances/$ITEM_ID"
expect_200 "Lấy tồn kho ban đầu"

BASELINE_ON_HAND=$(jq -r '.data.summary.onHandQty // "0"' "$BODY_FILE")
BASELINE_RESERVED=$(jq -r '.data.summary.reservedQty // "0"' "$BODY_FILE")

echo "Tồn đầu kỳ:      $BASELINE_ON_HAND"
echo "Đang giữ chỗ:    $BASELINE_RESERVED"

# --------------------------------------------------
# 4. APPROVE
# --------------------------------------------------

echo
echo "========== 4. APPROVE RECEIPT =========="

APPROVE_DATA=$(jq -n \
  --arg line "$LINE_ID" \
  --arg asset "$ASSET_ID" \
  '{
    lines: [
      {
        receiptLineId: $line,
        serialAssetIds: [$asset]
      }
    ],
    comment: "Integration test - approve serialized receipt"
  }')

echo "Đang gửi yêu cầu duyệt phiếu..."

request POST "/receipt-approvals/$RECEIPT_ID/approve" "$APPROVE_DATA"

if [[ "$HTTP_CODE" != "200" ]]; then
  cat "$BODY_FILE" | jq . 2>/dev/null || cat "$BODY_FILE"
  fail "Duyệt phiếu thất bại - HTTP $HTTP_CODE"
fi

APPROVAL_RESPONSE=$(cat "$BODY_FILE")
echo "$APPROVAL_RESPONSE" | jq .

pass "API duyệt phiếu trả HTTP 200"

# --------------------------------------------------
# 5. VERIFY RECEIPT
# --------------------------------------------------

echo
echo "========== 5. VERIFY RECEIPT =========="

request GET "/receipt-approvals/$RECEIPT_ID"
expect_200 "Đọc lại phiếu sau duyệt"

RECEIPT_AFTER=$(jq -c '.data' "$BODY_FILE")

[[ "$(jq -r '.status' <<< "$RECEIPT_AFTER")" == "APPROVED" ]] \
  || fail "Receipt không chuyển sang APPROVED"

[[ "$(jq -r '.approval.status // empty' <<< "$RECEIPT_AFTER")" == "APPROVED" ]] \
  || fail "Approval không có trạng thái APPROVED"

pass "Receipt và Approval đều APPROVED"

# --------------------------------------------------
# 6. VERIFY SERIAL ASSET
# --------------------------------------------------

echo
echo "========== 6. VERIFY SERIAL ASSET =========="

request GET "/inventory/serial-assets/$ASSET_ID"
expect_200 "Đọc lại SerialAsset"

ASSET_AFTER=$(jq -c '.data' "$BODY_FILE")

[[ "$(jq -r '.status' <<< "$ASSET_AFTER")" == "AVAILABLE" ]] \
  || fail "SerialAsset không chuyển sang AVAILABLE"

AFTER_TX_COUNT=$(jq \
  --arg line "$LINE_ID" \
  '[.transactions[] | select(
    .type == "RECEIPT" and .receiptLine.id == $line
  )] | length' <<< "$ASSET_AFTER")

[[ "$AFTER_TX_COUNT" == "1" ]] \
  || fail "Số giao dịch RECEIPT của SerialAsset không bằng 1"

pass "SerialAsset chuyển sang AVAILABLE"
pass "Có đúng 1 giao dịch RECEIPT gắn với SerialAsset"

# --------------------------------------------------
# 7. VERIFY INVENTORY BALANCE
# --------------------------------------------------

echo
echo "========== 7. VERIFY INVENTORY =========="

request GET "/inventory/balances/$ITEM_ID"
expect_200 "Đọc lại tồn kho"

AFTER_ON_HAND=$(jq -r '.data.summary.onHandQty // "0"' "$BODY_FILE")
AFTER_RESERVED=$(jq -r '.data.summary.reservedQty // "0"' "$BODY_FILE")

echo "Tồn trước duyệt: $BASELINE_ON_HAND"
echo "Tồn sau duyệt:   $AFTER_ON_HAND"

jq -e \
  --argjson before "$BASELINE_ON_HAND" \
  --argjson after "$AFTER_ON_HAND" \
  '($after - $before) == 1' >/dev/null \
  <<< '{}' || fail "Tồn kho không tăng chính xác 1 PCS"

[[ "$AFTER_RESERVED" == "$BASELINE_RESERVED" ]] \
  || fail "Số lượng reserved thay đổi ngoài dự kiến"

pass "onHandQty tăng chính xác 1 PCS"
pass "reservedQty không thay đổi"

# --------------------------------------------------
# 8. IDEMPOTENCY / DUPLICATE APPROVAL
# --------------------------------------------------

echo
echo "========== 8. DUPLICATE APPROVAL CHECK =========="

request POST "/receipt-approvals/$RECEIPT_ID/approve" "$APPROVE_DATA"

if [[ "$HTTP_CODE" == "409" ]]; then
  pass "Duyệt lần hai bị từ chối HTTP 409"
elif [[ "$HTTP_CODE" =~ ^2 ]]; then
  cat "$BODY_FILE" | jq . 2>/dev/null || cat "$BODY_FILE"
  fail "API cho phép duyệt phiếu lần thứ hai"
else
  echo "HTTP $HTTP_CODE"
  cat "$BODY_FILE" | jq . 2>/dev/null || cat "$BODY_FILE"
  fail "Mã HTTP khi duyệt lại không phải 409"
fi

# Kiểm tra lần hai không làm tăng tồn kho hoặc tạo giao dịch trùng.
request GET "/inventory/balances/$ITEM_ID"
expect_200 "Kiểm tra tồn kho sau lần duyệt lại"

FINAL_ON_HAND=$(jq -r '.data.summary.onHandQty // "0"' "$BODY_FILE")

[[ "$FINAL_ON_HAND" == "$AFTER_ON_HAND" ]] \
  || fail "Tồn kho thay đổi sau lần duyệt lại"

request GET "/inventory/serial-assets/$ASSET_ID"
expect_200 "Kiểm tra SerialAsset sau lần duyệt lại"

FINAL_TX_COUNT=$(jq \
  --arg line "$LINE_ID" \
  '[.data.transactions[] | select(
    .type == "RECEIPT" and .receiptLine.id == $line
  )] | length' "$BODY_FILE")

[[ "$FINAL_TX_COUNT" == "1" ]] \
  || fail "Phát hiện giao dịch RECEIPT trùng"

pass "Không tăng tồn kho và không tạo giao dịch trùng"

# --------------------------------------------------
# SUMMARY
# --------------------------------------------------

echo
echo "=========================================="
echo " RECEIPT APPROVAL TEST COMPLETED"
echo "=========================================="
echo "Receipt:       $RECEIPT_ID"
echo "Tồn trước:     $BASELINE_ON_HAND"
echo "Tồn sau:       $FINAL_ON_HAND"
echo "Serial status: AVAILABLE"
echo "Receipt status: APPROVED"
echo "RECEIPT transactions: $FINAL_TX_COUNT"
echo "PASS: $PASS"
echo "FAIL: $FAIL"
echo "=========================================="
