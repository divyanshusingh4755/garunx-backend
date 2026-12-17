export declare class PromotionCampaignService {
    static queueCouponPromotion(couponId: string, recipientIds: string[]): Promise<{
        requested: number;
        queued: number;
        alreadyQueued: number;
        skipped: number;
    }>;
}
//# sourceMappingURL=promotion-campaign.service.d.ts.map