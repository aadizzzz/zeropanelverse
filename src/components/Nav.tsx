import Link from "next/link";
import { NavLinks } from "@/components/NavLinks";
import { MobileNavMenu } from "@/components/MobileNavMenu";
import { logoutAction } from "@/lib/actions";
import { NavSearchButton } from "@/components/NavSearchButton";
import { UserAvatar } from "@/components/UserAvatar";
import { DmPlaneIcon, ZeroPanelMark } from "@/components/icons/ZeroIcons";
import { LEVEL_LABELS, type SessionUser } from "@/lib/auth";

export function Nav({ user }: { user: SessionUser | null }) {
  return (
    <header className="glass sticky top-0 z-50 border-b border-line">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-4 sm:px-6 sm:py-3">
        <Link href="/" className="group flex min-w-0 items-center gap-2 sm:gap-3">
          <span className="display grid h-8 w-8 shrink-0 place-items-center border border-paper/40 text-paper transition-colors group-hover:border-paper group-hover:bg-paper group-hover:text-ink sm:h-9 sm:w-9">
            <ZeroPanelMark size={18} />
          </span>
          <span className="min-w-0 leading-none">
            <span className="display block truncate text-sm tracking-tight text-paper sm:text-lg">
              ZeroPanel<span className="text-mute">Verse</span>
            </span>
            <span className="mono hidden text-[8px] text-mute sm:block">
              anime · manga · manhwa archive
            </span>
          </span>
        </Link>

        <NavLinks />

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <NavSearchButton isLoggedIn={Boolean(user)} />

          {user ? (
            <div className="flex items-center gap-2">
              <Link
                href="/messages"
                title="Direct Messages"
                aria-label="Direct Messages"
                className="flex h-9 w-9 items-center justify-center border border-line text-dim transition-colors hover:border-paper hover:text-paper"
              >
                <DmPlaneIcon size={15} />
              </Link>
              <Link
                href="/profile"
                className="flex items-center gap-2 border border-line px-2.5 py-1.5 transition-colors hover:border-paper"
              >
                <UserAvatar
                  username={user.username}
                  displayName={user.displayName}
                  avatarGlyph={user.avatarGlyph}
                  avatarUrl={user.avatarUrl}
                  sizeClass="h-6 w-6 text-[11px]"
                />
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block text-[11px] text-paper">{user.displayName}</span>
                  <span className="mono block text-[8px] text-mute">
                    {LEVEL_LABELS[user.experienceLevel]}
                  </span>
                </span>
              </Link>
              <form action={logoutAction} className="hidden sm:block">
                <button
                  type="submit"
                  className="mono border border-line px-2.5 py-2 text-[10px] text-mute transition-colors hover:border-paper hover:text-paper"
                >
                  Exit
                </button>
              </form>
            </div>
          ) : (
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Link
                href="/login"
                className="mono whitespace-nowrap border border-line px-2.5 py-1.5 text-[10px] text-dim transition-colors hover:border-paper hover:text-paper sm:px-3 sm:py-2"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="mono whitespace-nowrap bg-paper px-2.5 py-1.5 text-[10px] text-ink transition-opacity hover:opacity-80 sm:px-3 sm:py-2"
              >
                Sign up
              </Link>
            </div>
          )}
        </div>
      </div>

      <MobileNavMenu
        logoutSlot={
          user ? (
            <form action={logoutAction} className="mt-2">
              <button
                type="submit"
                className="mono w-full border border-line px-3 py-2 text-[10px] text-mute"
              >
                Sign out
              </button>
            </form>
          ) : null
        }
      />
    </header>
  );
}
