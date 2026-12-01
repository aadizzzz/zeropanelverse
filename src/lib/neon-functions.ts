import { setDefaultResultOrder } from "node:dns";
import { functionBaseUrl } from "@neon/env";
import { fetchWithRetry } from "@/lib/net";

setDefaultResultOrder("ipv4first");

export function hasNeonFunctionsConfig(): boolean {
  return Boolean(
    process.env.NEON_BRANCH_ID && process.env.NEON_FUNCTION_HOST_SUFFIX
  );
}

export function getHelloFunctionUrl(): string {
  return functionBaseUrl("hello");
}

export function getArchiveFunctionUrl(): string {
  return functionBaseUrl("archive");
}

export async function probeFunctionEndpoint(
  slug: string,
  path = "/"
): Promise<{
  slug: string;
  url: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  body?: string;
  error?: string;
}> {
  if (!hasNeonFunctionsConfig()) {
    return {
      slug,
      url: "",
      ok: false,
      status: 0,
      latencyMs: 0,
      error: "NEON_BRANCH_ID or NEON_FUNCTION_HOST_SUFFIX is missing",
    };
  }

  const base = functionBaseUrl(slug).replace(/\/$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const target = `${base}${normalizedPath}`;
  const started = Date.now();

  try {
    const res = await fetchWithRetry(target, {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    return {
      slug,
      url: target,
      ok: res.ok,
      status: res.status,
      latencyMs: Date.now() - started,
      body: text.slice(0, 300),
    };
  } catch (err) {
    return {
      slug,
      url: target,
      ok: false,
      status: 0,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : "Function request failed",
    };
  }
}
