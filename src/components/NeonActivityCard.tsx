"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth/client";

interface ArchiveActivityResponse {
  ok: boolean;
  linked?: boolean;
  error?: string;
  summary?: {
    panels_count: number;
    watchlist_count: number;
    following_count: number;
    followers_count: number;
    unread_messages: number;
  } | null;
  recentPanels?: Array<{
    id: number;
    headline: string;
    kind: string;
    title_name: string;
    title_slug: string;
    created_at: string;
  }>;
}

async function fetchArchiveActivity(
  archiveFunctionUrl: string
): Promise<{ activity: ArchiveActivityResponse | null; error: string | null }> {
  const tokenRes = await authClient.token();
  const jwt = tokenRes.data?.token;
  if (!jwt) {
    return {
      activity: null,
      error: tokenRes.error?.message || "Could not mint Neon Auth JWT.",
    };
  }

  const target = `${archiveFunctionUrl.replace(/\/$/, "")}/me/activity`;
  const res = await fetch(target, {
    headers: {
      Authorization: `Bearer ${jwt}`,
    },
    cache: "no-store",
  });
  const json = (await res.json()) as ArchiveActivityResponse;
  if (!res.ok || !json.ok) {
    return {
      activity: null,
      error: json.error || `Neon Function returned HTTP ${res.status}`,
    };
  }
  return { activity: json, error: null };
}

export function NeonActivityCard({
  archiveFunctionUrl,
}: {
  archiveFunctionUrl: string | null;
}) {
  const [loading, setLoading] = useState(Boolean(archiveFunctionUrl));
  const [activity, setActivity] = useState<ArchiveActivityResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRefresh = useCallback(async () => {
    if (!archiveFunctionUrl) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetchArchiveActivity(archiveFunctionUrl);
      setActivity(res.activity);
      setError(res.error);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed calling archive Neon Function"
      );
    } finally {
      setLoading(false);
    }
  }, [archiveFunctionUrl]);

  useEffect(() => {
    if (!archiveFunctionUrl) return;
    let cancelled = false;
    fetchArchiveActivity(archiveFunctionUrl)
      .then((res) => {
        if (cancelled) return;
        setActivity(res.activity);
        setError(res.error);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error ? err.message : "Failed calling archive Neon Function"
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [archiveFunctionUrl]);

  if (!archiveFunctionUrl) return null;

  return (
    <section className="border border-line bg-ink-raise p-5">
      <div className="flex items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <p className="mono text-[9px] uppercase tracking-wider text-mute">
            Neon Functions + JWT
          </p>
          <h3 className="display mt-0.5 text-base text-paper">
            Archive Function Telemetry
          </h3>
        </div>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={loading}
          className="mono border border-line px-2.5 py-1 text-[9px] text-dim transition-colors hover:border-paper hover:text-paper disabled:opacity-40"
        >
          {loading ? "Syncing…" : "Refresh"}
        </button>
      </div>

      {error && <p className="mt-3 text-xs text-amber-300">{error}</p>}

      {activity?.summary && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="border border-line bg-ink p-2">
              <div className="display text-lg text-paper">
                {activity.summary.panels_count}
              </div>
              <div className="mono text-[8.5px] text-mute">Panels</div>
            </div>
            <div className="border border-line bg-ink p-2">
              <div className="display text-lg text-paper">
                {activity.summary.watchlist_count}
              </div>
              <div className="mono text-[8.5px] text-mute">Watchlist</div>
            </div>
            <div className="border border-line bg-ink p-2">
              <div className="display text-lg text-paper">
                {activity.summary.unread_messages}
              </div>
              <div className="mono text-[8.5px] text-mute">Unread DM</div>
            </div>
          </div>

          {activity.recentPanels && activity.recentPanels.length > 0 && (
            <ul className="space-y-1.5 border-t border-line pt-2.5">
              {activity.recentPanels.slice(0, 3).map((p) => (
                <li key={p.id} className="truncate text-[11.5px] text-dim">
                  <Link
                    href={`/title/${p.title_slug}`}
                    className="hover:text-paper hover:underline"
                  >
                    <span className="mono mr-1.5 text-[9px] text-mute">
                      {p.title_name}
                    </span>
                    {p.headline}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
