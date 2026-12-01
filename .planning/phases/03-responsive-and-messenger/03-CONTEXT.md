# Phase 3: Multi-Device UI Stability & Ultra-Reliable Messenger - Context

**Gathered:** 2026-12-01
**Status:** Ready for planning

<domain>
## Phase Boundary

Eliminate every responsive layout break across laptop (`1024px+`), tablet (`768px–1023px`), and mobile (`320px–639px`) viewports (navigation collisions, horizontal overflow, nested timeline crushes, cramped filters/forms, global iOS input auto-zoom), and resolve all remaining Messenger reliability gaps (401 retry loops, cross-tab account switch guard, numeric `?with=<id>` URL loop, SSR read-receipt race, SQL per-partner inbox aggregation + cursor pagination beyond 150/200 messages, DM user safety block/mute, visible sync/delivery alerts, and smooth tablet split-pane + mobile keyboard behavior).

</domain>

<decisions>
## Implementation Decisions

### Global Multi-Device Responsive Stability
- **D-01:** Eliminate tablet `768px–1023px` navbar collisions in `Nav.tsx` & `NavLinks.tsx` by keeping compact navigation drawer cleanly below `lg` (`1024px`) — or responsive spacing — AND wrapping the mobile menu in a small client component (`MobileNavMenu.tsx`) that automatically closes `<details>` whenever pathname/route changes!
- **D-02:** Apply `text-base sm:text-sm` (`16px` mobile input floor) across ALL inputs, selects, and textareas (`.field` in `globals.css`, `QuickSearchModal`, `AuthPanel`, `PanelThread`, `AskArchiveAI`, `WaitlistForm`, `LibraryFilters`, `Messenger`) so iOS Safari never auto-zooms when tapping ANY form field.
- **D-03:** Fix specific responsive container breaks identified in `CONCERNS.md`:
  - `src/app/title/[slug]/page.tsx` & `src/app/profile/page.tsx`: add `min-w-0` to `1fr` grid children, clamp fluid headline (`clamp(2rem, 8vw, 4.5rem)` instead of unbounded overflow), adjust `PanelThread` composer grid (`sm:grid-cols-2 lg:grid-cols-[1fr_140px_130px_130px]`) and `AskArchiveAI` so `1024px` laptop sidebars never crush inputs.
  - `src/app/timeline/page.tsx`, `src/app/globals.css`, `src/components/FranchiseTree.tsx`: soften mobile `.tree ul` indentation (`ml-2.5 pl-3 sm:ml-4 sm:pl-5`) and wrap row metadata (`min-w-0 flex-wrap`) cleanly on `375px` mobile.
  - `src/components/QuickSearchModal.tsx` & `src/components/UserSearchResultCard.tsx`: horizontal scrollable modal tabs + clean wrap/stack for action pills on narrow `375px` cards.
  - `src/components/LibraryFilters.tsx` & `src/app/streaming/page.tsx`: use `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` in `LibraryFilters` and remove rigid `lg:min-w-[560px]` squeeze in `streaming/page.tsx`.

### Ultra-Reliable Direct Messaging Architecture
- **D-04:** Fix concurrent read-receipt race in `MessagesPage` (`src/app/messages/page.tsx`) by awaiting `loadThreadMessages(..., true)` (when `initialPartner` exists) *before* computing `loadInboxSnapshot` or stripping current partner's unread count cleanly, AND replace global top-200 `loadInboxSnapshot` truncation with a SQL `DISTINCT ON` / per-partner aggregation query so older conversations and unread totals never vanish!
- **D-05:** Add keyset/cursor `"Load older messages"` pagination (`GET /api/messages?with=...&beforeId=...`) in `messages-server.ts` + `/api/messages/route.ts` + `Messenger.tsx` so conversations exceeding 150 messages remain browsable seamlessly while keeping Neon Realtime live-bound to the newest 150 rows.
- **D-06:** Fix `Messenger.tsx` reliability & auth sync:
  - Return `userId` in `/api/messages/live` and verify `res.status === 401` / `data.userId !== currentUser.id`: halt infinite 1s `useLiveQuery` retries on `401` and redirect cleanly to `/login?next=/messages` or reload to sync session across tabs.
  - Fix `?with=<numericId>` infinite fetch loop (`targetUsername` effect matches either `username` or numeric `String(id)`).
  - Add a subtle dismissible sync/send error toast/banner instead of silent error swallowing.
  - Add user block/unblock table (`user_blocks`) + API/actions (`POST/DELETE` or action in `messages-server.ts`) so any user can block/unblock another user from harassing them via DMs!
- **D-07:** Fix Messenger responsive layout across laptop, tablet, and mobile:
  - Keep tablet (`md: >= 768px`) in two-pane split mode (`md:grid md:grid-cols-[260px_1fr] lg:grid-cols-[320px_1fr]`) with global `<Nav>` intact instead of forcing single-pane mobile takeover on iPads (`768px–1023px`)! Apply full-screen mobile overlay ONLY at `< md` (`max-md:`, `< 768px`).
  - Fix short-laptop height (`lg:h-[calc(100dvh-130px)] lg:min-h-[420px] max-h-[820px]`) and flexible mobile inbox height (`flex-1` / `h-[calc(100dvh-9.5rem)]`) so 600px laptops and mobile `<details>` drawers never clip the bottom composer.
  - Render `showTitlePicker` cleanly as a bounded compact popover (`max-h-44`) or modal sheet when mobile keyboard height is constrained so the feed never collapses to 0px.

</decisions>

<canonical_refs>
## Canonical References

- `.planning/codebase/CONCERNS.md` § "1. Messaging Edge-Case Reliability Gaps" & § "2. Responsive UI Fragility"
- `.planning/codebase/ARCHITECTURE.md` § "Responsive & UI Layout Architecture"

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `src/components/Messenger.tsx` & `MessengerParts.tsx` already manage `VisualViewport`, optimistic pending items, and `useLiveQuery` separation.

</code_context>

<deferred>
## Deferred Ideas

None.

</deferred>

---

*Phase: 03-responsive-and-messenger*
*Context gathered: 2026-12-01*
