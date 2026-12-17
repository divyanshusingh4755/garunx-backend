import { Router } from "express";
import { query, param } from "express-validator";
import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { Role } from "../types/rbac.js";
import { validate } from "../utils/validate.js";
import { getMyWallet, getMyWalletTransactions } from "../controllers/wallet.controller.js";
import { requirePermission } from "../middleware/rbac.js";
import { listAdminWallets, getAdminWallet, getAdminWalletHistory, listAdminTransactions, getAdminTransaction } from "../controllers/admin-wallet.controller.js";
const router = Router();
const adminRead = [authenticate, authorizeRoles(Role.ADMIN), requirePermission("finance.wallet_read")];
const ledgerRead = [authenticate, authorizeRoles(Role.ADMIN), requirePermission("finance.ledger_read")];
const pageValidation = [query("page").optional().isInt({ min: 1, max: 1000000 }), query("limit").optional().isInt({ min: 1, max: 100 })];
router.get("/admin", ...adminRead, ...pageValidation, query("ownerRole").optional().isIn([Role.USER, Role.COORDINATOR]), query("isActive").optional().isIn(["true", "false"]), query("searchTerm").optional().isString().trim().isLength({ max: 100 }), validate, listAdminWallets);
router.get("/admin/transactions", ...ledgerRead, ...pageValidation, query("ownerRole").optional().isIn([Role.USER, Role.COORDINATOR]), query("type").optional().isIn(["BOOKING_REFUND", "FAMILY_RESEARCH_REFUND", "COORDINATOR_EARNING", "WITHDRAWAL", "WITHDRAWAL_REVERSAL", "ADMIN_CREDIT", "ADMIN_DEBIT"]), query("direction").optional().isIn(["CREDIT", "DEBIT"]), query("searchTerm").optional().isString().trim().isLength({ max: 100 }), validate, listAdminTransactions);
router.get("/admin/transactions/:transactionId", ...ledgerRead, param("transactionId").isMongoId(), validate, getAdminTransaction);
router.get("/admin/:walletId", ...adminRead, param("walletId").isMongoId(), validate, getAdminWallet);
router.get("/admin/:walletId/:history", ...adminRead, param("walletId").isMongoId(), param("history").isIn(["transactions", "withdrawals"]), ...pageValidation, validate, (req, res, next) => requirePermission(req.params.history === "withdrawals" ? "wallet.withdrawal.read" : "finance.ledger_read")(req, res, next), getAdminWalletHistory);
const walletTransactionListValidation = [
    query("page").optional().isInt({ min: 1 }).withMessage("page must be a positive integer"),
    query("limit").optional().isInt({ min: 1, max: 100 }).withMessage("limit must be between 1 and 100"),
    query("type").optional().isIn(["BOOKING_REFUND", "FAMILY_RESEARCH_REFUND", "COORDINATOR_EARNING", "WITHDRAWAL", "WITHDRAWAL_REVERSAL", "ADMIN_CREDIT", "ADMIN_DEBIT"]).withMessage("Invalid wallet transaction type"),
    query("direction").optional().isIn(["CREDIT", "DEBIT"]).withMessage("direction must be CREDIT or DEBIT"),
    query("sortOrder").optional().isIn(["asc", "desc"]).withMessage("sortOrder must be asc or desc"),
    validate,
];
// USER / COORDINATOR
router.get("/", authenticate, authorizeRoles(Role.USER, Role.COORDINATOR), getMyWallet);
router.get("/transactions", authenticate, authorizeRoles(Role.USER, Role.COORDINATOR), walletTransactionListValidation, getMyWalletTransactions);
export default router;
//# sourceMappingURL=wallet.routes.js.map