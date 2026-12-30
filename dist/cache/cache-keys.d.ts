export declare const CacheKeys: {
  readonly stateList: (params: {
    searchTerm?: string | undefined;
    countryFilter?: string | undefined;
    stateFilter?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly stateDetail: (stateId: string) => string;
  readonly stateListPattern: () => string;
  readonly userList: (params: {
    page: number;
    limit: number;
    role?: string | undefined;
    isComplete?: boolean | undefined;
    isActive?: boolean | undefined;
    search?: string | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly userDetail: (userId: string) => string;
  readonly currentUser: (userId: string) => string;
  readonly userListPattern: () => string;
  readonly coordinatorList: (params: {
    page: number;
    limit: number;
    approvalStatus?: string | undefined;
    availabilityStatus?: string | undefined;
    locationId?: string | undefined;
    caste?: string | undefined;
    gotra?: string | undefined;
    autoAssignmentEnabled?: boolean | undefined;
    minimumRating?: number | undefined;
    search?: string | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly coordinatorDetail: (coordinatorId: string) => string;
  readonly coordinatorListPattern: () => string;
  readonly brandingTheme: () => string;
  readonly locationList: (params: {
    searchTerm?: string | undefined;
    countryFilter?: string | undefined;
    stateIdFilter?: string | undefined;
    cityIdFilter?: string | undefined;
    pincodeFilter?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly locationDetail: (locationId: string) => string;
  readonly locationDetailPattern: () => string;
  readonly locationListPattern: () => string;
  readonly locationIdsPattern: () => string;
  readonly locationIds: (locationIds: string[]) => string;
  readonly cityList: (params: {
    searchTerm?: string | undefined;
    cityFilter?: string | undefined;
    stateIdFilter?: string | undefined;
    countryFilter?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly cityDetail: (cityId: string) => string;
  readonly cityListPattern: () => string;
  readonly cityDetailPattern: () => string;
  readonly serviceList: (params: {
    searchTerm?: string | undefined;
    categoryId?: string | undefined;
    locationId?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    isComplete?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly serviceByLocationList: (params: {
    cityIds?: string[] | undefined;
    categoryIds?: string[] | undefined;
    searchTerm?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    isComplete?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly serviceDetail: (serviceId: string) => string;
  readonly serviceFull: (serviceId: string) => string;
  readonly serviceFullByCities: (serviceId: string, cityIds: string[]) => string;
  readonly serviceListPattern: () => string;
  readonly serviceByLocationListPattern: () => string;
  readonly serviceFullByCitiesPattern: (serviceId: string) => string;
  readonly serviceDetailPattern: () => string;
  readonly serviceFullPattern: () => string;
  readonly serviceComponentsByTier: (serviceId: string, tierId: string) => string;
  readonly serviceComponentsByServicePattern: (serviceId: string) => string;
  readonly serviceComponentPattern: () => string;
  readonly serviceResolvedPricing: (
    serviceId: string,
    tierId: string,
    locationId: string,
  ) => string;
  readonly serviceResolvedPricingByServicePattern: (serviceId: string) => string;
  readonly serviceResolvedPricingPattern: () => string;
  readonly packageList: (params: {
    searchTerm?: string | undefined;
    categoryId?: string | undefined;
    locationId?: string | undefined;
    tierId?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    isComplete?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly packageByLocationList: (params: {
    cityIds?: string[] | undefined;
    categoryIds?: string[] | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    isComplete?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly packageDetail: (packageId: string) => string;
  readonly packageFull: (packageId: string) => string;
  readonly packageFullByCities: (packageId: string, cityIds: string[]) => string;
  readonly packageRelatedServices: (
    packageId: string,
    tierId: string,
    locationId: string,
  ) => string;
  readonly packageListPattern: () => string;
  readonly packageByLocationListPattern: () => string;
  readonly packageFullByCitiesPattern: (packageId: string) => string;
  readonly packageRelatedServicesPattern: (packageId: string) => string;
  readonly packageDetailPattern: () => string;
  readonly packageFullPattern: () => string;
  readonly packageTierServices: (packageId: string, tierId: string) => string;
  readonly packageTierServicesByPackagePattern: (packageId: string) => string;
  readonly packageTierServicesPattern: () => string;
  readonly packageResolvedPricing: (
    packageId: string,
    tierId: string,
    locationId: string,
  ) => string;
  readonly packageResolvedPricingByPackagePattern: (packageId: string) => string;
  readonly packageResolvedPricingPattern: () => string;
  readonly componentList: (params: {
    searchTerm?: string | undefined;
    categoryId?: string | undefined;
    limit: number;
    page: number;
    isRemovable?: boolean | undefined;
    isActive?: boolean | undefined;
    isBundled?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly componentDetail: (componentId: string) => string;
  readonly componentListPattern: () => string;
  readonly componentDetailPattern: () => string;
  readonly componentItemList: (params: {
    searchTerm?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly componentItemDetail: (componentItemId: string) => string;
  readonly componentItemListPattern: () => string;
  readonly componentItemDetailPattern: () => string;
  readonly bookingList: (params: {
    searchTerm?: string | undefined;
    status?: string | undefined;
    paymentStatus?: string | undefined;
    userId?: string | undefined;
    accessibleByUserId?: string | undefined;
    bookingReference?: string | undefined;
    fromDate?: string | undefined;
    toDate?: string | undefined;
    limit: number;
    page: number;
    sortBy: string;
    sortOrder: "asc" | "desc";
    includeCoordinatorProfile: boolean;
  }) => string;
  readonly bookingDetail: (bookingId: string) => string;
  readonly bookingStats: () => string;
  readonly bookingInvoice: (bookingId: string) => string;
  readonly bookingListPattern: () => string;
  readonly bookingDetailPattern: () => string;
  readonly bookingInvoicePattern: () => string;
  readonly familyTree: (ownerId: string) => string;
  readonly familyMemberList: (
    ownerId: string,
    params: {
      search?: string | undefined;
      relation?: string | undefined;
      gender?: string | undefined;
      lifeStatus?: string | undefined;
      page: number;
      limit: number;
    },
  ) => string;
  readonly familyMemberDetail: (ownerId: string, familyMemberId: string) => string;
  readonly familyMemberListPattern: (ownerId: string) => string;
  readonly familyMemberDetailPattern: (ownerId: string) => string;
  readonly categoryList: (params: {
    searchTerm?: string | undefined;
    typeFilter?: "service" | "product" | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly categoryDetail: (categoryId: string) => string;
  readonly categoryListPattern: () => string;
  readonly categoryDetailPattern: () => string;
  readonly tierList: (params: {
    searchTerm?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly tierDetail: (tierId: string) => string;
  readonly tierListPattern: () => string;
  readonly tierDetailPattern: () => string;
  readonly subServiceComponentList: (params: {
    searchTerm?: string | undefined;
    serviceId?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly subServiceComponentDetail: (subServiceComponentId: string) => string;
  readonly subServiceComponentListPattern: () => string;
  readonly subServiceComponentDetailPattern: () => string;
  readonly bannerList: (params: {
    searchTerm?: string | undefined;
    placement?: string | undefined;
    format?: string | undefined;
    redirectType?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly bannerDetail: (bannerId: string) => string;
  readonly bannerListPattern: () => string;
  readonly bannerDetailPattern: () => string;
  readonly faqList: (params: {
    searchTerm?: string | undefined;
    faqType?: string | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly faqDetail: (faqId: string) => string;
  readonly faqListPattern: () => string;
  readonly faqDetailPattern: () => string;
  readonly couponList: (params: {
    searchTerm?: string | undefined;
    assignedUserId?: string | undefined;
    applicableOn?: string | string[] | undefined;
    limit: number;
    page: number;
    isActive?: boolean | undefined;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly couponDetail: (couponId: string) => string;
  readonly couponListPattern: () => string;
  readonly couponDetailPattern: () => string;
  readonly referralInfo: (userId: string) => string;
  readonly referralStats: (userId: string) => string;
  readonly referralHistory: (
    userId: string,
    params: {
      page: number;
      limit: number;
      searchTerm?: string | undefined;
    },
  ) => string;
  readonly referralRewardList: (params: {
    userId?: string | undefined;
    status?: string | undefined;
    searchTerm?: string | undefined;
    page: number;
    limit: number;
  }) => string;
  readonly referralHistoryPattern: (userId: string) => string;
  readonly referralRewardListPattern: () => string;
  readonly policyByType: (type: string, userType: string) => string;
  readonly policyList: (params: {
    page: number;
    limit: number;
    isActive?: boolean | undefined;
    type?: string | undefined;
    userType?: string | undefined;
  }) => string;
  readonly policyListPattern: () => string;
  readonly policyActivePattern: () => string;
  readonly reviewList: (params: {
    searchTerm?: string | undefined;
    direction?: string | undefined;
    visibility?: string | undefined;
    moderationStatus?: string | undefined;
    isDeleted?: boolean | undefined;
    rating?: number | undefined;
    reviewerId?: string | undefined;
    revieweeId?: string | undefined;
    bookingId?: string | undefined;
    limit: number;
    page: number;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly myBookingReview: (bookingId: string, userId: string) => string;
  readonly myReviewList: (params: {
    userId: string;
    searchTerm?: string | undefined;
    rating?: number | undefined;
    direction?: string | undefined;
    limit: number;
    page: number;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly coordinatorReviewList: (params: {
    coordinatorId: string;
    searchTerm?: string | undefined;
    rating?: number | undefined;
    limit: number;
    page: number;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly reviewListPattern: () => string;
  readonly myBookingReviewPattern: () => string;
  readonly myReviewListPattern: () => string;
  readonly coordinatorReviewListPattern: () => string;
  readonly userQueryMyList: (params: {
    requesterId: string;
    searchTerm?: string | undefined;
    status?: string | undefined;
    category?: string | undefined;
    limit: number;
    page: number;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly userQueryUserDetail: (queryId: string, requesterId: string) => string;
  readonly userQueryAdminList: (params: {
    searchTerm?: string | undefined;
    status?: string | undefined;
    category?: string | undefined;
    priority?: string | undefined;
    requesterType?: string | undefined;
    assignedAdminId?: string | undefined;
    requesterId?: string | undefined;
    isDeleted: boolean;
    limit: number;
    page: number;
    sortBy: string;
    sortOrder: "asc" | "desc";
  }) => string;
  readonly userQueryAdminDetail: (queryId: string) => string;
  readonly userQueryMyListPattern: () => string;
  readonly userQueryUserDetailPattern: () => string;
  readonly userQueryAdminListPattern: () => string;
  readonly userQueryAdminDetailPattern: () => string;
  readonly taxProfileList: (params: {
    search?: string | undefined;
    treatment?: string | undefined;
    isActive?: boolean | undefined;
    page: number;
    limit: number;
  }) => string;
  readonly activeTaxProfileList: () => string;
  readonly taxProfileDetail: (taxProfileId: string) => string;
  readonly taxProfileListPattern: () => string;
  readonly taxProfileDetailPattern: () => string;
  readonly chatParticipantIds: (userId: string) => string;
  readonly chatParticipantIdsPattern: () => string;
  readonly rbacPermissionList: (params: {
    module?: string | undefined;
    isActive?: boolean | undefined;
    page: number;
    limit: number;
  }) => string;
  readonly rbacPermissionDetail: (permissionId: string) => string;
  readonly rbacRoleList: (params: {
    isActive?: boolean | undefined;
    page: number;
    limit: number;
  }) => string;
  readonly rbacRoleDetail: (roleId: string) => string;
  readonly rbacUserAccess: (userId: string) => string;
  readonly rbacPermissionListPattern: () => string;
  readonly rbacPermissionDetailPattern: () => string;
  readonly rbacRoleListPattern: () => string;
  readonly rbacRoleDetailPattern: () => string;
  readonly rbacUserAccessPattern: () => string;
  readonly packageFullByCitiesPatternAll: () => string;
};
//# sourceMappingURL=cache-keys.d.ts.map
