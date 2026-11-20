-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'LOCKED');

-- CreateEnum
CREATE TYPE "TrackingMode" AS ENUM ('BULK', 'SERIALIZED');

-- CreateEnum
CREATE TYPE "InspectionStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'PASSED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "InspectionResultStatus" AS ENUM ('PASS', 'FAIL', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "ReceiptStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'INSPECTING', 'PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "IssueStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'RESERVED', 'PARTIALLY_ISSUED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "SerialAssetStatus" AS ENUM ('PENDING_INSPECTION', 'AVAILABLE', 'RESERVED', 'ISSUED', 'QUARANTINED', 'DISPOSED');

-- CreateEnum
CREATE TYPE "InventoryTransactionType" AS ENUM ('RECEIPT', 'ISSUE', 'RESERVATION', 'RELEASE_RESERVATION', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT', 'QUARANTINE', 'RELEASE_QUARANTINE');

-- CreateEnum
CREATE TYPE "ApprovalTarget" AS ENUM ('RECEIPT', 'ISSUE');

-- CreateEnum
CREATE TYPE "RecipientType" AS ENUM ('EMPLOYEE', 'EXTERNAL');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "username" VARCHAR(50) NOT NULL,
    "email" VARCHAR(150),
    "passwordHash" VARCHAR(255) NOT NULL,
    "fullName" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(30),
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" TEXT,
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "code" VARCHAR(100) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "module" VARCHAR(80) NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "userId" UUID NOT NULL,
    "roleId" UUID NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("userId","roleId")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "roleId" UUID NOT NULL,
    "permissionId" UUID NOT NULL,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("roleId","permissionId")
);

-- CreateTable
CREATE TABLE "item_categories" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_templates" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "trackingMode" "TrackingMode" NOT NULL,
    "attributes" JSONB,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "items" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "categoryId" UUID,
    "templateId" UUID,
    "trackingMode" "TrackingMode" NOT NULL,
    "unit" VARCHAR(30) NOT NULL DEFAULT 'PCS',
    "minStock" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouses" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "address" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_templates" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inspection_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_criteria" (
    "id" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "description" TEXT,
    "isRequired" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_criteria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "warehouseId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "supplierName" VARCHAR(200),
    "referenceNo" VARCHAR(100),
    "note" TEXT,
    "status" "ReceiptStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "receipt_lines" (
    "id" UUID NOT NULL,
    "receiptId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "expectedQty" DECIMAL(18,3) NOT NULL,
    "receivedQty" DECIMAL(18,3) NOT NULL,
    "passedQty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "failedQty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "acceptedQty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "unitPrice" DECIMAL(18,2),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "receipt_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "serial_assets" (
    "id" UUID NOT NULL,
    "code" VARCHAR(100) NOT NULL,
    "itemId" UUID NOT NULL,
    "receiptLineId" UUID NOT NULL,
    "status" "SerialAssetStatus" NOT NULL DEFAULT 'PENDING_INSPECTION',
    "serialNumber" VARCHAR(150),
    "specifications" JSONB,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "serial_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspections" (
    "id" UUID NOT NULL,
    "templateId" UUID NOT NULL,
    "receiptLineId" UUID,
    "serialAssetId" UUID,
    "inspectorId" UUID NOT NULL,
    "status" "InspectionStatus" NOT NULL DEFAULT 'PENDING',
    "generalNote" TEXT,
    "inspectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_results" (
    "id" UUID NOT NULL,
    "inspectionId" UUID NOT NULL,
    "criterionId" UUID NOT NULL,
    "result" "InspectionResultStatus" NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issues" (
    "id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "warehouseId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "recipientType" "RecipientType" NOT NULL,
    "recipientName" VARCHAR(200) NOT NULL,
    "recipientCode" VARCHAR(100),
    "recipientPhone" VARCHAR(30),
    "recipientAddress" TEXT,
    "purpose" TEXT,
    "note" TEXT,
    "status" "IssueStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issue_lines" (
    "id" UUID NOT NULL,
    "issueId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "requestedQty" DECIMAL(18,3) NOT NULL,
    "approvedQty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "issuedQty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "issue_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "issue_line_serial_assets" (
    "id" UUID NOT NULL,
    "issueLineId" UUID NOT NULL,
    "serialAssetId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "issue_line_serial_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "approvals" (
    "id" UUID NOT NULL,
    "targetType" "ApprovalTarget" NOT NULL,
    "receiptId" UUID,
    "issueId" UUID,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "approvedById" UUID,
    "comment" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_balances" (
    "id" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "onHandQty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "reservedQty" DECIMAL(18,3) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventory_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_transactions" (
    "id" UUID NOT NULL,
    "warehouseId" UUID NOT NULL,
    "itemId" UUID NOT NULL,
    "type" "InventoryTransactionType" NOT NULL,
    "quantity" DECIMAL(18,3) NOT NULL,
    "receiptLineId" UUID,
    "issueLineId" UUID,
    "serialAssetId" UUID,
    "referenceCode" VARCHAR(100),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handovers" (
    "id" UUID NOT NULL,
    "issueId" UUID NOT NULL,
    "operatorId" UUID NOT NULL,
    "recipientName" VARCHAR(200) NOT NULL,
    "recipientCode" VARCHAR(100),
    "handoverNote" TEXT,
    "handedOverAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "handovers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" UUID NOT NULL,
    "fileName" VARCHAR(255) NOT NULL,
    "originalName" VARCHAR(255) NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "fileSize" BIGINT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "uploadedById" UUID NOT NULL,
    "receiptId" UUID,
    "issueId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "action" VARCHAR(100) NOT NULL,
    "entityType" VARCHAR(100) NOT NULL,
    "entityId" VARCHAR(100) NOT NULL,
    "oldData" JSONB,
    "newData" JSONB,
    "ipAddress" VARCHAR(50),
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_fullName_idx" ON "users"("fullName");

-- CreateIndex
CREATE INDEX "users_status_idx" ON "users"("status");

-- CreateIndex
CREATE UNIQUE INDEX "roles_code_key" ON "roles"("code");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_code_key" ON "permissions"("code");

-- CreateIndex
CREATE INDEX "permissions_module_idx" ON "permissions"("module");

-- CreateIndex
CREATE INDEX "user_roles_roleId_idx" ON "user_roles"("roleId");

-- CreateIndex
CREATE UNIQUE INDEX "item_categories_code_key" ON "item_categories"("code");

-- CreateIndex
CREATE UNIQUE INDEX "item_templates_code_key" ON "item_templates"("code");

-- CreateIndex
CREATE UNIQUE INDEX "items_code_key" ON "items"("code");

-- CreateIndex
CREATE INDEX "items_name_idx" ON "items"("name");

-- CreateIndex
CREATE INDEX "items_categoryId_idx" ON "items"("categoryId");

-- CreateIndex
CREATE INDEX "items_trackingMode_idx" ON "items"("trackingMode");

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_code_key" ON "warehouses"("code");

-- CreateIndex
CREATE UNIQUE INDEX "inspection_templates_code_key" ON "inspection_templates"("code");

-- CreateIndex
CREATE INDEX "inspection_criteria_templateId_sortOrder_idx" ON "inspection_criteria"("templateId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "inspection_criteria_templateId_code_key" ON "inspection_criteria"("templateId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "receipts_code_key" ON "receipts"("code");

-- CreateIndex
CREATE INDEX "receipts_status_idx" ON "receipts"("status");

-- CreateIndex
CREATE INDEX "receipts_createdById_idx" ON "receipts"("createdById");

-- CreateIndex
CREATE INDEX "receipts_createdAt_idx" ON "receipts"("createdAt");

-- CreateIndex
CREATE INDEX "receipt_lines_receiptId_idx" ON "receipt_lines"("receiptId");

-- CreateIndex
CREATE INDEX "receipt_lines_itemId_idx" ON "receipt_lines"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "serial_assets_code_key" ON "serial_assets"("code");

-- CreateIndex
CREATE INDEX "serial_assets_itemId_status_idx" ON "serial_assets"("itemId", "status");

-- CreateIndex
CREATE INDEX "serial_assets_receiptLineId_idx" ON "serial_assets"("receiptLineId");

-- CreateIndex
CREATE INDEX "serial_assets_serialNumber_idx" ON "serial_assets"("serialNumber");

-- CreateIndex
CREATE INDEX "inspections_receiptLineId_idx" ON "inspections"("receiptLineId");

-- CreateIndex
CREATE INDEX "inspections_serialAssetId_idx" ON "inspections"("serialAssetId");

-- CreateIndex
CREATE INDEX "inspections_status_idx" ON "inspections"("status");

-- CreateIndex
CREATE INDEX "inspections_inspectorId_idx" ON "inspections"("inspectorId");

-- CreateIndex
CREATE INDEX "inspection_results_criterionId_idx" ON "inspection_results"("criterionId");

-- CreateIndex
CREATE UNIQUE INDEX "inspection_results_inspectionId_criterionId_key" ON "inspection_results"("inspectionId", "criterionId");

-- CreateIndex
CREATE UNIQUE INDEX "issues_code_key" ON "issues"("code");

-- CreateIndex
CREATE INDEX "issues_status_idx" ON "issues"("status");

-- CreateIndex
CREATE INDEX "issues_createdById_idx" ON "issues"("createdById");

-- CreateIndex
CREATE INDEX "issues_recipientType_idx" ON "issues"("recipientType");

-- CreateIndex
CREATE INDEX "issue_lines_issueId_idx" ON "issue_lines"("issueId");

-- CreateIndex
CREATE INDEX "issue_lines_itemId_idx" ON "issue_lines"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "issue_line_serial_assets_serialAssetId_key" ON "issue_line_serial_assets"("serialAssetId");

-- CreateIndex
CREATE INDEX "issue_line_serial_assets_issueLineId_idx" ON "issue_line_serial_assets"("issueLineId");

-- CreateIndex
CREATE UNIQUE INDEX "approvals_receiptId_key" ON "approvals"("receiptId");

-- CreateIndex
CREATE UNIQUE INDEX "approvals_issueId_key" ON "approvals"("issueId");

-- CreateIndex
CREATE INDEX "approvals_status_idx" ON "approvals"("status");

-- CreateIndex
CREATE INDEX "approvals_targetType_idx" ON "approvals"("targetType");

-- CreateIndex
CREATE INDEX "approvals_approvedById_idx" ON "approvals"("approvedById");

-- CreateIndex
CREATE INDEX "inventory_balances_itemId_idx" ON "inventory_balances"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_balances_warehouseId_itemId_key" ON "inventory_balances"("warehouseId", "itemId");

-- CreateIndex
CREATE INDEX "inventory_transactions_warehouseId_itemId_createdAt_idx" ON "inventory_transactions"("warehouseId", "itemId", "createdAt");

-- CreateIndex
CREATE INDEX "inventory_transactions_receiptLineId_idx" ON "inventory_transactions"("receiptLineId");

-- CreateIndex
CREATE INDEX "inventory_transactions_issueLineId_idx" ON "inventory_transactions"("issueLineId");

-- CreateIndex
CREATE INDEX "inventory_transactions_serialAssetId_idx" ON "inventory_transactions"("serialAssetId");

-- CreateIndex
CREATE UNIQUE INDEX "handovers_issueId_key" ON "handovers"("issueId");

-- CreateIndex
CREATE INDEX "handovers_operatorId_idx" ON "handovers"("operatorId");

-- CreateIndex
CREATE INDEX "attachments_receiptId_idx" ON "attachments"("receiptId");

-- CreateIndex
CREATE INDEX "attachments_issueId_idx" ON "attachments"("issueId");

-- CreateIndex
CREATE INDEX "audit_logs_userId_idx" ON "audit_logs"("userId");

-- CreateIndex
CREATE INDEX "audit_logs_entityType_entityId_idx" ON "audit_logs"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "item_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "items" ADD CONSTRAINT "items_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "item_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_criteria" ADD CONSTRAINT "inspection_criteria_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "inspection_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_lines" ADD CONSTRAINT "receipt_lines_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receipt_lines" ADD CONSTRAINT "receipt_lines_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "serial_assets" ADD CONSTRAINT "serial_assets_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "serial_assets" ADD CONSTRAINT "serial_assets_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "inspection_templates"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_serialAssetId_fkey" FOREIGN KEY ("serialAssetId") REFERENCES "serial_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_inspectorId_fkey" FOREIGN KEY ("inspectorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_results" ADD CONSTRAINT "inspection_results_inspectionId_fkey" FOREIGN KEY ("inspectionId") REFERENCES "inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_results" ADD CONSTRAINT "inspection_results_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "inspection_criteria"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issues" ADD CONSTRAINT "issues_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issue_lines" ADD CONSTRAINT "issue_lines_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "issues"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issue_lines" ADD CONSTRAINT "issue_lines_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issue_line_serial_assets" ADD CONSTRAINT "issue_line_serial_assets_issueLineId_fkey" FOREIGN KEY ("issueLineId") REFERENCES "issue_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "issue_line_serial_assets" ADD CONSTRAINT "issue_line_serial_assets_serialAssetId_fkey" FOREIGN KEY ("serialAssetId") REFERENCES "serial_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "approvals" ADD CONSTRAINT "approvals_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_balances" ADD CONSTRAINT "inventory_balances_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_warehouseId_fkey" FOREIGN KEY ("warehouseId") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_receiptLineId_fkey" FOREIGN KEY ("receiptLineId") REFERENCES "receipt_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_issueLineId_fkey" FOREIGN KEY ("issueLineId") REFERENCES "issue_lines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_serialAssetId_fkey" FOREIGN KEY ("serialAssetId") REFERENCES "serial_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handovers" ADD CONSTRAINT "handovers_operatorId_fkey" FOREIGN KEY ("operatorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "receipts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_issueId_fkey" FOREIGN KEY ("issueId") REFERENCES "issues"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- =====================================================
-- BUSINESS CONSTRAINTS: RECEIPT LINES
-- =====================================================

ALTER TABLE "receipt_lines"
ADD CONSTRAINT "receipt_lines_expected_qty_positive"
CHECK ("expectedQty" > 0);

ALTER TABLE "receipt_lines"
ADD CONSTRAINT "receipt_lines_received_qty_nonnegative"
CHECK ("receivedQty" >= 0);

ALTER TABLE "receipt_lines"
ADD CONSTRAINT "receipt_lines_passed_qty_nonnegative"
CHECK ("passedQty" >= 0);

ALTER TABLE "receipt_lines"
ADD CONSTRAINT "receipt_lines_failed_qty_nonnegative"
CHECK ("failedQty" >= 0);

ALTER TABLE "receipt_lines"
ADD CONSTRAINT "receipt_lines_accepted_qty_nonnegative"
CHECK ("acceptedQty" >= 0);

ALTER TABLE "receipt_lines"
ADD CONSTRAINT "receipt_lines_inspection_qty_valid"
CHECK ("passedQty" + "failedQty" <= "receivedQty");

ALTER TABLE "receipt_lines"
ADD CONSTRAINT "receipt_lines_accepted_not_exceed_passed"
CHECK ("acceptedQty" <= "passedQty");

ALTER TABLE "receipt_lines"
ADD CONSTRAINT "receipt_lines_unit_price_nonnegative"
CHECK ("unitPrice" IS NULL OR "unitPrice" >= 0);

-- =====================================================
-- BUSINESS CONSTRAINTS: ISSUE LINES
-- =====================================================

ALTER TABLE "issue_lines"
ADD CONSTRAINT "issue_lines_requested_qty_positive"
CHECK ("requestedQty" > 0);

ALTER TABLE "issue_lines"
ADD CONSTRAINT "issue_lines_approved_qty_valid"
CHECK ("approvedQty" >= 0 AND "approvedQty" <= "requestedQty");

ALTER TABLE "issue_lines"
ADD CONSTRAINT "issue_lines_issued_qty_valid"
CHECK ("issuedQty" >= 0 AND "issuedQty" <= "approvedQty");

-- =====================================================
-- BUSINESS CONSTRAINTS: INVENTORY
-- =====================================================

ALTER TABLE "inventory_balances"
ADD CONSTRAINT "inventory_balances_on_hand_nonnegative"
CHECK ("onHandQty" >= 0);

ALTER TABLE "inventory_balances"
ADD CONSTRAINT "inventory_balances_reserved_nonnegative"
CHECK ("reservedQty" >= 0);

ALTER TABLE "inventory_balances"
ADD CONSTRAINT "inventory_balances_reserved_not_exceed_on_hand"
CHECK ("reservedQty" <= "onHandQty");

ALTER TABLE "inventory_transactions"
ADD CONSTRAINT "inventory_transactions_quantity_positive"
CHECK ("quantity" > 0);

-- =====================================================
-- BUSINESS CONSTRAINTS: INSPECTIONS
-- Exactly one target: receiptLine OR serialAsset
-- =====================================================

ALTER TABLE "inspections"
ADD CONSTRAINT "inspections_exactly_one_target"
CHECK (
    (
        "receiptLineId" IS NOT NULL
        AND "serialAssetId" IS NULL
    )
    OR
    (
        "receiptLineId" IS NULL
        AND "serialAssetId" IS NOT NULL
    )
);

-- =====================================================
-- BUSINESS CONSTRAINTS: APPROVALS
-- Target type must match its foreign key
-- =====================================================

ALTER TABLE "approvals"
ADD CONSTRAINT "approvals_target_matches_reference"
CHECK (
    (
        "targetType" = 'RECEIPT'
        AND "receiptId" IS NOT NULL
        AND "issueId" IS NULL
    )
    OR
    (
        "targetType" = 'ISSUE'
        AND "issueId" IS NOT NULL
        AND "receiptId" IS NULL
    )
);

-- =====================================================
-- BUSINESS CONSTRAINTS: ATTACHMENTS
-- Each attachment belongs to one receipt OR one issue
-- =====================================================

ALTER TABLE "attachments"
ADD CONSTRAINT "attachments_exactly_one_parent"
CHECK (
    (
        "receiptId" IS NOT NULL
        AND "issueId" IS NULL
    )
    OR
    (
        "receiptId" IS NULL
        AND "issueId" IS NOT NULL
    )
);

-- =====================================================
-- BUSINESS CONSTRAINTS: ITEMS
-- =====================================================

ALTER TABLE "items"
ADD CONSTRAINT "items_min_stock_nonnegative"
CHECK ("minStock" >= 0);

ALTER TABLE "inspection_templates"
ADD CONSTRAINT "inspection_templates_version_positive"
CHECK ("version" > 0);

ALTER TABLE "inspection_criteria"
ADD CONSTRAINT "inspection_criteria_sort_order_nonnegative"
CHECK ("sortOrder" >= 0);

ALTER TABLE "attachments"
ADD CONSTRAINT "attachments_file_size_nonnegative"
CHECK ("fileSize" >= 0);

