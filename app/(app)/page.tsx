"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Flame, Film, Hash, Eye, Heart } from "lucide-react";
import { Feed, StoryBar, type FeedTab } from "@/components/feed/Feed";
import type { PostCardData } from "@/components/feed/PostCard";
import { formatRelativeTime } from "@/lib/posts";

const TABS: { id: FeedTab; label: string }[] = [
  { id: "home", label: "For you" },
  { id: "following", label: "Following" },
  { id: "popular", label: "Popular" },
  { id: "reels", label: "Reels" },
  { id: "jobs", label: "Jobs" },
  { id: "files", label: "Files" },
];

type TrendingData = {
  famous: PostCardData[];
  reels: PostCardData[];
  tags: { tag: string; count: number }[];
};

export default function HomePage() {
  const { data: session } = useSession();
  const viewerKey = session?.user?.id ?? "guest";
  const [tab, setTab] = useState<FeedTab>("home");
  const [trending, setTrending] = useState<TrendingData>({
    famous: [],
    reels: [],
    tags: [],
  });

  useEffect(() => {
    const cacheTimer = window.setTimeout(() => {
      try {
        const cached = sessionStorage.getItem(`postrr.trending.${viewerKey}`);
        if (cached) setTrending(JSON.parse(cached) as TrendingData);
      } catch { /* cache is optional */ }
    }, 0);
    fetch("/api/posts?tab=trending", { headers: { "x-silent": "1" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) { const next = { famous: d.famous ?? [], reels: d.reels ?? [], tags: d.tags ?? [] }; setTrending(next); try { sessionStorage.setItem(`postrr.trending.${viewerKey}`, JSON.stringify(next)); } catch { /* cache is optional */ } }
      })
      .catch(() => {});
    return () => window.clearTimeout(cacheTimer);
  }, [viewerKey]);

  return (
    <div className="grid xl:grid-cols-[1fr_310px] gap-6 items-start">
      <div className="space-y-5 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.22em] text-[var(--accent-2)] font-semibold">
              Home Feed
            </p>
            <h1 className="display text-3xl sm:text-4xl font-bold">Today on Postrr</h1>
          </div>
          <Link href="/compose" className="sm:hidden accent-btn rounded-xl px-4 py-2 text-xs text-center">
            + Create
          </Link>
        </div>

        <StoryBar />

        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap border transition ${
                tab === t.id
                  ? "pill-active"
                  : "border-[var(--line)] bg-[var(--bg-input)] text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <Feed tab={tab} />
      </div>

      <aside className="hidden xl:block space-y-4 sticky top-6">
        <section className="card p-4 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <Flame className="w-4 h-4 text-[var(--accent)]" /> Most Famous Posts
          </h2>
          {trending.famous.slice(0, 4).map((p) => (
            <Link
              key={p.id}
              href={`/p/${p.id}`}
              className="block p-2.5 rounded-xl hover:bg-[var(--bg-hover)] transition space-y-1"
            >
              <p className="text-xs font-medium line-clamp-2">{p.caption}</p>
              <div className="flex items-center gap-2 text-[10px] text-[var(--muted)]">
                <Link href={`/u/${p.author.username}`} className="hover:underline">@{p.author.username}</Link>
                <span>· {formatRelativeTime(p.createdAt)}</span>
                <span className="ml-auto flex items-center gap-1">
                  <Heart className="w-3 h-3 text-[var(--accent)]" /> {p.likeCount}
                </span>
                <span className="flex items-center gap-0.5">
                  <Eye className="w-3 h-3" /> {p.views ?? 0}
                </span>
              </div>
            </Link>
          ))}
          {trending.famous.length === 0 && (
            <p className="text-xs text-[var(--muted)]">Trending posts will appear here.</p>
          )}
        </section>

        <section className="card p-4 space-y-3">
          <h2 className="text-sm font-bold flex items-center gap-1.5">
            <Film className="w-4 h-4 text-pink-400" /> Trending Reels
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {trending.reels.slice(0, 5).map((r) => (
              <div key={r.id} className="relative rounded-xl overflow-hidden aspect-[3/4] bg-black group border border-[var(--line)]">
                <Link href={`/p/${r.id}`} aria-label={`Open reel by @${r.author.username}`} className="absolute inset-0">
                {r.mediaUrl && (
                  <video src={r.mediaUrl} muted playsInline preload="none" className="w-full h-full object-cover" />
                )}
                </Link>
                <div className="absolute inset-x-0 bottom-0 p-2 bg-gradient-to-t from-black/90 to-transparent text-white">
                  <Link href={`/u/${r.author.username}`} className="relative text-[10px] font-medium truncate hover:underline">@{r.author.username}</Link>
                  <p className="text-[9px] opacity-80">{r.views ?? 0} views</p>
                </div>
              </div>
            ))}
          </div>
          {trending.reels.length === 0 && (
            <p className="text-xs text-[var(--muted)]">No reels yet — share a vertical clip!</p>
          )}
        </section>

        {trending.tags.length > 0 && (
          <section className="card p-4 space-y-2.5">
            <h2 className="text-sm font-bold flex items-center gap-1.5">
              <Hash className="w-4 h-4 text-[var(--accent-2)]" /> Trending Topics
            </h2>
            <div className="flex flex-wrap gap-1.5">
              {trending.tags.map((item) => (
                <Link
                  key={item.tag}
                  href={`/search?q=${encodeURIComponent(item.tag)}`}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-[var(--bg-input)] border border-[var(--line)] hover:border-[var(--accent-2)] transition"
                >
                  #{item.tag} <span className="text-[var(--muted)]">· {item.count}</span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </aside>
    </div>
  );
}
