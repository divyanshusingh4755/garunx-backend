// Run with mongosh against the intended GarunX database. Safe to rerun.
db.emaildeliverylogs.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
db.emaildeliverylogs.createIndex({ startedAt: -1, _id: -1 });
db.emaildeliverylogs.createIndex({ status: 1, startedAt: -1 });
db.emaildeliverylogs.createIndex({ kind: 1, startedAt: -1 });
db.emaildeliverylogs.createIndex({ notificationId: 1, startedAt: -1 });
db.emaildeliverylogs.createIndex({ templateCode: 1, startedAt: -1 });
db.emaildeliverystates.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
db.notifications.createIndex({
  isDeleted: 1,
  "emailDelivery.status": 1,
  "emailDelivery.failedAt": -1,
  _id: -1,
});
db.notifications.createIndex({ isDeleted: 1, "emailDelivery.status": 1, updatedAt: 1 });
