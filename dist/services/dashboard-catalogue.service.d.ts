export declare const CATALOGUE_CAPABILITIES: ("city.read" | "location.read" | "package.read" | "service.read" | "state.read" | "tier.read")[];
type Section = {
    status: "success";
    data: unknown;
} | {
    status: "error";
    data: null;
};
export declare class DashboardCatalogueService {
    static getAnalytics(capabilities: ReadonlySet<string>): Promise<Record<string, Section>>;
}
export {};
//# sourceMappingURL=dashboard-catalogue.service.d.ts.map