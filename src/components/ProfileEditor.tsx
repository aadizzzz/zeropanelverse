"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import { updateProfileAction, type ActionState } from "@/lib/actions";
import type { ExperienceLevel } from "@/db/schema";
import type { SessionUser } from "@/lib/auth";

const EMPTY: ActionState = { ok: false };

const LEVELS: { value: ExperienceLevel; label: string }[] = [
  { value: "beginner", label: "Beginner" },
  { value: "mediocre", label: "Mediocre" },
  { value: "elite", label: "Elite" },
];

export function ProfileEditor({ user }: { user: SessionUser }) {
  const router = useRouter();
  const [state, action, pending] = useActionState(updateProfileAction, EMPTY);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user.avatarUrl ?? null);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState<string | null>(null);
  const [uploadErr, setUploadErr] = useState<string | null>(null);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadMsg(null);
    setUploadErr(null);

    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/uploads/avatar", {
        method: "POST",
        body: form,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        url?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setUploadErr(data.error || "Failed to upload avatar.");
      } else {
        setAvatarUrl(data.url ?? null);
        setUploadMsg("Saved to Neon Object Storage.");
        router.refresh();
      }
    } catch {
      setUploadErr("Network error uploading avatar.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleRemoveAvatar() {
    setUploading(true);
    setUploadMsg(null);
    setUploadErr(null);
    try {
      const res = await fetch("/api/uploads/avatar", { method: "DELETE" });
      if (res.ok) {
        setAvatarUrl(null);
        setUploadMsg("Removed stored avatar image.");
        router.refresh();
      } else {
        const data = (await res.json()) as { error?: string };
        setUploadErr(data.error || "Could not remove avatar.");
      }
    } catch {
      setUploadErr("Network error removing avatar.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="border border-line bg-ink p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="display grid h-11 w-11 shrink-0 place-items-center overflow-hidden border border-line bg-ink-raise text-lg text-paper">
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt={user.displayName}
                  className="h-full w-full object-cover"
                />
              ) : (
                user.avatarGlyph
              )}
            </div>
            <div>
              <p className="mono text-[9px] uppercase tracking-wider text-mute">
                Portrait · Neon Object Storage
              </p>
              <p className="mt-0.5 text-[11px] text-dim">
                PNG, JPG, WebP or GIF up to 2 MB
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <label className="mono cursor-pointer border border-paper/60 px-2.5 py-1.5 text-[9px] text-paper transition-colors hover:bg-paper hover:text-ink">
              {uploading ? "Uploading…" : avatarUrl ? "Replace" : "Upload"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleAvatarChange}
                disabled={uploading}
                className="sr-only"
              />
            </label>
            {avatarUrl && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                disabled={uploading}
                className="mono border border-line px-2 py-1.5 text-[9px] text-mute hover:border-paper hover:text-paper disabled:opacity-40"
              >
                Clear
              </button>
            )}
          </div>
        </div>
        {uploadMsg && <p className="mono mt-2 text-[9px] accent-text">{uploadMsg}</p>}
        {uploadErr && <p className="mono mt-2 text-[9px] text-amber-300">{uploadErr}</p>}
      </div>

      <form action={action} className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mono mb-1.5 block text-[9px] text-mute">Display name</label>
            <input className="field" name="displayName" defaultValue={user.displayName} />
          </div>
          <div>
            <label className="mono mb-1.5 block text-[9px] text-mute">Panel glyph (1-2 chars)</label>
            <input className="field" name="avatarGlyph" defaultValue={user.avatarGlyph} maxLength={2} />
          </div>
        </div>

        <div>
          <label className="mono mb-1.5 block text-[9px] text-mute">Audience level</label>
          <select className="field" name="experienceLevel" defaultValue={user.experienceLevel}>
            {LEVELS.map((level) => (
              <option key={level.value} value={level.value}>
                {level.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mono mb-1.5 block text-[9px] text-mute">Spoilers</label>
          <select className="field" name="spoilerMode" defaultValue={user.spoilerMode}>
            <option value="safe">Hidden: spoiler notes stay closed</option>
            <option value="mild">Mild only (Mediocre)</option>
            <option value="full">Show all: spoilers open</option>
          </select>
          <p className="mono mt-1.5 text-[8px] leading-relaxed text-mute">
            Beginners choose hidden or show all, Mediocre can pick any, and Elite is always open.
          </p>
        </div>

        <div>
          <label className="mono mb-1.5 block text-[9px] text-mute">Bio</label>
          <textarea
            className="field min-h-[110px] resize-y"
            name="bio"
            defaultValue={user.bio}
            placeholder="What do you watch, read, and argue about?"
            maxLength={600}
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={pending}
            className="mono bg-paper px-5 py-2.5 text-[10px] text-ink hover:opacity-80 disabled:opacity-50"
          >
            {pending ? "Saving…" : "Save panel"}
          </button>
          {state.message ? (
            <span className="mono text-[10px] accent-text">{state.message}</span>
          ) : null}
          {state.error ? <span className="mono text-[10px] text-paper">{state.error}</span> : null}
        </div>
      </form>
    </div>
  );
}
