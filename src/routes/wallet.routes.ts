import { Router } from "express";
import { query, param, body } from "express-validator";

import { authenticate } from "../middleware/authenticate.js";
import { authorizeRoles } from "../middleware/authorizeRoles.js";
import { Role } from "../types/rbac.js";
import { validate } from "../utils/validate.js";
import { getMyWallet, getMyWalletTransactions } from "../controllers/wallet.controller.js";

import { requirePermission } from "../middleware/rbac.js";
import { listAdminWallets, getAdminWallet, getAdminWalletHistory, listAdminTransactions, getAdminTransaction, exportAdminWalletsCsv, exportAdminTransactionsCsv } from "../controllers/admin-wallet.controller.js";
import { optionalSearchValidation } from "../utils/searchValidation.js";
import { auditAdmin } from "../middleware/admin-audit.js";

const router = Router();
const adminRead = [authenticate, authorizeRoles(Role.ADMIN), requirePermission("finance.wallet_read")];
const ledgerRead = [authenticate, authorizeRoles(Role.ADMIN), requirePermission("finance.ledger_read")];
const pageValidation = [query("page").optional().isInt({ min: 1, max: 1000000 }), query("limit").optional().isInt({ min: 1, max: 100 })];

const exportWalletTransactionsValidation = [
    body("transactionIds")
        .isArray({
            min: 1,
            max: 1000,
        })
        .withMessage(
            "transactionIds must contain between 1 and 1000 transaction IDs"
        ),

    body("transactionIds.*")
        .isString()
        .withMessage(
            "Each transaction ID must be a string"
        )
        .bail()
        .isMongoId()
        .withMessage(
            "Each transaction ID must be a valid MongoDB ID"
        ),

    validate,
];

const exportWalletsValidation = [
    body("walletIds")
        .isArray({
            min: 1,
            max: 1000,
        })
        .withMessage(
            "walletIds must contain between 1 and 1000 wallet IDs"
        ),

    body("walletIds.*")
        .isString()
        .withMessage(
            "Each wallet ID must be a string"
        )
        .bail()
        .isMongoId()
        .withMessage(
            "Each wallet ID must be a valid MongoDB ID"
        ),

    validate,
];

router.get(
    "/admin",

    ...adminRead,

    ...pageValidation,

    query("ownerRole")
        .optional()
        .isIn([
            Role.USER,
            Role.COORDINATOR,
        ]),

    query("isActive")
        .optional()
        .isIn(["true", "false"]),

    optionalSearchValidation("searchTerm", 100),

    validate,

    listAdminWallets
);

router.post(
    "/admin/export",

    authenticate,

    auditAdmin(
        "admin.wallet.export_wallets_csv",
        "wallet"
    ),

    authorizeRoles(Role.ADMIN),

    requirePermission("finance.wallet_read"),
    requirePermission("finance.wallet_export"),

    exportWalletsValidation,

    exportAdminWalletsCsv
);

router.get(
    "/admin/transactions",

    ...ledgerRead,

    ...pageValidation,

    query("ownerRole")
        .optional()
        .isIn([
            Role.USER,
            Role.COORDINATOR,
        ]),

    query("type")
        .optional()
        .isIn([
            "BOOKING_REFUND",
            "FAMILY_RESEARCH_REFUND",
            "COORDINATOR_EARNING",
            "WITHDRAWAL",
            "WITHDRAWAL_REVERSAL",
            "ADMIN_CREDIT",
            "ADMIN_DEBIT",
        ]),

    query("direction")
        .optional()
        .isIn([
            "CREDIT",
            "DEBIT",
        ]),

    optionalSearchValidation("searchTerm", 100),

    validate,

    listAdminTransactions
);

router.post(
    "/admin/transactions/export",

    ...ledgerRead,

    auditAdmin(
        "admin.wallet.export_transactions_csv",
        "wallet"
    ),

    requirePermission("finance.ledger_export"),

    exportWalletTransactionsValidation,

    exportAdminTransactionsCsv
);

router.get("/admin/transactions/:transactionId", ...ledgerRead, param("transactionId").isMongoId(), validate, getAdminTransaction);
router.get("/admin/:walletId", ...adminRead, param("walletId").isMongoId(), validate, getAdminWallet);

router.get(
    "/admin/:walletId/:history",

    ...adminRead,

    param("walletId")
        .isMongoId(),

    param("history")
        .isIn([
            "transactions",
            "withdrawals",
        ]),

    ...pageValidation,

    optionalSearchValidation("searchTerm", 100),

    validate,

    (req, res, next) =>
        requirePermission(
            req.params.history === "withdrawals"
                ? "wallet.withdrawal.read"
                : "finance.ledger_read"
        )(req, res, next),

    getAdminWalletHistory
);

const walletTransactionListValidation = [
    query("page")
        .optional()
        .isInt({ min: 1 })
        .withMessage("page must be a positive integer"),

    query("limit")
        .optional()
        .isInt({ min: 1, max: 100 })
        .withMessage("limit must be between 1 and 100"),

    query("type")
        .optional()
        .isIn([
            "BOOKING_REFUND",
            "FAMILY_RESEARCH_REFUND",
            "COORDINATOR_EARNING",
            "WITHDRAWAL",
            "WITHDRAWAL_REVERSAL",
            "ADMIN_CREDIT",
            "ADMIN_DEBIT",
        ])
        .withMessage("Invalid wallet transaction type"),

    query("direction")
        .optional()
        .isIn(["CREDIT", "DEBIT"])
        .withMessage("direction must be CREDIT or DEBIT"),

    query("sortOrder")
        .optional()
        .isIn(["asc", "desc"])
        .withMessage("sortOrder must be asc or desc"),

    optionalSearchValidation("searchTerm", 100),

    validate,
];

// USER / COORDINATOR
router.get("/", authenticate, authorizeRoles(Role.USER, Role.COORDINATOR,), getMyWallet);
router.get("/transactions", authenticate, authorizeRoles(Role.USER, Role.COORDINATOR), walletTransactionListValidation, getMyWalletTransactions,
);

export default router;