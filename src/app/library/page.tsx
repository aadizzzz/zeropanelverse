import Link from "next/link";
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { follows, panels, titles, users, type ExperienceLevel, type TitleFormat } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { ensureSeeded } from "@/lib/db-init";
import { TitleCard } from "@/components/TitleCard";
import { LibraryFilters } from "@/components/LibraryFilters";
import { UserSearchResultCard, type SearchUserResult } from "@/components/UserSearchResultCard";

import type { Metadata } from "next";
import { SITE_URL, generateBreadcrumbSchema, safeJsonLd } from "@/lib/seo";
import { searchAniList, cacheAniListTitle } from "@/lib/anilist";
import { escapeLikePattern } from "@/lib/security";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search & Library — Anime, Manga & Manhwa Catalog",
  description:
    "Search and browse the curated anime, manga, and manhwa catalog. Filter by format, audience experience level (Beginner, Mediocre, Elite), and discover top community panelists.",
  keywords: [
    "anime library",
    "manga catalog",
    "manhwa recommendations",
    "beginner anime watch order",
    "best anime ranked",
    "anime search engine",
    "community anime reviews",
  ],
  alternates: {
    canonical: `${SITE_URL}/library`,
  },
  openGraph: {
    title: "Search & Library — Anime, Manga & Manhwa Catalog | ZeroPanelVerse",
    description:
      "Explore the complete anime, manga, and manhwa archive. Filter by experience track, format, and search through community reviews.",
    url: `${SITE_URL}/library`,
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Anime, Manga & Manhwa Library | ZeroPanelVerse",
    description:
      "Explore the complete anime, manga, and manhwa archive. Filter by experience track, format, and search community panelists.",
  },
};

const FORMATS: TitleFormat[] = ["anime", "manga", "manhwa"];

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await ensureSeeded();
  const currentUser = await getCurrentUser();
  const params = await searchParams;

  const read = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value) ?? "";
  };

  const q = read("q").trim();
  const rawTab = read("tab");
  const tab: "all" | "titles" | "users" =
    rawTab === "users" || rawTab === "titles" ? rawTab : "all";
  const format = read("format");
  const genre = read("genre");
  const level = read("level");
  const sort = read("sort") || "popularity";

  // ================= 1. Build Titles Query =================
  const safeQ = q.slice(0, 64);
  const titleConditions: SQL[] = [];
  if (safeQ) {
    const like = `%${escapeLikePattern(safeQ)}%`;
    const search = or(
      ilike(titles.name, like),
      ilike(titles.altName, like),
      ilike(titles.studio, like),
      ilike(titles.synopsis, like),
      sql`${titles.genres}::text ilike ${like}`,
      sql`${titles.themes}::text ilike ${like}`,
    );
    if (search) titleConditions.push(search);
  }
  if (FORMATS.includes(format as TitleFormat)) {
    titleConditions.push(eq(titles.format, format as TitleFormat));
  }
  if (genre) {
    titleConditions.push(sql`${titles.genres} @> ${JSON.stringify([genre])}::jsonb`);
  }

  const levelOrder =
    level === "beginner"
      ? sql`(${titles.tiers} -> 'beginner' ->> 'difficulty')::int asc`
      : level === "mediocre"
        ? sql`(${titles.tiers} -> 'mediocre' ->> 'difficulty')::int asc`
        : level === "elite"
          ? sql`(${titles.tiers} -> 'elite' ->> 'difficulty')::int desc`
          : null;

  const titleOrderBy =
    levelOrder ??
    (sort === "rating"
      ? desc(titles.rating)
      : sort === "newest"
        ? desc(titles.year)
        : sort === "az"
          ? asc(titles.name)
          : desc(titles.popularity));

  const titleWhere = titleConditions.length > 0 ? and(...titleConditions) : undefined;

  // ================= 2. Build Users Query =================
  const userConditions: SQL[] = [];
  if (safeQ) {
    const cleanQ = (safeQ.startsWith("@") ? safeQ.slice(1) : safeQ).trim();
    const cleanLike = `%${escapeLikePattern(cleanQ)}%`;
    const userSearch = or(
      ilike(users.username, cleanLike),
      ilike(users.displayName, cleanLike),
      ilike(users.bio, cleanLike),
    );
    if (userSearch) userConditions.push(userSearch);
  }

  if (tab === "users" && (level === "beginner" || level === "mediocre" || level === "elite")) {
    userConditions.push(eq(users.experienceLevel, level as ExperienceLevel));
  }

  const userWhere = userConditions.length > 0 ? and(...userConditions) : undefined;

  const userOrderBy =
    sort === "rating"
      ? desc(sql`(select count(*)::int from panels p where p.user_id = users.id)`)
      : sort === "az"
        ? asc(users.displayName)
        : desc(sql`(select count(*)::int from follows f where f.following_id = users.id)`);

  let rows: any[] = [];
  let genres: string[] = [];
  let userResults: SearchUserResult[] = [];
  let formatCounts = { anime: 0, manga: 0, manhwa: 0 };

  try {
    const [dbTitles, allGenres, dbUsers, currentUserFollows, formatRows] = await Promise.all([
      db.select().from(titles).where(titleWhere).orderBy(titleOrderBy).limit(48),
      db.select({ genres: titles.genres }).from(titles),
      // Query users whenever q is entered, or tab is "users", or tab is "all"
      q || tab === "users"
        ? db
            .select({
              id: users.id,
              username: users.username,
              displayName: users.displayName,
              bio: users.bio,
              experienceLevel: users.experienceLevel,
              avatarGlyph: users.avatarGlyph,
              followersCount: sql<number>`(select count(*)::int from follows f where f.following_id = users.id)`,
              reviewsCount: sql<number>`(select count(*)::int from panels p where p.user_id = users.id)`,
              latestHeadline: sql<string | null>`(select p.headline from panels p where p.user_id = users.id order by p.created_at desc limit 1)`,
              latestTitleName: sql<string | null>`(select t.name from panels p join titles t on t.id = p.title_id where p.user_id = users.id order by p.created_at desc limit 1)`,
              latestRating: sql<number | null>`(select p.rating from panels p where p.user_id = users.id order by p.created_at desc limit 1)`,
              latestSlug: sql<string | null>`(select t.slug from panels p join titles t on t.id = p.title_id where p.user_id = users.id order by p.created_at desc limit 1)`,
            })
            .from(users)
            .where(userWhere)
            .orderBy(userOrderBy)
            .limit(tab === "users" ? 40 : 8)
        : // If tab is "all" and no query, fetch top 3 featured panelists
          db
            .select({
              id: users.id,
              username: users.username,
              displayName: users.displayName,
              bio: users.bio,
              experienceLevel: users.experienceLevel,
              avatarGlyph: users.avatarGlyph,
              followersCount: sql<number>`(select count(*)::int from follows f where f.following_id = users.id)`,
              reviewsCount: sql<number>`(select count(*)::int from panels p where p.user_id = users.id)`,
              latestHeadline: sql<string | null>`(select p.headline from panels p where p.user_id = users.id order by p.created_at desc limit 1)`,
              latestTitleName: sql<string | null>`(select t.name from panels p join titles t on t.id = p.title_id where p.user_id = users.id order by p.created_at desc limit 1)`,
              latestRating: sql<number | null>`(select p.rating from panels p where p.user_id = users.id order by p.created_at desc limit 1)`,
              latestSlug: sql<string | null>`(select t.slug from panels p join titles t on t.id = p.title_id where p.user_id = users.id order by p.created_at desc limit 1)`,
            })
            .from(users)
            .orderBy(
              desc(sql`(select count(*)::int from follows f where f.following_id = users.id)`),
            )
            .limit(3),
      currentUser
        ? db
            .select({ followingId: follows.followingId })
            .from(follows)
            .where(eq(follows.followerId, currentUser.id))
        : Promise.resolve([]),
      db
        .select({ format: titles.format, count: sql<number>`count(*)::int` })
        .from(titles)
        .groupBy(titles.format),
    ]);

    rows = dbTitles;

    formatCounts = {
      anime: formatRows.find((r) => r.format === "anime")?.count ?? 0,
      manga: formatRows.find((r) => r.format === "manga")?.count ?? 0,
      manhwa: formatRows.find((r) => r.format === "manhwa")?.count ?? 0,
    };

    // If query q returned few results, dynamically search the vast AniList catalog of 100,000+ titles
    if (q && rows.length < 24) {
      try {
        const anilistResults = await searchAniList({
          q,
          format: format || undefined,
          perPage: 12,
        });

        for (const item of anilistResults) {
          const cached = await cacheAniListTitle(item);
          if (
            cached &&
            !rows.some(
              (r) =>
                r.id === cached.id ||
                r.slug === cached.slug ||
                r.name.toLowerCase() === cached.name.toLowerCase(),
            )
          ) {
            rows.push(cached);
          }
        }
      } catch (apiErr) {
        console.warn("Library AniList search augmentation error:", apiErr);
      }
    }

    genres = [...new Set(allGenres.flatMap((row) => row.genres))].sort((a, b) =>
      a.localeCompare(b),
    );

    const followingSet = new Set(currentUserFollows.map((f) => f.followingId));

    userResults = dbUsers.map((u) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      bio: u.bio,
      experienceLevel: u.experienceLevel as ExperienceLevel,
      avatarGlyph: u.avatarGlyph,
      followersCount: u.followersCount ?? 0,
      reviewsCount: u.reviewsCount ?? 0,
      latestReview: u.latestHeadline
        ? {
            headline: u.latestHeadline,
            titleName: u.latestTitleName ?? "",
            rating: u.latestRating ?? 0,
            slug: u.latestSlug ?? undefined,
          }
        : null,
      isFollowing: followingSet.has(u.id),
      isSelf: currentUser ? currentUser.id === u.id : false,
    }));
  } catch (err) {
    console.warn("Library DB query fallback:", err);
    // Fallback to static seed data
    const { seedTitles, seedPanels } = await import("@/lib/seed-data");
    rows = seedTitles;
    formatCounts = {
      anime: seedTitles.filter((r) => r.format === "anime").length,
      manga: seedTitles.filter((r) => r.format === "manga").length,
      manhwa: seedTitles.filter((r) => r.format === "manhwa").length,
    };
    genres = [...new Set(seedTitles.flatMap((row) => row.genres))].sort((a, b) =>
      a.localeCompare(b),
    );

    const fallbackUsers = [
      {
        id: 1,
        username: "panelnewbie",
        displayName: "Rin (Newbie)",
        bio: "Six months into anime. Currently logging everything I watch so other beginners can dodge the confusing stuff.",
        experienceLevel: "beginner" as const,
        avatarGlyph: "新",
      },
      {
        id: 2,
        username: "midwatch_mira",
        displayName: "Mira",
        bio: "Two hundred titles deep. I care about pacing, adaptation quality and which studio saved money on episode 7.",
        experienceLevel: "mediocre" as const,
        avatarGlyph: "M",
      },
      {
        id: 3,
        username: "archivist_k",
        displayName: "Archivist K",
        bio: "Manga-first since the 90s. I write long-form breakdowns of paneling, causality and authorial intent.",
        experienceLevel: "elite" as const,
        avatarGlyph: "K",
      },
      {
        id: 4,
        username: "aadizzzz",
        displayName: "Aditya",
        bio: "Platform creator & anime enthusiast",
        experienceLevel: "mediocre" as const,
        avatarGlyph: "A",
      },
      {
        id: 5,
        username: "aadizz",
        displayName: "Aditya Dhiman",
        bio: "Watching & reviewing anime, manga, and manhwas",
        experienceLevel: "mediocre" as const,
        avatarGlyph: "A",
      },
    ];

    const cleanQ = (q.startsWith("@") ? q.slice(1) : q).toLowerCase();
    userResults = fallbackUsers
      .filter(
        (u) =>
          !cleanQ ||
          u.username.toLowerCase().includes(cleanQ) ||
          u.displayName.toLowerCase().includes(cleanQ) ||
          u.bio.toLowerCase().includes(cleanQ),
      )
      .map((u) => {
        const uPanels = seedPanels.filter((p) => p.username === u.username);
        const latest = uPanels[0];
        const t = latest ? seedTitles.find((st) => st.slug === latest.titleSlug) : null;
        return {
          ...u,
          followersCount: u.username === "midwatch_mira" ? 2 : 1,
          reviewsCount: uPanels.length,
          latestReview: latest
            ? {
                headline: latest.headline,
                titleName: t?.name ?? latest.titleSlug,
                rating: latest.rating,
                slug: latest.titleSlug,
              }
            : null,
          isFollowing: false,
          isSelf: false,
        };
      });
  }

  const isLoggedIn = Boolean(currentUser);
  const showUsersSection = (tab === "all" || tab === "users") && (q ? userResults.length > 0 : tab === "users" || userResults.length > 0);
  const showTitlesSection = tab === "all" || tab === "titles";
  const breadcrumbSchema = generateBreadcrumbSchema([
    { name: "Home", path: "/" },
    { name: "Library", path: "/library" },
  ]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(breadcrumbSchema) }}
      />
      <div className="mono flex flex-wrap items-center gap-3 text-[9px] text-mute">
        <span className="h-px w-10 bg-paper/40" />
        the archive & community search
        <span className="mono border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[9px] text-emerald-300 flex items-center gap-1.5 ml-auto">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
          Live Archive: {formatCounts.anime} Anime • {formatCounts.manga} Manga • {formatCounts.manhwa} Manhwa (100,000+ Universe Connected)
        </span>
      </div>
      <h1 className="display mt-5 text-5xl text-paper sm:text-7xl">
        {tab === "users" ? "Panelists & Users" : "Search & Library"}
      </h1>
      <p className="mt-4 max-w-2xl text-[14px] leading-relaxed text-dim">
        Search every anime, manga, and manhwa in the archive — and discover community panelists,
        follow their reading journeys, and read their spoiler-graded reviews.
      </p>

      {/* Filter and search bar */}
      <div className="mt-8">
        <LibraryFilters
          query={{ q, tab, format, genre, level, sort }}
          genres={genres}
          titleCount={rows.length}
          userCount={userResults.length}
          formatCounts={formatCounts}
        />
      </div>

      {/* ================= USERS SECTION ================= */}
      {showUsersSection ? (
        <section className="mt-12">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <div>
              <h2 className="display text-xl text-paper sm:text-2xl">
                {q ? `Matched Panelists (${userResults.length})` : `Community Panelists (${userResults.length})`}
              </h2>
              <p className="mono mt-1 text-[10px] text-mute">
                Follow panelists to stay updated and see their reviews across titles
              </p>
            </div>
            {tab === "all" && userResults.length > 0 && !q ? (
              <Link
                href="/library?tab=users"
                className="mono text-[10.5px] text-paper hover:underline"
              >
                Browse all panelists →
              </Link>
            ) : null}
          </div>

          {userResults.length === 0 ? (
            <div className="panel mt-6 p-8 text-center">
              <h3 className="display text-xl text-paper">No panelists found</h3>
              <p className="mt-2 text-xs text-dim">
                No user matched &ldquo;{q}&rdquo;. Try searching by username (e.g. @archivist_k or mira).
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {userResults.map((user) => (
                <UserSearchResultCard
                  key={user.id}
                  user={user}
                  isLoggedIn={isLoggedIn}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* ================= TITLES SECTION ================= */}
      {showTitlesSection ? (
        <section className={showUsersSection ? "mt-14" : "mt-8"}>
          <div className="flex flex-wrap items-center justify-between border-b border-line pb-3">
            <div>
              <h2 className="display text-xl text-paper sm:text-2xl">
                {q ? `Matched Titles (${rows.length})` : `Titles Catalog (${rows.length})`}
              </h2>
              <p className="mono mt-1 text-[10px] text-mute flex items-center gap-2">
                <span>Real-time: {formatCounts.anime} Anime • {formatCounts.manga} Manga • {formatCounts.manhwa} Manhwa</span>
                <span className="text-paper/30">•</span>
                <span className="text-emerald-400">100,000+ Universe Connected</span>
              </p>
            </div>
            <span className="mono text-[10px] text-dim">
              Showing {rows.length} {format && format !== "all" ? format : "titles"}
            </span>
          </div>

          {rows.length === 0 ? (
            <div className="panel mt-6 p-12 text-center">
              <h2 className="display text-2xl text-paper">No titles match that</h2>
              <p className="mt-3 text-[13.5px] text-dim">
                {userResults.length > 0
                  ? `No titles matched "${q}", but matching panelists were found above.`
                  : "Try clearing your filters, or search for a studio like MAPPA, Madhouse or Redice."}
              </p>
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {rows.map((title) => (
                <TitleCard key={title.id} title={title} />
              ))}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
