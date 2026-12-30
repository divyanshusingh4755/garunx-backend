// Select GarunX database. Preserve existing custom template settings. Do NOT opt users into promotional email.
const phase8Templates = [
  {
    code: "REFERRAL_COUPON_ASSIGNED",
    type: "SYSTEM",
    category: "PROMOTIONAL",
    preferenceMode: "OPTIONAL",
    title: "New coupon for you",
    message:
      "{{couponName}} has been added to your account. Use code {{couponCode}} to get {{discountText}} off. Validity: {{validityText}}.",
    emailSubject: "A coupon has been added to your GarunX account",
    emailBody: "Sign in to GarunX to review available coupons.",
    pushTitle: "New coupon for you",
    pushMessage: "Use {{couponCode}} to get {{discountText}} off.",
    isActive: true,
  },
  {
    code: "COUPON_ASSIGNED",
    type: "SYSTEM",
    category: "PROMOTIONAL",
    preferenceMode: "OPTIONAL",
    title: "New coupon for you",
    message:
      "{{couponName}} has been added to your account. Use code {{couponCode}} to get {{discountText}} off. Validity: {{validityText}}.",
    emailSubject: "A coupon has been added to your GarunX account",
    emailBody: "Sign in to GarunX to review available coupons.",
    pushTitle: "New coupon for you",
    pushMessage: "Use {{couponCode}} to get {{discountText}} off.",
    isActive: true,
  },
  {
    code: "PUBLIC_COUPON_PROMOTION",
    type: "SYSTEM",
    category: "PROMOTIONAL",
    preferenceMode: "OPTIONAL",
    title: "A GarunX coupon offer",
    message: "A coupon offer is available. Sign in to GarunX for details.",
    emailSubject: "A GarunX coupon offer",
    emailBody: "Sign in to GarunX to review available coupons.",
    pushTitle: "A GarunX coupon offer",
    pushMessage: "Sign in to GarunX for details.",
    isActive: true,
  },
];
const collection = db.getCollection("notificationtemplates");
printjson(
  collection.bulkWrite(
    phase8Templates.map((t) => ({
      updateOne: {
        filter: { code: t.code },
        update: { $setOnInsert: { ...t, createdAt: new Date(), updatedAt: new Date() } },
        upsert: true,
      },
    })),
  ),
);
for (const t of phase8Templates) {
  for (const key of ["emailSubject", "emailBody"]) {
    collection.updateOne(
      { code: t.code, $or: [{ [key]: { $exists: false } }, { [key]: null }, { [key]: "" }] },
      { $set: { [key]: t[key], updatedAt: new Date() } },
    );
  }
}
printjson(
  collection
    .find(
      { code: { $in: phase8Templates.map((t) => t.code) } },
      { code: 1, isActive: 1, category: 1, preferenceMode: 1 },
    )
    .toArray(),
);
