import { NextResponse } from "next/server";
import { fetchGatewayCatalog, isAllowedAiModel } from "@/lib/ai-gateway";

export async function GET() {
  const catalog = await fetchGatewayCatalog();
  const safeModels = catalog.models
    .filter((m) => isAllowedAiModel(m.id))
    .map((m) => ({
      id: m.id,
      provider: m.provider,
      enabled: m.enabled,
    }));

  return NextResponse.json(
    {
      configured: catalog.configured,
      ok: catalog.ok,
      totalModels: safeModels.length,
      enabledModels: safeModels.filter((m) => m.enabled).length,
      unavailableReason: catalog.unavailableReason ? "unavailable" : null,
      models: safeModels,
    },
    {
      status: catalog.configured ? 200 : 503,
    }
  );
}
