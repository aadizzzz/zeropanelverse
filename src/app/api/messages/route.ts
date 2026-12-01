import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { isSameOriginRequest } from "@/lib/security";
import {
  createDirectMessage,
  loadInboxSnapshot,
  loadPartnerByIdentifier,
  loadPartnersByIds,
  loadThreadMessages,
  markConversationRead,
  searchMessagePartners,
  toggleUserBlock,
} from "@/lib/messages-server";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

const markReadSchema = z.object({
  partnerId: z.number().int().positive(),
});

const blockSchema = z.object({
  action: z.enum(["block", "unblock"]),
  partnerId: z.number().int().positive(),
});

export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  const { searchParams } = new URL(req.url);
  const partnerParam = searchParams.get("with");
  const beforeIdParam = searchParams.get("beforeId");
  const partnerIdsParam = searchParams.get("partners");
  const searchQuery = (searchParams.get("search") || searchParams.get("q") || "").trim();

  try {
    if (partnerParam) {
      const partner = await loadPartnerByIdentifier(partnerParam);
      if (!partner) {
        return NextResponse.json(
          { ok: false, error: "User not found" },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      const beforeId = beforeIdParam ? Number.parseInt(beforeIdParam, 10) : undefined;
      const thread = await loadThreadMessages(user.id, partner.id, {
        markRead: !beforeId,
        beforeId: Number.isInteger(beforeId) && (beforeId ?? 0) > 0 ? beforeId : undefined,
      });

      return NextResponse.json(
        {
          ok: true,
          partner,
          messages: thread.messages,
          hasMore: thread.hasMore,
          isBlockedByMe: thread.isBlockedByMe,
          hasBlockedMe: thread.hasBlockedMe,
        },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (partnerIdsParam) {
      const ids = partnerIdsParam
        .split(",")
        .map((part) => Number.parseInt(part.trim(), 10))
        .filter((n) => Number.isInteger(n) && n > 0);
      const partners = await loadPartnersByIds(user.id, ids);
      return NextResponse.json(
        { ok: true, partners },
        { headers: NO_STORE_HEADERS }
      );
    }

    if (searchQuery) {
      const matchedUsers = await searchMessagePartners(user.id, searchQuery);
      return NextResponse.json(
        { ok: true, users: matchedUsers, allUsers: matchedUsers },
        { headers: NO_STORE_HEADERS }
      );
    }

    const inbox = await loadInboxSnapshot(user.id);
    return NextResponse.json(
      {
        ok: true,
        totalUnread: inbox.totalUnread,
        conversations: inbox.conversations,
        allUsers: inbox.allUsers,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("GET /api/messages error:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to load messages" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "Forbidden origin" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const result = await createDirectMessage(user.id, body);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status, headers: NO_STORE_HEADERS }
      );
    }
    return NextResponse.json(
      { ok: true, txid: result.txid, message: result.message },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("POST /api/messages error:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to send message" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PATCH(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "Forbidden origin" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = markReadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid partnerId" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const result = await markConversationRead(user.id, parsed.data.partnerId);
    return NextResponse.json(
      { ok: true, updatedCount: result.updatedCount, txid: result.txid },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("PATCH /api/messages error:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to update read status" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function PUT(req: NextRequest) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "Forbidden origin" },
      { status: 403, headers: NO_STORE_HEADERS }
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = blockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: "Invalid block request" },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const res = await toggleUserBlock(
      user.id,
      parsed.data.partnerId,
      parsed.data.action === "block"
    );

    return NextResponse.json(
      { ok: true, blocked: res.blocked },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err) {
    console.error("PUT /api/messages error:", err);
    return NextResponse.json(
      { ok: false, error: "Failed to update block status" },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
