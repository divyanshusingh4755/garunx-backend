import { query } from "express-validator";

export const optionalSearchValidation = (
    field: string = "searchTerm",
    maxLength: number = 100
) => {
    return query(field)
        .optional()
        .custom((value, { req }) => {
            if (
                typeof value !== "string" ||
                typeof req.query?.[field] !== "string"
            ) {
                throw new Error(
                    `${field} must be a single string`
                );
            }

            return true;
        })
        .bail()
        .trim()
        .isLength({
            max: maxLength,
        })
        .withMessage(
            `${field} cannot exceed ${maxLength} characters`
        );
};