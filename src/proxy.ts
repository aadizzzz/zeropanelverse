import { NextResponse, type NextRequest } from "next/server";
import { getAuth, hasNeonAuthConfig } from "@/lib/auth/server";

let cachedMiddleware: ((request: NextRequest) => Promise<NextResponse>) | null = null;

export async function proxy(request: NextRequest) {
  if (!hasNeonAuthConfig()) {
    return NextResponse.next();
  }

  if (!cachedMiddleware) {
    cachedMiddleware = getAuth().middleware({
      loginUrl: "/login",
      publicRoutes: [
        "/",
        "/login",
        "/signup",
        "/library",
        "/timeline",
        "/panels",
        "/streaming",
        "/search",
        "/title",
        "/title/*",
        "/u",
        "/u/*",
        "/messages",
        "/api",
        "/api/*",
      ],
    });
  }

  return cachedMiddleware(request);
}

export const config = {
  matcher: [
    "/api",
    "/api/:path*",
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
};
