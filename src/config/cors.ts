import type { CorsOptions } from "cors";
import { HttpError } from "../utils/httpError.js";

export const allowedOrigins = new Set([
  "https://garunx-frontend.vercel.app",
  "https://heartfelt-gelato-d455e0.netlify.app",
  "http://localhost:3001",
]);

export const corsOptions: CorsOptions = {
  origin: (origin, callback): void => {
    console.log("========== CORS DIAGNOSTICS ==========");
    console.log("Incoming:", JSON.stringify(origin));
    console.log("Allowlist:", JSON.stringify([...allowedOrigins]));
    console.log("Exact match:", origin ? allowedOrigins.has(origin) : false);
    console.log("======================================");

    if (origin === undefined || allowedOrigins.has(origin)) {
      callback(null, true);
      return;
    }

    callback(new HttpError(403, "Origin is not allowed"));
  },

  credentials: true,

  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept"]
}
