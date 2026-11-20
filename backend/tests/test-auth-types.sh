#!/usr/bin/env bash

set -uo pipefail

PASS=0
FAIL=0

GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
RESET='\033[0m'

pass() {
  echo -e "${GREEN}[PASS]${RESET} $1"
  ((PASS+=1))
}

fail() {
  echo -e "${RED}[FAIL]${RESET} $1"
  ((FAIL+=1))
}

echo "=========================================="
echo " QUAN LY VAT PHAM - AUTH TYPE TESTS"
echo "=========================================="
echo

# TEST CASE 1: Check Express declaration file
echo "[TEST 1] Express Request declaration"

DECLARATION_FILE="src/types/express.d.ts"

if [[ ! -f "$DECLARATION_FILE" ]]; then
  fail "Missing $DECLARATION_FILE"
else
  if grep -q 'declare module "express-serve-static-core"' "$DECLARATION_FILE" \
    && grep -q 'auth?: AuthContext' "$DECLARATION_FILE"; then
    pass "Express Request.auth declaration exists"
  else
    fail "Express Request.auth declaration is incorrect"
  fi
fi

echo

# TEST CASE 2: Check TypeScript includes declaration files
echo "[TEST 2] TypeScript declaration discovery"

if npx tsc --listFilesOnly 2>/dev/null \
  | grep -q '/src/types/express.d.ts'; then
  pass "TypeScript recognizes express.d.ts"
else
  fail "TypeScript does not recognize express.d.ts"
fi

if npx tsc --listFilesOnly 2>/dev/null \
  | grep -q '/src/modules/auth/types.ts'; then
  pass "TypeScript recognizes types.ts"
else
  fail "TypeScript does not recognize auth.types.ts"
fi

echo

# TEST CASE 3: Run complete type checking
echo "[TEST 3] TypeScript type checking"

if npm run typecheck; then
  pass "npm run typecheck completed successfully"
else
  fail "npm run typecheck reported errors"
fi

echo
echo "=========================================="
echo " TEST SUMMARY"
echo "=========================================="
echo -e "${GREEN}PASSED: $PASS${RESET}"
echo -e "${RED}FAILED: $FAIL${RESET}"

if [[ "$FAIL" -eq 0 ]]; then
  echo -e "${GREEN}ALL TESTS PASSED${RESET}"
  exit 0
else
  echo -e "${RED}SOME TESTS FAILED${RESET}"
  exit 1
fi

