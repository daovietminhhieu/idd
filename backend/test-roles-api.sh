#!/usr/bin/env bash

set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:4000/api/v1}"
RESP_FILE="$(mktemp)"
DB_SCRIPT=""

trap 'rm -f "$RESP_FILE"; [[ -z "$DB_SCRIPT" ]] || rm -f "$DB_SCRIPT"' EXIT

PASS_COUNT=0
FAIL_COUNT=0

TOKEN=""
HTTP_STATUS=""
ROLE_ID=""
ROLE_CODE=""

pass() {
  echo "[PASS] $1"
  PASS_COUNT=$((PASS_COUNT + 1))
}

fail() {
  echo "[FAIL] $1"
  FAIL_COUNT=$((FAIL_COUNT + 1))
  echo "Response:"
  jq . "$RESP_FILE" 2>/dev/null || cat "$RESP_FILE"
  exit 1
}

check_status() {
  local expected="$1"
  local description="$2"

  if [[ "$HTTP_STATUS" == "$expected" ]]; then
    pass "$description (HTTP $HTTP_STATUS)"
  else
    fail "$description - expected HTTP $expected, got $HTTP_STATUS"
  fi
}

check_error_code() {
  local expected="$1"
  local description="$2"
  local actual

  actual="$(jq -r '.error.code // empty' "$RESP_FILE")"

  if [[ "$actual" == "$expected" ]]; then
    pass "$description ($actual)"
  else
    fail "$description - expected $expected, got ${actual:-unknown}"
  fi
}

api_request() {
  local method="$1"
  local path="$2"
  local payload="${3:-}"
  local use_auth="${4:-yes}"

  local args=(
    -sS
    -o "$RESP_FILE"
    -w "%{http_code}"
    -X "$method"
    "${BASE_URL}${path}"
    -H "Content-Type: application/json"
  )

  if [[ "$use_auth" == "yes" ]]; then
    args+=(-H "Authorization: Bearer ${TOKEN}")
  fi

  if [[ -n "$payload" ]]; then
    args+=(--data "$payload")
  fi

  HTTP_STATUS="$(curl "${args[@]}")" || {
    echo "[FAIL] Cannot connect to API: $BASE_URL"
    exit 1
  }
}

login() {
  local username="$1"
  local password="$2"

  local payload
  payload="$(
    jq -n \
      --arg username "$username" \
      --arg password "$password" \
      '{username: $username, password: $password}'
  )"

  api_request POST "/auth/login" "$payload" no

  if [[ "$HTTP_STATUS" != "200" ]]; then
    return 1
  fi

  TOKEN="$(jq -r '.data.accessToken // empty' "$RESP_FILE")"

  [[ -n "$TOKEN" ]]
}

echo "======================================"
echo " ROLES & PERMISSIONS API TEST"
echo "======================================"
echo "API: $BASE_URL"
echo

# --------------------------------------
# 1. Admin login
# --------------------------------------

echo "========== 1. ADMIN LOGIN =========="

read -r -p "Admin username: " ADMIN_USERNAME
read -r -s -p "Admin password: " ADMIN_PASSWORD
echo

if ! login "$ADMIN_USERNAME" "$ADMIN_PASSWORD"; then
  echo "[FAIL] Admin login failed"
  jq . "$RESP_FILE" 2>/dev/null || cat "$RESP_FILE"
  exit 1
fi

ADMIN_PASSWORD=""
pass "Admin login"
pass "Admin access token received"

# --------------------------------------
# 2. Load roles
# --------------------------------------

echo
echo "========== 2. LOAD ROLES =========="

api_request GET "/roles"
check_status 200 "List roles"

ADMIN_ROLE_ID="$(
  jq -r '.data[] | select(.code == "ADMIN") | .id' "$RESP_FILE"
)"

MANAGER_ROLE_ID="$(
  jq -r '.data[] | select(.code == "MANAGER") | .id' "$RESP_FILE"
)"

if [[ -z "$ADMIN_ROLE_ID" || -z "$MANAGER_ROLE_ID" ]]; then
  fail "ADMIN or MANAGER role not found"
fi

pass "ADMIN and MANAGER roles found"

# --------------------------------------
# 3. Load permissions
# --------------------------------------

echo
echo "========== 3. LOAD PERMISSIONS =========="

api_request GET "/roles/permissions"
check_status 200 "List permissions"

PERMISSION_TOTAL="$(jq -r '.data.total // 0' "$RESP_FILE")"

if [[ "$PERMISSION_TOTAL" -le 0 ]]; then
  fail "No permissions returned"
fi

CATEGORIES_READ_ID="$(
  jq -r '[
    .data.modules[].permissions[]
    | select(.code == "categories.read")
    | .id
  ][0] // empty' "$RESP_FILE"
)"

ITEMS_READ_ID="$(
  jq -r '[
    .data.modules[].permissions[]
    | select(.code == "items.read")
    | .id
  ][0] // empty' "$RESP_FILE"
)"

if [[ -z "$CATEGORIES_READ_ID" || -z "$ITEMS_READ_ID" ]]; then
  fail "Required permissions categories.read or items.read not found"
fi

pass "Loaded $PERMISSION_TOTAL permissions"
pass "Found categories.read and items.read"

# --------------------------------------
# 4. Get ADMIN detail and record permissions
# --------------------------------------

echo
echo "========== 4. ADMIN PROTECTION =========="

api_request GET "/roles/${ADMIN_ROLE_ID}"
check_status 200 "Get ADMIN detail"

ADMIN_PERMISSIONS_BEFORE="$(
  jq -c '[.data.permissions[].permission.code] | sort' "$RESP_FILE"
)"

ADMIN_PERMISSION_COUNT_BEFORE="$(
  jq -r '.data._count.permissions' "$RESP_FILE"
)"

if [[ -z "$ADMIN_PERMISSIONS_BEFORE" ||
      "$ADMIN_PERMISSION_COUNT_BEFORE" -le 0 ]]; then
  fail "Cannot read ADMIN permissions"
fi

pass "Recorded ADMIN permissions before protection tests"

# Attempt to deactivate ADMIN.
api_request PATCH "/roles/${ADMIN_ROLE_ID}" '{"isActive":false}'
check_status 409 "Reject ADMIN deactivation"
check_error_code "ADMIN_ROLE_PROTECTED" "ADMIN deactivation protection"

# Attempt to replace ADMIN permissions.
ADMIN_REPLACE_PAYLOAD="$(
  jq -n --arg id "$CATEGORIES_READ_ID" \
    '{permissionIds: [$id]}'
)"

api_request PATCH "/roles/${ADMIN_ROLE_ID}/permissions" "$ADMIN_REPLACE_PAYLOAD"
check_status 409 "Reject ADMIN permission replacement"
check_error_code "ADMIN_PERMISSIONS_PROTECTED" "ADMIN permission protection"

# Verify ADMIN permissions have not changed.
api_request GET "/roles/${ADMIN_ROLE_ID}"
check_status 200 "Recheck ADMIN detail"

ADMIN_PERMISSIONS_AFTER="$(
  jq -c '[.data.permissions[].permission.code] | sort' "$RESP_FILE"
)"

ADMIN_PERMISSION_COUNT_AFTER="$(
  jq -r '.data._count.permissions' "$RESP_FILE"
)"

if [[ "$ADMIN_PERMISSIONS_BEFORE" == "$ADMIN_PERMISSIONS_AFTER" &&
      "$ADMIN_PERMISSION_COUNT_BEFORE" == "$ADMIN_PERMISSION_COUNT_AFTER" ]]; then
  pass "ADMIN permissions remain unchanged"
else
  fail "ADMIN permissions changed unexpectedly"
fi

# --------------------------------------
# 5. Create custom role
# --------------------------------------

echo
echo "========== 5. CREATE CUSTOM ROLE =========="

SUFFIX="$(date +%s)"
ROLE_CODE="TEST_ROLES_${SUFFIX}"

CREATE_PAYLOAD="$(
  jq -n \
    --arg code "$ROLE_CODE" \
    --arg permissionId "$CATEGORIES_READ_ID" \
    '{
      code: $code,
      name: "Roles API Integration Test",
      description: "Temporary integration test role",
      permissionIds: [$permissionId]
    }'
)"

api_request POST "/roles" "$CREATE_PAYLOAD"
check_status 201 "Create custom role"

ROLE_ID="$(jq -r '.data.id // empty' "$RESP_FILE")"

if [[ -z "$ROLE_ID" ]]; then
  fail "Created role response does not contain ID"
fi

pass "Created role ID: $ROLE_ID"

if [[ "$(jq -r '.data.code' "$RESP_FILE")" == "$ROLE_CODE" ]]; then
  pass "Role code matches"
else
  fail "Role code does not match"
fi

# --------------------------------------
# 6. Get custom role detail
# --------------------------------------

echo
echo "========== 6. GET ROLE DETAIL =========="

api_request GET "/roles/${ROLE_ID}"
check_status 200 "Get custom role detail"

if [[ "$(jq -r '.data.code' "$RESP_FILE")" == "$ROLE_CODE" ]]; then
  pass "Role detail matches created role"
else
  fail "Role detail does not match"
fi

INITIAL_PERMISSION_CODES="$(
  jq -c '[.data.permissions[].permission.code] | sort' "$RESP_FILE"
)"

if [[ "$INITIAL_PERMISSION_CODES" == '["categories.read"]' ]]; then
  pass "Initial permission assignment"
else
  fail "Initial permission assignment is incorrect"
fi

# --------------------------------------
# 7. Replace role permissions
# --------------------------------------

echo
echo "========== 7. REPLACE ROLE PERMISSIONS =========="

REPLACE_PAYLOAD="$(
  jq -n --arg id "$ITEMS_READ_ID" \
    '{permissionIds: [$id]}'
)"

api_request PATCH "/roles/${ROLE_ID}/permissions" "$REPLACE_PAYLOAD"
check_status 200 "Replace role permissions"

UPDATED_PERMISSION_CODES="$(
  jq -c '[.data.permissions[].permission.code] | sort' "$RESP_FILE"
)"

if [[ "$UPDATED_PERMISSION_CODES" == '["items.read"]' ]]; then
  pass "Role permissions replaced correctly"
else
  fail "Role permissions were not replaced correctly"
fi

# --------------------------------------
# 8. Invalid permission ID and rollback
# --------------------------------------

echo
echo "========== 8. INVALID PERMISSION / ROLLBACK =========="

INVALID_PERMISSION_PAYLOAD='{
  "permissionIds": [
    "00000000-0000-4000-8000-000000000000"
  ]
}'

api_request PATCH "/roles/${ROLE_ID}/permissions" "$INVALID_PERMISSION_PAYLOAD"
check_status 400 "Reject invalid permission ID"
check_error_code "INVALID_PERMISSION_ASSIGNMENT" "Invalid permission error"

# Verify previous permission is still assigned.
api_request GET "/roles/${ROLE_ID}"
check_status 200 "Verify role after rejected update"

AFTER_INVALID_PERMISSION="$(
  jq -c '[.data.permissions[].permission.code] | sort' "$RESP_FILE"
)"

if [[ "$AFTER_INVALID_PERMISSION" == '["items.read"]' ]]; then
  pass "Failed permission replacement rolled back correctly"
else
  fail "Role permissions changed after rejected request"
fi

# --------------------------------------
# 9. Duplicate role code
# --------------------------------------

echo
echo "========== 9. DUPLICATE ROLE CODE =========="

api_request POST "/roles" "$CREATE_PAYLOAD"
check_status 409 "Reject duplicate role code"
check_error_code "ROLE_CODE_EXISTS" "Duplicate role code error"

# --------------------------------------
# 10. Update role
# --------------------------------------

echo
echo "========== 10. UPDATE ROLE =========="

UPDATE_PAYLOAD='{
  "name": "Roles API Integration Test Updated",
  "description": "Updated by integration test"
}'

api_request PATCH "/roles/${ROLE_ID}" "$UPDATE_PAYLOAD"
check_status 200 "Update custom role"

if [[ "$(jq -r '.data.name' "$RESP_FILE")" == "Roles API Integration Test Updated" ]]; then
  pass "Role name updated"
else
  fail "Role name was not updated"
fi

# --------------------------------------
# 11. Optional Manager permission tests
# --------------------------------------

echo
echo "========== 11. MANAGER RBAC TESTS =========="
echo "Optional: enter a Manager account to test roles.read / roles.manage."
echo "Press Enter to skip this section."

read -r -p "Manager username: " MANAGER_USERNAME

if [[ -n "$MANAGER_USERNAME" ]]; then
  read -r -s -p "Manager password: " MANAGER_PASSWORD
  echo

  ADMIN_TOKEN="$TOKEN"

  if login "$MANAGER_USERNAME" "$MANAGER_PASSWORD"; then
    pass "Manager login"

    # Manager can read roles.
    api_request GET "/roles"
    check_status 200 "Manager can read roles"

    # Manager can read permissions.
    api_request GET "/roles/permissions"
    check_status 200 "Manager can read permissions"

    # Manager cannot create roles.
    MANAGER_CREATE_PAYLOAD="$(
      jq -n \
        --arg code "TEST_MANAGER_DENIED_${SUFFIX}" \
        '{code: $code, name: "Manager denied test", permissionIds: []}'
    )"

    api_request POST "/roles" "$MANAGER_CREATE_PAYLOAD"
    check_status 403 "Manager cannot create roles"
    check_error_code "FORBIDDEN" "Manager create permission denied"

    # Manager cannot update roles.
    api_request PATCH "/roles/${ROLE_ID}" '{"name":"Should Not Be Updated"}'
    check_status 403 "Manager cannot update roles"
    check_error_code "FORBIDDEN" "Manager update permission denied"

    # Manager cannot replace permissions.
    api_request PATCH "/roles/${ROLE_ID}/permissions" "$REPLACE_PAYLOAD"
    check_status 403 "Manager cannot replace role permissions"
    check_error_code "FORBIDDEN" "Manager permission replacement denied"

    # Restore admin token.
    TOKEN="$ADMIN_TOKEN"
  else
    echo "[FAIL] Manager login failed"
    jq . "$RESP_FILE" 2>/dev/null || cat "$RESP_FILE"
    exit 1
  fi

  MANAGER_PASSWORD=""
else
  echo "[SKIP] Manager RBAC tests skipped"
fi

# --------------------------------------
# 12. Deactivate custom role
# --------------------------------------

echo
echo "========== 12. DEACTIVATE CUSTOM ROLE =========="

DEACTIVATE_PAYLOAD='{"isActive":false}'

api_request PATCH "/roles/${ROLE_ID}" "$DEACTIVATE_PAYLOAD"
check_status 200 "Deactivate custom role"

if [[ "$(jq -r '.data.isActive' "$RESP_FILE")" == "false" ]]; then
  pass "Custom role is inactive"
else
  fail "Custom role was not deactivated"
fi

# --------------------------------------
# 13. Verify inactive role in list
# --------------------------------------

echo
echo "========== 13. VERIFY INACTIVE ROLE =========="

api_request GET "/roles?status=inactive&search=${ROLE_CODE}"
check_status 200 "Search inactive custom role"

if jq -e \
  --arg code "$ROLE_CODE" \
  '.data | any(.code == $code and .isActive == false)' \
  "$RESP_FILE" >/dev/null; then
  pass "Inactive role appears in inactive role list"
else
  fail "Inactive role not found in inactive list"
fi

# --------------------------------------
# Summary
# --------------------------------------

echo
echo "======================================"
echo " ROLES API TEST SUMMARY"
echo "======================================"
echo "Passed: $PASS_COUNT"
echo "Failed: $FAIL_COUNT"
echo
echo "Test role:"
echo "  Code: $ROLE_CODE"
echo "  ID:   $ROLE_ID"
echo "  Status: INACTIVE"
echo
echo "Test role was intentionally NOT deleted."
echo "No ADMIN permissions were modified."
echo "======================================"

if [[ "$FAIL_COUNT" -gt 0 ]]; then
  exit 1
fi
