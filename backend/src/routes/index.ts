import { Router } from "express";

import healthRoutes from "../modules/health/routes.js";
import authRoutes from "../modules/auth/routes.js";
import categoryRoutes from "../modules/categories/routes.js";
import itemRoutes from "../modules/items/routes.js";
import itemTemplateRoutes from "../modules/item-templates/routes.js";
import userRoutes from "../modules/users/routes.js";
import roleRoutes from "../modules/roles/routes.js";
import receiptRoutes from "../modules/receipts/routes.js";
import inspectionRoutes from "../modules/inspections/routes.js";
import inspectionTemplateRoutes from "../modules/inspection-templates/routes.js";
import receiptApprovalRoutes from "../modules/receipt-approvals/routes.js";
import issueRoutes from "../modules/issues/routes.js";
import issueApprovalRoutes from "../modules/issue-approvals/routes.js";
import handoverRoutes from "../modules/handovers/routes.js";
import inventoryRoutes from "../modules/inventory/routes.js";
import notificationRoutes from "../modules/notifications/routes.js";
import reportRoutes from "../modules/reports/routes.js";

const router = Router();

router.use("/health", healthRoutes);
router.use("/auth", authRoutes);
router.use("/categories", categoryRoutes);
router.use("/items", itemRoutes);
router.use("/item-templates", itemTemplateRoutes);
router.use("/users", userRoutes);
router.use("/roles", roleRoutes);
router.use("/receipts", receiptRoutes);
router.use("/inspection-templates", inspectionTemplateRoutes);
router.use("/inspections", inspectionRoutes);
router.use("/receipt-approvals", receiptApprovalRoutes);
router.use("/issues", issueRoutes);
router.use("/issue-approvals", issueApprovalRoutes);
router.use("/handovers", handoverRoutes);
router.use("/inventory", inventoryRoutes);
router.use("/notifications", notificationRoutes);
router.use("/reports", reportRoutes);

export default router;
