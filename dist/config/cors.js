import { HttpError } from "../utils/httpError.js";
export const allowedOrigins = new Set([
    "https://garunx-frontend.vercel.app",
    "https://heartfelt-gelato-d455e0.netlify.app",
    "http://localhost:3001",
]);
// Log the active configuration when the backend starts.
console.log("[CORS] Configuration loaded: v2");
console.log("[CORS] Allowed origins:", [...allowedOrigins]);
export const corsOptions = {
    origin: (origin, callback) => {
        console.log("[CORS] Incoming origin:", JSON.stringify(origin));
        if (origin === undefined || allowedOrigins.has(origin)) {
            console.log("[CORS] Origin allowed:", origin);
            callback(null, true);
            return;
        }
        console.warn("[CORS] Origin rejected:", origin);
        console.warn("[CORS] Allowed origins:", [...allowedOrigins]);
        callback(new HttpError(403, "Origin is not allowed"));
    },
    credentials: true,
    methods: [
        "GET",
        "POST",
        "PUT",
        "PATCH",
        "DELETE",
        "OPTIONS",
    ],
    allowedHeaders: [
        "Content-Type",
        "Authorization",
        "X-Requested-With",
        "Accept",
    ],
    optionsSuccessStatus: 204,
};
//# sourceMappingURL=cors.js.map