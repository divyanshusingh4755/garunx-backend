export const DEFAULT_MENUS = [
    { "id": "/audit-logs", "name": "Audit Logs", "icon": "ShieldCheck", "path": "/audit-logs", "parentId": null, "order": 23, "enabled": true, "capabilities": [] },
    {
        "id": "/dashboard",
        "name": "Dashboard",
        "icon": "LayoutDashboard",
        "path": "/dashboard",
        "parentId": null,
        "order": 0,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/users",
        "name": "Users",
        "icon": "UsersIcon",
        "path": "/users",
        "parentId": null,
        "order": 1,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/coordinators",
        "name": "Coordinators",
        "icon": "UserCheck",
        "path": "/coordinators",
        "parentId": null,
        "order": 2,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "group-3",
        "name": "Family Tree",
        "icon": "TreeDeciduous",
        "path": null,
        "parentId": null,
        "order": 3,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/family-tree/trees",
        "name": "All Family Trees",
        "icon": "TreeDeciduous",
        "path": "/family-tree/trees",
        "parentId": "group-3",
        "order": 0,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/family-tree/research-requests",
        "name": "Research Requests",
        "icon": "TreeDeciduous",
        "path": "/family-tree/research-requests",
        "parentId": "group-3",
        "order": 1,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/family-tree/research-refunds",
        "name": "Research Refunds",
        "icon": "TreeDeciduous",
        "path": "/family-tree/research-refunds",
        "parentId": "group-3",
        "order": 2,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/family-tree/research-pricing",
        "name": "Research Pricing",
        "icon": "TreeDeciduous",
        "path": "/family-tree/research-pricing",
        "parentId": "group-3",
        "order": 3,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "group-4",
        "name": "Locations",
        "icon": "MapPin",
        "path": null,
        "parentId": null,
        "order": 4,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/locations",
        "name": "Locations",
        "icon": "MapPin",
        "path": "/locations",
        "parentId": "group-4",
        "order": 0,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/cities",
        "name": "Cities",
        "icon": "MapPin",
        "path": "/cities",
        "parentId": "group-4",
        "order": 1,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/states",
        "name": "States",
        "icon": "MapPin",
        "path": "/states",
        "parentId": "group-4",
        "order": 2,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/tiers",
        "name": "Tiers",
        "icon": "ShieldCheck",
        "path": "/tiers",
        "parentId": null,
        "order": 5,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/categories",
        "name": "Categories",
        "icon": "Tag",
        "path": "/categories",
        "parentId": null,
        "order": 6,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/items",
        "name": "Items",
        "icon": "Layers",
        "path": "/items",
        "parentId": null,
        "order": 7,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/products",
        "name": "Products",
        "icon": "Package",
        "path": "/products",
        "parentId": null,
        "order": 8,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/services",
        "name": "Services",
        "icon": "Layers",
        "path": "/services",
        "parentId": null,
        "order": 9,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/packages",
        "name": "Packages",
        "icon": "Package",
        "path": "/packages",
        "parentId": null,
        "order": 10,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/bookings",
        "name": "Bookings",
        "icon": "BookOpen",
        "path": "/bookings",
        "parentId": null,
        "order": 11,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/banner",
        "name": "Banner Management",
        "icon": "Image",
        "path": "/banner",
        "parentId": null,
        "order": 12,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/policy",
        "name": "Policies Management",
        "icon": "ShieldCheck",
        "path": "/policy",
        "parentId": null,
        "order": 13,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "group-14",
        "name": "RBAC Settings",
        "icon": "Shield",
        "path": null,
        "parentId": null,
        "order": 14,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/rbac/roles",
        "name": "Roles",
        "icon": "Shield",
        "path": "/rbac/roles",
        "parentId": "group-14",
        "order": 0,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/rbac/permissions",
        "name": "Permissions",
        "icon": "Shield",
        "path": "/rbac/permissions",
        "parentId": "group-14",
        "order": 1,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/rbac/users",
        "name": "Admin Users",
        "icon": "Shield",
        "path": "/rbac/users",
        "parentId": "group-14",
        "order": 2,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/rbac/applications",
        "name": "Admin Applications",
        "icon": "Shield",
        "path": "/rbac/applications",
        "parentId": "group-14",
        "order": 3,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/coupons",
        "name": "Coupons & Offers",
        "icon": "Tag",
        "path": "/coupons",
        "parentId": null,
        "order": 15,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/tax-management",
        "name": "Tax Management",
        "icon": "Settings",
        "path": "/tax-management",
        "parentId": null,
        "order": 16,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/manage-reviews",
        "name": "Reviews",
        "icon": "Star",
        "path": "/manage-reviews",
        "parentId": null,
        "order": 17,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/queries",
        "name": "Queries",
        "icon": "HelpCircle",
        "path": "/queries",
        "parentId": null,
        "order": 18,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "group-19",
        "name": "Payments",
        "icon": "CreditCard",
        "path": null,
        "parentId": null,
        "order": 19,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/payments/overview",
        "name": "Overview",
        "icon": "CreditCard",
        "path": "/payments/overview",
        "parentId": "group-19",
        "order": 0,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/payments/bookings",
        "name": "Booking Payments",
        "icon": "CreditCard",
        "path": "/payments/bookings",
        "parentId": "group-19",
        "order": 1,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/payments/wallets",
        "name": "Wallets",
        "icon": "CreditCard",
        "path": "/payments/wallets",
        "parentId": "group-19",
        "order": 2,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/payments/transactions",
        "name": "Wallet Transactions",
        "icon": "CreditCard",
        "path": "/payments/transactions",
        "parentId": "group-19",
        "order": 3,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/payments/withdrawals",
        "name": "Withdrawal Requests",
        "icon": "CreditCard",
        "path": "/payments/withdrawals",
        "parentId": "group-19",
        "order": 4,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/payments/refunds",
        "name": "Refunds",
        "icon": "CreditCard",
        "path": "/payments/refunds",
        "parentId": "group-19",
        "order": 5,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/faq",
        "name": "FAQs",
        "icon": "HelpCircle",
        "path": "/faq",
        "parentId": null,
        "order": 20,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/query-reason",
        "name": "Query Reason",
        "icon": "HelpCircle",
        "path": "/query-reason",
        "parentId": null,
        "order": 21,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "group-22",
        "name": "Notifications",
        "icon": "Bell",
        "path": null,
        "parentId": null,
        "order": 22,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/notifications",
        "name": "All Notifications",
        "icon": "Bell",
        "path": "/notifications",
        "parentId": "group-22",
        "order": 0,
        "enabled": true,
        "capabilities": []
    },
    {
        "id": "/notifications/templates",
        "name": "Notification Templates",
        "icon": "Bell",
        "path": "/notifications/templates",
        "parentId": "group-22",
        "order": 1,
        "enabled": true,
        "capabilities": []
    }
];
//# sourceMappingURL=menu-defaults.js.map