import { createNeonAuth } from "@neon/auth/next/server";

export interface NeonEmailOtpApi {
  sendVerificationOtp(args: {
    email: string;
    type: "email-verification" | "sign-in" | "forget-password" | "change-email";
  }): Promise<{
    data: { success?: boolean } | null;
    error: { message: string; status: number; statusText: string; code: string } | null;
  }>;
  verifyEmail(args: {
    email: string;
    otp: string;
  }): Promise<{
    data: {
      status: boolean;
      token: string | null;
      user: {
        id: string;
        email: string;
        emailVerified: boolean;
        name: string;
      };
    } | null;
    error: { message: string; status: number; statusText: string; code: string } | null;
  }>;
}

type NeonAuthInstance = ReturnType<typeof createNeonAuth>;

let cachedAuth: NeonAuthInstance | null = null;

export function hasNeonAuthConfig(): boolean {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;
  return Boolean(baseUrl && cookieSecret && cookieSecret.length >= 32);
}

export function getAuth(): NeonAuthInstance {
  const baseUrl = process.env.NEON_AUTH_BASE_URL;
  const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;

  if (!baseUrl) {
    throw new Error("NEON_AUTH_BASE_URL is not configured.");
  }
  if (!cookieSecret || cookieSecret.length < 32) {
    throw new Error(
      "NEON_AUTH_COOKIE_SECRET is missing or shorter than 32 characters."
    );
  }

  if (!cachedAuth) {
    cachedAuth = createNeonAuth({
      baseUrl,
      cookies: {
        secret: cookieSecret,
      },
    });
  }
  return cachedAuth;
}

export function getEmailOtpApi(): NeonEmailOtpApi {
  return getAuth().emailOtp as unknown as NeonEmailOtpApi;
}
