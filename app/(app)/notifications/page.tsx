"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type Item = {
  id: string;
  type: string;
  createdAt: string;
  entityId: string | null;
  payload: { kind?: string } | null;
  actor: { username: string | null; name: string | null } | null;
};
type FollowRequest = { id: string; createdAt: string; requester: { id: string; username: string | null; name: string | null; image: string | null; bio: string | null } };

export default function NotificationsPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [requests, setRequests] = useState<FollowRequest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [notificationsRes, requestsRes] = await Promise.all([
      fetch("/api/notifications", { headers: { "x-silent": "1" } }),
      fetch("/api/me/follow-requests", { headers: { "x-silent": "1" } }),
    ]);
    if (notificationsRes.ok) {
      const data = await notificationsRes.json();
      setItems(data.items ?? []);
      await fetch("/api/notifications", { method: "POST", headers: { "x-silent": "1" } });
    }
    if (requestsRes.ok) setRequests((await requestsRes.json()).items ?? []);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function respond(id: string, action: "accept" | "decline") {
    setBusy(id);
    setError("");
    const res = await fetch(`/api/follow-requests/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "Could not update follow request");
    else await load();
    setBusy(null);
  }

  return (
    <div className="space-y-5">
      <h1 className="display text-3xl font-bold">Alerts</h1>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {requests.length > 0 && <section className="space-y-3">
        <h2 className="font-bold">Follow requests <span className="text-xs text-[var(--muted)]">{requests.length}</span></h2>
        {requests.map((request) => <div key={request.id} className="card p-4 flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <Link href={`/u/${request.requester.username}`} className="font-semibold hover:underline">@{request.requester.username}</Link>
            <span className="text-sm text-[var(--muted)]"> wants to follow you</span>
            <p className="text-xs text-[var(--muted)]">{new Date(request.createdAt).toLocaleString()}</p>
          </div>
          <button disabled={busy === request.id} onClick={() => void respond(request.id, "accept")} className="accent-btn rounded-xl px-4 py-2 text-xs disabled:opacity-60">Accept</button>
          <button disabled={busy === request.id} onClick={() => void respond(request.id, "decline")} className="rounded-xl px-4 py-2 text-xs border border-[var(--line)] disabled:opacity-60">Decline</button>
        </div>)}
      </section>}
      <section className="space-y-3">
        <h2 className="font-bold">Recent activity</h2>
        {items.map((item) => {
          const who = item.actor?.username ? `@${item.actor.username}` : "Someone";
          const groupInvite = item.payload?.kind === "GROUP_INVITE";
          const text = groupInvite ? "invited you to a group" : item.type === "MESSAGE" ? "sent you a message" : item.type === "FOLLOW_REQUEST" ? "requested to follow you" : item.type === "FOLLOW" ? "followed you" : item.type.toLowerCase();
          const href = item.type === "MESSAGE" ? `/messages${item.entityId ? `?conversation=${encodeURIComponent(item.entityId)}` : ""}` : item.actor?.username ? `/u/${item.actor.username}` : "/notifications";
          return <div key={item.id} className="card p-4 hover:bg-[var(--bg-hover)]">
            <p className="text-sm">{item.actor?.username ? <Link href={`/u/${item.actor.username}`} className="font-semibold hover:underline">{who}</Link> : <span className="font-semibold">{who}</span>} {item.type === "MESSAGE" ? <Link href={href} className="hover:underline">{text}</Link> : <span>{text}</span>}</p>
            <p className="text-xs text-[var(--muted)] mt-1">{new Date(item.createdAt).toLocaleString()}</p>
          </div>;
        })}
        {items.length === 0 && requests.length === 0 && <p className="text-sm text-[var(--muted)]">You are caught up.</p>}
      </section>
    </div>
  );
}
