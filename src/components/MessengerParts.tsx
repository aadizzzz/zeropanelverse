"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useLiveQuery } from "@neon/realtime-react";
import type { PartnerSummary, TitleCardSummary, ThreadMessageDto, ConversationSummaryDto } from "@/lib/messages-server";
import type { LiveDirectMessageRow } from "@/lib/realtime-queries";

export type PartnerInfo = PartnerSummary;
export type QuickTitle = TitleCardSummary;
export type MessageItem = ThreadMessageDto;
export type ConversationSummary = ConversationSummaryDto;

export type OptimisticMessageItem = MessageItem & {
  clientId: string;
  deliveryStatus: "sending" | "sent" | "failed";
  error?: string;
  confirmedId?: number;
};

export type SealedDirectMessageQuery = NonNullable<
  Parameters<typeof useLiveQuery<LiveDirectMessageRow>>[0]
>;

export const LEVEL_COLORS: Record<string, string> = {
  beginner: "border-emerald-500/40 text-emerald-400 bg-emerald-500/10",
  mediocre: "border-sky-500/40 text-sky-400 bg-sky-500/10",
  elite: "border-amber-500/40 text-amber-400 bg-amber-500/10",
};

export function LiveInboxSubscriber({
  sealedQuery,
  initialData,
  refreshQuery,
  onUpdate,
  onStatusChange,
}: {
  sealedQuery: SealedDirectMessageQuery;
  initialData?: readonly LiveDirectMessageRow[];
  refreshQuery: () => Promise<SealedDirectMessageQuery>;
  onUpdate: (rows: LiveDirectMessageRow[]) => void;
  onStatusChange: (status: string) => void;
}) {
  const { data, status } = useLiveQuery(sealedQuery, {
    refreshQuery,
    initialData,
  });

  useEffect(() => {
    onStatusChange(status);
  }, [status, onStatusChange]);

  useEffect(() => {
    if (Array.isArray(data)) {
      onUpdate(data);
    }
  }, [data, onUpdate]);

  return null;
}

export function LiveThreadSubscriber({
  sealedQuery,
  initialData,
  refreshQuery,
  onRows,
  onStatusChange,
  onBindAwaitTxId,
}: {
  sealedQuery: SealedDirectMessageQuery;
  initialData?: readonly LiveDirectMessageRow[];
  refreshQuery: () => Promise<SealedDirectMessageQuery>;
  onRows: (rows: LiveDirectMessageRow[]) => void;
  onStatusChange: (status: string) => void;
  onBindAwaitTxId: (
    fn: ((txid: string, timeoutMs?: number) => Promise<void>) | null
  ) => void;
}) {
  const { data, status, utils } = useLiveQuery(sealedQuery, {
    refreshQuery,
    initialData,
  });

  useEffect(() => {
    onStatusChange(status);
  }, [status, onStatusChange]);

  useEffect(() => {
    onBindAwaitTxId(utils?.awaitTxId ?? null);
    return () => {
      onBindAwaitTxId(null);
    };
  }, [utils, onBindAwaitTxId]);

  useEffect(() => {
    if (Array.isArray(data)) {
      onRows(data);
    }
  }, [data, onRows]);

  return null;
}

export function PartnerAvatar({
  partner,
  sizeClass = "h-10 w-10 text-xs",
  roundedClass = "rounded-full",
}: {
  partner: {
    displayName: string;
    avatarGlyph: string;
    avatarUrl?: string | null;
  };
  sizeClass?: string;
  roundedClass?: string;
}) {
  return (
    <span
      className={`display grid shrink-0 place-items-center overflow-hidden border border-line bg-black/60 font-bold text-paper ${sizeClass} ${roundedClass}`}
    >
      {partner.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={partner.avatarUrl}
          alt={partner.displayName}
          className="h-full w-full object-cover"
        />
      ) : (
        partner.avatarGlyph
      )}
    </span>
  );
}

export function MessageBubble({
  msg,
  isMine,
  isSequential,
  isLastOutgoing,
  activePartner,
  onRetry,
  onDismissFailed,
}: {
  msg: MessageItem & {
    clientId?: string;
    deliveryStatus?: "sending" | "sent" | "failed";
    error?: string;
  };
  isMine: boolean;
  isSequential: boolean;
  isLastOutgoing: boolean;
  activePartner: PartnerInfo;
  onRetry?: () => void;
  onDismissFailed?: () => void;
}) {
  const isSending = msg.deliveryStatus === "sending";
  const isFailed = msg.deliveryStatus === "failed";

  return (
    <div className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
      <div
        className={`flex max-w-[86%] sm:max-w-[74%] items-end gap-1.5 sm:gap-2 min-w-0 ${
          isMine ? "flex-row-reverse" : "flex-row"
        }`}
      >
        {!isMine && !isSequential && (
          <PartnerAvatar
            partner={activePartner}
            sizeClass="h-6 w-6 sm:h-7 sm:w-7 text-[9px] sm:text-[10px]"
          />
        )}
        {!isMine && isSequential && <div className="w-6 sm:w-7 shrink-0" />}

        <div
          className={`group relative min-w-0 px-3.5 py-2 sm:px-4 sm:py-2.5 text-[14px] sm:text-[13.5px] leading-relaxed ${
            isMine
              ? `rounded-2xl rounded-br-sm bg-gradient-to-r from-neutral-200 to-white text-black shadow-md font-normal ${
                  isSending ? "opacity-80" : ""
                } ${isFailed ? "ring-1 ring-red-500/80" : ""}`
              : "rounded-2xl rounded-bl-sm border border-line bg-[#161616] text-[#e0e0e0] shadow-sm"
          }`}
        >
          {msg.content ? (
            <p className="whitespace-pre-wrap break-words [overflow-wrap:anywhere]">
              {msg.content}
            </p>
          ) : null}

          {msg.titleCard ? (
            <div className="mt-2.5 overflow-hidden rounded-lg border border-line/80 bg-black/75 shadow-md">
              <div className="flex items-stretch gap-2.5 p-2 sm:p-2.5">
                <Link
                  href={`/title/${msg.titleSlug}`}
                  className="relative flex w-14 sm:w-16 shrink-0 flex-col justify-between overflow-hidden rounded border border-line/80 bg-ink-raise p-1.5 aspect-[3/4]"
                  style={{
                    borderColor: msg.titleCard.accent || "var(--color-line)",
                  }}
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-ink via-transparent to-transparent opacity-80" />
                  <div className="absolute inset-0 flex items-center justify-center opacity-30 select-none">
                    <span
                      className="display text-2xl sm:text-3xl font-bold"
                      style={{ color: msg.titleCard.accent || "#fff" }}
                    >
                      {msg.titleCard.glyph || "零"}
                    </span>
                  </div>
                  <div className="relative flex justify-between items-center text-[7px] mono text-mute">
                    <span className="uppercase">{msg.titleCard.format}</span>
                    {msg.titleCard.year ? <span>{msg.titleCard.year}</span> : null}
                  </div>
                  <div className="relative mt-auto">
                    <span
                      className="display line-clamp-1 text-[8.5px] font-bold text-paper"
                      style={{ textShadow: "0 1px 4px rgba(0,0,0,0.9)" }}
                    >
                      {msg.titleCard.name}
                    </span>
                  </div>
                </Link>

                <div className="flex flex-1 flex-col justify-between py-0.5 min-w-0">
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="mono text-[7.5px] sm:text-[8px] uppercase tracking-wider text-mute">
                        {msg.titleCard.format} recommendation
                      </span>
                      {msg.titleCard.rating ? (
                        <span
                          className="mono inline-flex items-center gap-0.5 text-[8.5px] font-bold"
                          style={{ color: msg.titleCard.accent || "#fbbf24" }}
                        >
                          <span aria-hidden="true">*</span> {msg.titleCard.rating.toFixed(1)}
                        </span>
                      ) : null}
                    </div>
                    <Link
                      href={`/title/${msg.titleSlug}`}
                      className="display block mt-1 text-xs sm:text-sm font-bold text-paper hover:underline truncate"
                    >
                      {msg.titleCard.name}
                    </Link>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-line/60 pt-1">
                    <Link
                      href={`/title/${msg.titleSlug}`}
                      className="mono inline-flex items-center gap-1 text-[8.5px] sm:text-[9px] text-paper hover:underline"
                    >
                      <span>View Title Guide</span>
                      <span>→</span>
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <div
            className={`mono mt-1 flex items-center gap-1.5 text-[7.5px] sm:text-[8px] ${
              isMine ? "justify-end text-black/65" : "justify-start text-mute"
            }`}
          >
            <span>{formatMessageTime(msg.createdAt)}</span>
            {isMine && isLastOutgoing && !isSending && !isFailed ? (
              <span>· {msg.read ? "Seen" : "Sent"}</span>
            ) : null}
            {isSending ? <span>· Sending</span> : null}
          </div>
        </div>
      </div>

      {isFailed ? (
        <div className="mt-1 flex items-center gap-2 pr-1 text-[10px] text-red-400">
          <span>{msg.error || "Not delivered"}</span>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="mono rounded border border-red-500/40 px-1.5 py-0.5 text-[9px] text-red-300 hover:bg-red-500/15"
            >
              Retry
            </button>
          ) : null}
          {onDismissFailed ? (
            <button
              type="button"
              onClick={onDismissFailed}
              className="mono text-[9px] text-mute hover:text-paper"
            >
              Dismiss
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function formatTimeAgo(dateString: string): string {
  const diff = Date.now() - new Date(dateString).getTime();
  const mins = Math.floor(diff / (1000 * 60));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

export function formatMessageTime(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function formatDateDivider(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const todayKey = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (date.toDateString() === todayKey) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}
