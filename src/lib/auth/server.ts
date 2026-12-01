import { createNeonAuth } from "@neon/auth/next/server";

const baseUrl = process.env.NEON_AUTH_BASE_URL;
const cookieSecret = process.env.NEON_AUTH_COOKIE_SECRET;

if (!baseUrl) {
  throw new Error("NEON_AUTH_BASE_URL is not configured.");
}
if (!cookieSecret) {
  throw new Error("NEON_AUTH_COOKIE_SECRET is not configured.");
}

export const auth = createNeonAuth({
  baseUrl,
  cookies: {
    secret: cookieSecret,
  },
});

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

export const emailOtpApi = auth.emailOtp as unknown as NeonEmailOtpApi;
