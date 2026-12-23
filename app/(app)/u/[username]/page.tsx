"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Ban,
  ExternalLink,
  Lock,
  MapPin,
  Search,
  ShieldAlert,
  X,
  VolumeX,
} from "lucide-react";
import { PostCard, type PostCardData } from "@/components/feed/PostCard";

type Profile = {
  user: {
    id: string;
    name: string;
    username: string;
    bio?: string;
    location?: string;
    website?: string;
    designation?: string;
    email?: string | null;
    role?: string;
    socialLinks?: Record<string, string> | null;
    image?: string;
    isPrivate?: boolean;
    createdAt?: string;
    counts: { followers: number; following: number; posts: number };
  };
  viewer: {
    following: boolean;
    followRequested?: boolean;
    muted: boolean;
    restricted: boolean;
    blocked: boolean;
    isSelf: boolean;
    privateLocked?: boolean;
  };
  posts: PostCardData[];
};

const KINDS = ["ALL", "POST", "PHOTO", "REEL", "JOB", "FILE"] as const;
type ConnectionUser = { id: string; name: string | null; username: string | null; image: string | null; bio: string | null };

export default function ProfilePage() {
  const params = useParams<{ username: string }>();
  const [data, setData] = useState<Profile | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<(typeof KINDS)[number]>("ALL");
  const [feedback, setFeedback] = useState("");
  const [connectionType, setConnectionType] = useState<"followers" | "following" | null>(null);
  const [connections, setConnections] = useState<ConnectionUser[]>([]);
  const [connectionsLoading, setConnectionsLoading] = useState(false);

  async function load(q = query, k = kind) {
    const sp = new URLSearchParams();
    if (q.trim()) sp.set("q", q.trim());
    if (k !== "ALL") sp.set("kind", k);
    const res = await fetch(`/api/users/${params.username}?${sp.toString()}`);
    if (res.status === 404) {
      setNotFound(true);
      return;
    }
    if (res.ok) setData(await res.json());
  }

  useEffect(() => {
    void load("", "ALL");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.username]);

  async function act(path: "follow" | "block" | "mute" | "restrict") {
    const previous = data;
    if (path === "follow" && data) {
      const requestFlow = Boolean(data.user.isPrivate && !data.viewer.following);
      setData({ ...data, viewer: { ...data.viewer, following: requestFlow ? false : !data.viewer.following, followRequested: requestFlow ? !data.viewer.followRequested : false }, user: { ...data.user, counts: { ...data.user.counts, followers: requestFlow ? data.user.counts.followers : data.user.counts.followers + (data.viewer.following ? -1 : 1) } } });
      setFeedback(requestFlow ? (data.viewer.followRequested ? "Cancelling request…" : "Sending request…") : data.viewer.following ? "Unfollowing…" : "Following…");
    }
    const res = await fetch(`/api/users/${params.username}/${path}`, { method: "POST" });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (path === "follow" && previous) setData(previous);
      setFeedback(payload.error || "Action failed");
      return;
    }
    setFeedback(
      path === "restrict"
        ? payload.restricted
          ? "User restricted: their comments are only visible to you and them."
          : "User unrestricted."
        : path === "block"
          ? payload.blocked
            ? "User blocked."
            : "User unblocked."
          : path === "mute"
            ? payload.muted
              ? "User muted."
              : "User unmuted."
            : payload.requested
              ? "Follow request sent."
              : payload.cancelledRequest
                ? "Follow request cancelled."
                : "",
    );
    if (path !== "follow") await load();
  }

  async function startDirect() {
    if (!data) return;
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "DIRECT", memberIds: [data.user.id] }),
    });
    const payload = await res.json();
    if (payload.id) {
      window.location.href = `/messages?conversation=${encodeURIComponent(payload.id)}`;
    } else {
      setFeedback(payload.error || "Cannot start conversation.");
    }
  }

  async function openConnections(type: "followers" | "following") {
    setConnectionType(type);
    setConnectionsLoading(true);
    try {
      const res = await fetch(`/api/users/${params.username}/connections?type=${type}`);
      const payload = await res.json();
      if (!res.ok) { setFeedback(payload.error || "Could not load connections"); setConnectionType(null); return; }
      setConnections(payload.items ?? []);
    } finally { setConnectionsLoading(false); }
  }

  if (notFound) return <p className="card p-6 text-sm text-[var(--muted)]">Profile not found.</p>;
  if (!data) return <p className="text-sm text-[var(--muted)]">Loading profile...</p>;

  return (
    <div className="space-y-6">
      <section className="card overflow-hidden">
        <div className="h-24 bg-gradient-to-r from-[#ff7a3d]/40 via-[#8b5cf6]/35 to-[#3ee0b1]/35" />
        <div className="px-6 pb-6 -mt-10 space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                data.user.image ||
                `https://api.dicebear.com/9.x/initials/svg?seed=${data.user.username}`
              }
              alt=""
              className="w-24 h-24 rounded-3xl object-cover ring-4 ring-[var(--bg-raised)]"
            />
            <div className="flex-1 min-w-[200px] pt-8">
              <div className="flex items-center gap-2">
                <h1 className="display text-2xl font-bold">{data.user.name}</h1>
                {data.user.isPrivate && (
                  <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-[var(--bg-input)] text-[var(--muted)]">
                    <Lock className="w-3 h-3" /> Private
                  </span>
                )}
              </div>
              <p className="text-sm text-[var(--muted)]">@{data.user.username}</p>
              {data.user.designation && <p className="mt-1 text-sm font-medium text-[var(--accent-2)]">{data.user.designation}</p>}
            </div>
          </div>

          {data.user.bio && <p className="text-sm leading-relaxed">{data.user.bio}</p>}

          {(data.user.website || Object.values(data.user.socialLinks ?? {}).some(Boolean)) && <div className="flex flex-wrap gap-2">{data.user.website && <a href={data.user.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] px-3 py-1.5 text-xs text-[var(--accent-2)] hover:bg-[var(--bg-hover)]"><ExternalLink className="w-3 h-3" /> Website</a>}{Object.entries(data.user.socialLinks ?? {}).filter(([, url]) => Boolean(url)).map(([network, url]) => <a key={network} href={url} target="_blank" rel="noreferrer" className="rounded-full border border-[var(--line)] px-3 py-1.5 text-xs capitalize hover:bg-[var(--bg-hover)]">{network}</a>)}</div>}

          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--muted)]">
            {data.user.location && (
              <span className="flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" /> {data.user.location}
              </span>
            )}
            {data.user.website && (
              <a
                href={data.user.website}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-[var(--accent-2)] hover:underline"
              >
                <ExternalLink className="w-3.5 h-3.5" /> {data.user.website}
              </a>
            )}
          </div>

          <div className="flex gap-5 text-sm">
            <span>
              <strong>{data.user.counts.posts}</strong>{" "}
              <span className="text-[var(--muted)]">posts</span>
            </span>
            <button type="button" onClick={() => void openConnections("followers")} className="hover:text-[var(--accent-2)]">
              <strong>{data.user.counts.followers}</strong>{" "}
              <span className="text-[var(--muted)]">followers</span>
            </button>
            <button type="button" onClick={() => void openConnections("following")} className="hover:text-[var(--accent-2)]">
              <strong>{data.user.counts.following}</strong>{" "}
              <span className="text-[var(--muted)]">following</span>
            </button>
          </div>
          {data.viewer.isSelf && <div className="flex flex-wrap items-center gap-3 border-t border-[var(--line)] pt-4 text-xs text-[var(--muted)]"><span>{data.user.email}</span>{data.user.role && <span>Account role: {data.user.role}</span>}<Link href="/settings" className="ml-auto accent-btn rounded-xl px-4 py-2 text-xs">Edit profile & settings</Link></div>}

          {!data.viewer.isSelf && (
            <div className="flex flex-wrap gap-2">
              {!data.viewer.blocked && (
                <>
                  <button
                    onClick={() => void act("follow")}
                    className="accent-btn rounded-xl px-4 py-2 text-xs"
                  >
                    {data.viewer.following ? "Following" : data.viewer.followRequested ? "Requested" : "Follow"}
                  </button>
                  <button
                    onClick={() => void startDirect()}
                    className="rounded-xl px-4 py-2 text-xs bg-[var(--bg-input)] border border-[var(--line)] hover:bg-[var(--bg-hover)]"
                  >
                    Message
                  </button>
                  <button
                    onClick={() => void act("restrict")}
                    className={`rounded-xl px-3.5 py-2 text-xs border flex items-center gap-1.5 ${
                      data.viewer.restricted
                        ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                        : "bg-[var(--bg-input)] border-[var(--line)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    {data.viewer.restricted ? "Restricted" : "Restrict"}
                  </button>
                  <button
                    onClick={() => void act("mute")}
                    className={`rounded-xl px-3.5 py-2 text-xs border flex items-center gap-1.5 ${
                      data.viewer.muted
                        ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                        : "bg-[var(--bg-input)] border-[var(--line)] hover:bg-[var(--bg-hover)]"
                    }`}
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                    {data.viewer.muted ? "Muted" : "Mute"}
                  </button>
                </>
              )}
              <button
                onClick={() => void act("block")}
                className={`rounded-xl px-3.5 py-2 text-xs border flex items-center gap-1.5 ${
                  data.viewer.blocked
                    ? "border-red-500/50 bg-red-500/20 text-red-300"
                    : "bg-[var(--bg-input)] border-[var(--line)] text-red-400 hover:bg-red-500/10"
                }`}
              >
                <Ban className="w-3.5 h-3.5" />
                {data.viewer.blocked ? "Unblock" : "Block"}
              </button>
            </div>
          )}

          {feedback && <p className="text-xs text-[var(--accent-2)]">{feedback}</p>}
        </div>
      </section>

      {data.viewer.blocked ? (
        <p className="card p-6 text-center text-sm text-[var(--muted)]">
          You have blocked @{data.user.username}. Unblock to view their posts.
        </p>
      ) : data.viewer.privateLocked ? (
        <p className="card p-6 text-center text-sm text-[var(--muted)] flex items-center justify-center gap-2">
          <Lock className="w-4 h-4" /> This account is private. Follow to view their posts.
        </p>
      ) : (
        <>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void load(query, kind);
            }}
            className="card p-3 space-y-3"
          >
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={`Search @${data.user.username}'s posts or files...`}
                  className="w-full input-surface rounded-xl pl-9 pr-3 py-2 text-sm"
                />
              </div>
              <button className="accent-btn rounded-xl px-4 text-xs">Search</button>
            </div>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    void load(query, k);
                  }}
                  className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition ${
                    kind === k
                      ? "pill-active"
                      : "border-[var(--line)] bg-[var(--bg-input)] text-[var(--muted)]"
                  }`}
                >
                  {k === "ALL" ? "All" : k[0] + k.slice(1).toLowerCase() + "s"}
                </button>
              ))}
            </div>
          </form>

          <div className="space-y-4">
            {data.posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                onChange={(next) =>
                  setData((prev) =>
                    prev
                      ? {
                          ...prev,
                          posts: prev.posts.map((item) =>
                            item.id === post.id ? { ...item, ...next } : item,
                          ),
                        }
                      : prev,
                  )
                }
              />
            ))}
            {data.posts.length === 0 && (
              <p className="card p-6 text-center text-sm text-[var(--muted)]">
                No matching posts found.
              </p>
            )}
          </div>
        </>
      )}
      {connectionType && (
        <div className="fixed inset-0 z-50 bg-black/65 p-4 flex items-center justify-center" onMouseDown={(event) => { if (event.target === event.currentTarget) setConnectionType(null); }}>
          <section role="dialog" aria-modal="true" aria-label={connectionType} className="card w-full max-w-md max-h-[80vh] overflow-hidden flex flex-col">
            <header className="p-4 border-b border-[var(--line)] flex items-center justify-between">
              <h2 className="font-bold capitalize">{connectionType}</h2>
              <button type="button" onClick={() => setConnectionType(null)} aria-label="Close"><X className="w-4 h-4" /></button>
            </header>
            <div className="overflow-y-auto p-2">
              {connectionsLoading ? <p className="p-4 text-sm text-[var(--muted)]">Loading…</p> : connections.map((person) => (
                <Link key={person.id} href={`/u/${person.username}`} onClick={() => setConnectionType(null)} className="flex items-center gap-3 p-3 rounded-xl hover:bg-[var(--bg-hover)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={person.image || `https://api.dicebear.com/9.x/initials/svg?seed=${person.username || "user"}`} alt="" className="w-10 h-10 rounded-full object-cover" />
                  <span className="min-w-0"><strong className="block text-sm truncate">{person.name || person.username}</strong><span className="text-xs text-[var(--muted)]">@{person.username}</span></span>
                </Link>
              ))}
              {!connectionsLoading && connections.length === 0 && <p className="p-4 text-sm text-[var(--muted)]">No {connectionType} yet.</p>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
