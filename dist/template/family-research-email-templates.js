import { RESEARCH_EMAIL_TEMPLATES } from "../utils/familyResearchEmail.js";
export const FAMILY_RESEARCH_EMAIL_TEMPLATES = Object.entries(RESEARCH_EMAIL_TEMPLATES).map(
  ([code, t]) => ({
    code,
    type: t.category,
    category: t.category,
    preferenceMode: "REQUIRED",
    title: t.title,
    message: t.body,
    emailSubject: t.title,
    emailBody: t.body,
    pushTitle: t.title,
    pushMessage: t.body,
    isActive: true,
  }),
);
//# sourceMappingURL=family-research-email-templates.js.map
