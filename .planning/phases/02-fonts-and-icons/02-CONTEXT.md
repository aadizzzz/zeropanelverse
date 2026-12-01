# Phase 2: Custom Fonts, Icon Pack & Brand Iconography - Context

**Gathered:** 2026-12-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Eliminate all random keyboard emojis and ad-hoc Unicode control glyphs across ZeroPanelVerse (`✈️`, `🔍`, `🎬`, `👥`, `📝`, `📑`, `💬`, `✨`, `⚡`, `⚠️`, `🔒`, `✓`, etc.), bundle a cohesive monochrome vector icon system (`lucide-react` + bespoke ZeroPanelVerse SVG icons and crests in `src/components/icons/ZeroIcons.tsx`), unify `<UserAvatar>` across every user/panel/message surface, and load custom Google Fonts (`Archivo_Black`, `Space_Grotesk`, `JetBrains_Mono`) via `next/font/google`.

</domain>

<decisions>
## Implementation Decisions

### Custom Typography & Webfont System
- **D-01:** Load `Archivo_Black` (`--font-display`), `Space_Grotesk` (`--font-body`), and `JetBrains_Mono` (`--font-mono`) via `next/font/google` in `src/app/layout.tsx`, bind CSS variable classes onto `<html>`, and update `@theme` in `src/app/globals.css` so `.display`, `body`, and `.mono` render crisp, deterministic web typography across Windows, macOS, Android, and iOS.
- **D-02:** Raise sub-minimum micro-label readability where tiny `text-[7px]`/`text-[8px]` labels hurt mobile legibility while preserving ZeroPanelVerse's tight neo-noir editorial framing.
- **D-03:** Refine `src/app/icon.svg` into a sharp bespoke ink-and-panel monochrome `0P` frame emblem and upgrade `src/app/opengraph-image.tsx` typography framing cleanly.

### Icon Pack + Custom ZeroPanelVerse SVG Library
- **D-04:** Install `lucide-react` as the standard geometric `currentColor` icon pack (`strokeWidth={1.75}` default) for crisp UI actions across DMs, profile, followers/following, posts, pictures, texts/notes, search, close/clear, vote arrows, spoilers, locks, checks, and alerts.
- **D-05:** Build custom ZeroPanelVerse brand SVG components in `src/components/icons/ZeroIcons.tsx` tailored specifically to the app:
  - `ZeroPanelMark` (monochrome double-panel `0P` crest)
  - `BeginnerLensIcon`, `MediocreLensIcon`, `EliteLensIcon` (progressive optical/aperture panel badges)
  - `DmPaperPlaneIcon` (geometric angled ink-fold direct message icon)
  - `MangaFrameIcon`, `AnimeReelIcon`, `ManhwaScrollIcon` (format icons replacing `📺`, `📖`, `⚡`)
  - `PicturePanelIcon`, `PostScrollIcon` (for pictures/posters and panel posts/reviews)
- **D-06:** Build a single reusable `src/components/UserAvatar.tsx` component (supporting custom uploaded image + crisp fallback glyph + accessible sizing) and render uploaded user avatars consistently in `Nav`, `Messenger`, `MessengerParts`, `PanelThread`, `panels/page.tsx`, `UserSearchResultCard`, `ProfileFeedTabs` (posts, followers, following), `profile/page.tsx`, and `u/[username]/page.tsx`.

</decisions>

<canonical_refs>
## Canonical References

- `.planning/codebase/STRUCTURE.md` § "Emoji, Symbol, SVG & Font Footprint Inventory" — Exact file:line inventory of every emoji and font token
- `.planning/codebase/CONCERNS.md` § "3. Random Keyboard Emojis" & § "4. Typography & Font Setup"

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/app/globals.css` already binds `.display`, `.mono`, `--color-ink`, `--color-paper`, `--accent`.
- `src/components/MessengerParts.tsx` already has `PartnerAvatar` which can delegate to or share `<UserAvatar>`.

</code_context>

<deferred>
## Deferred Ideas

None.

</deferred>

---

*Phase: 02-fonts-and-icons*
*Context gathered: 2026-12-01*
