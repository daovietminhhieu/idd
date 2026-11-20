
#!/usr/bin/env bash

set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:4000/api/v1}"
USERNAME="${TEST_USERNAME:-admin}"

PASS=0
FAIL=0
TOKEN=""
TMP_FILE="$(mktemp)"

GREEN='\033[0;32m'
RED='\033[0;31m'
RESET='\033[0m'

cleanup() {
  rm -f "$TMP_FILE"
}
trap cleanup EXIT

pass() {
  echo -e "${GREEN}[PASS]${RESET} $1"
  ((PASS+=1))
}

fail() {
  echo -e "${RED}[FAIL]${RESET} $1"
  ((FAIL+=1))
}

request() {
  local method="$1"
  local endpoint="$2"
  local auth_token="${3:-}"

  if [[ -n "$auth_token" ]]; then
    curl -sS -o "$TMP_FILE" -w "%{http_code}" \
      -X "$method" \
      "${BASE_URL}${endpoint}" \
      -H "Authorization: Bearer ${auth_token}" \
      -H "Content-Type: application/json"
  else
    curl -sS -o "$TMP_FILE" -w "%{http_code}" \
      -X "$method" \
      "${BASE_URL}${endpoint}" \
      -H "Content-Type: application/json"
  fi
}

echo "======================================"
echo " QUAN LY VAT PHAM - AUTH API TESTS"
echo "======================================"
echo

# Check dependencies
for cmd in curl jq; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "Missing dependency: $cmd"
    exit 1
  fi
done

# Input password securely
read -r -s -p "Admin password: " PASSWORD
echo
echo

# TEST 1: LOGIN
echo "[TEST 1] Login with valid credentials"

LOGIN_BODY=$(jq -n \
  --arg username "$USERNAME" \
  --arg password "$PASSWORD" \
  '{username: $username, password: $password}')

HTTP_CODE=$(curl -sS -o "$TMP_FILE" -w "%{http_code}" \
  -X POST "${BASE_URL}/auth/login" \
  -H "Content-Type: application/json" \
  -d "$LOGIN_BODY")

unset PASSWORD LOGIN_BODY

if [[ "$HTTP_CODE" == "200" ]]; then
  TOKEN=$(jq -r '.data.accessToken // empty' "$TMP_FILE")

  if [[ -n "$TOKEN" ]]; then
    pass "Login successful and JWT received"
  else
    fail "Login returned 200 but accessToken is missing"
    cat "$TMP_FILE"
  fi
else
  fail "Login failed - HTTP $HTTP_CODE"
  cat "$TMP_FILE"
fi

echo

# TEST 2: GET CURRENT USER
echo "[TEST 2] Get current user"

if [[ -n "$TOKEN" ]]; then
  HTTP_CODE=$(request GET "/auth/me" "$TOKEN")

  if [[ "$HTTP_CODE" == "200" ]] \
    && jq -e '.data.user.id and .data.user.username and (.data.user.roles | type == "array") and (.data.user.permissions | type == "array")' "$TMP_FILE" >/dev/null; then

    pass "GET /auth/me returned valid user, roles and permissions"

    echo "Username: $(jq -r '.data.user.username' "$TMP_FILE")"
    echo "Roles: $(jq -r '.data.user.roles | join(", ")' "$TMP_FILE")"
    echo "Permissions: $(jq -r '.data.user.permissions | length' "$TMP_FILE") permissions"
  else
    fail "GET /auth/me failed - HTTP $HTTP_CODE"
    cat "$TMP_FILE"
  fi
else
  fail "Skipped /auth/me because login did not provide a JWT"
fi

echo

# TEST 3: INVALID / MISSING TOKEN
echo "[TEST 3] Reject unauthorized requests"

# Case A: Missing token
HTTP_CODE=$(request GET "/auth/me")

if [[ "$HTTP_CODE" == "401" ]]; then
  pass "Request without token rejected with HTTP 401"
else
  fail "Missing token returned HTTP $HTTP_CODE instead of 401"
  cat "$TMP_FILE"
fi

# Case B: Invalid token
HTTP_CODE=$(request GET "/auth/me" "invalid.jwt.token")

if [[ "$HTTP_CODE" == "401" ]]; then
  pass "Invalid JWT rejected with HTTP 401"
else
  fail "Invalid JWT returned HTTP $HTTP_CODE instead of 401"
  cat "$TMP_FILE"
fi

echo
echo "======================================"
echo " TEST SUMMARY"
echo "======================================"
echo -e "${GREEN}PASSED: $PASS${RESET}"
echo -e "${RED}FAILED: $FAIL${RESET}"

if [[ "$FAIL" -eq 0 ]]; then
  echo -e "${GREEN}ALL AUTH API TESTS PASSED${RESET}"
  exit 0
else
  echo -e "${RED}AUTH API TESTS FAILED${RESET}"
  exit 1
fi

