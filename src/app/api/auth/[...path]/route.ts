import { NextResponse } from "next/server";
import { getAuth, hasNeonAuthConfig } from "@/lib/auth/server";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

type AuthMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

async function dispatch(
  method: AuthMethod,
  request: Request,
  context: RouteContext
): Promise<Response> {
  if (!hasNeonAuthConfig()) {
    return NextResponse.json(
      { error: "Neon Auth is not configured in environment variables." },
      { status: 503 }
    );
  }
  const handlers = getAuth().handler();
  return handlers[method](request, context);
}

export const GET = (request: Request, context: RouteContext) =>
  dispatch("GET", request, context);
export const POST = (request: Request, context: RouteContext) =>
  dispatch("POST", request, context);
export const PUT = (request: Request, context: RouteContext) =>
  dispatch("PUT", request, context);
export const DELETE = (request: Request, context: RouteContext) =>
  dispatch("DELETE", request, context);
export const PATCH = (request: Request, context: RouteContext) =>
  dispatch("PATCH", request, context);
