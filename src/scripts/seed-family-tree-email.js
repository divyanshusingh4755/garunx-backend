// Select GarunX DB in mongosh before loading. Existing template settings and copy remain untouched.
const phase5Templates = [
  {
    "code": "FAMILY_TREE_INVITATION_RECEIVED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree invitation",
    "message": "You have a pending family tree invitation. Sign in or register with your invited contact and verify your account to review pending invitations. If you were not expecting this, ignore this email.",
    "emailSubject": "Family tree invitation",
    "emailBody": "You have a pending family tree invitation. Sign in or register with your invited contact and verify your account to review pending invitations. If you were not expecting this, ignore this email.",
    "pushTitle": "Family tree invitation",
    "pushMessage": "You have a pending family tree invitation. Sign in or register with your invited contact and verify your account to review pending invitations. If you were not expecting this, ignore this email.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_INVITATION_ACCEPTED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree invitation accepted",
    "message": "An invitation to your family tree has been accepted.",
    "emailSubject": "Family tree invitation accepted",
    "emailBody": "An invitation to your family tree has been accepted.",
    "pushTitle": "Family tree invitation accepted",
    "pushMessage": "An invitation to your family tree has been accepted.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_INVITATION_REJECTED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree invitation declined",
    "message": "An invitation to your family tree has been declined.",
    "emailSubject": "Family tree invitation declined",
    "emailBody": "An invitation to your family tree has been declined.",
    "pushTitle": "Family tree invitation declined",
    "pushMessage": "An invitation to your family tree has been declined.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_INVITATION_ACCESS_GRANTED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree access granted",
    "message": "Your invitation has been accepted and shared family tree access is available.",
    "emailSubject": "Family tree access granted",
    "emailBody": "Your invitation has been accepted and shared family tree access is available.",
    "pushTitle": "Family tree access granted",
    "pushMessage": "Your invitation has been accepted and shared family tree access is available.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_JOIN_REQUEST_RECEIVED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree join request",
    "message": "A new request to join your family tree is awaiting your review.",
    "emailSubject": "Family tree join request",
    "emailBody": "A new request to join your family tree is awaiting your review.",
    "pushTitle": "Family tree join request",
    "pushMessage": "A new request to join your family tree is awaiting your review.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_JOIN_REQUEST_SUBMITTED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree join request submitted",
    "message": "Your request to join a family tree has been submitted and is awaiting approval.",
    "emailSubject": "Family tree join request submitted",
    "emailBody": "Your request to join a family tree has been submitted and is awaiting approval.",
    "pushTitle": "Family tree join request submitted",
    "pushMessage": "Your request to join a family tree has been submitted and is awaiting approval.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_JOIN_REQUEST_APPROVED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree join request approved",
    "message": "Your join request has been approved and shared family tree access is available.",
    "emailSubject": "Family tree join request approved",
    "emailBody": "Your join request has been approved and shared family tree access is available.",
    "pushTitle": "Family tree join request approved",
    "pushMessage": "Your join request has been approved and shared family tree access is available.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_JOIN_REQUEST_REJECTED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree join request declined",
    "message": "Your request to join a family tree has been declined.",
    "emailSubject": "Family tree join request declined",
    "emailBody": "Your request to join a family tree has been declined.",
    "pushTitle": "Family tree join request declined",
    "pushMessage": "Your request to join a family tree has been declined.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_MEMBER_ADDED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree updated",
    "message": "{{fullName}} was added to your family tree by {{actorLabel}}{{bookingContext}}.",
    "emailSubject": "Family tree updated",
    "emailBody": "A member was added to your family tree.",
    "pushTitle": "Family tree updated",
    "pushMessage": "{{fullName}} was added to your family tree.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_MEMBER_UPDATED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family tree updated",
    "message": "{{fullName}} was updated by {{actorLabel}}{{bookingContext}}. Updated fields: {{changedFields}}.",
    "emailSubject": "Family tree updated",
    "emailBody": "A member's details were updated in your family tree.",
    "pushTitle": "Family member updated",
    "pushMessage": "{{fullName}} was updated in your family tree.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_MEMBER_DELETED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family member removed",
    "message": "{{fullName}} was removed from your family tree by {{actorLabel}}{{bookingContext}}. Reason: {{reason}}.",
    "emailSubject": "Family member removed",
    "emailBody": "A member was removed from your family tree.",
    "pushTitle": "Family member removed",
    "pushMessage": "{{fullName}} was removed from your family tree.",
    "isActive": true
  },
  {
    "code": "FAMILY_TREE_MEMBER_RESTORED",
    "type": "SYSTEM",
    "category": "SYSTEM",
    "preferenceMode": "REQUIRED",
    "title": "Family member restored",
    "message": "{{fullName}} was restored to your family tree by {{actorLabel}}{{bookingContext}}.",
    "emailSubject": "Family member restored",
    "emailBody": "A member was restored to your family tree.",
    "pushTitle": "Family member restored",
    "pushMessage": "{{fullName}} was restored to your family tree.",
    "isActive": true
  }
];

const collection = db.getCollection("notificationtemplates");
printjson(collection.bulkWrite(phase5Templates.map(t=>({updateOne:{filter:{code:t.code},update:{$setOnInsert:{...t,createdAt:new Date(),updatedAt:new Date()}},upsert:true}}))));
for (const t of phase5Templates) {
  for (const key of ["emailSubject","emailBody"]) {
    collection.updateOne({code:t.code,$or:[{[key]:{$exists:false}},{[key]:null},{[key]:""}]},{$set:{[key]:t[key],updatedAt:new Date()}});
  }
}
printjson(collection.find({code:{$in:phase5Templates.map(t=>t.code)}},{code:1,isActive:1,preferenceMode:1,emailSubject:1}).toArray());
