#!/usr/bin/env bash

set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:4000/api/v1}"
RESP_FILE="$(mktemp)"
trap 'rm -f "$RESP_FILE"' EXIT

PASS_COUNT=0
FAIL_COUNT=0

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
    echo "[FAIL] Cannot connect to API: ${BASE_URL}"
    exit 1
  }
}

echo "======================================"
echo " USERS API INTEGRATION TEST"
echo "======================================"
echo "API: $BASE_URL"
echo

# --------------------------------------
# 1. Login
# --------------------------------------

read -r -p "Admin username: " ADMIN_USERNAME
read -r -s -p "Admin password: " ADMIN_PASSWORD
echo

LOGIN_PAYLOAD="$(
  jq -n \
    --arg username "$ADMIN_USERNAME" \
    --arg password "$ADMIN_PASSWORD" \
    '{username: $username, password: $password}'
)"

echo
echo "========== 1. LOGIN =========="

api_request POST "/auth/login" "$LOGIN_PAYLOAD" no
check_status 200 "Admin login"

TOKEN="$(jq -r '.data.accessToken // empty' "$RESP_FILE")"

if [[ -z "$TOKEN" ]]; then
  fail "Login response does not contain data.accessToken"
fi

pass "Access token received"

# --------------------------------------
# 2. Load roles from PostgreSQL
# --------------------------------------

echo
echo "========== 2. LOAD ROLES =========="

ROLE_SCRIPT="$(mktemp "$PWD/.load-roles-XXXXXX.ts")"

cat > "$ROLE_SCRIPT" <<'TS'
import { prisma } from "./src/config/database.js";

try {
  const roles = await prisma.role.findMany({
    where: {
      code: {
        in: ["ADMIN", "MANAGER", "WAREHOUSE_STAFF", "INSPECTOR"],
      },
    },
    select: {
      id: true,
      code: true,
      isActive: true,
    },
  });

  const adminRole = roles.find((role) => role.code === "ADMIN");

  const adminUsers = adminRole
    ? await prisma.user.findMany({
        where: {
          status: "ACTIVE",
          roles: {
            some: {
              roleId: adminRole.id,
            },
          },
        },
        select: { id: true },
      })
    : [];

  console.log(
    JSON.stringify({
      roles,
      activeAdminCount: adminUsers.length,
      activeAdminId:
        adminUsers.length === 1 ? adminUsers[0].id : null,
    }),
  );
} finally {
  await prisma.$disconnect();
}
TS

ROLE_DATA="$(npx tsx "$ROLE_SCRIPT")"
ROLE_EXIT_CODE=$?
rm -f "$ROLE_SCRIPT"

if [[ "$ROLE_EXIT_CODE" -ne 0 ]]; then
  echo "[FAIL] Cannot load roles from database"
  exit 1
fi

echo "$ROLE_DATA" | jq .

get_role_id() {
  echo "$ROLE_DATA" | jq -r \
    --arg code "$1" \
    '.roles[] | select(.code == $code and .isActive == true) | .id'
}

WAREHOUSE_ROLE_ID="$(get_role_id WAREHOUSE_STAFF)"
MANAGER_ROLE_ID="$(get_role_id MANAGER)"
INSPECTOR_ROLE_ID="$(get_role_id INSPECTOR)"

ACTIVE_ADMIN_COUNT="$(echo "$ROLE_DATA" | jq -r '.activeAdminCount')"
ACTIVE_ADMIN_ID="$(echo "$ROLE_DATA" | jq -r '.activeAdminId // empty')"

if [[ -z "$WAREHOUSE_ROLE_ID" ||
      -z "$MANAGER_ROLE_ID" ||
      -z "$INSPECTOR_ROLE_ID" ]]; then
  echo "[FAIL] Required active roles are missing"
  exit 1
fi

pass "Found WAREHOUSE_STAFF, MANAGER and INSPECTOR"

# --------------------------------------
# 3. Generate test user
# --------------------------------------

SUFFIX="$(date +%s)"
TEST_USERNAME="test.users.${SUFFIX}"
TEST_EMAIL="test.users.${SUFFIX}@example.test"
TEST_PASSWORD="TestUser-${SUFFIX}-Aa9!"

TEST_FULL_NAME="Users API Integration Test"

echo
echo "========== 3. CREATE USER =========="

CREATE_PAYLOAD="$(
  jq -n \
    --arg username "$TEST_USERNAME" \
    --arg email "$TEST_EMAIL" \
    --arg password "$TEST_PASSWORD" \
    --arg fullName "$TEST_FULL_NAME" \
    --arg warehouseRoleId "$WAREHOUSE_ROLE_ID" \
    '{
      username: $username,
      email: $email,
      password: $password,
      fullName: $fullName,
      phone: "0900000001",
      status: "ACTIVE",
      roleIds: [$warehouseRoleId]
    }'
)"

api_request POST "/users" "$CREATE_PAYLOAD"
check_status 201 "Create user"

USER_ID="$(jq -r '.data.id // empty' "$RESP_FILE")"

if [[ -z "$USER_ID" ]]; then
  fail "Created user response does not contain ID"
fi

pass "Created user ID: $USER_ID"

CREATED_ROLE_CODES="$(jq -c '[.data.roles[].role.code] | sort' "$RESP_FILE")"

if [[ "$CREATED_ROLE_CODES" == '["WAREHOUSE_STAFF"]' ]]; then
  pass "Initial role assignment"
else
  fail "Initial role assignment is incorrect"
fi

# --------------------------------------
# 4. Get user detail
# --------------------------------------

echo
echo "========== 4. GET USER DETAIL =========="

api_request GET "/users/${USER_ID}"
check_status 200 "Get user detail"

if [[ "$(jq -r '.data.username' "$RESP_FILE")" == "$TEST_USERNAME" ]]; then
  pass "User detail matches created user"
else
  fail "User detail does not match"
fi

# --------------------------------------
# 5. List users
# --------------------------------------

echo
echo "========== 5. LIST USERS =========="

api_request GET "/users?page=1&limit=10&search=${TEST_USERNAME}"
check_status 200 "List users"

if jq -e \
  --arg username "$TEST_USERNAME" \
  '.data | any(.username == $username)' \
  "$RESP_FILE" >/dev/null; then
  pass "Created user appears in search results"
else
  fail "Created user not found in list"
fi

# --------------------------------------
# 6. Update user and assign multiple roles
# --------------------------------------

echo
echo "========== 6. UPDATE USER =========="

UPDATE_PAYLOAD="$(
  jq -n \
    --arg fullName "Updated Users API Test" \
    --arg phone "0912345678" \
    --arg managerRoleId "$MANAGER_ROLE_ID" \
    --arg inspectorRoleId "$INSPECTOR_ROLE_ID" \
    '{
      fullName: $fullName,
      phone: $phone,
      roleIds: [$managerRoleId, $inspectorRoleId]
    }'
)"

api_request PATCH "/users/${USER_ID}" "$UPDATE_PAYLOAD"
check_status 200 "Update user"

if [[ "$(jq -r '.data.fullName' "$RESP_FILE")" == "Updated Users API Test" ]]; then
  pass "Full name updated"
else
  fail "Full name was not updated"
fi

UPDATED_ROLE_CODES="$(jq -c '[.data.roles[].role.code] | sort' "$RESP_FILE")"

if [[ "$UPDATED_ROLE_CODES" == '["INSPECTOR","MANAGER"]' ]]; then
  pass "Multiple roles assigned correctly"
else
  fail "Multiple role assignment is incorrect"
fi

# --------------------------------------
# 7. Verify updated data from database API
# --------------------------------------

echo
echo "========== 7. VERIFY UPDATED USER =========="

api_request GET "/users/${USER_ID}"
check_status 200 "Get updated user"

if [[ "$(jq -r '.data.phone' "$RESP_FILE")" == "0912345678" ]]; then
  pass "Updated phone verified"
else
  fail "Updated phone is incorrect"
fi

# --------------------------------------
# 8. Invalid role assignment
# --------------------------------------

echo
echo "========== 8. INVALID ROLE ASSIGNMENT =========="

INVALID_ROLE_PAYLOAD='{
  "roleIds": ["00000000-0000-4000-8000-000000000000"]
}'

api_request PATCH "/users/${USER_ID}" "$INVALID_ROLE_PAYLOAD"
check_status 400 "Reject invalid role assignment"

if [[ "$(jq -r '.error.code // .code // empty' "$RESP_FILE")" == "INVALID_ROLE_ASSIGNMENT" ]]; then
  pass "Invalid role error code verified"
else
  echo "[INFO] API rejected invalid role; inspect error response if needed."
fi

# Confirm failed update did not remove existing roles.
api_request GET "/users/${USER_ID}"
check_status 200 "Verify user after rejected update"

AFTER_INVALID_ROLES="$(jq -c '[.data.roles[].role.code] | sort' "$RESP_FILE")"

if [[ "$AFTER_INVALID_ROLES" == '["INSPECTOR","MANAGER"]' ]]; then
  pass "Failed role update did not modify existing assignments"
else
  fail "User roles changed after rejected update"
fi

# --------------------------------------
# 9. Last active admin protection
# --------------------------------------

echo
echo "========== 9. LAST ADMIN PROTECTION =========="

if [[ "$ACTIVE_ADMIN_COUNT" == "1" && -n "$ACTIVE_ADMIN_ID" ]]; then
  LAST_ADMIN_PAYLOAD='{"roleIds":[]}'

  api_request PATCH "/users/${ACTIVE_ADMIN_ID}" "$LAST_ADMIN_PAYLOAD"
  check_status 409 "Protect last active administrator"

  ERROR_CODE="$(jq -r '.error.code // .code // empty' "$RESP_FILE")"

  if [[ "$ERROR_CODE" == "LAST_ADMIN_PROTECTION" ]]; then
    pass "LAST_ADMIN_PROTECTION verified"
  else
    fail "Expected LAST_ADMIN_PROTECTION, got: ${ERROR_CODE:-unknown}"
  fi
else
  echo "[SKIP] Last-admin destructive test"
  echo "       Active ADMIN count: $ACTIVE_ADMIN_COUNT"
  echo "       Skipped because there is not exactly one active ADMIN."
fi

# --------------------------------------
# Summary
# --------------------------------------

echo
echo "======================================"
echo " TEST SUMMARY"
echo "======================================"
echo "Passed: $PASS_COUNT"
echo "Failed: $FAIL_COUNT"
echo
echo "Test user:"
echo "  Username: $TEST_USERNAME"
echo "  ID:       $USER_ID"
echo
echo "Test user was intentionally NOT deleted."
echo "You can deactivate it later through the API."
echo "======================================"

if [[ "$FAIL_COUNT" -gt 0 ]]; then
  exit 1
fi
