import { setDefaultResultOrder } from "node:dns";
import { createNeon, type NeonChatModelId } from "@neon/ai-sdk-provider";
import { generateText } from "ai";
import type { ExperienceLevel } from "@/db/schema";
import { fetchWithRetry } from "@/lib/net";

setDefaultResultOrder("ipv4first");

let cachedGateway: ReturnType<typeof createNeon> | null = null;

function getNeonGateway() {
  if (!cachedGateway) {
    cachedGateway = createNeon({
      fetch: fetchWithRetry,
    });
  }
  return cachedGateway;
}

export const DEFAULT_AI_MODEL = "openai/gpt-4o-mini";

export interface GatewayModelSummary {
  id: string;
  provider?: string;
  enabled: boolean;
  unavailableReason?: string;
  recoveryUrl?: string;
}

export interface GatewayCatalogResult {
  configured: boolean;
  ok: boolean;
  totalModels: number;
  enabledModels: number;
  unavailableReason: string | null;
  recoveryUrl: string | null;
  models: GatewayModelSummary[];
  error?: string;
}

export interface AskTitleAIInput {
  titleName: string;
  titleSlug: string;
  question: string;
  level: ExperienceLevel;
  contextSummary: string;
  modelId?: string;
}

export interface AskTitleAIResult {
  ok: boolean;
  model: string;
  answer?: string;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  };
  code?: string;
  error?: string;
  recoveryUrl?: string;
  status: number;
}

export function hasAiGatewayConfig(): boolean {
  return Boolean(
    process.env.NEON_AI_GATEWAY_BASE_URL && process.env.NEON_AI_GATEWAY_TOKEN
  );
}

export async function fetchGatewayCatalog(): Promise<GatewayCatalogResult> {
  if (!hasAiGatewayConfig()) {
    return {
      configured: false,
      ok: false,
      totalModels: 0,
      enabledModels: 0,
      unavailableReason: "not_configured",
      recoveryUrl: null,
      models: [],
      error: "NEON_AI_GATEWAY_BASE_URL or NEON_AI_GATEWAY_TOKEN is missing.",
    };
  }

  try {
    const baseUrl = process.env.NEON_AI_GATEWAY_BASE_URL!.replace(/\/$/, "");
    const res = await fetchWithRetry(`${baseUrl}/v1/models`, {
      headers: {
        Authorization: `Bearer ${process.env.NEON_AI_GATEWAY_TOKEN!}`,
      },
      cache: "no-store",
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      return {
        configured: true,
        ok: false,
        totalModels: 0,
        enabledModels: 0,
        unavailableReason: `http_${res.status}`,
        recoveryUrl: null,
        models: [],
        error: body || `AI Gateway returned HTTP ${res.status}`,
      };
    }

    const json = (await res.json()) as {
      data?: Array<{
        id?: string;
        owned_by?: string;
        enabled?: boolean;
        unavailable_reason?: string;
        recovery_url?: string;
      }>;
    };

    const raw = Array.isArray(json.data) ? json.data : [];
    const models: GatewayModelSummary[] = raw
      .filter((m): m is { id: string } & typeof m => typeof m.id === "string")
      .map((m) => ({
        id: m.id,
        provider: m.owned_by,
        enabled: Boolean(m.enabled),
        unavailableReason: m.unavailable_reason,
        recoveryUrl: m.recovery_url,
      }));

    const enabledModels = models.filter((m) => m.enabled).length;
    const firstBlocked = models.find((m) => !m.enabled);

    return {
      configured: true,
      ok: true,
      totalModels: models.length,
      enabledModels,
      unavailableReason:
        enabledModels === 0 ? firstBlocked?.unavailableReason ?? null : null,
      recoveryUrl:
        enabledModels === 0 ? firstBlocked?.recoveryUrl ?? null : null,
      models,
    };
  } catch (err) {
    return {
      configured: true,
      ok: false,
      totalModels: 0,
      enabledModels: 0,
      unavailableReason: "network_error",
      recoveryUrl: null,
      models: [],
      error: err instanceof Error ? err.message : "Failed to query AI Gateway",
    };
  }
}

function lensInstruction(level: ExperienceLevel): string {
  if (level === "beginner") {
    return "STRICT ZERO-SPOILER MODE (Beginner Lens): Answer using only premise, tone, watch order entry points, and spoiler-free lore. Never reveal deaths, betrayals, late-arc twists, or manga-only developments.";
  }
  if (level === "mediocre") {
    return "ANIME-SAFE MODE (Mediocre Lens): Discuss aired anime arcs and established character dynamics cleanly, while avoiding unadapted manga/novel spoilers.";
  }
  return "FULL ARCHIVE MODE (Elite Lens): Discuss full cross-media chronology, canon routes, manga adaptations, and thematic parallels accurately.";
}

export async function askTitleAI(input: AskTitleAIInput): Promise<AskTitleAIResult> {
  if (!hasAiGatewayConfig()) {
    return {
      ok: false,
      model: input.modelId || DEFAULT_AI_MODEL,
      code: "not_configured",
      error: "Neon AI Gateway is not configured in environment variables.",
      status: 503,
    };
  }

  const model = (input.modelId || DEFAULT_AI_MODEL).trim();

  try {
    const result = await generateText({
      model: getNeonGateway()(model as NeonChatModelId),
      system: [
        "You are the ZeroPanelVerse Archive Guide, a concise and rigorous anime & manga reference assistant.",
        lensInstruction(input.level),
        `Active title: ${input.titleName} (${input.titleSlug}).`,
        "Ground your response in the supplied archive context and keep your answer under 220 words.",
      ].join("\n"),
      prompt: `Archive context:\n${input.contextSummary}\n\nReader question: ${input.question}`,
    });

    return {
      ok: true,
      model,
      answer: result.text,
      usage: {
        inputTokens: result.usage?.inputTokens,
        outputTokens: result.usage?.outputTokens,
        totalTokens: result.usage?.totalTokens,
      },
      status: 200,
    };
  } catch (err: unknown) {
    const anyErr = err as {
      statusCode?: number;
      status?: number;
      responseBody?: string;
      message?: string;
      data?: { error?: { message?: string; code?: string } };
    };
    const rawMsg =
      anyErr?.data?.error?.message ||
      anyErr?.message ||
      "Neon AI Gateway completion failed.";
    const statusCode = anyErr?.statusCode ?? anyErr?.status ?? 502;
    const responseBody = typeof anyErr?.responseBody === "string" ? anyErr.responseBody : "";
    const combined = `${rawMsg} ${responseBody}`;
    const isBillingBlocked =
      statusCode === 402 ||
      statusCode === 403 ||
      combined.includes("paid_plan_required") ||
      combined.includes("insufficient_quota") ||
      combined.includes("credits");

    const urlMatch = combined.match(/https:\/\/console\.neon\.tech[^\s"']+/);

    return {
      ok: false,
      model,
      code: isBillingBlocked ? "paid_plan_required" : "ai_gateway_error",
      error: isBillingBlocked
        ? "Neon AI Gateway requires a paid plan or prepaid AI credits on this organization before executing model completions."
        : rawMsg,
      recoveryUrl:
        urlMatch?.[0] ??
        "https://console.neon.tech/app/org-sweet-scene-15930457/billing",
      status: isBillingBlocked ? 402 : statusCode,
    };
  }
}
