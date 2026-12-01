"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { MessageSquare, Search, X } from "lucide-react";
import { DmPlaneIcon, PictureFrameIcon } from "@/components/icons/ZeroIcons";
import type { PublicSelfUser } from "@/lib/auth";
import type { LiveDirectMessageRow } from "@/lib/realtime-queries";
import {
  formatDateDivider,
  formatTimeAgo,
  LEVEL_COLORS,
  LiveInboxSubscriber,
  LiveThreadSubscriber,
  MessageBubble,
  PartnerAvatar,
  type ConversationSummary,
  type MessageItem,
  type OptimisticMessageItem,
  type PartnerInfo,
  type QuickTitle,
  type SealedDirectMessageQuery,
} from "@/components/MessengerParts";

type ThreadSealCacheEntry = {
  partnerId: number;
  query: SealedDirectMessageQuery;
};

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function sortMessagesChronological<T extends { createdAt: string; id: number }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const tDiff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    return tDiff !== 0 ? tDiff : a.id - b.id;
  });
}

function deriveInboxConversations(
  rows: LiveDirectMessageRow[],
  currentUserId: number,
  partnerMap: Map<number, PartnerInfo>,
  activePartnerId: number | null
): { conversations: ConversationSummary[]; missingIds: number[] } {
  const lastMsgByPartner = new Map<number, LiveDirectMessageRow>();
  const unreadByPartner = new Map<number, number>();
  const missingIds: number[] = [];

  for (const row of rows) {
    const partnerId = row.sender_id === currentUserId ? row.receiver_id : row.sender_id;
    if (partnerId === currentUserId) continue;

    const existing = lastMsgByPartner.get(partnerId);
    if (!existing) {
      lastMsgByPartner.set(partnerId, row);
    } else {
      const rowTime = new Date(toIsoString(row.created_at)).getTime();
      const existingTime = new Date(toIsoString(existing.created_at)).getTime();
      if (rowTime > existingTime || (rowTime === existingTime && row.id > existing.id)) {
        lastMsgByPartner.set(partnerId, row);
      }
    }
    if (row.receiver_id === currentUserId && !row.read && activePartnerId !== partnerId) {
      unreadByPartner.set(partnerId, (unreadByPartner.get(partnerId) ?? 0) + 1);
    }
  }

  const conversations: ConversationSummary[] = [];
  for (const [partnerId, lastMsg] of lastMsgByPartner.entries()) {
    const partner = partnerMap.get(partnerId);
    if (!partner) {
      missingIds.push(partnerId);
      continue;
    }
    conversations.push({
      partner,
      lastMessage:
        lastMsg.content || (lastMsg.title_slug ? `Recommended: ${lastMsg.title_slug}` : ""),
      lastMessageAt: toIsoString(lastMsg.created_at),
      isOutgoing: lastMsg.sender_id === currentUserId,
      unreadCount: unreadByPartner.get(partnerId) ?? 0,
    });
  }

  conversations.sort(
    (a, b) => new Date(b.lastMessageAt).getTime() - new Date(a.lastMessageAt).getTime()
  );

  return { conversations, missingIds };
}

export function Messenger({
  currentUser,
  initialWithUsername,
  availableTitles,
  realtimeEnabled = false,
  initialSealedInbox = null,
  initialSealedThread = null,
  initialPartner = null,
  initialConversations = [],
  initialUsers = [],
  initialMessages = [],
  initialHasMore = false,
  initialIsBlockedByMe = false,
  initialHasBlockedMe = false,
  initialInboxLiveRows = null,
  initialThreadLiveRows = null,
}: {
  currentUser: PublicSelfUser;
  initialWithUsername?: string;
  availableTitles: QuickTitle[];
  realtimeEnabled?: boolean;
  initialSealedInbox?: unknown;
  initialSealedThread?: unknown;
  initialPartner?: PartnerInfo | null;
  initialConversations?: ConversationSummary[];
  initialUsers?: PartnerInfo[];
  initialMessages?: MessageItem[];
  initialHasMore?: boolean;
  initialIsBlockedByMe?: boolean;
  initialHasBlockedMe?: boolean;
  initialInboxLiveRows?: LiveDirectMessageRow[] | null;
  initialThreadLiveRows?: LiveDirectMessageRow[] | null;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const targetUsername = searchParams.get("with") || initialWithUsername || null;

  const [conversations, setConversations] = useState<ConversationSummary[]>(initialConversations);
  const [allUsers, setAllUsers] = useState<PartnerInfo[]>(() => {
    const map = new Map<number, PartnerInfo>();
    for (const u of initialUsers) map.set(u.id, u);
    if (initialPartner) map.set(initialPartner.id, initialPartner);
    for (const c of initialConversations) map.set(c.partner.id, c.partner);
    return Array.from(map.values());
  });
  const [serverSearchResults, setServerSearchResults] = useState<PartnerInfo[]>([]);
  const [isSearchingUsers, setIsSearchingUsers] = useState(false);
  const [activePartner, setActivePartner] = useState<PartnerInfo | null>(initialPartner);
  const [messages, setMessages] = useState<MessageItem[]>(initialMessages);
  const [pendingMessages, setPendingMessages] = useState<OptimisticMessageItem[]>([]);
  const [inputText, setInputText] = useState("");
  const [selectedTitleSlug, setSelectedTitleSlug] = useState<string>("");
  const [showTitlePicker, setShowTitlePicker] = useState(false);
  const [titlePickerSearch, setTitlePickerSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(initialHasMore);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [isBlockedByMe, setIsBlockedByMe] = useState(initialIsBlockedByMe);
  const [hasBlockedMe, setHasBlockedMe] = useState(initialHasBlockedMe);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [unreadIncomingAlert, setUnreadIncomingAlert] = useState(false);

  // Keep the first SSR sealed query stable to avoid useLiveQuery restarting on re-renders
  const [sealedInbox, setSealedInbox] = useState<SealedDirectMessageQuery | null>(
    (initialSealedInbox as SealedDirectMessageQuery | null) ?? null
  );
  const [sealedThreadEntry, setSealedThreadEntry] = useState<ThreadSealCacheEntry | null>(
    initialPartner && initialSealedThread
      ? {
          partnerId: initialPartner.id,
          query: initialSealedThread as SealedDirectMessageQuery,
        }
      : null
  );
  const [inboxStatus, setInboxStatus] = useState<string>(
    realtimeEnabled ? "connecting" : "polling"
  );
  const [threadStatus, setThreadStatus] = useState<string>(
    realtimeEnabled ? "connecting" : "polling"
  );

  // Mobile VisualViewport box so virtual keyboard resizing never breaks or overlaps chat UI
  const [mobileViewportBox, setMobileViewportBox] = useState<{
    top: number;
    height: number;
  } | null>(null);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const activePartnerRef = useRef<PartnerInfo | null>(activePartner);
  const partnerCacheRef = useRef<Map<number, PartnerInfo>>(new Map());
  const latestInboxRowsRef = useRef<LiveDirectMessageRow[]>(initialInboxLiveRows ?? []);
  const pendingPartnerFetchRef = useRef<Set<number>>(new Set());
  const awaitTxIdRef = useRef<((txid: string, timeoutMs?: number) => Promise<void>) | null>(
    null
  );
  const sealedThreadCacheRef = useRef<Map<number, SealedDirectMessageQuery>>(
    new Map(
      initialPartner && initialSealedThread
        ? [[initialPartner.id, initialSealedThread as SealedDirectMessageQuery]]
        : []
    )
  );
  const threadMessagesCacheRef = useRef<Map<number, MessageItem[]>>(
    new Map(initialPartner ? [[initialPartner.id, initialMessages]] : [])
  );
  const [hasSwitchedPartner, setHasSwitchedPartner] = useState(false);
  const nextTempIdRef = useRef(-1);
  const lastMarkedReadIdRef = useRef<Map<number, number>>(new Map());

  const titleMap = useMemo(
    () => new Map(availableTitles.map((t) => [t.slug, t])),
    [availableTitles]
  );

  useEffect(() => {
    activePartnerRef.current = activePartner;
  }, [activePartner]);

  useEffect(() => {
    for (const u of allUsers) {
      partnerCacheRef.current.set(u.id, u);
    }
    if (activePartner) {
      partnerCacheRef.current.set(activePartner.id, activePartner);
    }
  }, [allUsers, activePartner]);

  const scrollToBottom = useCallback((smooth = true, force = false) => {
    const el = messagesContainerRef.current;
    if (!el) return;

    const isNearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    if (force || isNearBottom) {
      if (force || isNearBottom) {
        setUnreadIncomingAlert(false);
      }
      if (smooth) {
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
      } else {
        el.scrollTop = el.scrollHeight;
      }
      return true;
    }
    return false;
  }, []);

  const mergeConfirmedMessage = useCallback((incoming: MessageItem) => {
    const partnerId =
      incoming.senderId === currentUser.id ? incoming.receiverId : incoming.senderId;
    const cached = threadMessagesCacheRef.current.get(partnerId) ?? [];
    const existingIdx = cached.findIndex((m) => m.id === incoming.id);
    const updatedCache =
      existingIdx !== -1
        ? cached.map((m, idx) => (idx === existingIdx ? { ...m, ...incoming } : m))
        : sortMessagesChronological([...cached, incoming]);
    threadMessagesCacheRef.current.set(partnerId, updatedCache);

    if (activePartnerRef.current?.id !== partnerId) {
      return;
    }

    setMessages((prev) => {
      const idx = prev.findIndex((m) => m.id === incoming.id);
      if (idx !== -1) {
        const current = prev[idx];
        if (current.read === incoming.read && current.content === incoming.content) {
          return prev;
        }
        const copy = [...prev];
        copy[idx] = { ...current, ...incoming };
        return copy;
      }
      return sortMessagesChronological([...prev, incoming]);
    });
  }, [currentUser.id]);

  // Derives sidebar conversation list in memory directly from Neon Realtime rows (zero HTTP round trip)
  const rebuildConversationsFromRows = useCallback(
    (rows: LiveDirectMessageRow[]) => {
      const { conversations: nextConversations, missingIds } = deriveInboxConversations(
        rows,
        currentUser.id,
        partnerCacheRef.current,
        activePartnerRef.current?.id ?? null
      );
      setConversations(nextConversations);

      const toFetch = missingIds.filter((id) => !pendingPartnerFetchRef.current.has(id));
      if (toFetch.length > 0) {
        for (const id of toFetch) pendingPartnerFetchRef.current.add(id);
        void fetch(`/api/messages?partners=${toFetch.join(",")}`)
          .then((res) => (res.ok ? res.json() : null))
          .then((data: { ok?: boolean; partners?: PartnerInfo[] } | null) => {
            if (!data?.ok || !Array.isArray(data.partners)) return;
            for (const p of data.partners) {
              partnerCacheRef.current.set(p.id, p);
            }
            setAllUsers((prev) => {
              const map = new Map(prev.map((u) => [u.id, u]));
              for (const p of data.partners!) map.set(p.id, p);
              return Array.from(map.values());
            });
            const refreshed = deriveInboxConversations(
              latestInboxRowsRef.current,
              currentUser.id,
              partnerCacheRef.current,
              activePartnerRef.current?.id ?? null
            );
            setConversations(refreshed.conversations);
          })
          .catch(() => null)
          .finally(() => {
            for (const id of toFetch) pendingPartnerFetchRef.current.delete(id);
          });
      }
    },
    [currentUser.id]
  );

  // Marks incoming messages as read over REST so Postgres + Neon Realtime propagate Seen live
  const markPartnerReadLive = useCallback(
    (partnerId: number, maxIncomingId: number) => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      const alreadyMarked = lastMarkedReadIdRef.current.get(partnerId) ?? 0;
      if (maxIncomingId <= alreadyMarked) return;
      lastMarkedReadIdRef.current.set(partnerId, maxIncomingId);

      setConversations((prev) =>
        prev.map((c) =>
          c.partner.id === partnerId && c.unreadCount > 0
            ? { ...c, unreadCount: 0 }
            : c
        )
      );

      void fetch("/api/messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ partnerId }),
      }).catch(() => null);
    },
    []
  );

  // Fetch messages with active partner (used on partner switch or fallback sync)
  const fetchMessages = useCallback(
    async (partnerIdOrUsername: number | string, isSilent = false) => {
      if (!isSilent) setLoadingMessages(true);
      try {
        const res = await fetch(
          `/api/messages?with=${encodeURIComponent(String(partnerIdOrUsername))}`
        );
        if (res.status === 401) {
          setSessionExpired(true);
          return;
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          partner?: PartnerInfo;
          messages?: MessageItem[];
          hasMore?: boolean;
          isBlockedByMe?: boolean;
          hasBlockedMe?: boolean;
        };
        if (!data.ok || !data.partner) return;

        setHasMoreMessages(Boolean(data.hasMore));
        setIsBlockedByMe(Boolean(data.isBlockedByMe));
        setHasBlockedMe(Boolean(data.hasBlockedMe));
        setSyncError(null);

        const fetchedPartner = data.partner;
        const newMsgs = sortMessagesChronological(data.messages || []);
        threadMessagesCacheRef.current.set(fetchedPartner.id, newMsgs);

        partnerCacheRef.current.set(fetchedPartner.id, fetchedPartner);
        setActivePartner((prev) =>
          prev?.id === fetchedPartner.id ? prev : fetchedPartner
        );
        setAllUsers((prev) => {
          const exists = prev.some((u) => u.id === fetchedPartner.id);
          return exists ? prev : [fetchedPartner, ...prev];
        });

        // Ignore out-of-order response if user already switched to another partner
        const activeId = activePartnerRef.current?.id;
        if (activeId && activeId !== fetchedPartner.id) {
          return;
        }

        setMessages((prev) => {
          const prevForPartner = prev.filter(
            (m) =>
              (m.senderId === currentUser.id && m.receiverId === fetchedPartner.id) ||
              (m.senderId === fetchedPartner.id && m.receiverId === currentUser.id)
          );
          const same =
            prevForPartner.length === newMsgs.length &&
            prevForPartner.every(
              (m, idx) =>
                m.id === newMsgs[idx]?.id &&
                m.read === newMsgs[idx]?.read
            );
          if (same && prev.length === prevForPartner.length) return prev;

          if (newMsgs.length > prevForPartner.length) {
            requestAnimationFrame(() => {
              const scrolled = scrollToBottom(true, !isSilent);
              if (!scrolled && isSilent) {
                setUnreadIncomingAlert(true);
              }
            });
          }
          return newMsgs;
        });

        if (!isSilent) {
          requestAnimationFrame(() => scrollToBottom(false, true));
        }
      } catch {
        // Silent fallback recovery
      } finally {
        if (!isSilent) setLoadingMessages(false);
      }
    },
    [currentUser.id, scrollToBottom]
  );

  const refreshInbox = useCallback(async () => {
    try {
      const res = await fetch("/api/messages");
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        conversations?: ConversationSummary[];
        allUsers?: PartnerInfo[];
      };
      if (!data.ok) return;
      setConversations(data.conversations || []);
      if (Array.isArray(data.allUsers) && data.allUsers.length > 0) {
        setAllUsers((prev) => {
          const map = new Map<number, PartnerInfo>();
          for (const u of data.allUsers!) {
            map.set(u.id, u);
            partnerCacheRef.current.set(u.id, u);
          }
          for (const u of prev) map.set(u.id, u);
          return Array.from(map.values());
        });
      }
    } catch {
      // Silent
    }
  }, []);

  // Scroll to bottom immediately when SSR opened a thread
  useEffect(() => {
    if (initialPartner && initialMessages.length > 0) {
      requestAnimationFrame(() => scrollToBottom(false, true));
    }
  }, [initialPartner, initialMessages.length, scrollToBottom]);

  // Sync URL ?with= navigation (browser back/forward or links from other pages)
  useEffect(() => {
    let cancelled = false;
    if (!targetUsername) {
      if (activePartnerRef.current) {
        queueMicrotask(() => {
          if (!cancelled) {
            setHasSwitchedPartner(true);
            setActivePartner(null);
          }
        });
      }
      return () => {
        cancelled = true;
      };
    }
    if (
      activePartnerRef.current?.username?.toLowerCase() ===
        targetUsername.toLowerCase() ||
      String(activePartnerRef.current?.id) === targetUsername.trim()
    ) {
      return;
    }
    const found = allUsers.find(
      (u) => u.username.toLowerCase() === targetUsername.toLowerCase()
    );
    if (found) {
      queueMicrotask(() => {
        if (!cancelled) {
          setActivePartner(found);
          void fetchMessages(found.id, false);
        }
      });
    } else {
      queueMicrotask(() => {
        if (!cancelled) {
          void fetchMessages(targetUsername, false);
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [targetUsername, allUsers, fetchMessages]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    const q = value.trim();
    if (!q) {
      setServerSearchResults([]);
      setIsSearchingUsers(false);
    } else {
      setIsSearchingUsers(true);
    }
  };

  // Dynamic server search when typing in Messenger sidebar search box
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/messages?search=${encodeURIComponent(q)}`);
        if (res.ok && !cancelled) {
          const data = (await res.json()) as { ok?: boolean; users?: PartnerInfo[] };
          if (data.ok && Array.isArray(data.users)) {
            setServerSearchResults(data.users);
            for (const u of data.users) {
              partnerCacheRef.current.set(u.id, u);
            }
          }
        }
      } catch {
        // silent
      } finally {
        if (!cancelled) setIsSearchingUsers(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery]);

  const fetchSealedLiveQuery = useCallback(
    async (
      mode: "inbox" | "thread",
      partnerId?: number
    ): Promise<SealedDirectMessageQuery> => {
      const res = await fetch("/api/messages/live", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, partnerId }),
      });
      if (res.status === 401) {
        setSessionExpired(true);
        throw new Error("Session expired");
      }
      if (!res.ok) {
        throw new Error(`Failed to seal ${mode} live query`);
      }
      const data = (await res.json()) as {
        userId?: number;
        sealedQuery?: SealedDirectMessageQuery;
      };
      if (data.userId && data.userId !== currentUser.id) {
        setSessionExpired(true);
        throw new Error("Account switched in another tab");
      }
      if (!data.sealedQuery) {
        throw new Error(`Missing sealedQuery in ${mode} response`);
      }
      return data.sealedQuery;
    },
    [currentUser.id]
  );

  const handleLoadOlder = useCallback(async () => {
    if (!activePartner || loadingOlder || !hasMoreMessages || messages.length === 0) return;
    const oldest = messages[0];
    if (!oldest) return;

    setLoadingOlder(true);
    const container = messagesContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;

    try {
      const res = await fetch(
        `/api/messages?with=${activePartner.id}&beforeId=${oldest.id}`
      );
      if (res.status === 401) {
        setSessionExpired(true);
        return;
      }
      if (!res.ok) {
        setSyncError("Could not load older messages.");
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        messages?: MessageItem[];
        hasMore?: boolean;
      };
      if (!data.ok) return;

      const older = sortMessagesChronological(data.messages || []);
      setHasMoreMessages(Boolean(data.hasMore));
      if (older.length > 0) {
        setMessages((prev) => {
          const existingIds = new Set(prev.map((m) => m.id));
          const merged = [...older.filter((m) => !existingIds.has(m.id)), ...prev];
          threadMessagesCacheRef.current.set(activePartner.id, merged);
          return merged;
        });
        requestAnimationFrame(() => {
          if (container) {
            container.scrollTop = container.scrollHeight - prevScrollHeight;
          }
        });
      }
    } catch {
      setSyncError("Network error loading older messages.");
    } finally {
      setLoadingOlder(false);
    }
  }, [activePartner, loadingOlder, hasMoreMessages, messages]);

  const handleToggleBlock = useCallback(async () => {
    if (!activePartner) return;
    const nextAction = isBlockedByMe ? "unblock" : "block";
    try {
      const res = await fetch("/api/messages", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: nextAction, partnerId: activePartner.id }),
      });
      if (res.status === 401) {
        setSessionExpired(true);
        return;
      }
      const data = (await res.json()) as { ok?: boolean; blocked?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setSyncError(data.error || "Failed to update block status.");
        return;
      }
      setIsBlockedByMe(Boolean(data.blocked));
      setSyncError(null);
    } catch {
      setSyncError("Network error updating block status.");
    }
  }, [activePartner, isBlockedByMe]);

  // If client navigated here without SSR sealedInbox (e.g. transient seal failure), request one once
  useEffect(() => {
    if (!realtimeEnabled || sealedInbox || sessionExpired) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      void fetchSealedLiveQuery("inbox")
        .then((sealed) => {
          if (!cancelled) setSealedInbox(sealed);
        })
        .catch(() => null);
    });
    return () => {
      cancelled = true;
    };
  }, [realtimeEnabled, sealedInbox, sessionExpired, fetchSealedLiveQuery]);

  const refreshInboxSeal = useCallback(async () => {
    const sealed = await fetchSealedLiveQuery("inbox");
    setSealedInbox(sealed);
    return sealed;
  }, [fetchSealedLiveQuery]);

  const activePartnerId = activePartner?.id ?? null;

  const refreshThreadSeal = useCallback(async () => {
    if (!activePartnerId) {
      throw new Error("No active partner to refresh thread query");
    }
    const sealed = await fetchSealedLiveQuery("thread", activePartnerId);
    sealedThreadCacheRef.current.set(activePartnerId, sealed);
    setSealedThreadEntry({ partnerId: activePartnerId, query: sealed });
    return sealed;
  }, [activePartnerId, fetchSealedLiveQuery]);

  const bindAwaitTxId = useCallback(
    (fn: ((txid: string, timeoutMs?: number) => Promise<void>) | null) => {
      awaitTxIdRef.current = fn;
    },
    []
  );

  // Seal or reuse active thread live query whenever active partner changes
  useEffect(() => {
    if (!realtimeEnabled || !activePartner) return;

    const partnerId = activePartner.id;
    const cached = sealedThreadCacheRef.current.get(partnerId);
    const expiresAt = (cached as { expiresAt?: number } | undefined)?.expiresAt ?? 0;

    if (cached && expiresAt > Date.now() + 15_000) {
      if (sealedThreadEntry?.partnerId !== partnerId) {
        setSealedThreadEntry({ partnerId, query: cached });
      }
      return;
    }

    let cancelled = false;
    void fetchSealedLiveQuery("thread", partnerId)
      .then((sealed) => {
        sealedThreadCacheRef.current.set(partnerId, sealed);
        if (!cancelled) {
          setSealedThreadEntry({ partnerId, query: sealed });
        }
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [activePartner, realtimeEnabled, sealedThreadEntry?.partnerId, fetchSealedLiveQuery]);

  const activeSealedThread =
    activePartner && sealedThreadEntry?.partnerId === activePartner.id
      ? sealedThreadEntry.query
      : null;

  // Handle Neon Realtime live thread rows without ever clobbering optimistic pending items
  const handleLiveThreadRows = useCallback(
    (rows: LiveDirectMessageRow[]) => {
      const currentPartner = activePartnerRef.current;
      if (!currentPartner) return;

      const filtered = rows.filter(
        (r) =>
          (r.sender_id === currentUser.id && r.receiver_id === currentPartner.id) ||
          (r.sender_id === currentPartner.id && r.receiver_id === currentUser.id)
      );

      const mapped = sortMessagesChronological<MessageItem>(
        filtered.map((r) => ({
          id: r.id,
          senderId: r.sender_id,
          receiverId: r.receiver_id,
          content: r.content,
          titleSlug: r.title_slug,
          read: r.read,
          createdAt: toIsoString(r.created_at),
          titleCard: r.title_slug ? titleMap.get(r.title_slug) ?? null : null,
        }))
      );

      const confirmedIds = new Set(mapped.map((m) => m.id));
      setPendingMessages((prev) =>
        prev.filter((p) => !p.confirmedId || !confirmedIds.has(p.confirmedId))
      );

      // Mark any newly arrived unread incoming messages as read immediately
      let maxUnreadIncomingId = 0;
      for (const m of mapped) {
        if (m.senderId === currentPartner.id && !m.read && m.id > maxUnreadIncomingId) {
          maxUnreadIncomingId = m.id;
        }
      }
      if (maxUnreadIncomingId > 0) {
        markPartnerReadLive(currentPartner.id, maxUnreadIncomingId);
      }

      setMessages((prev) => {
        const same =
          prev.length === mapped.length &&
          prev.every(
            (m, idx) =>
              m.id === mapped[idx]?.id &&
              m.read === mapped[idx]?.read
          );
        if (same) return prev;

        threadMessagesCacheRef.current.set(currentPartner.id, mapped);
        if (mapped.length > prev.length) {
          const newest = mapped[mapped.length - 1];
          const forceScroll = newest?.senderId === currentUser.id;
          requestAnimationFrame(() => {
            const didScroll = scrollToBottom(true, forceScroll);
            if (!didScroll && newest && newest.senderId !== currentUser.id) {
              setUnreadIncomingAlert(true);
            }
          });
        }
        return mapped;
      });
    },
    [currentUser.id, titleMap, scrollToBottom, markPartnerReadLive]
  );

  // Instant in-memory inbox derivation on Realtime updates
  const handleLiveInboxRows = useCallback(
    (rows: LiveDirectMessageRow[]) => {
      latestInboxRowsRef.current = rows;
      rebuildConversationsFromRows(rows);
    },
    [rebuildConversationsFromRows]
  );

  // Smart fallback sync: dormant while Realtime is live, fast when disconnected or tab wakes
  useEffect(() => {
    const syncNow = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") {
        return;
      }
      if (activePartnerRef.current) {
        void fetchMessages(activePartnerRef.current.id, true);
      } else {
        void refreshInbox();
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        syncNow();
      }
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("online", syncNow);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    const threadIsLive = realtimeEnabled && threadStatus === "live";
    const inboxIsLive = realtimeEnabled && inboxStatus === "live";
    const needsFallback = activePartner ? !threadIsLive : !inboxIsLive;

    const timer = needsFallback
      ? setInterval(syncNow, activePartner ? 3500 : 6500)
      : null;

    return () => {
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("online", syncNow);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      if (timer) clearInterval(timer);
    };
  }, [realtimeEnabled, threadStatus, inboxStatus, activePartner, fetchMessages, refreshInbox]);

  const selectPartner = (partner: PartnerInfo) => {
    if (partner.id !== initialPartner?.id) {
      setHasSwitchedPartner(true);
    }
    partnerCacheRef.current.set(partner.id, partner);
    const cachedMsgs = threadMessagesCacheRef.current.get(partner.id);
    setMessages(cachedMsgs ?? []);
    setActivePartner(partner);
    handleSearchChange("");
    setUnreadIncomingAlert(false);
    setConversations((prev) =>
      prev.map((c) => (c.partner.id === partner.id ? { ...c, unreadCount: 0 } : c))
    );
    setAllUsers((prev) => {
      const exists = prev.some((u) => u.id === partner.id);
      return exists ? prev : [partner, ...prev];
    });
    if (cachedMsgs && cachedMsgs.length > 0) {
      requestAnimationFrame(() => scrollToBottom(false, true));
    }
    router.replace(`/messages?with=${partner.username}`, { scroll: false });
    void fetchMessages(partner.id, Boolean(cachedMsgs && cachedMsgs.length > 0));
  };

  const handleBackToInbox = () => {
    setHasSwitchedPartner(true);
    setActivePartner(null);
    setUnreadIncomingAlert(false);
    router.replace("/messages", { scroll: false });
  };

  const dispatchMessageSend = useCallback(
    async (
      partnerId: number,
      content: string,
      titleSlug: string | undefined,
      clientId: string
    ) => {
      try {
        const res = await fetch("/api/messages", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            receiverId: partnerId,
            content,
            titleSlug: titleSlug ?? null,
          }),
        });

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          txid?: string;
          message?: MessageItem;
          error?: string;
        } | null;

        if (!res.ok || !data?.ok || !data.message) {
          setPendingMessages((prev) =>
            prev.map((p) =>
              p.clientId === clientId
                ? {
                    ...p,
                    deliveryStatus: "failed",
                    error: data?.error || "Could not deliver message",
                  }
                : p
            )
          );
          return;
        }

        const confirmed = data.message;
        mergeConfirmedMessage(confirmed);

        setPendingMessages((prev) =>
          prev.map((p) =>
            p.clientId === clientId
              ? {
                  ...p,
                  id: confirmed.id,
                  confirmedId: confirmed.id,
                  createdAt: confirmed.createdAt,
                  titleCard: confirmed.titleCard ?? p.titleCard,
                  deliveryStatus: "sent",
                }
              : p
          )
        );

        // Update sidebar preview right away
        const partner = partnerCacheRef.current.get(partnerId);
        if (partner) {
          setConversations((prev) => {
            const without = prev.filter((c) => c.partner.id !== partnerId);
            return [
              {
                partner,
                lastMessage:
                  confirmed.content ||
                  (confirmed.titleSlug ? `Recommended: ${confirmed.titleSlug}` : ""),
                lastMessageAt: confirmed.createdAt,
                isOutgoing: true,
                unreadCount: 0,
              },
              ...without,
            ];
          });
        }

        if (data.txid && awaitTxIdRef.current) {
          void awaitTxIdRef.current(String(data.txid), 6000)
            .catch(() => null)
            .finally(() => {
              setPendingMessages((prev) =>
                prev.filter((p) => p.clientId !== clientId)
              );
            });
        } else {
          setPendingMessages((prev) => prev.filter((p) => p.clientId !== clientId));
        }
      } catch {
        setPendingMessages((prev) =>
          prev.map((p) =>
            p.clientId === clientId
              ? {
                  ...p,
                  deliveryStatus: "failed",
                  error: "Network error. Tap retry.",
                }
              : p
          )
        );
      }
    },
    [mergeConfirmedMessage]
  );

  // Non-blocking optimistic send so rapid typing never stalls
  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activePartner) return;
    if (!inputText.trim() && !selectedTitleSlug) return;

    const content = inputText.trim();
    const titleSlug = selectedTitleSlug || undefined;
    const matchedTitle = titleSlug
      ? availableTitles.find((t) => t.slug === titleSlug) ?? null
      : null;

    const clientId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const optimisticId = nextTempIdRef.current;
    nextTempIdRef.current -= 1;

    const optimisticMsg: OptimisticMessageItem = {
      id: optimisticId,
      clientId,
      senderId: currentUser.id,
      receiverId: activePartner.id,
      content,
      titleSlug: titleSlug || null,
      read: false,
      createdAt: new Date().toISOString(),
      titleCard: matchedTitle,
      deliveryStatus: "sending",
    };

    setPendingMessages((prev) => [...prev, optimisticMsg]);
    setInputText("");
    setSelectedTitleSlug("");
    setShowTitlePicker(false);

    if (composerRef.current) {
      composerRef.current.style.height = "auto";
    }

    requestAnimationFrame(() => scrollToBottom(true, true));
    void dispatchMessageSend(activePartner.id, content, titleSlug, clientId);
  };

  const handleRetryFailed = (failed: OptimisticMessageItem) => {
    setPendingMessages((prev) =>
      prev.map((p) =>
        p.clientId === failed.clientId
          ? { ...p, deliveryStatus: "sending", error: undefined }
          : p
      )
    );
    void dispatchMessageSend(
      failed.receiverId,
      failed.content,
      failed.titleSlug ?? undefined,
      failed.clientId
    );
  };

  const handleDismissFailed = (clientId: string) => {
    setPendingMessages((prev) => prev.filter((p) => p.clientId !== clientId));
  };

  const displayedMessages = useMemo(() => {
    if (!activePartner) return [];
    const activeMsgs = messages.filter(
      (m) =>
        (m.senderId === currentUser.id && m.receiverId === activePartner.id) ||
        (m.senderId === activePartner.id && m.receiverId === currentUser.id)
    );
    const confirmedIds = new Set(activeMsgs.map((m) => m.id));
    const unresolvedPending = pendingMessages.filter(
      (p) =>
        p.receiverId === activePartner.id &&
        (!p.confirmedId || !confirmedIds.has(p.confirmedId))
    );
    return sortMessagesChronological([...activeMsgs, ...unresolvedPending]);
  }, [activePartner, currentUser.id, messages, pendingMessages]);

  const lastOutgoingMessageId = useMemo(() => {
    for (let i = displayedMessages.length - 1; i >= 0; i--) {
      if (displayedMessages[i].senderId === currentUser.id) {
        return displayedMessages[i].id;
      }
    }
    return null;
  }, [displayedMessages, currentUser.id]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const map = new Map<number, PartnerInfo>();
    for (const u of allUsers) {
      if (
        u.username.toLowerCase().includes(q) ||
        u.displayName.toLowerCase().includes(q)
      ) {
        map.set(u.id, u);
      }
    }
    for (const u of serverSearchResults) {
      map.set(u.id, u);
    }
    map.delete(currentUser.id);
    return Array.from(map.values());
  }, [searchQuery, allUsers, serverSearchResults, currentUser.id]);

  const filteredAvailableTitles = titlePickerSearch.trim()
    ? availableTitles.filter((t) =>
        t.name.toLowerCase().includes(titlePickerSearch.toLowerCase())
      )
    : availableTitles;

  const isChatOpenOnMobile = activePartner !== null;

  // Lock page background + bind single chat shell to visualViewport on mobile keyboards
  useEffect(() => {
    if (!isChatOpenOnMobile) {
      return;
    }

    document.body.classList.add("messenger-chat-active");
    document.documentElement.classList.add("messenger-chat-active");

    const mq = window.matchMedia("(max-width: 767px)");
    let settleTimer: number | undefined;
    const syncViewport = () => {
      if (!mq.matches) {
        setMobileViewportBox(null);
        return;
      }
      const vv = window.visualViewport;
      if (vv) {
        setMobileViewportBox({
          top: Math.max(0, Math.round(vv.offsetTop)),
          height: Math.max(240, Math.round(vv.height)),
        });
      } else {
        setMobileViewportBox({
          top: 0,
          height: window.innerHeight,
        });
      }
      requestAnimationFrame(() => scrollToBottom(false, false));
    };

    const handleViewportChange = () => {
      syncViewport();
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(syncViewport, 120);
    };

    const initRaf = requestAnimationFrame(syncViewport);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", handleViewportChange);
    vv?.addEventListener("scroll", handleViewportChange);
    window.addEventListener("resize", handleViewportChange);

    return () => {
      cancelAnimationFrame(initRaf);
      window.clearTimeout(settleTimer);
      document.body.classList.remove("messenger-chat-active");
      document.documentElement.classList.remove("messenger-chat-active");
      vv?.removeEventListener("resize", handleViewportChange);
      vv?.removeEventListener("scroll", handleViewportChange);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [isChatOpenOnMobile, scrollToBottom]);

  const effectiveStatus = activePartner && realtimeEnabled ? threadStatus : inboxStatus;
  const isRealtimeLive = effectiveStatus === "live";

  return (
    <div
      data-messenger-root
      data-chat-active={isChatOpenOnMobile ? "true" : "false"}
      className={
        isChatOpenOnMobile
          ? "lg:mx-auto lg:max-w-6xl lg:px-6 lg:py-8"
          : "mx-auto max-w-6xl px-2 py-3 sm:px-6 sm:py-8"
      }
    >
      {realtimeEnabled && sealedInbox && !sessionExpired ? (
        <LiveInboxSubscriber
          sealedQuery={sealedInbox}
          initialData={initialInboxLiveRows ?? undefined}
          refreshQuery={refreshInboxSeal}
          onUpdate={handleLiveInboxRows}
          onStatusChange={setInboxStatus}
        />
      ) : null}
      {realtimeEnabled && activePartner && activeSealedThread && !sessionExpired ? (
        <LiveThreadSubscriber
          key={activePartner.id}
          sealedQuery={activeSealedThread}
          initialData={
            !hasSwitchedPartner &&
            initialThreadLiveRows &&
            activePartner.id === initialPartner?.id
              ? initialThreadLiveRows
              : undefined
          }
          refreshQuery={refreshThreadSeal}
          onRows={handleLiveThreadRows}
          onStatusChange={setThreadStatus}
          onBindAwaitTxId={bindAwaitTxId}
        />
      ) : null}

      {/* Single fixed visualViewport-synced container on mobile chat, grid panel on desktop */}
      <div
        style={
          isChatOpenOnMobile && mobileViewportBox
            ? {
                top: `${mobileViewportBox.top}px`,
                height: `${mobileViewportBox.height}px`,
              }
            : undefined
        }
        className={`panel grain bg-ink shadow-2xl md:bg-ink/95 md:backdrop-blur-xl ${
          isChatOpenOnMobile
            ? "max-md:fixed max-md:inset-x-0 max-md:top-0 max-md:z-50 max-md:h-[100dvh] max-md:w-full max-md:rounded-none max-md:border-0 flex flex-col md:grid md:grid-cols-[260px_1fr] lg:grid-cols-[320px_1fr] md:h-[calc(100dvh-125px)] md:min-h-[420px] md:max-h-[820px] md:rounded-xl md:border md:border-line overflow-hidden min-h-0"
            : "flex md:grid md:grid-cols-[260px_1fr] lg:grid-cols-[320px_1fr] h-[calc(100dvh-10.5rem)] min-h-[420px] sm:h-[calc(100dvh-125px)] max-h-[820px] rounded-xl border border-line overflow-hidden min-h-0"
        }`}
      >
        {/* ================= LEFT SIDEBAR (Inbox & Threads) ================= */}
        <aside
          className={`h-full min-h-0 flex-col border-b border-line md:border-b-0 md:border-r w-full md:w-[260px] lg:w-[320px] shrink-0 ${
            isChatOpenOnMobile ? "hidden md:flex" : "flex"
          }`}
        >
          <div className="shrink-0 flex items-center justify-between border-b border-line px-4 py-3.5 sm:px-5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="display grid h-8 w-8 shrink-0 place-items-center overflow-hidden bg-paper text-xs font-bold text-ink">
                {currentUser.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.displayName}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  currentUser.avatarGlyph
                )}
              </span>
              <div className="min-w-0">
                <span className="display block text-sm font-semibold tracking-tight text-paper truncate">
                  {currentUser.displayName}
                </span>
                <span className="mono block text-[9px] text-mute truncate">
                  @{currentUser.username}
                </span>
              </div>
            </div>

            <div className="mono flex shrink-0 items-center gap-1.5 rounded-full border border-paper/20 bg-paper/5 px-2.5 py-1 text-[9px] text-paper">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isRealtimeLive ? "animate-pulse bg-emerald-400" : "bg-amber-400"
                }`}
              />
              <span>
                {realtimeEnabled
                  ? isRealtimeLive
                    ? "Live"
                    : `Sync · ${effectiveStatus}`
                  : "Auto-sync"}
              </span>
            </div>
          </div>

          <div className="shrink-0 border-b border-line px-3.5 py-2.5">
            <div className="relative">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search panelist or username..."
                autoComplete="off"
                className="w-full rounded-lg border border-line bg-black/40 px-3 py-2 pl-8 text-[16px] sm:text-xs text-paper placeholder:text-mute focus:border-paper focus:outline-none"
              />
              <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-mute">
                <Search size={13} aria-hidden="true" />
              </span>
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => handleSearchChange("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-mute hover:text-paper"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y divide-y divide-line/40">
            {searchQuery.trim() ? (
              <div>
                <div className="mono bg-white/[0.02] px-4 py-2 text-[9px] uppercase tracking-wider text-mute flex items-center justify-between">
                  <span>Search Results ({filteredUsers.length})</span>
                  {isSearchingUsers ? (
                    <span className="animate-pulse text-amber-400 text-[8.5px]">
                      searching...
                    </span>
                  ) : null}
                </div>
                {filteredUsers.length === 0 ? (
                  <div className="p-6 text-center text-xs text-dim">
                    <p>
                      {isSearchingUsers
                        ? "Searching for panelists..."
                        : `No panelists matched "${searchQuery}".`}
                    </p>
                    <div className="mt-3">
                      <Link
                        href={`/library?q=${encodeURIComponent(searchQuery)}&tab=users`}
                        className="mono text-[10px] text-paper underline hover:text-white"
                      >
                        Search all panelists in Library →
                      </Link>
                    </div>
                  </div>
                ) : (
                  filteredUsers.map((u) => (
                    <button
                      key={u.id}
                      type="button"
                      onClick={() => selectPartner(u)}
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-white/5"
                    >
                      <PartnerAvatar partner={u} roundedClass="" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-xs font-medium text-paper">
                            {u.displayName}
                          </span>
                          <span
                            className={`mono rounded px-1.5 py-0.2 text-[8px] uppercase ${LEVEL_COLORS[u.experienceLevel] || ""}`}
                          >
                            {u.experienceLevel}
                          </span>
                        </div>
                        <span className="mono block text-[10px] text-mute">
                          @{u.username}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            ) : (
              <div>
                {conversations.length === 0 ? (
                  <div className="flex flex-col items-center justify-center p-8 text-center">
                    <MessageSquare size={26} className="text-mute" aria-hidden="true" />
                    <p className="mt-3 text-xs text-dim">No conversations yet.</p>
                    <p className="mt-1 text-[11px] text-mute">
                      Pick a panelist below to start chatting!
                    </p>
                  </div>
                ) : (
                  conversations.map((c) => {
                    const isSelected = activePartner?.id === c.partner.id;
                    const timeAgo = formatTimeAgo(c.lastMessageAt);
                    return (
                      <button
                        key={c.partner.id}
                        type="button"
                        onClick={() => selectPartner(c.partner)}
                        className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors ${
                          isSelected
                            ? "bg-paper/10 border-l-2 border-paper"
                            : "hover:bg-white/5"
                        }`}
                      >
                        <div className="relative shrink-0">
                          <PartnerAvatar partner={c.partner} />
                          {c.unreadCount > 0 ? (
                            <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[9px] font-bold text-white shadow">
                              {c.unreadCount}
                            </span>
                          ) : null}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-xs font-semibold ${
                                c.unreadCount > 0 ? "text-paper" : "text-paper/90"
                              }`}
                            >
                              {c.partner.displayName}
                            </span>
                            <span className="mono shrink-0 text-[9px] text-mute">
                              {timeAgo}
                            </span>
                          </div>

                          <div className="mt-0.5 flex items-center justify-between gap-1">
                            <p
                              className={`truncate text-[11px] ${
                                c.unreadCount > 0
                                  ? "font-medium text-paper"
                                  : "text-dim"
                              }`}
                            >
                              {c.isOutgoing ? (
                                <span className="text-mute">You: </span>
                              ) : null}
                              {c.lastMessage}
                            </p>
                            {c.unreadCount > 0 ? (
                              <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400" />
                            ) : null}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}

                <div className="border-t border-line bg-black/20 p-3">
                  <div className="mono mb-2 px-1 text-[9px] uppercase tracking-wider text-mute">
                    Community Panelists
                  </div>
                  <div className="space-y-1">
                    {allUsers.slice(0, 6).map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => selectPartner(u)}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-white/5"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <PartnerAvatar
                            partner={u}
                            sizeClass="h-6 w-6 text-[10px]"
                          />
                          <span className="text-[11px] text-paper truncate">
                            {u.displayName}
                          </span>
                        </div>
                        <span
                          className={`mono shrink-0 text-[8px] uppercase ${LEVEL_COLORS[u.experienceLevel] || ""}`}
                        >
                          {u.experienceLevel}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* ================= RIGHT PANE (Chat Window) ================= */}
        <main
          className={`h-full min-h-0 flex-col bg-black/20 flex-1 min-w-0 overflow-hidden ${
            !isChatOpenOnMobile ? "hidden md:flex" : "flex"
          }`}
        >
          {sessionExpired ? (
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
              <span>Session updated or expired. Reload to reconnect realtime chat.</span>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mono rounded border border-amber-400/60 px-2.5 py-1 text-[9px] text-amber-100 hover:bg-amber-400/20"
              >
                Reload
              </button>
            </div>
          ) : null}

          {syncError ? (
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-red-500/40 bg-red-500/10 px-4 py-2 text-xs text-red-200">
              <span>{syncError}</span>
              <button
                type="button"
                onClick={() => setSyncError(null)}
                className="mono text-[9px] text-red-300 hover:text-white"
              >
                Dismiss
              </button>
            </div>
          ) : null}

          {activePartner ? (
            <>
              {/* Chat Header */}
              <div className="shrink-0 flex items-center justify-between gap-2 border-b border-line px-3 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top,0.625rem))] md:px-5 md:py-3 bg-ink/95 backdrop-blur-md">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={handleBackToInbox}
                    className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-line bg-white/5 px-2.5 py-1.5 text-xs text-paper hover:bg-white/10 active:scale-95 md:hidden shrink-0"
                    title="Back to inbox"
                  >
                    <span className="text-sm font-bold leading-none">←</span>
                    <span className="mono text-[10px] font-semibold leading-none">
                      Inbox
                    </span>
                  </button>

                  <Link href={`/u/${activePartner.username}`} className="shrink-0">
                    <PartnerAvatar
                      partner={activePartner}
                      sizeClass="h-8 w-8 sm:h-9 sm:w-9 text-xs sm:text-sm"
                    />
                  </Link>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Link
                        href={`/u/${activePartner.username}`}
                        className="text-xs sm:text-sm font-semibold text-paper hover:underline truncate"
                      >
                        {activePartner.displayName}
                      </Link>
                      <span
                        className={`mono shrink-0 rounded px-1.5 py-0.2 text-[7.5px] sm:text-[8px] uppercase ${LEVEL_COLORS[activePartner.experienceLevel] || ""}`}
                      >
                        {activePartner.experienceLevel}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="mono text-[9px] text-mute truncate">
                        @{activePartner.username}
                      </span>
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          isRealtimeLive ? "bg-emerald-400" : "bg-amber-400"
                        }`}
                        title={isRealtimeLive ? "Realtime live" : `Status: ${effectiveStatus}`}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleBlock()}
                    className={`mono rounded border px-2.5 py-1.5 text-[9px] transition-colors ${
                      isBlockedByMe
                        ? "border-red-500/60 bg-red-500/10 text-red-300 hover:bg-red-500/20"
                        : "border-line text-mute hover:border-red-400 hover:text-red-300"
                    }`}
                  >
                    {isBlockedByMe ? "Unblock" : "Block"}
                  </button>
                  <Link
                    href={`/u/${activePartner.username}`}
                    className="mono rounded border border-line px-2.5 py-1.5 text-[9px] text-dim transition-colors hover:border-paper hover:text-paper"
                  >
                    Profile →
                  </Link>
                </div>
              </div>

              {/* Scrollable Messages Feed */}
              <div className="relative flex-1 min-h-0 flex flex-col">
                <div
                  ref={messagesContainerRef}
                  onScroll={() => {
                    const el = messagesContainerRef.current;
                    if (!el) return;
                    if (el.scrollHeight - el.scrollTop - el.clientHeight < 90) {
                      setUnreadIncomingAlert(false);
                    }
                  }}
                  className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-3 sm:p-5 space-y-2.5"
                >
                  <div className="my-2 flex flex-col items-center justify-center text-center sm:my-4">
                    <PartnerAvatar
                      partner={activePartner}
                      sizeClass="h-10 w-10 sm:h-14 sm:w-14 text-lg sm:text-2xl"
                    />
                    <h4 className="display mt-1.5 text-sm sm:text-base text-paper">
                      {activePartner.displayName}
                    </h4>
                    <p className="mono text-[9px] sm:text-[10px] text-mute">
                      @{activePartner.username}
                    </p>
                    <p className="mt-1 hidden max-w-xs text-xs text-dim sm:block">
                      Direct discussions, anime recommendations, and spoiler-safe advice.
                    </p>
                    <div className="mt-2 h-px w-16 bg-line" />
                  </div>

                  {hasMoreMessages && !loadingMessages ? (
                    <div className="flex justify-center pb-2">
                      <button
                        type="button"
                        disabled={loadingOlder}
                        onClick={() => void handleLoadOlder()}
                        className="mono rounded border border-line bg-white/5 px-3 py-1.5 text-[9.5px] text-dim hover:border-paper hover:text-paper disabled:opacity-50"
                      >
                        {loadingOlder ? "Loading older..." : "Load older messages"}
                      </button>
                    </div>
                  ) : null}

                  {loadingMessages ? (
                    <div className="flex justify-center p-6 text-xs text-mute">
                      Loading conversation...
                    </div>
                  ) : displayedMessages.length === 0 ? (
                    <div className="p-6 text-center text-xs text-mute">
                      Say hello to @{activePartner.username}! Start discussing anime and manga titles.
                    </div>
                  ) : (
                    displayedMessages.map((msg, index) => {
                      const isMine = msg.senderId === currentUser.id;
                      const prevMsg = displayedMessages[index - 1];
                      const isSequential = Boolean(
                        prevMsg && prevMsg.senderId === msg.senderId
                      );
                      const showDateDivider =
                        !prevMsg ||
                        new Date(prevMsg.createdAt).toDateString() !==
                          new Date(msg.createdAt).toDateString();
                      const optimistic =
                        "deliveryStatus" in msg
                          ? (msg as OptimisticMessageItem)
                          : null;

                      return (
                        <div
                          key={optimistic ? optimistic.clientId : msg.id}
                          className="space-y-2"
                        >
                          {showDateDivider ? (
                            <div className="flex justify-center py-1">
                              <span className="mono rounded-full border border-line/60 bg-black/50 px-2.5 py-0.5 text-[8.5px] text-mute">
                                {formatDateDivider(msg.createdAt)}
                              </span>
                            </div>
                          ) : null}
                          <MessageBubble
                            msg={msg}
                            isMine={isMine}
                            isSequential={isSequential && !showDateDivider}
                            isLastOutgoing={msg.id === lastOutgoingMessageId}
                            activePartner={activePartner}
                            onRetry={
                              optimistic?.deliveryStatus === "failed"
                                ? () => handleRetryFailed(optimistic)
                                : undefined
                            }
                            onDismissFailed={
                              optimistic?.deliveryStatus === "failed"
                                ? () => handleDismissFailed(optimistic.clientId)
                                : undefined
                            }
                          />
                        </div>
                      );
                    })
                  )}
                </div>

                {unreadIncomingAlert ? (
                  <button
                    type="button"
                    onClick={() => scrollToBottom(true, true)}
                    className="mono absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-paper/40 bg-ink/95 px-3.5 py-1.5 text-[10px] text-paper shadow-lg hover:bg-paper hover:text-ink"
                  >
                    New message ↓
                  </button>
                ) : null}
              </div>

              {/* Quick Title Selector Drawer */}
              {showTitlePicker ? (
                <div className="shrink-0 border-t border-line bg-ink/95 p-3 backdrop-blur-md shadow-2xl">
                  <div className="flex items-center justify-between mb-2">
                    <span className="mono text-[9px] uppercase tracking-wider text-paper">
                      Select Anime to Recommend:
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowTitlePicker(false)}
                      className="mono inline-flex items-center gap-1 text-[9px] text-mute hover:text-paper"
                    >
                      <span>Close</span>
                      <X size={11} aria-hidden="true" />
                    </button>
                  </div>

                  <input
                    type="search"
                    value={titlePickerSearch}
                    onChange={(e) => setTitlePickerSearch(e.target.value)}
                    placeholder="Filter anime titles..."
                    autoComplete="off"
                    className="mb-2 w-full rounded border border-line bg-black/60 px-3 py-1.5 text-[16px] sm:text-xs text-paper placeholder:text-mute focus:border-paper focus:outline-none"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-28 sm:max-h-36 overflow-y-auto overscroll-y-contain touch-pan-y">
                    {filteredAvailableTitles.map((t) => (
                      <button
                        key={t.slug}
                        type="button"
                        onClick={() => {
                          setSelectedTitleSlug(t.slug);
                          setShowTitlePicker(false);
                          setTitlePickerSearch("");
                        }}
                        className={`flex items-center gap-2 rounded border p-1.5 text-left transition-colors ${
                          selectedTitleSlug === t.slug
                            ? "border-paper bg-paper text-ink"
                            : "border-line bg-white/[0.02] text-dim hover:border-paper hover:text-paper"
                        }`}
                      >
                        <span
                          className="display grid h-6 w-6 shrink-0 place-items-center rounded border text-[10px] font-bold"
                          style={{ borderColor: t.accent, color: t.accent }}
                        >
                          {t.glyph || t.name.charAt(0)}
                        </span>
                        <div className="min-w-0 flex-1 truncate">
                          <span className="block text-xs font-semibold truncate">
                            {t.name}
                          </span>
                          <span className="mono block text-[8px] text-mute uppercase">
                            {t.format} {t.year ? `· ${t.year}` : ""}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Selected Title Badge */}
              {selectedTitleSlug ? (
                <div className="shrink-0 flex items-center justify-between border-t border-line bg-paper/5 px-3 py-1.5 sm:px-4 sm:py-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="mono text-[8.5px] text-mute shrink-0">
                      Recommending:
                    </span>
                    <span className="display text-xs text-paper truncate">
                      {availableTitles.find((t) => t.slug === selectedTitleSlug)?.name}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedTitleSlug("")}
                    className="mono inline-flex items-center gap-1 text-[9px] text-mute hover:text-red-400 shrink-0 ml-2"
                  >
                    <span>Remove</span>
                    <X size={11} aria-hidden="true" />
                  </button>
                </div>
              ) : null}

              {/* Composer Bar */}
              {isBlockedByMe || hasBlockedMe ? (
                <div className="shrink-0 border-t border-line bg-black/85 px-4 py-3 text-center text-xs text-mute">
                  {isBlockedByMe
                    ? "You blocked this user. Unblock them to send messages."
                    : "You cannot send messages to this user."}
                </div>
              ) : (
                <div className="shrink-0 border-t border-line bg-black/85 backdrop-blur-md p-2.5 sm:p-3.5 pb-2 md:pb-3.5">
                <form onSubmit={handleSendMessage} className="flex items-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowTitlePicker((prev) => !prev)}
                    title="Recommend Anime with Poster"
                    aria-label="Recommend anime title"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line bg-white/5 text-paper transition-colors hover:border-paper hover:bg-white/10 active:scale-95"
                  >
                    <PictureFrameIcon size={17} />
                  </button>

                  <div className="relative flex-1 min-w-0">
                    <textarea
                      ref={composerRef}
                      rows={1}
                      value={inputText}
                      onFocus={() => {
                        requestAnimationFrame(() => scrollToBottom(false, false));
                        window.setTimeout(() => {
                          const vv = window.visualViewport;
                          if (vv && window.matchMedia("(max-width: 1023px)").matches) {
                            setMobileViewportBox({
                              top: Math.max(0, Math.round(vv.offsetTop)),
                              height: Math.max(260, Math.round(vv.height)),
                            });
                          }
                          scrollToBottom(false, false);
                        }, 280);
                      }}
                      onBlur={() => {
                        if (window.matchMedia("(max-width: 1023px)").matches) {
                          window.setTimeout(() => {
                            if (window.scrollX !== 0 || window.scrollY !== 0) {
                              window.scrollTo(0, 0);
                            }
                          }, 100);
                        }
                      }}
                      onChange={(e) => {
                        setInputText(e.target.value);
                        const el = e.currentTarget;
                        el.style.height = "auto";
                        el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleSendMessage();
                        }
                      }}
                      placeholder={`Message @${activePartner.username}...`}
                      enterKeyHint="send"
                      autoComplete="off"
                      maxLength={2000}
                      className="block w-full max-h-28 resize-none overflow-y-auto rounded-2xl border border-line bg-black/40 px-4 py-2.5 text-[16px] leading-snug sm:text-sm text-paper placeholder:text-mute focus:border-paper focus:outline-none"
                    />
                  </div>

                  <button
                    type="submit"
                    aria-label="Send message"
                    disabled={!inputText.trim() && !selectedTitleSlug}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-paper text-ink transition-transform hover:scale-105 active:scale-95 disabled:opacity-35"
                  >
                    <svg className="h-4 w-4 fill-current rotate-90" viewBox="0 0 24 24">
                      <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                    </svg>
                  </button>
                </form>
              </div>
              )}
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
              <div className="display grid h-20 w-20 place-items-center rounded-full border border-line/60 bg-black/40 text-paper shadow-inner">
                <DmPlaneIcon size={28} />
              </div>
              <h3 className="display mt-4 text-xl sm:text-2xl text-paper">
                Your Messages
              </h3>
              <p className="mt-2 max-w-sm text-xs leading-relaxed text-dim">
                Directly share anime recommendations with posters, debate panels, and chat with community members.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {allUsers.slice(0, 3).map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => selectPartner(u)}
                    className="mono rounded-full border border-line px-3.5 py-1.5 text-[9.5px] text-paper transition-colors hover:border-paper hover:bg-white/5"
                  >
                    Chat with @{u.username}
                  </button>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
