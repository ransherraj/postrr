"use client";

import { useCallback, useEffect, useState } from "react";
import { activeTransport } from "@/lib/realtime";
import { decryptForSelf, encryptForMembers, ensureChatKey } from "@/lib/chat-crypto";

type Conversation = {
  id: string;
  type: string;
  title: string | null;
  unread: number;
  members: { id: string; name: string | null; username: string | null; image: string | null; encryptionPublicKey: string | null }[];
  lastMessage: { body: string; createdAt: string } | null;
};

type Message = {
  id: string;
  body: string;
  createdAt: string;
  senderId: string;
  sender: { name: string | null; username: string | null };
};

export function ChatDrawer({ selfId }: { selfId: string }) {
  const [items, setItems] = useState<Conversation[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [title, setTitle] = useState("");
  const [memberQuery, setMemberQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => { void ensureChatKey().catch((e) => setError(e.message)); }, []);

  const loadConvos = useCallback(async () => {
    await ensureChatKey();
    const res = await fetch("/api/conversations");
    if (!res.ok) return;
    const data = await res.json();
    const list: Conversation[] = data.items ?? [];
    setItems(list);
    const requested = new URLSearchParams(window.location.search).get("conversation");
    setActive((prev) => prev ?? (requested && list.some((item) => item.id === requested) ? requested : list[0]?.id ?? null));
  }, [selfId]);

  const loadMessages = useCallback(async (id: string) => {
    const res = await fetch(`/api/conversations/${id}/messages`, {
      headers: { "x-silent": "1" },
    });
    if (!res.ok) return;
    const data = await res.json();
    const decrypted = await Promise.all((data.items ?? []).map(async (m: Message) => ({ ...m, body: await decryptForSelf(m.body, selfId) })));
    setMessages(decrypted);
    await fetch(`/api/conversations/${id}/read`, {
      method: "POST",
      headers: { "x-silent": "1" },
    });
    setItems((prev) => prev.map((c) => (c.id === id ? { ...c, unread: 0 } : c)));
  }, [selfId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadConvos();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadConvos]);

  useEffect(() => {
    if (!active) return;
    const initial = setTimeout(() => {
      void loadMessages(active);
    }, 0);
    const transport = activeTransport();
    if (transport.name === "sse") {
      const source = new EventSource(transport.subscribePath(active));
      source.onmessage = (event) => {
        const parsed = JSON.parse(event.data);
        if (parsed.type === "message" && parsed.payload?.id) {
          void decryptForSelf(parsed.payload.body, selfId).then((body) => setMessages((prev) => prev.some((m) => m.id === parsed.payload.id) ? prev : [...prev, { ...parsed.payload, body }]));
        }
      };
      return () => {
        clearTimeout(initial);
        source.close();
      };
    }
    const timer = setInterval(() => {
      void loadMessages(active);
    }, 2500);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, [active, loadMessages, selfId]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!active || !draft.trim()) return;
    setError("");
    const convo = items.find((item) => item.id === active);
    if (!convo) return;
    let encrypted: string;
    try { encrypted = await encryptForMembers(draft.trim(), convo.members, selfId); }
    catch (e) { setError(e instanceof Error ? e.message : "Could not encrypt message"); return; }
    const clearDraft = draft;
    const optimistic: Message = { id: `local-${Date.now()}`, body: clearDraft.trim(), createdAt: new Date().toISOString(), senderId: selfId, sender: { name: null, username: "you" } };
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");
    const res = await fetch(`/api/conversations/${active}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: encrypted }),
    });
    const message = await res.json();
    if (!res.ok) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setDraft(clearDraft);
      setError(message.error || "Could not send message");
      return;
    }
    setMessages((prev) => prev.map((m) => m.id === optimistic.id ? { ...message, body: optimistic.body } : m));
    void loadConvos();
  }

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const query = memberQuery.trim();
    if (!query) {
      setError("Search for at least one member first.");
      return;
    }
    const usersRes = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
    const users = await usersRes.json();
    const ids = (users.users ?? [])
      .filter((u: { id: string }) => u.id !== selfId)
      .slice(0, 5)
      .map((u: { id: string }) => u.id);
    if (!ids.length) {
      setError("No matching users found.");
      return;
    }
    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "GROUP", title: title.trim() || "Group chat", memberIds: ids }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not create group");
      return;
    }
    setTitle("");
    setMemberQuery("");
    await loadConvos();
    setActive(data.id);
  }

  return (
    <div className="card min-h-[70vh] grid md:grid-cols-[240px_1fr] overflow-hidden">
      <aside className="border-r border-white/8 p-3 space-y-3">
        <form onSubmit={createGroup} className="space-y-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Group title"
            className="w-full bg-white/5 rounded-lg px-2 py-1.5 text-xs"
          />
          <input
            value={memberQuery}
            onChange={(e) => setMemberQuery(e.target.value)}
            placeholder="Add members by search"
            className="w-full bg-white/5 rounded-lg px-2 py-1.5 text-xs"
          />
          <button className="w-full text-xs accent-btn rounded-lg py-1.5">New group</button>
        </form>
        <div className="space-y-1 overflow-y-auto max-h-[55vh] scrollbar-thin">
          {items.map((convo) => (
            <button
              key={convo.id}
              type="button"
              onClick={() => setActive(convo.id)}
              className={`w-full text-left rounded-xl px-3 py-2 ${
                active === convo.id ? "bg-white/10" : "hover:bg-white/5"
              }`}
            >
              <p className="text-sm font-medium truncate">
                {convo.title || convo.members.filter((m) => m.id !== selfId).map((m) => m.name).join(", ")}
              </p>
              <p className="text-[11px] text-[var(--muted)] truncate">
                {convo.lastMessage?.body || "No messages yet"}
              </p>
              {convo.unread > 0 && (
                <span className="text-[10px] text-[var(--accent)]">{convo.unread} unread</span>
              )}
            </button>
          ))}
        </div>
      </aside>
      <section className="flex flex-col min-h-[70vh]">
        <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-thin">
          {messages.map((message) => (
            <div
              key={message.id}
              className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${
                message.senderId === selfId ? "ml-auto bg-[var(--accent)] text-[#140700]" : "bg-white/8"
              }`}
            >
              <p className="text-[10px] opacity-70 mb-1">@{message.sender.username}</p>
              {message.body}
            </div>
          ))}
        </div>
        <form onSubmit={send} className="p-3 border-t border-white/8 flex gap-2">
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Message"
            className="flex-1 bg-white/5 rounded-xl px-3 py-2 text-sm"
          />
          <button className="accent-btn rounded-xl px-4 text-sm">Send</button>
        </form>
        {error && <p className="px-3 pb-2 text-xs text-red-400">{error}</p>}
      </section>
    </div>
  );
}
