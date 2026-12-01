function isTransientNetworkError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { code?: string; cause?: { code?: string }; message?: string };
  const code = anyErr.cause?.code || anyErr.code || "";
  if (["ENOTFOUND", "EAI_AGAIN", "ECONNRESET", "ETIMEDOUT"].includes(code)) {
    return true;
  }
  return typeof anyErr.message === "string" && anyErr.message === "fetch failed";
}

export async function fetchWithRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  attempts = 3
): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fetch(input, init);
    } catch (err) {
      lastErr = err;
      if (i === attempts - 1 || !isTransientNetworkError(err)) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 300 * (i + 1)));
    }
  }
  throw lastErr;
}
