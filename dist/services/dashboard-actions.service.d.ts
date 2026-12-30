type ActionResult = {
    key: string;
    status: "success";
    count: number;
} | {
    key: string;
    status: "error";
    count: null;
};
export declare class DashboardActionsService {
    static getActions(adminId: string): Promise<{
        generatedAt: string;
        actions: ActionResult[];
    } | null>;
}
export {};
//# sourceMappingURL=dashboard-actions.service.d.ts.map