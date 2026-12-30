import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { db } from "@/lib/db";
import { getFeatureAvailability, getServerEnv } from "@/lib/env";
import { logger } from "@/lib/logging";
import { ensureUserBootstrapped } from "@/domains/identity/service";

function buildTrustedOrigins(env: ReturnType<typeof getServerEnv>): string[] {
  const origins = new Set<string>();
  if (env.NEXT_PUBLIC_APP_URL) origins.add(env.NEXT_PUBLIC_APP_URL);
  if (env.AUTH_URL) origins.add(env.AUTH_URL);
  if (env.NODE_ENV !== "production") {
    origins.add("http://localhost:3000");
    origins.add("http://127.0.0.1:3000");
    origins.add("http://localhost:3011");
    origins.add("http://127.0.0.1:3011");
  }
  return [...origins];
}

function createAuthInstance() {
  const env = getServerEnv();
  const availability = getFeatureAvailability(env);
  const baseURL = env.AUTH_URL || env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  const socialProviders: NonNullable<Parameters<typeof betterAuth>[0]["socialProviders"]> = {};
  if (availability.oauthProviders.google) {
    socialProviders.google = {
      clientId: env.GOOGLE_AUTH_CLIENT_ID,
      clientSecret: env.GOOGLE_AUTH_CLIENT_SECRET,
    };
  }
  if (availability.oauthProviders.microsoft) {
    socialProviders.microsoft = {
      clientId: env.MICROSOFT_AUTH_CLIENT_ID,
      clientSecret: env.MICROSOFT_AUTH_CLIENT_SECRET,
    };
  }

  return betterAuth({
    appName: "NEXUS",
    baseURL,
    secret: env.AUTH_SECRET || "dev-only-unconfigured-secret-change-in-env-32",
    trustedOrigins: buildTrustedOrigins(env),
    database: prismaAdapter(db, {
      provider: "postgresql",
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      requireEmailVerification: false,
      async sendResetPassword({ user, url }) {
        // Honest dev-only delivery log when no email provider is configured.
        // In production, wire the email provider adapter before enabling password reset delivery.
        if (availability.emailConfigured) {
          logger.info("Password reset requested (email adapter hook pending Phase C3)", {
            userId: user.id,
          });
          return;
        }
        if (env.NODE_ENV !== "production") {
          logger.info("Password reset link generated (development only — email not configured)", {
            userId: user.id,
            resetUrl: url,
          });
        } else {
          logger.warn("Password reset requested but email delivery provider is not configured", {
            userId: user.id,
          });
        }
      },
    },
    socialProviders,
    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // refresh daily
      // Disabled so session revocation takes effect immediately (per spec 18 §2).
      cookieCache: {
        enabled: false,
      },
    },
    rateLimit: {
      enabled: true,
      window: 60,
      max: 20,
    },
    advanced: {
      // Enforce Secure cookies on all HTTPS origins and production HTTPS deployments.
      useSecureCookies: baseURL.startsWith("https://"),
    },
    databaseHooks: {
      user: {
        create: {
          after: async (user) => {
            await ensureUserBootstrapped({
              userId: user.id,
              name: user.name,
              email: user.email,
            });
          },
        },
      },
    },
    plugins: [nextCookies()],
  });
}

type AuthInstance = ReturnType<typeof createAuthInstance>;

const globalForAuth = globalThis as unknown as {
  nexusAuth: AuthInstance | undefined;
};

export function getAuth(): AuthInstance {
  if (!globalForAuth.nexusAuth) {
    globalForAuth.nexusAuth = createAuthInstance();
  }
  return globalForAuth.nexusAuth;
}

export const auth = new Proxy({} as AuthInstance, {
  get(_target, prop) {
    const instance = getAuth();
    const value = Reflect.get(instance, prop);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export { buildTrustedOrigins };
