// Run in mongosh after selecting the GarunX database.
const phase2Templates = [
  {
    code: "AUTH_WELCOME",
    type: "SYSTEM",
    category: "SYSTEM",
    preferenceMode: "REQUIRED",
    title: "Welcome to GarunX",
    message: "Your account is ready. Sign in to explore services and manage your bookings.",
    emailSubject: "Welcome to GarunX",
    emailBody: "Your account is ready. Sign in to explore services and manage your bookings.",
    pushTitle: "Welcome to GarunX",
    pushMessage: "Your account is ready. Sign in to explore services and manage your bookings.",
    isActive: true,
  },
  {
    code: "AUTH_COORDINATOR_WELCOME",
    type: "SYSTEM",
    category: "SYSTEM",
    preferenceMode: "REQUIRED",
    title: "Welcome to GarunX",
    message:
      "Your coordinator profile is registered and awaiting approval. Complete your verification details in your account.",
    emailSubject: "Welcome to GarunX",
    emailBody:
      "Your coordinator profile is registered and awaiting approval. Complete your verification details in your account.",
    pushTitle: "Welcome to GarunX",
    pushMessage:
      "Your coordinator profile is registered and awaiting approval. Complete your verification details in your account.",
    isActive: true,
  },
  {
    code: "AUTH_COORDINATOR_PENDING_ADMIN",
    type: "SYSTEM",
    category: "SYSTEM",
    preferenceMode: "REQUIRED",
    title: "Coordinator approval required",
    message:
      "A new coordinator profile is awaiting review. Sign in to the admin dashboard to review it.",
    emailSubject: "Coordinator approval required",
    emailBody:
      "A new coordinator profile is awaiting review. Sign in to the admin dashboard to review it.",
    pushTitle: "Coordinator approval required",
    pushMessage:
      "A new coordinator profile is awaiting review. Sign in to the admin dashboard to review it.",
    isActive: true,
  },
  {
    code: "AUTH_ADMIN_CREATED",
    type: "SYSTEM",
    category: "SYSTEM",
    preferenceMode: "REQUIRED",
    title: "Your GarunX admin account is ready",
    message:
      "Your administrator account has been created. Contact your administrator for access instructions. Permissions must be assigned before you can access protected modules.",
    emailSubject: "Your GarunX admin account is ready",
    emailBody:
      "Your administrator account has been created. Contact your administrator for access instructions. Permissions must be assigned before you can access protected modules.",
    pushTitle: "Your GarunX admin account is ready",
    pushMessage:
      "Your administrator account has been created. Contact your administrator for access instructions. Permissions must be assigned before you can access protected modules.",
    isActive: true,
  },
  {
    code: "AUTH_ADMIN_APPLICATION_PENDING",
    type: "SYSTEM",
    category: "SYSTEM",
    preferenceMode: "REQUIRED",
    title: "Admin application awaiting review",
    message:
      "A new administrator application is awaiting review. Sign in to the admin dashboard to review it.",
    emailSubject: "Admin application awaiting review",
    emailBody:
      "A new administrator application is awaiting review. Sign in to the admin dashboard to review it.",
    pushTitle: "Admin application awaiting review",
    pushMessage:
      "A new administrator application is awaiting review. Sign in to the admin dashboard to review it.",
    isActive: true,
  },
];
printjson(
  db.notificationtemplates.bulkWrite(
    phase2Templates.map((t) => ({
      updateOne: {
        filter: { code: t.code },
        update: { $setOnInsert: { ...t, createdAt: new Date(), updatedAt: new Date() } },
        upsert: true,
      },
    })),
  ),
);
printjson(
  db.notificationtemplates
    .find({ code: { $in: phase2Templates.map((t) => t.code) } }, { code: 1, isActive: 1 })
    .toArray(),
);
