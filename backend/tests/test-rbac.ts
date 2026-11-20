import assert from "node:assert/strict";
import type { Request, Response } from "express";

import { prisma } from "../src/config/database.js";
import { AppError } from "../src/core/errors/app-error.js";
import {
  requirePermission,
  requireAnyPermission,
} from "../src/core/middleware/permission.js";
import type { AuthContext } from "../src/modules/auth/types.js";

let passed = 0;
let failed = 0;

function test(
  name: string,
  middleware: ReturnType<typeof requirePermission>,
  auth: AuthContext | undefined,
  expectedStatus: number | null,
) {
  try {
    let receivedError: unknown = null;

    const req = { auth } as unknown as Request;
    const res = {} as Response;

    middleware(req, res, (error?: unknown) => {
      receivedError = error ?? null;
    });

    if (expectedStatus === null) {
      assert.equal(receivedError, null);
    } else {
      assert.ok(receivedError instanceof AppError);
      assert.equal(receivedError.statusCode, expectedStatus);
    }

    passed++;
    console.log(`[PASS] ${name}`);
  } catch (error) {
    failed++;
    console.error(`[FAIL] ${name}`);
    console.error(error);
  }
}

async function main() {
  console.log("======================================");
  console.log(" QUAN LY VAT PHAM - RBAC TESTS");
  console.log("======================================\n");

  const roles = await prisma.role.findMany({
    where: {
      code: {
        in: ["ADMIN", "MANAGER", "INSPECTOR", "WAREHOUSE_STAFF"],
      },
      isActive: true,
    },
    include: {
      permissions: {
        include: {
          permission: true,
        },
      },
    },
  });

  const contexts = new Map<string, AuthContext>();

  for (const role of roles) {
    contexts.set(role.code, {
      id: `test-${role.code}`,
      username: `test-${role.code.toLowerCase()}`,
      email: null,
      fullName: `Test ${role.code}`,
      phone: null,
      roles: [role.code],
      permissions: [
        ...new Set(role.permissions.map((item) => item.permission.code)),
      ],
    });
  }

  const requiredRoles = ["ADMIN", "MANAGER", "INSPECTOR", "WAREHOUSE_STAFF"];

  for (const role of requiredRoles) {
    assert.ok(contexts.has(role), `Missing active role: ${role}`);
  }

  const admin = contexts.get("ADMIN")!;
  const manager = contexts.get("MANAGER")!;
  const inspector = contexts.get("INSPECTOR")!;
  const warehouse = contexts.get("WAREHOUSE_STAFF")!;

  console.log("[TEST 1] Approval permissions");

  test(
    "ADMIN can approve issues",
    requirePermission("issues.approve"),
    admin,
    null,
  );

  test(
    "MANAGER can approve issues",
    requirePermission("issues.approve"),
    manager,
    null,
  );

  test(
    "WAREHOUSE_STAFF cannot approve issues",
    requirePermission("issues.approve"),
    warehouse,
    403,
  );

  test(
    "INSPECTOR cannot approve issues",
    requirePermission("issues.approve"),
    inspector,
    403,
  );

  console.log("\n[TEST 2] Inspection permissions");

  test(
    "INSPECTOR can perform inspections",
    requirePermission("inspections.perform"),
    inspector,
    null,
  );

  test(
    "MANAGER cannot perform inspections",
    requirePermission("inspections.perform"),
    manager,
    403,
  );

  console.log("\n[TEST 3] Warehouse execution permissions");

  test(
    "WAREHOUSE_STAFF can execute issues",
    requirePermission("issues.execute"),
    warehouse,
    null,
  );

  test(
    "WAREHOUSE_STAFF cannot approve receipts",
    requirePermission("receipts.approve"),
    warehouse,
    403,
  );

  console.log("\n[TEST 4] requireAnyPermission");

  test(
    "MANAGER has at least one approval permission",
    requireAnyPermission("receipts.approve", "issues.approve"),
    manager,
    null,
  );

  test(
    "INSPECTOR has no approval permission",
    requireAnyPermission("receipts.approve", "issues.approve"),
    inspector,
    403,
  );

  console.log("\n[TEST 5] Authentication required");

  test(
    "Request without auth is rejected",
    requirePermission("dashboard.read"),
    undefined,
    401,
  );

  console.log("\n======================================");
  console.log(" RBAC TEST SUMMARY");
  console.log("======================================");
  console.log(`PASSED: ${passed}`);
  console.log(`FAILED: ${failed}`);

  await prisma.$disconnect();

  if (failed > 0) {
    process.exitCode = 1;
  } else {
    console.log("\nALL RBAC TESTS PASSED");
  }
}

main().catch(async (error: unknown) => {
  console.error("RBAC test execution failed:", error);
  await prisma.$disconnect();
  process.exitCode = 1;
});
