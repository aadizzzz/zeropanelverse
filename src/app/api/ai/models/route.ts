import { NextResponse } from "next/server";
import { fetchGatewayCatalog } from "@/lib/ai-gateway";

export async function GET() {
  const catalog = await fetchGatewayCatalog();
  return NextResponse.json(catalog, {
    status: catalog.configured ? 200 : 503,
  });
}
