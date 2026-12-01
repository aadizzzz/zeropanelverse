import type { ReactNode } from "react";

export function UserAvatar({
  username,
  displayName,
  avatarGlyph,
  avatarUrl,
  sizeClass = "h-10 w-10 text-sm",
  roundedClass = "",
  className = "",
  badge,
}: {
  username: string;
  displayName?: string;
  avatarGlyph?: string | null;
  avatarUrl?: string | null;
  sizeClass?: string;
  roundedClass?: string;
  className?: string;
  badge?: ReactNode;
}) {
  const fallback =
    (avatarGlyph && avatarGlyph.trim()) ||
    (displayName && displayName.trim()[0]) ||
    username[0] ||
    "Z";

  return (
    <span
      className={`display relative grid shrink-0 place-items-center overflow-hidden border border-line bg-ink-raise text-paper ${sizeClass} ${roundedClass} ${className}`}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={displayName || username}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{fallback.toUpperCase()}</span>
      )}
      {badge}
    </span>
  );
}
