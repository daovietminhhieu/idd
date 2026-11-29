import dotenv from "dotenv";
import bcrypt from "bcryptjs";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

// Xác định thư mục chứa file prisma/seed.ts
const currentDir = dirname(fileURLToPath(import.meta.url));

// Đọc .env tại thư mục backend
const envPath = resolve(currentDir, "../.env");

const envResult = dotenv.config({
  path: envPath,
});

if (envResult.error) {
  throw new Error(`Cannot load environment file: ${envPath}`);
}

console.log("Environment file loaded:", envPath);
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required.");
}

const adminUsername = process.env.ADMIN_USERNAME?.trim();
const adminPassword = process.env.ADMIN_PASSWORD;
const adminFullName =
  process.env.ADMIN_FULL_NAME?.trim() || "System Administrator";
const adminEmail = process.env.ADMIN_EMAIL?.trim() || null;

const warehouseCode = process.env.DEFAULT_WAREHOUSE_CODE?.trim() || "KHO-01";
const warehouseName =
  process.env.DEFAULT_WAREHOUSE_NAME?.trim() || "Kho vật phẩm chính";
const warehouseAddress = process.env.DEFAULT_WAREHOUSE_ADDRESS?.trim() || null;

if (!adminUsername) {
  throw new Error("ADMIN_USERNAME is required.");
}

if (
  !adminPassword ||
  adminPassword.length < 16 ||
  adminPassword.includes("THAY_BANG_MAT_KHAU")
) {
  throw new Error(
    "ADMIN_PASSWORD must be a strong password with at least 16 characters.",
  );
}

if (adminUsername.length > 50) {
  throw new Error("ADMIN_USERNAME must not exceed 50 characters.");
}

if (adminFullName.length > 150) {
  throw new Error("ADMIN_FULL_NAME must not exceed 150 characters.");
}

if (adminEmail && adminEmail.length > 150) {
  throw new Error("ADMIN_EMAIL must not exceed 150 characters.");
}

if (!warehouseCode || warehouseCode.length > 50) {
  throw new Error("DEFAULT_WAREHOUSE_CODE is invalid.");
}

if (!warehouseName || warehouseName.length > 150) {
  throw new Error("DEFAULT_WAREHOUSE_NAME is invalid.");
}

const pool = new Pool({
  connectionString: databaseUrl,
});

const adapter = new PrismaPg(pool);

const prisma = new PrismaClient({
  adapter,
});

type PermissionDefinition = {
  code: string;
  name: string;
  module: string;
  description: string;
};

const permissions: PermissionDefinition[] = [
  // Dashboard
  {
    code: "dashboard.read",
    name: "Xem dashboard",
    module: "dashboard",
    description: "Xem thông tin tổng quan hệ thống",
  },

  // Users
  {
    code: "users.read",
    name: "Xem người dùng",
    module: "users",
    description: "Xem danh sách và thông tin người dùng",
  },
  {
    code: "users.create",
    name: "Tạo người dùng",
    module: "users",
    description: "Tạo tài khoản người dùng",
  },
  {
    code: "users.update",
    name: "Cập nhật người dùng",
    module: "users",
    description: "Cập nhật thông tin và trạng thái người dùng",
  },

  // Roles
  {
    code: "roles.read",
    name: "Xem vai trò",
    module: "roles",
    description: "Xem roles và permissions",
  },
  {
    code: "roles.manage",
    name: "Quản lý vai trò",
    module: "roles",
    description: "Tạo và cập nhật cấu hình phân quyền",
  },

  // Categories
  {
    code: "categories.read",
    name: "Xem danh mục",
    module: "categories",
    description: "Xem danh mục vật phẩm",
  },
  {
    code: "categories.manage",
    name: "Quản lý danh mục",
    module: "categories",
    description: "Tạo và cập nhật danh mục",
  },

  // Items
  {
    code: "items.read",
    name: "Xem vật phẩm",
    module: "items",
    description: "Xem thông tin vật phẩm",
  },
  {
    code: "items.create",
    name: "Tạo vật phẩm",
    module: "items",
    description: "Tạo vật phẩm mới",
  },
  {
    code: "items.update",
    name: "Cập nhật vật phẩm",
    module: "items",
    description: "Cập nhật thông tin vật phẩm",
  },

  // Warehouses
  {
    code: "warehouses.read",
    name: "Xem kho",
    module: "warehouses",
    description: "Xem thông tin kho",
  },

  // Inspection templates
  {
    code: "inspection_templates.read",
    name: "Xem mẫu kiểm tra",
    module: "inspection_templates",
    description: "Xem mẫu và tiêu chí kiểm tra",
  },
  {
    code: "inspection_templates.manage",
    name: "Quản lý mẫu kiểm tra",
    module: "inspection_templates",
    description: "Tạo và cập nhật mẫu kiểm tra",
  },

  // Inspections
  {
    code: "inspections.read",
    name: "Xem kiểm tra",
    module: "inspections",
    description: "Xem các đợt kiểm tra",
  },
  {
    code: "inspections.perform",
    name: "Thực hiện kiểm tra",
    module: "inspections",
    description: "Ghi nhận kết quả kiểm tra vật phẩm",
  },

  // Receipts
  {
    code: "receipts.read",
    name: "Xem phiếu nhập",
    module: "receipts",
    description: "Xem phiếu tiếp nhận vật phẩm",
  },
  {
    code: "receipts.create",
    name: "Tạo phiếu nhập",
    module: "receipts",
    description: "Tạo phiếu tiếp nhận vật phẩm",
  },
  {
    code: "receipts.update",
    name: "Cập nhật phiếu nhập",
    module: "receipts",
    description: "Cập nhật phiếu nhập hợp lệ",
  },
  {
    code: "receipts.submit",
    name: "Trình duyệt phiếu nhập",
    module: "receipts",
    description: "Gửi phiếu nhập để phê duyệt",
  },
  {
    code: "receipts.approve",
    name: "Duyệt phiếu nhập",
    module: "receipts",
    description: "Phê duyệt vật phẩm đạt yêu cầu",
  },
  {
    code: "receipts.reject",
    name: "Từ chối phiếu nhập",
    module: "receipts",
    description: "Từ chối phiếu nhập",
  },

  // Issues
  {
    code: "issues.read",
    name: "Xem phiếu xuất",
    module: "issues",
    description: "Xem yêu cầu xuất vật phẩm",
  },
  {
    code: "issues.create",
    name: "Tạo phiếu xuất",
    module: "issues",
    description: "Tạo yêu cầu xuất vật phẩm",
  },
  {
    code: "issues.update",
    name: "Cập nhật phiếu xuất",
    module: "issues",
    description: "Cập nhật phiếu xuất hợp lệ",
  },
  {
    code: "issues.submit",
    name: "Trình duyệt phiếu xuất",
    module: "issues",
    description: "Gửi yêu cầu xuất để phê duyệt",
  },
  {
    code: "issues.approve",
    name: "Duyệt phiếu xuất",
    module: "issues",
    description: "Phê duyệt số lượng xuất",
  },
  {
    code: "issues.reject",
    name: "Từ chối phiếu xuất",
    module: "issues",
    description: "Từ chối yêu cầu xuất",
  },
  {
    code: "issues.execute",
    name: "Thực hiện xuất kho",
    module: "issues",
    description: "Thực xuất vật phẩm đã được duyệt",
  },

  // Inventory
  {
    code: "inventory.read",
    name: "Xem tồn kho",
    module: "inventory",
    description: "Xem số lượng tồn và lịch sử kho",
  },

  // Handovers
  {
    code: "handovers.read",
    name: "Xem bàn giao",
    module: "handovers",
    description: "Xem thông tin bàn giao",
  },
  {
    code: "handovers.create",
    name: "Tạo bàn giao",
    module: "handovers",
    description: "Tạo biên bản bàn giao",
  },
  {
    code: "handovers.confirm",
    name: "Xác nhận bàn giao",
    module: "handovers",
    description: "Xác nhận hoàn tất bàn giao",
  },

  // Attachments
  {
    code: "attachments.read",
    name: "Xem tệp đính kèm",
    module: "attachments",
    description: "Xem tệp hồ sơ nghiệp vụ",
  },
  {
    code: "attachments.upload",
    name: "Tải tệp lên",
    module: "attachments",
    description: "Tải tệp hồ sơ lên hệ thống",
  },

  // Reports
  {
    code: "reports.read",
    name: "Xem báo cáo",
    module: "reports",
    description: "Xem báo cáo hoạt động và tồn kho",
  },

  // Audit logs
  {
    code: "audit_logs.read",
    name: "Xem nhật ký hệ thống",
    module: "audit_logs",
    description: "Xem lịch sử thao tác hệ thống",
  },
];

const allPermissionCodes = permissions.map((permission) => permission.code);

const roleDefinitions = [
  {
    code: "ADMIN",
    name: "Quản trị hệ thống",
    description: "Toàn quyền quản trị hệ thống",
    permissions: allPermissionCodes,
  },
  {
    code: "MANAGER",
    name: "Quản lý",
    description: "Quản lý nghiệp vụ và phê duyệt nhập xuất",
    permissions: [
      "dashboard.read",
      "users.read",
      "roles.read",
      "categories.read",
      "items.read",
      "warehouses.read",
      "inspection_templates.read",
      "inspections.read",
      "receipts.read",
      "receipts.approve",
      "receipts.reject",
      "issues.read",
      "issues.approve",
      "issues.reject",
      "inventory.read",
      "handovers.read",
      "attachments.read",
      "reports.read",
      "audit_logs.read",
    ],
  },
  {
    code: "WAREHOUSE_STAFF",
    name: "Nhân viên kho",
    description: "Tiếp nhận, quản lý tồn và thực hiện xuất kho",
    permissions: [
      "dashboard.read",
      "categories.read",
      "items.read",
      "warehouses.read",
      "inspection_templates.read",
      "inspections.read",
      "receipts.read",
      "receipts.create",
      "receipts.update",
      "receipts.submit",
      "issues.read",
      "issues.create",
      "issues.update",
      "issues.submit",
      "issues.execute",
      "inventory.read",
      "handovers.read",
      "handovers.create",
      "handovers.confirm",
      "attachments.read",
      "attachments.upload",
      "reports.read",
    ],
  },
  {
    code: "INSPECTOR",
    name: "Nhân viên kiểm tra",
    description: "Thực hiện kiểm tra chất lượng vật phẩm",
    permissions: [
      "dashboard.read",
      "categories.read",
      "items.read",
      "warehouses.read",
      "inspection_templates.read",
      "inspections.read",
      "inspections.perform",
      "receipts.read",
      "attachments.read",
      "attachments.upload",
    ],
  },
  {
    code: "DEVELOPER",
    name: "Nhà phát triển",
    description: "Tiếp nhận và xem report do người dùng gửi",
    permissions: ["dashboard.read", "reports.read"],
  },
] as const;

async function main() {
  console.log("Starting database seed...");

  const passwordHash = await bcrypt.hash(adminPassword, 12);

  await prisma.$transaction(
    async (tx) => {
      // 1. Seed permissions
      for (const permission of permissions) {
        await tx.permission.upsert({
          where: {
            code: permission.code,
          },
          update: {
            name: permission.name,
            module: permission.module,
            description: permission.description,
          },
          create: permission,
        });
      }

      console.log(`Permissions ready: ${permissions.length}`);

      // 2. Seed system roles
      const roleIds = new Map<string, string>();

      for (const roleDefinition of roleDefinitions) {
        const role = await tx.role.upsert({
          where: {
            code: roleDefinition.code,
          },
          update: {
            name: roleDefinition.name,
            description: roleDefinition.description,
            isSystem: true,
            isActive: true,
          },
          create: {
            code: roleDefinition.code,
            name: roleDefinition.name,
            description: roleDefinition.description,
            isSystem: true,
            isActive: true,
          },
        });

        roleIds.set(role.code, role.id);
      }

      console.log(`System roles ready: ${roleDefinitions.length}`);

      // 3. Synchronize permissions for system roles
      const permissionIds = new Map<string, string>();

      const permissionRecords = await tx.permission.findMany({
        where: {
          code: {
            in: allPermissionCodes,
          },
        },
        select: {
          id: true,
          code: true,
        },
      });

      for (const permission of permissionRecords) {
        permissionIds.set(permission.code, permission.id);
      }

      for (const roleDefinition of roleDefinitions) {
        const roleId = roleIds.get(roleDefinition.code);

        if (!roleId) {
          throw new Error(`Cannot find role ID: ${roleDefinition.code}`);
        }

        await tx.rolePermission.deleteMany({
          where: {
            roleId,
          },
        });

        const assignments = roleDefinition.permissions.map((permissionCode) => {
          const permissionId = permissionIds.get(permissionCode);

          if (!permissionId) {
            throw new Error(`Unknown permission: ${permissionCode}`);
          }

          return {
            roleId,
            permissionId,
          };
        });

        if (assignments.length > 0) {
          await tx.rolePermission.createMany({
            data: assignments,
            skipDuplicates: true,
          });
        }
      }

      console.log("Role permissions synchronized.");

      // 4. Seed initial admin
      const admin = await tx.user.upsert({
        where: {
          username: adminUsername,
        },
        update: {
          fullName: adminFullName,
          status: "ACTIVE",
          ...(adminEmail ? { email: adminEmail } : {}),
        },
        create: {
          username: adminUsername,
          email: adminEmail,
          passwordHash,
          fullName: adminFullName,
          status: "ACTIVE",
        },
      });

      const adminRoleId = roleIds.get("ADMIN");

      if (!adminRoleId) {
        throw new Error("ADMIN role was not created.");
      }

      await tx.userRole.upsert({
        where: {
          userId_roleId: {
            userId: admin.id,
            roleId: adminRoleId,
          },
        },
        update: {},
        create: {
          userId: admin.id,
          roleId: adminRoleId,
        },
      });

      console.log(`Admin account ready: ${admin.username}`);

      // 5. Seed one default warehouse
      const warehouse = await tx.warehouse.upsert({
        where: {
          code: warehouseCode,
        },
        update: {
          name: warehouseName,
          address: warehouseAddress,
          isActive: true,
        },
        create: {
          code: warehouseCode,
          name: warehouseName,
          address: warehouseAddress,
          isActive: true,
        },
      });

      console.log(
        `Default warehouse ready: ${warehouse.code} - ${warehouse.name}`,
      );
    },
    {
      maxWait: 10000,
      timeout: 30000,
    },
  );

  console.log("Database seed completed successfully.");
}

main()
  .catch((error: unknown) => {
    console.error("Database seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
