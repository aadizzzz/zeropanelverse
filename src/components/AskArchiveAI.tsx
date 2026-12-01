"use client";

import { useEffect, useState } from "react";
import type { ExperienceLevel } from "@/db/schema";

interface GatewayModel {
  id: string;
  provider?: string;
  enabled: boolean;
  unavailableReason?: string;
  recoveryUrl?: string;
}

interface ModelsResponse {
  configured: boolean;
  ok: boolean;
  totalModels: number;
  enabledModels: number;
  unavailableReason: string | null;
  recoveryUrl: string | null;
  models: GatewayModel[];
}

export function AskArchiveAI({
  titleSlug,
  titleName,
  level,
}: {
  titleSlug: string;
  titleName: string;
  level: ExperienceLevel;
}) {
  const [catalog, setCatalog] = useState<ModelsResponse | null>(null);
  const [selectedModel, setSelectedModel] = useState("openai/gpt-4o-mini");
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [answer, setAnswer] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{
    message: string;
    code?: string;
    recoveryUrl?: string;
  } | null>(null);

  useEffect(() => {
    let ignore = false;
    fetch("/api/ai/models")
      .then((res) => res.json())
      .then((data: ModelsResponse) => {
        if (ignore) return;
        setCatalog(data);
        const firstEnabled = data.models?.find((m) => m.enabled);
        if (firstEnabled) {
          setSelectedModel(firstEnabled.id);
        } else if (data.models?.some((m) => m.id === "openai/gpt-4o-mini")) {
          setSelectedModel("openai/gpt-4o-mini");
        } else if (data.models?.[0]?.id) {
          setSelectedModel(data.models[0].id);
        }
      })
      .catch(() => {
        // Ignore silent catalog load error
      });
    return () => {
      ignore = true;
    };
  }, []);

  async function handleAsk(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 3 || loading) return;

    setLoading(true);
    setErrorState(null);
    setAnswer(null);

    try {
      const res = await fetch("/api/ai/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          titleSlug,
          question: trimmed,
          level,
          model: selectedModel,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        answer?: string;
        error?: string;
        code?: string;
        recoveryUrl?: string;
      };
      if (json.ok && json.answer) {
        setAnswer(json.answer);
      } else {
        setErrorState({
          message: json.error || "AI Gateway request did not complete.",
          code: json.code,
          recoveryUrl: json.recoveryUrl,
        });
      }
    } catch {
      setErrorState({
        message: "Network error while contacting the Archive AI route.",
      });
    } finally {
      setLoading(false);
    }
  }

  const featuredModels =
    catalog?.models && catalog.models.length > 0
      ? catalog.models.slice(0, 12)
      : [{ id: "openai/gpt-4o-mini", enabled: false }];

  return (
    <section className="mx-auto max-w-7xl px-4 pb-10 sm:px-6">
      <div className="border border-line bg-ink-raise p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
          <div>
            <p className="mono text-[9.5px] uppercase tracking-wider text-mute">
              Neon AI Gateway · Lens-Aware Briefings
            </p>
            <h2 className="display mt-1 text-xl text-paper">
              Ask the Archive about {titleName}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {catalog ? (
              catalog.enabledModels > 0 ? (
                <span className="mono border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[9.5px] text-emerald-300">
                  {catalog.enabledModels}/{catalog.totalModels} gateway models ready
                </span>
              ) : (
                <span className="mono border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[9.5px] text-amber-300">
                  {catalog.totalModels} models indexed ·{" "}
                  {catalog.unavailableReason || "credits required"}
                </span>
              )
            ) : (
              <span className="mono border border-line px-2.5 py-1 text-[9.5px] text-mute">
                Connecting to Neon AI Gateway…
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleAsk} className="mt-4 flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="mono border border-line bg-ink px-3 py-2 text-[11px] text-paper focus:border-paper focus:outline-none sm:w-64"
              aria-label="Select AI Gateway model"
            >
              {featuredModels.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                  {m.enabled ? "" : " (credits required)"}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={`Ask about ${titleName} (${level} spoiler lens)...`}
              className="flex-1 border border-line bg-ink px-3.5 py-2 text-sm text-paper placeholder:text-mute focus:border-paper focus:outline-none"
            />

            <button
              type="submit"
              disabled={loading || question.trim().length < 3}
              className="mono border border-paper bg-paper px-5 py-2 text-[10.5px] text-ink transition-colors hover:bg-paper/90 disabled:opacity-40"
            >
              {loading ? "Querying Gateway…" : "Ask Archive"}
            </button>
          </div>
        </form>

        {answer && (
          <div className="mt-4 border border-line bg-ink p-4">
            <p className="mono mb-2 text-[9px] uppercase tracking-wider text-mute">
              Response via Neon AI Gateway ({selectedModel})
            </p>
            <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-paper">
              {answer}
            </p>
          </div>
        )}

        {errorState && (
          <div className="mt-4 border border-amber-500/40 bg-amber-500/5 p-4 text-[12.5px] text-amber-200">
            <p>{errorState.message}</p>
            {errorState.recoveryUrl && (
              <p className="mt-1.5">
                <a
                  href={errorState.recoveryUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mono text-[10px] underline hover:text-paper"
                >
                  Open Neon Organization Billing Console →
                </a>
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
