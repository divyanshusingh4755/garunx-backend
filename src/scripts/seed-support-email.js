// Select GarunX database in mongosh. Preserve existing template settings and copy.
const phase7Templates = [
  {
    "code": "QUERY_ADMIN_REPLIED",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "Support replied",
    "message": "You have a new reply on query {{queryReference}} \u2014 {{subject}}.",
    "emailSubject": "Support replied",
    "emailBody": "Support has replied to your query. Sign in to GarunX to read the response.",
    "pushTitle": "Support replied",
    "pushMessage": "You have a new reply on {{queryReference}}.",
    "isActive": true
  },
  {
    "code": "QUERY_REQUESTER_REPLIED",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "New query reply",
    "message": "A requester replied to {{queryReference}} \u2014 {{subject}}.",
    "emailSubject": "New support query reply",
    "emailBody": "A requester has replied to a query assigned to you. Open the authorized GarunX dashboard.",
    "pushTitle": "New query reply",
    "pushMessage": "New reply received on {{queryReference}}.",
    "isActive": true
  },
  {
    "code": "QUERY_ASSIGNED",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "Query assigned",
    "message": "Query {{queryReference}} \u2014 {{subject}} has been assigned to you.",
    "emailSubject": "Support query assigned",
    "emailBody": "A support query has been assigned to you. Open the authorized GarunX dashboard.",
    "pushTitle": "Query assigned",
    "pushMessage": "{{queryReference}} has been assigned to you.",
    "isActive": true
  },
  {
    "code": "QUERY_RESOLVED",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "Query resolved",
    "message": "Your query {{queryReference}} \u2014 {{subject}} has been marked as resolved.",
    "emailSubject": "Support query resolved",
    "emailBody": "Your support query has been marked resolved. Sign in to GarunX to review its status.",
    "pushTitle": "Query resolved",
    "pushMessage": "{{queryReference}} has been resolved.",
    "isActive": true
  },
  {
    "code": "QUERY_REJECTED",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "Query rejected",
    "message": "Your query {{queryReference}} \u2014 {{subject}} was rejected. Reason: {{reason}}.",
    "emailSubject": "Support query rejected",
    "emailBody": "Your support query has been rejected. Sign in to GarunX to review the available details.",
    "pushTitle": "Query rejected",
    "pushMessage": "{{queryReference}} was rejected.",
    "isActive": true
  },
  {
    "code": "QUERY_REOPENED",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "Query reopened",
    "message": "Your query {{queryReference}} \u2014 {{subject}} has been reopened and is being reviewed again.",
    "emailSubject": "Support query reopened",
    "emailBody": "Your support query has been reopened. Sign in to GarunX to review its status.",
    "pushTitle": "Query reopened",
    "pushMessage": "{{queryReference}} has been reopened.",
    "isActive": true
  },
  {
    "code": "QUERY_DELETED",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "Query removed",
    "message": "Your query {{queryReference}} \u2014 {{subject}} was removed by support. Reason: {{reason}}.",
    "emailSubject": "Support query removed",
    "emailBody": "Your support query has been removed. Contact GarunX support if you have questions.",
    "pushTitle": "Query removed",
    "pushMessage": "{{queryReference}} was removed by support.",
    "isActive": true
  },
  {
    "code": "QUERY_CREATED",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "Support query received",
    "message": "Your support query has been received. Sign in to GarunX to review the conversation.",
    "emailSubject": "Support query received",
    "emailBody": "Your support query has been received. Sign in to GarunX to review the conversation.",
    "pushTitle": "Support query received",
    "pushMessage": "Your support query has been received. Sign in to GarunX to review the conversation.",
    "isActive": true
  },
  {
    "code": "QUERY_NEW_ADMIN",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "New support query",
    "message": "A new unassigned support query is awaiting review. Open the authorized GarunX dashboard.",
    "emailSubject": "New support query",
    "emailBody": "A new unassigned support query is awaiting review. Open the authorized GarunX dashboard.",
    "pushTitle": "New support query",
    "pushMessage": "A new unassigned support query is awaiting review. Open the authorized GarunX dashboard.",
    "isActive": true
  },
  {
    "code": "QUERY_UNASSIGNED_REPLY",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "Support query awaiting review",
    "message": "An unassigned support query has a new requester reply. Open the authorized GarunX dashboard.",
    "emailSubject": "Support query awaiting review",
    "emailBody": "An unassigned support query has a new requester reply. Open the authorized GarunX dashboard.",
    "pushTitle": "Support query awaiting review",
    "pushMessage": "An unassigned support query has a new requester reply. Open the authorized GarunX dashboard.",
    "isActive": true
  },
  {
    "code": "QUERY_IN_PROGRESS",
    "type": "QUERY",
    "category": "QUERY",
    "preferenceMode": "REQUIRED",
    "title": "Support query in progress",
    "message": "Your support query is being reviewed. Sign in to GarunX to check its latest status.",
    "emailSubject": "Support query in progress",
    "emailBody": "Your support query is being reviewed. Sign in to GarunX to check its latest status.",
    "pushTitle": "Support query in progress",
    "pushMessage": "Your support query is being reviewed. Sign in to GarunX to check its latest status.",
    "isActive": true
  },
  {
    "code": "REVIEW_RECEIVED",
    "type": "REVIEW",
    "category": "REVIEW",
    "preferenceMode": "OPTIONAL",
    "title": "New review received",
    "message": "You received a {{rating}}-star review for booking {{bookingReference}}.",
    "emailSubject": "New review received",
    "emailBody": "You have received a review. Sign in to GarunX to view the available details.",
    "pushTitle": "New review received",
    "pushMessage": "You received a {{rating}}-star review for {{bookingReference}}.",
    "isActive": true
  },
  {
    "code": "REVIEW_REMOVED_BY_ADMIN",
    "type": "REVIEW",
    "category": "REVIEW",
    "preferenceMode": "REQUIRED",
    "title": "Review removed",
    "message": "Your review for booking {{bookingReference}} was removed by an administrator. Reason: {{reason}}.",
    "emailSubject": "Review removed",
    "emailBody": "Your review has been removed by an administrator. Contact GarunX support if you have questions.",
    "pushTitle": "Review removed",
    "pushMessage": "Your review for {{bookingReference}} was removed by an administrator.",
    "isActive": true
  },
  {
    "code": "REVIEW_HIDDEN",
    "type": "REVIEW",
    "category": "REVIEW",
    "preferenceMode": "REQUIRED",
    "title": "Review hidden",
    "message": "Your review is no longer publicly visible. Sign in to GarunX to review its status.",
    "emailSubject": "Review hidden",
    "emailBody": "Your review is no longer publicly visible. Sign in to GarunX to review its status.",
    "pushTitle": "Review hidden",
    "pushMessage": "Your review is no longer publicly visible. Sign in to GarunX to review its status.",
    "isActive": true
  },
  {
    "code": "REVIEW_UNPUBLISHED",
    "type": "REVIEW",
    "category": "REVIEW",
    "preferenceMode": "REQUIRED",
    "title": "Review unpublished",
    "message": "Your review has been unpublished. Sign in to GarunX to review its status.",
    "emailSubject": "Review unpublished",
    "emailBody": "Your review has been unpublished. Sign in to GarunX to review its status.",
    "pushTitle": "Review unpublished",
    "pushMessage": "Your review has been unpublished. Sign in to GarunX to review its status.",
    "isActive": true
  },
  {
    "code": "REVIEW_PUBLISHED",
    "type": "REVIEW",
    "category": "REVIEW",
    "preferenceMode": "REQUIRED",
    "title": "Review published",
    "message": "Your review has been published again. Sign in to GarunX to review its status.",
    "emailSubject": "Review published",
    "emailBody": "Your review has been published again. Sign in to GarunX to review its status.",
    "pushTitle": "Review published",
    "pushMessage": "Your review has been published again. Sign in to GarunX to review its status.",
    "isActive": true
  }
];
const collection = db.getCollection("notificationtemplates");
printjson(collection.bulkWrite(phase7Templates.map(t=>({updateOne:{filter:{code:t.code},update:{$setOnInsert:{...t,createdAt:new Date(),updatedAt:new Date()}},upsert:true}}))));
for (const t of phase7Templates) {
  for (const key of ["emailSubject","emailBody"]) {
    collection.updateOne({code:t.code,$or:[{[key]:{$exists:false}},{[key]:null},{[key]:""}]},{$set:{[key]:t[key],updatedAt:new Date()}});
  }
}
printjson(collection.find({code:{$in:phase7Templates.map(t=>t.code)}},{code:1,isActive:1,emailSubject:1,preferenceMode:1}).toArray());
