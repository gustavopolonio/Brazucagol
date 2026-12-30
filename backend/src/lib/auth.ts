import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { db } from "@/lib/drizzle";
import { env } from "@/env";
import { loginPageUrl } from "@/lib/loginFailure";
import { schema } from "@/db/schema";
import { CLIENT_IP_ADDRESS_HEADER } from "@/lib/clientIpAddress";

export const auth = betterAuth({
  baseURL: env.BETTER_AUTH_URL,
  user: {
    additionalFields: {
      hasPlayer: {
        type: "boolean",
        required: true,
        defaultValue: false,
        input: false,
      },
      role: {
        type: "string",
        required: true,
        defaultValue: "user",
        input: false,
      },
    },
  },
  trustedOrigins: [env.CLIENT_URL],
  onAPIError: {
    errorURL: loginPageUrl,
  },
  hooks: {
    // The request cannot choose where a login that fails ends.
    before: createAuthMiddleware(async ({ body }) => {
      if (typeof body === "object" && body !== null && "errorCallbackURL" in body) {
        return { context: { body: { errorCallbackURL: loginPageUrl } } };
      }
    }),
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
    usePlural: true,
  }),
  advanced: {
    database: {
      generateId: "uuid",
    },
    ipAddress: {
      ipAddressHeaders: [CLIENT_IP_ADDRESS_HEADER],
    },
  },
  rateLimit: {
    // Better Auth reads NODE_ENV by itself and does not limit when it is missing, but here that is production
    enabled: env.NODE_ENV === "production",
  },
  socialProviders: {
    google: {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    },
  },
});
