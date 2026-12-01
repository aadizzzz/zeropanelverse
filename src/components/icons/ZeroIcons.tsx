import type { SVGProps } from "react";

export interface ZeroIconProps extends SVGProps<SVGSVGElement> {
  size?: number;
}

/** Framed manga-panel "0P" geometric seal for ZeroPanelVerse. */
export function ZeroPanelMark({ size = 20, ...props }: ZeroIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      {...props}
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="2" />
      <path d="M2.5 8.5H21.5M12.5 2.5V21.5" strokeOpacity={0.35} strokeWidth={1.2} />
      <rect x="5.5" y="11" width="4.5" height="7.5" rx="1" />
      <path d="M15 18.5V11H17.6C18.8 11 19.5 11.7 19.5 12.9C19.5 14.1 18.8 14.8 17.6 14.8H15" />
    </svg>
  );
}

/** Sleek diagonal panel-cut paper plane for Direct Messages. */
export function DmPlaneIcon({ size = 16, ...props }: ZeroIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M21.5 3.5L10 15" />
      <path d="M21.5 3.5L14.5 21L10 15L3 10.5L21.5 3.5Z" />
    </svg>
  );
}

/** Bespoke lens emblem for Beginner, Mediocre, and Elite experience tiers. */
export function LensBadgeIcon({
  level,
  size = 14,
  ...props
}: ZeroIconProps & { level: "beginner" | "mediocre" | "elite" }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <circle cx="12" cy="12" r="9" />
      {level === "beginner" ? (
        <circle cx="12" cy="12" r="3" />
      ) : level === "mediocre" ? (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3V8M12 16V21" />
        </>
      ) : (
        <>
          <polygon points="12,6 17,12 12,18 7,12" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
        </>
      )}
    </svg>
  );
}

/** Bespoke format emblem: anime reel frame, manga spread, or vertical manhwa scroll. */
export function FormatBadgeIcon({
  format,
  size = 14,
  ...props
}: ZeroIconProps & { format: "anime" | "manga" | "manhwa" | string }) {
  if (format === "manga") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        <path d="M2 5.5C2 4.7 2.7 4 3.5 4H10C11.1 4 12 4.9 12 6V20C12 19.2 11.3 18.5 10.5 18.5H3.5C2.7 18.5 2 17.8 2 17V5.5Z" />
        <path d="M22 5.5C22 4.7 21.3 4 20.5 4H14C12.9 4 12 4.9 12 6V20C12 19.2 12.7 18.5 13.5 18.5H20.5C21.3 18.5 22 17.8 22 17V5.5Z" />
      </svg>
    );
  }
  if (format === "manhwa") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        {...props}
      >
        <rect x="6" y="2.5" width="12" height="19" rx="1.5" />
        <path d="M6 8.5H18M6 14.5H18" />
      </svg>
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="2.5" y="4.5" width="19" height="15" rx="2" />
      <polygon points="10,9 16,12 10,15" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Split comic-panel frame icon for posts and reviews. */
export function PanelPostIcon({ size = 15, ...props }: ZeroIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="3" y="3" width="18" height="18" rx="1.5" />
      <path d="M3 10.5H21M11.5 10.5V21" />
    </svg>
  );
}

/** Poster/picture aspect frame icon for titles and artwork. */
export function PictureFrameIcon({ size = 15, ...props }: ZeroIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="4" y="2.5" width="16" height="19" rx="1.5" />
      <circle cx="9.5" cy="8.5" r="1.5" />
      <path d="M4 17.5L9.5 12.5L13.5 16L16.5 13.5L20 17" />
    </svg>
  );
}

/** Geometric archive reticle icon for Ask Archive AI. */
export function ArchiveAiIcon({ size = 15, ...props }: ZeroIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M12 2.5L14.3 9.7L21.5 12L14.3 14.3L12 21.5L9.7 14.3L2.5 12L9.7 9.7L12 2.5Z" />
    </svg>
  );
}
