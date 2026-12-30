import { body } from "express-validator";
// Figma form uses first/last name, email and message. Accept the original
// name/phone/details payload as well so existing clients remain compatible.
const usesFigmaForm = (requestBody) => Boolean(requestBody && ["firstName", "lastName", "message"].some(key => Object.prototype.hasOwnProperty.call(requestBody, key)));
export const homepageEnquiryValidators = [
    body("firstName").if((_value, { req }) => usesFigmaForm(req.body)).isString().trim().isLength({ min: 1, max: 50 }),
    body("lastName").if((_value, { req }) => usesFigmaForm(req.body)).isString().trim().isLength({ min: 1, max: 49 }),
    body("message").if((_value, { req }) => usesFigmaForm(req.body)).isString().trim().isLength({ min: 5, max: 2000 }),
    body("email").if((_value, { req }) => usesFigmaForm(req.body)).isString().trim().isLength({ max: 254 }).isEmail(),
    body("name").if((_value, { req }) => !usesFigmaForm(req.body)).isString().trim().isLength({ min: 2, max: 100 }),
    body("phone").if((_value, { req }) => !usesFigmaForm(req.body)).isString().trim().matches(/^\+?[0-9 ()-]{7,25}$/).custom((phone) => {
        const digits = phone.replace(/\D/g, "");
        if (digits.length < 7 || digits.length > 15)
            throw new Error("Invalid phone number");
        return true;
    }),
    body("email").if((_value, { req }) => !usesFigmaForm(req.body)).optional({ values: "falsy" }).isString().trim().isLength({ max: 254 }).isEmail(),
    body("details").if((_value, { req }) => !usesFigmaForm(req.body)).isString().trim().isLength({ min: 5, max: 2000 }),
];
//# sourceMappingURL=homepage-enquiry-validation.js.map