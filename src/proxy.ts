import { auth } from "@/lib/auth/server";

export const proxy = auth.middleware({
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

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml)$).*)",
  ],
};
