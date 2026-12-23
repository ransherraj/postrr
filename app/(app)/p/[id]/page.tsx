"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Clock, Eye, FileText } from "lucide-react";
import { PostCard, type PostCardData } from "@/components/feed/PostCard";
import { formatBytes } from "@/lib/media";
import { formatPostDateTime } from "@/lib/posts";

type CommentNode = {
  id: string;
  body: string;
  deleted?: boolean;
  createdAt?: string;
  author: { id: string; username: string | null };
  replies: CommentNode[];
};

export default function PostPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { data: session } = useSession();
  const [post, setPost] = useState<PostCardData | null>(null);
  const [comments, setComments] = useState<CommentNode[]>([]);
  const [reply, setReply] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("spam");
  const [editing, setEditing] = useState(false);
  const [captionDraft, setCaptionDraft] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [notFound, setNotFound] = useState(false);

  async function load(trackView = false) {
    const [postRes, commentRes] = await Promise.all([
      fetch(`/api/posts/${params.id}${trackView ? "?view=1" : ""}`),
      fetch(`/api/posts/${params.id}/comments`),
    ]);
    if (postRes.status === 404) {
      setNotFound(true);
      return;
    }
    if (postRes.ok) {
      const p: PostCardData = await postRes.json();
      setPost(p);
      setCaptionDraft(p.caption);
    }
    if (commentRes.ok) {
      const data = await commentRes.json();
      setComments(data.items ?? []);
    }
  }

  useEffect(() => {
    void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.id]);

  const viewerId = session?.user?.id;
  const isMod = session?.user?.role === "ADMIN" || session?.user?.role === "MODERATOR";
  const isOwner = Boolean(post && viewerId && post.author.id === viewerId);

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!captionDraft.trim()) return;
    const res = await fetch(`/api/posts/${params.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ caption: captionDraft.trim() }),
    });
    if (res.ok) {
      setPost(await res.json());
      setEditing(false);
      setStatusMsg("Post updated.");
    } else {
      const data = await res.json();
      setStatusMsg(data.error || "Update failed.");
    }
  }

  async function deletePost() {
    const res = await fetch(`/api/posts/${params.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/");
      router.refresh();
    } else {
      const data = await res.json();
      setStatusMsg(data.error || "Delete failed.");
    }
  }

  async function deleteComment(commentId: string) {
    const res = await fetch(`/api/comments/${commentId}`, { method: "DELETE" });
    if (res.ok) await load();
  }

  async function sendReply(parentId?: string) {
    const body = parentId ? reply[parentId] : reply.root;
    if (!body?.trim()) return;
    const res = await fetch(`/api/posts/${params.id}/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body, parentId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setStatusMsg(err.error || "Could not comment.");
      return;
    }
    setReply({});
    await load();
  }

  async function report() {
    const res = await fetch("/api/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetType: "POST", targetId: params.id, reason }),
    });
    setStatusMsg(res.ok ? "Report submitted for review." : "Could not submit report.");
  }

  function Thread({ nodes, depth = 0 }: { nodes: CommentNode[]; depth?: number }) {
    return (
      <div className={depth ? "ml-6 border-l border-[var(--line)] pl-3 space-y-3" : "space-y-3"}>
        {nodes.map((node) => (
          <div key={node.id} className="text-sm">
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <p>
                  <Link href={`/u/${node.author.username}`} className="font-semibold hover:underline">@{node.author.username}</Link> {node.body}
                </p>
                {node.createdAt && (
                  <p className="text-[10px] text-[var(--muted)] mt-0.5">
                    {formatPostDateTime(node.createdAt)}
                  </p>
                )}
              </div>
              {!node.deleted && (viewerId === node.author.id || isMod) && (
                <button
                  type="button"
                  onClick={() => void deleteComment(node.id)}
                  className="text-[11px] text-red-400 hover:underline"
                >
                  Delete
                </button>
              )}
            </div>
            {post?.details?.allowComments !== false && (
              <form
                className="mt-2 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendReply(node.id);
                }}
              >
                <input
                  value={reply[node.id] ?? ""}
                  onChange={(e) => setReply((prev) => ({ ...prev, [node.id]: e.target.value }))}
                  placeholder="Reply"
                  className="flex-1 input-surface rounded-lg px-2 py-1 text-xs"
                />
                <button className="text-xs font-semibold text-[var(--accent)]">Reply</button>
              </form>
            )}
            {node.replies?.length > 0 && <Thread nodes={node.replies} depth={depth + 1} />}
          </div>
        ))}
      </div>
    );
  }

  if (notFound) return <p className="card p-6 text-sm text-[var(--muted)]">Post not found.</p>;
  if (!post) return <p className="text-sm text-[var(--muted)]">Loading post...</p>;

  return (
    <div className="space-y-5">
      {(isOwner || isMod) && (
        <div className="flex items-center gap-2 text-xs">
          {isOwner && (
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="rounded-xl bg-[var(--bg-input)] border border-[var(--line)] px-3 py-1.5"
            >
              {editing ? "Cancel edit" : "Edit post"}
            </button>
          )}
          <button
            type="button"
            onClick={() => void deletePost()}
            className="rounded-xl bg-red-500/20 text-red-300 px-3 py-1.5"
          >
            Delete post
          </button>
          {statusMsg && <span className="ml-auto text-[var(--accent-2)]">{statusMsg}</span>}
        </div>
      )}

      {editing ? (
        <form onSubmit={saveEdit} className="card p-4 space-y-3">
          <textarea
            value={captionDraft}
            onChange={(e) => setCaptionDraft(e.target.value)}
            className="w-full min-h-28 input-surface rounded-xl p-3 text-sm"
          />
          <button className="accent-btn rounded-xl px-4 py-2 text-sm">Save changes</button>
        </form>
      ) : (
        <PostCard post={post} onChange={(next) => setPost({ ...post, ...next })} />
      )}

      <section className="card p-4 grid sm:grid-cols-2 gap-3 text-xs text-[var(--muted)]">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-[var(--accent)]" />
          <span>Published: {formatPostDateTime(post.createdAt)}</span>
        </div>
        {post.edited && post.updatedAt && (
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[var(--accent-2)]" />
            <span>Updated: {formatPostDateTime(post.updatedAt)}</span>
          </div>
        )}
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4" />
          <span>{post.views ?? 0} views · {post.likeCount} likes · {post.bookmarkCount ?? 0} saves</span>
        </div>
        {post.fileName && (
          <div className="flex items-center gap-2 truncate">
            <FileText className="w-4 h-4 text-violet-400 shrink-0" />
            <span className="truncate">
              {post.fileName} ({formatBytes(post.mediaSize)})
            </span>
          </div>
        )}
      </section>

      <section className="card p-4 space-y-4">
        <h2 className="font-bold">Comments ({comments.length})</h2>
        {post.details?.allowComments !== false ? (
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void sendReply();
            }}
          >
            <input
              value={reply.root ?? ""}
              onChange={(e) => setReply((prev) => ({ ...prev, root: e.target.value }))}
              placeholder="Add a comment"
              className="flex-1 input-surface rounded-xl px-3 py-2 text-sm"
            />
            <button className="accent-btn rounded-xl px-4 text-sm">Send</button>
          </form>
        ) : (
          <p className="text-xs text-[var(--muted)] italic">Comments are turned off.</p>
        )}
        <Thread nodes={comments} />
      </section>

      <section className="card p-4 flex items-center gap-2 text-sm">
        <span>Report this post</span>
        <select
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="input-surface rounded-lg px-2 py-1 text-xs"
        >
          <option value="spam">Spam</option>
          <option value="harassment">Harassment</option>
          <option value="illegal">Illegal</option>
        </select>
        <button onClick={() => void report()} className="ml-auto text-xs font-semibold text-[var(--accent)]">
          Submit report
        </button>
      </section>
      {statusMsg && !(isOwner || isMod) && (
        <p className="text-xs text-[var(--accent-2)]">{statusMsg}</p>
      )}
    </div>
  );
}
