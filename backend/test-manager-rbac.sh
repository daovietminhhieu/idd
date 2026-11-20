#!/usr/bin/env bash

set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:4000/api/v1}"

RESP_FILE="$(mktemp)"

SUFFIX="$(date +%s)"
MANAGER_USERNAME="test.manager.${SUFFIX}"
MANAGER_EMAIL="test.manager.${SUFFIX}@example.test"
MANAGER_PASSWORD="Manager-${SUFFIX}-Aa9!"

ADMIN_TOKEN=""
MANAGER_TOKEN=""
TEST_ROLE_ID=""

PASSED=0
FAILED=0

trap 'rm -f "$RESP_FILE"; cleanup' EXIT

pass() {
  echo "[PASS] $1"
  PASSED=$((PASSED + 1))
}

fail() {
  echo "[FAIL] $1"
  FAILED=$((FAILED + 1))
}

api_request() {
  local method="$1"
  local path="$2"
  local payload="${3:-}"
  local token="${4:-}"

  local args=(
    -sS
    -o "$RESP_FILE"
    -w "%{http_code}"
    -X "$method"
    "${BASE_URL}${path}"
    -H "Content-Type: application/json"
  )

  if [[ -n "$token" ]]; then
    args+=(-H "Authorization: Bearer ${token}")
  fi

  if [[ -n "$payload" ]]; then
    args+=(-d "$payload")
  fi

  HTTP_STATUS="$(curl "${args[@]}")"
}

check_status() {
  local expected="$1"
  local description="$2"

  if [[ "$HTTP_STATUS" == "$expected" ]]; then
    pass "$description (HTTP $HTTP_STATUS)"
  else
    fail "$description - expected HTTP $expected, received $HTTP_STATUS"
    jq '.' "$RESP_FILE" 2>/dev/null || cat "$RESP_FILE"
    exit 1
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
    fail "$description - expected $expected, received ${actual:-EMPTY}"
    jq '.' "$RESP_FILE" 2>/dev/null || cat "$RESP_FILE"
    exit 1
  fi
}

login() {
  local username="$1"
  local password="$2"

  local payload
  payload="$(jq -n \
    --arg username "$username" \
    --arg password "$password" \
    '{username:$username,password:$password}')"

  api_request POST "/auth/login" "$payload"

  if [[ "$HTTP_STATUS" != "200" ]]; then
    echo "[FAIL] Login: $username"
    jq '.' "$RESP_FILE"
    exit 1
  fi

  jq -r '.data.accessToken' "$RESP_FILE"
}

cleanup() {
  if [[ -n "$TEST_ROLE_ID" && -n "$ADMIN_TOKEN" ]]; then
    local payload='{"isActive":false}'

    curl -sS -X PATCH \
      "${BASE_URL}/roles/${TEST_ROLE_ID}" \
      -H "Content-Type: application/json" \
      -H "Authorization: Bearer ${ADMIN_TOKEN}" \
      -d "$payload" \
      >/dev/null 2>&1

    echo
    echo "[CLEANUP] Test role deactivated."
  fi
}

echo "======================================"
echo " MANAGER RBAC AUTOMATED TEST"
echo "======================================"
echo "API: $BASE_URL"
echo

# --------------------------------------
# 1. ADMIN LOGIN
# --------------------------------------

echo "========== 1. ADMIN LOGIN =========="

read -rp "Admin username: " ADMIN_USERNAME
read -rsp "Admin password: " ADMIN_PASSWORD
echo

ADMIN_TOKEN="$(login "$ADMIN_USERNAME" "$ADMIN_PASSWORD")"

if [[ -z "$ADMIN_TOKEN" || "$ADMIN_TOKEN" == "null" ]]; then
  echo "[FAIL] Admin access token not received"
  exit 1
fi

pass "Admin login"

# --------------------------------------
# 2. FIND MANAGER ROLE
# --------------------------------------

echo
echo "========== 2. FIND MANAGER ROLE =========="

api_request GET "/roles" "" "$ADMIN_TOKEN"
check_status 200 "Load roles"

MANAGER_ROLE_ID="$(
  jq -r '.data[] | select(.code == "MANAGER") | .id' "$RESP_FILE"
)"

if [[ -z "$MANAGER_ROLE_ID" || "$MANAGER_ROLE_ID" == "null" ]]; then
  echo "[FAIL] MANAGER role not found"
  exit 1
fi

pass "MANAGER role found"

# --------------------------------------
# 3. CREATE MANAGER ACCOUNT
# --------------------------------------

echo
echo "========== 3. CREATE MANAGER ACCOUNT =========="

CREATE_USER_PAYLOAD="$(
  jq -n \
    --arg username "$MANAGER_USERNAME" \
    --arg email "$MANAGER_EMAIL" \
    --arg password "$MANAGER_PASSWORD" \
    --arg roleId "$MANAGER_ROLE_ID" \
    '{
      username: $username,
      email: $email,
      password: $password,
      fullName: "Manager RBAC Test",
      phone: "0900000002",
      status: "ACTIVE",
      roleIds: [$roleId]
    }'
)"

api_request POST "/users" "$CREATE_USER_PAYLOAD" "$ADMIN_TOKEN"
check_status 201 "Create Manager account"

MANAGER_USER_ID="$(jq -r '.data.id // empty' "$RESP_FILE")"

if [[ -z "$MANAGER_USER_ID" ]]; then
  echo "[FAIL] Cannot retrieve created Manager user ID"
  jq '.' "$RESP_FILE"
  exit 1
fi

pass "Manager account created"
pass "Manager user ID: $MANAGER_USER_ID"

# --------------------------------------
# 4. VERIFY MANAGER ROLE ASSIGNMENT
# --------------------------------------

echo
echo "========== 4. VERIFY MANAGER ROLE =========="

api_request GET "/users/${MANAGER_USER_ID}" "" "$ADMIN_TOKEN"
check_status 200 "Get Manager user detail"

HAS_MANAGER_ROLE="$(
  jq -r '[.data.roles[]?.role.code] | any(. == "MANAGER")' "$RESP_FILE"
)"

if [[ "$HAS_MANAGER_ROLE" == "true" ]]; then
  pass "MANAGER role assigned correctly"
else
  fail "MANAGER role assignment incorrect"
  jq '.' "$RESP_FILE"
  exit 1
fi

# --------------------------------------
# 5. MANAGER LOGIN
# --------------------------------------

echo
echo "========== 5. MANAGER LOGIN =========="

MANAGER_TOKEN="$(login "$MANAGER_USERNAME" "$MANAGER_PASSWORD")"

if [[ -z "$MANAGER_TOKEN" || "$MANAGER_TOKEN" == "null" ]]; then
  echo "[FAIL] Manager access token not received"
  exit 1
fi

pass "Manager login"

# --------------------------------------
# 6. MANAGER CAN READ ROLES
# --------------------------------------

echo
echo "========== 6. MANAGER READ PERMISSIONS =========="

api_request GET "/roles" "" "$MANAGER_TOKEN"
check_status 200 "Manager can read roles"

api_request GET "/roles/permissions" "" "$MANAGER_TOKEN"
check_status 200 "Manager can read permissions"

# --------------------------------------
# 7. CREATE TEST ROLE AS ADMIN
# --------------------------------------

echo
echo "========== 7. CREATE TEST ROLE =========="

api_request GET "/roles/permissions" "" "$ADMIN_TOKEN"
check_status 200 "Load permissions for test role"

CATEGORY_PERMISSION_ID="$(
  jq -r '
    .data.modules[].permissions[]
    | select(.code == "categories.read")
    | .id
  ' "$RESP_FILE" | head -n 1
)"

if [[ -z "$CATEGORY_PERMISSION_ID" || "$CATEGORY_PERMISSION_ID" == "null" ]]; then
  echo "[FAIL] categories.read permission not found"
  exit 1
fi

TEST_ROLE_CODE="TEST_MANAGER_RBAC_${SUFFIX}"

CREATE_ROLE_PAYLOAD="$(
  jq -n \
    --arg code "$TEST_ROLE_CODE" \
    --arg permissionId "$CATEGORY_PERMISSION_ID" \
    '{
      code: $code,
      name: "Manager RBAC Test Role",
      description: "Temporary role for Manager RBAC testing",
      permissionIds: [$permissionId]
    }'
)"

api_request POST "/roles" "$CREATE_ROLE_PAYLOAD" "$ADMIN_TOKEN"
check_status 201 "Admin creates test role"

TEST_ROLE_ID="$(jq -r '.data.id // empty' "$RESP_FILE")"

if [[ -z "$TEST_ROLE_ID" ]]; then
  echo "[FAIL] Test role ID not found"
  exit 1
fi

pass "Test role created"

# --------------------------------------
# 8. MANAGER CANNOT CREATE ROLE
# --------------------------------------

echo
echo "========== 8. MANAGER CANNOT CREATE ROLE =========="

FORBIDDEN_ROLE_PAYLOAD="$(
  jq -n \
    --arg code "FORBIDDEN_${SUFFIX}" \
    '{
      code: $code,
      name: "Forbidden Role",
      description: "Must not be created by Manager",
      permissionIds: []
    }'
)"

api_request POST "/roles" "$FORBIDDEN_ROLE_PAYLOAD" "$MANAGER_TOKEN"
check_status 403 "Manager cannot create role"
check_error_code "FORBIDDEN" "Create role permission protection"

# --------------------------------------
# 9. MANAGER CANNOT UPDATE ROLE
# --------------------------------------

echo
echo "========== 9. MANAGER CANNOT UPDATE ROLE =========="

UPDATE_PAYLOAD='{"name":"Modified by Manager"}'

api_request PATCH "/roles/${TEST_ROLE_ID}" "$UPDATE_PAYLOAD" "$MANAGER_TOKEN"
check_status 403 "Manager cannot update role"
check_error_code "FORBIDDEN" "Update role permission protection"

# --------------------------------------
# 10. MANAGER CANNOT CHANGE PERMISSIONS
# --------------------------------------

echo
echo "========== 10. MANAGER CANNOT CHANGE PERMISSIONS =========="

REPLACE_PAYLOAD="$(
  jq -n --arg id "$CATEGORY_PERMISSION_ID" \
    '{permissionIds: [$id]}'
)"

api_request PATCH \
  "/roles/${TEST_ROLE_ID}/permissions" \
  "$REPLACE_PAYLOAD" \
  "$MANAGER_TOKEN"

check_status 403 "Manager cannot replace role permissions"
check_error_code "FORBIDDEN" "Replace permissions protection"

# --------------------------------------
# 11. VERIFY ROLE NOT MODIFIED
# --------------------------------------

echo
echo "========== 11. VERIFY ROLE INTEGRITY =========="

api_request GET "/roles/${TEST_ROLE_ID}" "" "$ADMIN_TOKEN"
check_status 200 "Admin reads test role"

ROLE_NAME="$(jq -r '.data.name' "$RESP_FILE")"

if [[ "$ROLE_NAME" == "Manager RBAC Test Role" ]]; then
  pass "Role name unchanged after Manager requests"
else
  fail "Role name was unexpectedly modified"
fi

# --------------------------------------
# SUMMARY
# --------------------------------------

echo
echo "======================================"
echo " MANAGER RBAC TEST SUMMARY"
echo "======================================"
echo "Passed: $PASSED"
echo "Failed: $FAILED"
echo
echo "Manager test account:"
echo "  Username: $MANAGER_USERNAME"
echo "  Password: $MANAGER_PASSWORD"
echo "  User ID:  $MANAGER_USER_ID"
echo "  Role:     MANAGER"
echo
echo "Test role:"
echo "  Code: $TEST_ROLE_CODE"
echo "  ID:   $TEST_ROLE_ID"
echo
echo "Manager account is intentionally NOT deleted."
echo "Test role will be deactivated automatically."
echo "======================================"

if [[ "$FAILED" -gt 0 ]]; then
  exit 1
fi

exit 0
