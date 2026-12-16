import type { CorsOptions } from "cors";
import { HttpError } from "../utils/httpError.js";

export const allowedOrigins = new Set<string>([
  "https://garunx-frontend.vercel.app",
  "https://heartfelt-gelato-d455e0.netlify.app",
  "http://localhost:3001",
]);

export const corsOptions: CorsOptions = {
  origin: (origin, callback): void => {

    if (origin === undefined || allowedOrigins.has(origin)) {
      console.log("[CORS] Origin allowed:", origin);
      callback(null, true);
      return;
    }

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