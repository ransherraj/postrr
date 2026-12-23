"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { activeTransport } from "@/lib/realtime";
import { decryptForSelf, encryptedClientId, encryptForMembers, ensureChatKey } from "@/lib/chat-crypto";
import { Check, CheckCheck, ImagePlus, MessageCircle, Plus, Search, Send, Users, X } from "lucide-react";

type Person = { id: string; name: string | null; username: string | null; image: string | null; bio?: string | null; encryptionPublicKey?: string | null };
type Conversation = {
  id: string;
  type: "DIRECT" | "GROUP";
  title: string | null;
  unread: number;
  members: Person[];
  lastMessage: { body: string; createdAt: string } | null;
};
type Message = { id: string; body: string; createdAt: string; senderId: string; sender: { name: string | null; username: string | null }; readBy?: string[] };
type GroupInvite = { id: string; title: string | null; createdAt: string; members: Person[] };

function cachedConversationKey(selfId: string) { return `postrr.chat.conversations.${selfId}`; }
function cachedMessagesKey(selfId: string, conversationId: string) { return `postrr.chat.messages.${selfId}.${conversationId}`; }
function cacheEncryptedMessage(key: string, message: Message) {
  try {
    const rows = JSON.parse(sessionStorage.getItem(key) || "[]") as Message[];
    if (!rows.some((row) => row.id === message.id)) sessionStorage.setItem(key, JSON.stringify([...rows, message].slice(-60)));
  } catch { /* cached chat history is optional */ }
}

function personTitle(person: Person) { return person.name || person.username || "Postrr user"; }
function Avatar({ person, size = "md" }: { person?: Person; size?: "sm" | "md" | "lg" }) {
  const sizes = size === "lg" ? "w-12 h-12" : size === "sm" ? "w-9 h-9" : "w-10 h-10";
  return person?.image ? <img src={person.image} alt="" className={`${sizes} rounded-full object-cover shrink-0`} /> :
    <span className={`${sizes} rounded-full shrink-0 grid place-items-center bg-white/10 text-[var(--accent-2)] font-semibold`} aria-hidden="true">{personTitle(person ?? { id: "", name: "P", username: null, image: null }).slice(0, 1).toUpperCase()}</span>;
}

export function ChatDrawer({ selfId }: { selfId: string }) {
  const [items, setItems] = useState<Conversation[]>([]);
  const [invites, setInvites] = useState<GroupInvite[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [typingUsers, setTypingUsers] = useState<Person[]>([]);
  const [draft, setDraft] = useState("");
  const searchParams = useSearchParams();
  const [attachment, setAttachment] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [personQuery, setPersonQuery] = useState("");
  const [people, setPeople] = useState<Person[]>([]);
  const [searching, setSearching] = useState(false);
  const [groupOpen, setGroupOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState("");
  const [groupQuery, setGroupQuery] = useState("");
  const [groupPeople, setGroupPeople] = useState<Person[]>([]);
  const [selectedPeople, setSelectedPeople] = useState<Person[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastTypingPingRef = useRef(0);
  useEffect(() => { const shared = searchParams.get("share"); if (shared) setDraft((value) => value || `Check this out: ${shared}`); }, [searchParams]);

  const activeConversation = useMemo(() => items.find((item) => item.id === active) ?? null, [items, active]);
  const otherMember = activeConversation?.members.find((member) => member.id !== selfId);
  const conversationName = activeConversation?.type === "GROUP"
    ? activeConversation.title || "Group chat"
    : otherMember ? personTitle(otherMember) : "Conversation";

  const loadConvos = useCallback(async () => {
    try {
      const cached = JSON.parse(sessionStorage.getItem(cachedConversationKey(selfId)) || "null") as { items?: Conversation[]; invites?: GroupInvite[] } | null;
      if (cached) {
        if (cached.items) setItems(cached.items);
        if (cached.invites) setInvites(cached.invites);
        const requested = new URLSearchParams(window.location.search).get("conversation");
        setActive((prev) => prev && cached.items?.some((item) => item.id === prev) ? prev : requested && cached.items?.some((item) => item.id === requested) ? requested : cached.items?.[0]?.id ?? null);
      }
    } catch { /* cache may be stale or unavailable */ }
    // Register the device key alongside conversation loading. Existing devices
    // skip the registration request entirely, and a cold key setup no longer
    // blocks the inbox list from rendering.
    void ensureChatKey(selfId).catch((cause) => setError(cause instanceof Error ? cause.message : "Could not register chat encryption"));
    const inviteRequest = fetch("/api/me/group-invites", { headers: { "x-silent": "1" } });
    const res = await fetch("/api/conversations", { headers: { "x-silent": "1" } });
    let list: Conversation[] | undefined;
    if (res.ok) {
      const data = await res.json();
      const fetchedItems: Conversation[] = data.items ?? [];
      list = fetchedItems;
      setItems(fetchedItems);
      const requested = new URLSearchParams(window.location.search).get("conversation");
      setActive((prev) => prev && fetchedItems.some((item) => item.id === prev) ? prev : requested && fetchedItems.some((item) => item.id === requested) ? requested : fetchedItems[0]?.id ?? null);
    }
    if (list) { try { sessionStorage.setItem(cachedConversationKey(selfId), JSON.stringify({ items: list })); } catch { /* cache is optional */ } }
    void inviteRequest.then(async (inviteRes) => {
      if (!inviteRes.ok) return;
      const data = await inviteRes.json();
      const fetchedInvites: GroupInvite[] = data.items ?? [];
      setInvites(fetchedInvites);
      try {
        const cached = JSON.parse(sessionStorage.getItem(cachedConversationKey(selfId)) || "{}") as { items?: Conversation[] };
        sessionStorage.setItem(cachedConversationKey(selfId), JSON.stringify({ items: cached.items ?? list, invites: fetchedInvites }));
      } catch { /* cache is optional */ }
    }).catch(() => {});
  }, [selfId]);

  const loadMessages = useCallback(async (id: string) => {
    setLoadingMessages(true);
    const cacheKey = cachedMessagesKey(selfId, id);
    try {
      const cached = JSON.parse(sessionStorage.getItem(cacheKey) || "null") as Message[] | null;
      if (cached?.length) {
        const decrypted = await Promise.all(cached.map(async (message) => ({ ...message, body: await decryptForSelf(message.body, selfId) })));
        setMessages(decrypted);
        setLoadingMessages(false);
      }
    } catch { /* network remains the source of truth */ }
    const res = await fetch(`/api/conversations/${id}/messages`, { headers: { "x-silent": "1" } });
    if (res.ok) {
      const data = await res.json();
      try { sessionStorage.setItem(cacheKey, JSON.stringify(data.items ?? [])); } catch { /* cache is optional */ }
      const decrypted = await Promise.all((data.items ?? []).map(async (m: Message) => ({ ...m, body: await decryptForSelf(m.body, selfId) })));
      setMessages(decrypted);
      await fetch(`/api/conversations/${id}/read`, { method: "POST", headers: { "x-silent": "1" } });
      setItems((prev) => prev.map((item) => item.id === id ? { ...item, unread: 0 } : item));
    }
    setLoadingMessages(false);
  }, [selfId]);

  const updateTyping = useCallback((typing: boolean, conversationId = active) => {
    if (!conversationId) return;
    const now = Date.now();
    if (typing && now - lastTypingPingRef.current < 1500) return;
    lastTypingPingRef.current = now;
    void fetch(`/api/conversations/${conversationId}/typing`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-silent": "1" },
      body: JSON.stringify({ typing }),
    }).catch(() => {});
  }, [active]);

  useEffect(() => { void loadConvos().catch((e) => setError(e instanceof Error ? e.message : "Could not load messages")); }, [loadConvos]);

  useEffect(() => {
    if (!active) { setMessages([]); return; }
    setTypingUsers([]);
    let live = true;
    const initial = window.setTimeout(() => { void loadMessages(active); }, 0);
    const transport = activeTransport();
    if (transport.name === "sse") {
      const source = new EventSource(transport.subscribePath(active));
      let fallbackTimer: number | undefined;
      source.onopen = () => {
        if (fallbackTimer) window.clearInterval(fallbackTimer);
        fallbackTimer = undefined;
      };
      source.onerror = () => {
        if (!fallbackTimer) fallbackTimer = window.setInterval(() => { void loadMessages(active); }, 1200);
      };
      source.onmessage = (event) => {
        const parsed = JSON.parse(event.data);
        if (parsed.type === "message" && parsed.payload?.id) {
          cacheEncryptedMessage(cachedMessagesKey(selfId, active), parsed.payload as Message);
          const clientId = encryptedClientId(parsed.payload.body);
          void decryptForSelf(parsed.payload.body, selfId).then((body) => {
            if (live) setMessages((prev) => {
              if (prev.some((message) => message.id === parsed.payload.id)) return prev;
              const localIndex = clientId ? prev.findIndex((message) => message.id === clientId) : -1;
              if (localIndex >= 0) return prev.map((message, index) => index === localIndex ? { ...parsed.payload, body, readBy: [] } : message);
              return [...prev, { ...parsed.payload, body, readBy: [] }];
            });
          });
        }
        if (parsed.type === "typing") setTypingUsers(parsed.payload?.users ?? []);
        if (parsed.type === "read") {
          const readStates = parsed.payload?.readStates ?? [];
          setMessages((prev) => prev.map((message) => ({
            ...message,
            readBy: message.senderId === selfId
              ? readStates.filter((state: { userId: string; lastReadAt: string }) => new Date(state.lastReadAt).getTime() >= new Date(message.createdAt).getTime()).map((state: { userId: string }) => state.userId)
              : message.readBy,
          })));
        }
        if (parsed.type === "message" && parsed.payload?.senderId !== selfId) {
          void fetch(`/api/conversations/${active}/read`, { method: "POST", headers: { "x-silent": "1" } });
        }
      };
      return () => { live = false; window.clearTimeout(initial); if (fallbackTimer) window.clearInterval(fallbackTimer); source.close(); updateTyping(false, active); };
    }
    const timer = window.setInterval(() => { void loadMessages(active); }, 2500);
    return () => { live = false; window.clearTimeout(initial); window.clearInterval(timer); updateTyping(false, active); };
  }, [active, loadMessages, selfId, updateTyping]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages]);

  useEffect(() => {
    const query = personQuery.trim();
    if (!query) { setPeople([]); return; }
    setSearching(true);
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(query)}`, { headers: { "x-silent": "1" } })
        .then((res) => res.json()).then((data) => setPeople((data.users ?? []).filter((p: Person) => p.id !== selfId)))
        .catch(() => setPeople([])).finally(() => setSearching(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [personQuery, selfId]);

  useEffect(() => {
    const query = groupQuery.trim();
    if (!query) { setGroupPeople([]); return; }
    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(query)}`, { headers: { "x-silent": "1" } })
        .then((res) => res.json()).then((data) => setGroupPeople((data.users ?? []).filter((p: Person) => p.id !== selfId && !selectedPeople.some((selected) => selected.id === p.id))))
        .catch(() => setGroupPeople([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [groupQuery, selectedPeople, selfId]);

  async function startDirect(person: Person) {
    setError("");
    const res = await fetch("/api/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "DIRECT", memberIds: [person.id] }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setError(data.error || "Could not start this chat"); return; }
    setPersonQuery("");
    await loadConvos();
    setActive(data.id);
  }

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!active || (!draft.trim() && !attachment) || sending || !activeConversation) return;
    setError("");
    setSending(true);
    const clientId = `local-${Date.now()}`;
    const clearText = draft.trim();
    const clearAttachment = attachment;
    const clearDraft = JSON.stringify({ text: clearText, image: clearAttachment });
    const optimistic: Message = { id: clientId, body: clearDraft, createdAt: new Date().toISOString(), senderId: selfId, sender: { name: null, username: "you" }, readBy: [] };
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");
    setAttachment(null);
    updateTyping(false, active);
    let encrypted: string;
    try {
      let members = activeConversation.members;
      try {
        encrypted = await encryptForMembers(clearDraft, members.map((member) => ({ id: member.id, encryptionPublicKey: member.encryptionPublicKey ?? null })), selfId, clientId);
      } catch (cause) {
        if (!(cause instanceof Error) || !cause.message.includes("encryption key is not registered")) throw cause;
        // Recipient keys can arrive while their app is registering them. Refresh
        // once before asking the sender to retry.
        const res = await fetch("/api/conversations", { headers: { "x-silent": "1" } });
        if (res.ok) {
          const list: Conversation[] = (await res.json()).items ?? [];
          setItems(list);
          members = list.find((item) => item.id === active)?.members ?? members;
        }
        encrypted = await encryptForMembers(clearDraft, members.map((member) => ({ id: member.id, encryptionPublicKey: member.encryptionPublicKey ?? null })), selfId, clientId);
      }
    } catch (cause) {
      setError(cause instanceof Error && cause.message.includes("encryption key is not registered")
        ? "Encrypted chat is syncing for this recipient. Try sending again in a moment."
        : cause instanceof Error ? cause.message : "Could not encrypt message");
      setMessages((prev) => prev.filter((message) => message.id !== optimistic.id));
      setDraft(clearText);
      setAttachment(clearAttachment);
      setSending(false);
      return;
    }
    try {
      const res = await fetch(`/api/conversations/${active}/messages`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body: encrypted }) });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => prev.filter((message) => message.id !== optimistic.id));
        setDraft(clearText);
        setAttachment(clearAttachment);
        setError(data.error || "Could not send message");
      } else {
        cacheEncryptedMessage(cachedMessagesKey(selfId, active), data as Message);
        setMessages((prev) => prev.some((message) => message.id === data.id)
          ? prev.map((message) => message.id === data.id ? { ...data, body: optimistic.body, readBy: message.readBy ?? [] } : message)
          : prev.map((message) => message.id === optimistic.id ? { ...data, body: optimistic.body, readBy: [] } : message));
        void loadConvos();
      }
    } catch {
      setMessages((prev) => prev.filter((message) => message.id !== optimistic.id));
      setDraft(clearText);
      setAttachment(clearAttachment);
      setError("Could not reach Postrr. Your draft is still here.");
    } finally { setSending(false); }
  }

  async function createGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPeople.length || creatingGroup) return;
    setCreatingGroup(true);
    setError("");
    try {
      const res = await fetch("/api/conversations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "GROUP", title: groupTitle.trim() || "Group chat", memberIds: selectedPeople.map((person) => person.id) }) });
      const data = await res.json();
      if (!res.ok) { setError(data.error || "Could not create group"); return; }
      setGroupOpen(false);
      setGroupTitle("");
      setGroupQuery("");
      setSelectedPeople([]);
      await loadConvos();
      setActive(data.id);
    } catch { setError("Could not reach Postrr. Try again."); }
    finally { setCreatingGroup(false); }
  }

  async function respondInvite(id: string, action: "accept" | "decline") {
    const res = await fetch(`/api/group-invites/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setError(data.error || "Could not update group invite"); return; }
    await loadConvos();
    if (action === "accept") setActive(id);
  }

  return (
    <div className="card min-h-[72vh] grid lg:grid-cols-[320px_minmax(0,1fr)] overflow-hidden">
      <aside className="border-b lg:border-b-0 lg:border-r border-[var(--line)] flex flex-col min-h-0">
        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div><h2 className="font-bold">Chats</h2><p className="text-xs text-[var(--muted)]">Private conversations, all in one place</p></div>
            <button type="button" onClick={() => setGroupOpen(true)} className="rounded-xl border border-[var(--line)] p-2 hover:bg-[var(--bg-hover)]" aria-label="Create a group"><Users className="w-4 h-4" /></button>
          </div>
          <label className="relative block">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input value={personQuery} onChange={(e) => setPersonQuery(e.target.value)} placeholder="Find someone to message" className="w-full input-surface rounded-xl pl-9 pr-3 py-2.5 text-sm" aria-label="Find someone to message" />
          </label>
          {personQuery && <div className="max-h-48 overflow-y-auto space-y-1">
            {searching && <p className="p-2 text-xs text-[var(--muted)]">Searching people…</p>}
            {!searching && people.map((person) => <div key={person.id} className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--bg-hover)]">
              <Link href={`/u/${person.username}`} aria-label={`Open @${person.username}'s profile`}><Avatar person={person} size="sm" /></Link>
              <Link href={`/u/${person.username}`} className="min-w-0 flex-1"><strong className="block text-xs truncate hover:underline">{personTitle(person)}</strong><span className="block text-[11px] text-[var(--muted)] truncate">@{person.username}</span></Link>
              <button type="button" onClick={() => void startDirect(person)} aria-label={`Message @${person.username}`} className="rounded-lg p-2 hover:bg-[var(--bg-hover)]"><MessageCircle className="w-4 h-4 text-[var(--accent)]" /></button>
            </div>)}
            {!searching && people.length === 0 && <p className="p-2 text-xs text-[var(--muted)]">No people found.</p>}
          </div>}
        </div>
        {invites.length > 0 && <div className="px-3 pb-3 space-y-2">
          <p className="px-1 text-[11px] uppercase tracking-wide font-semibold text-[var(--accent-2)]">Group invitations</p>
          {invites.map((invite) => <div key={invite.id} className="rounded-xl bg-white/5 p-3">
            <p className="text-sm font-semibold truncate">{invite.title || "Group chat"}</p>
            <p className="text-[11px] text-[var(--muted)]">Invited by {invite.members.find((member) => member.id !== selfId)?.username ? <Link href={`/u/${invite.members.find((member) => member.id !== selfId)?.username}`} className="hover:underline">@{invite.members.find((member) => member.id !== selfId)?.username}</Link> : "a member"}</p>
            <div className="flex gap-2 mt-2"><button onClick={() => void respondInvite(invite.id, "accept")} className="accent-btn rounded-lg px-3 py-1.5 text-[11px]">Join group</button><button onClick={() => void respondInvite(invite.id, "decline")} className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-[11px]">Decline</button></div>
          </div>)}
        </div>}
        <div className="flex-1 overflow-y-auto p-2 space-y-1 max-h-[38vh] lg:max-h-none">
          {items.map((convo) => {
            const person = convo.members.find((member) => member.id !== selfId);
            return <div key={convo.id} className={`w-full rounded-2xl p-3 flex items-center gap-3 transition ${active === convo.id ? "bg-[var(--bg-hover)] ring-1 ring-[var(--line)]" : "hover:bg-white/5"}`}>
              {person?.username ? <Link href={`/u/${person.username}`} aria-label={`Open @${person.username}'s profile`}><Avatar person={person} /></Link> : <Avatar person={person} />}
              <span className="min-w-0 flex-1">{convo.type === "GROUP" ? <strong className="block truncate text-sm">{convo.title || "Group chat"} <Users className="inline w-3 h-3 text-[var(--muted)]" /></strong> : person?.username ? <Link href={`/u/${person.username}`} className="block truncate text-sm font-semibold hover:text-[var(--accent-2)] hover:underline">{personTitle(person)}</Link> : <strong className="block truncate text-sm">Direct chat</strong>}<span className="block truncate text-xs text-[var(--muted)]">{convo.lastMessage?.body || (convo.type === "GROUP" ? `${convo.members.length} members · Say hello` : `@${person?.username || "member"}`)}</span></span>
              <button type="button" onClick={() => setActive(convo.id)} aria-label={`Open ${convo.type === "GROUP" ? convo.title || "group chat" : personTitle(person ?? { id: "", name: "direct chat", username: null, image: null })}`} className="relative rounded-xl p-2 hover:bg-[var(--bg-hover)]"><MessageCircle className="w-4 h-4" />{convo.unread > 0 && <span className="absolute -right-1 -top-1 min-w-4 h-4 px-1 rounded-full bg-[var(--accent)] text-[#140700] text-[9px] font-bold grid place-items-center">{convo.unread > 99 ? "99+" : convo.unread}</span>}</button>
            </div>;
          })}
          {items.length === 0 && invites.length === 0 && <div className="p-5 text-center"><MessageCircle className="w-8 h-8 mx-auto text-[var(--muted)] mb-2" /><p className="text-sm font-medium">Your inbox is ready</p><p className="mt-1 text-xs text-[var(--muted)]">Search for someone above to start a one-to-one chat.</p></div>}
        </div>
      </aside>

      <section className="flex flex-col min-h-[56vh] lg:min-h-[72vh] min-w-0">
        {activeConversation ? <>
          <header className="px-4 py-3 border-b border-[var(--line)] flex items-center gap-3">
            {otherMember?.username ? <Link href={`/u/${otherMember.username}`} aria-label={`Open @${otherMember.username}'s profile`}><Avatar person={otherMember} size="sm" /></Link> : <Avatar person={otherMember} size="sm" />}
            <div className="min-w-0 flex-1">{activeConversation.type === "DIRECT" && otherMember?.username ? <Link href={`/u/${otherMember.username}`} className="font-semibold text-sm truncate hover:text-[var(--accent-2)] hover:underline">{conversationName}</Link> : <h2 className="font-semibold text-sm truncate">{conversationName}</h2>}<p className="text-[11px] text-[var(--muted)]">{typingUsers.length ? `${typingUsers.map((person) => person.username ? `@${person.username}` : personTitle(person)).join(", ")} ${typingUsers.length === 1 ? "is" : "are"} typing…` : `${activeConversation.type === "GROUP" ? `${activeConversation.members.length} members` : otherMember?.username ? `@${otherMember.username}` : "One-to-one encrypted chat"} · End-to-end encrypted`}</p></div>
            {activeConversation.type === "GROUP" && <Users className="w-4 h-4 text-[var(--muted)]" />}
          </header>
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3" aria-live="polite">
            {loadingMessages && messages.length === 0 && <div className="h-full grid place-items-center text-sm text-[var(--muted)]">Opening encrypted chat…</div>}
            {!loadingMessages && messages.length === 0 && <div className="min-h-48 grid place-items-center text-center"><div>{otherMember?.username ? <Link href={`/u/${otherMember.username}`} aria-label={`Open @${otherMember.username}'s profile`}><Avatar person={otherMember} size="lg" /></Link> : <Avatar person={otherMember} size="lg" />}<h3 className="mt-3 font-semibold">Start the conversation</h3><p className="mt-1 text-sm text-[var(--muted)]">Say hello to {activeConversation.type === "GROUP" ? "the group" : personTitle(otherMember || { id: "", name: "your friend", username: null, image: null })}.</p></div></div>}
            {messages.map((message) => {
              const mine = message.senderId === selfId;
              return <div key={message.id} className={`max-w-[86%] sm:max-w-[72%] ${mine ? "ml-auto" : "mr-auto"}`}>
                {!mine && activeConversation.type === "GROUP" && message.sender.username && <Link href={`/u/${message.sender.username}`} className="block px-2 mb-1 text-[10px] text-[var(--muted)] hover:underline">@{message.sender.username}</Link>}
                <div className={`rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap break-words ${mine ? "bg-[var(--accent)] text-[#140700] rounded-br-md" : "bg-white/8 rounded-bl-md"}`}>{(() => { try { const parsed = JSON.parse(message.body); if (parsed?.text !== undefined) return <>{parsed.text}{parsed.image && <img src={parsed.image} alt="Shared in chat" className="mt-2 max-h-64 max-w-full rounded-xl object-contain" />}</>; } catch {} return message.body; })()}</div>
                <p className={`mt-1 px-1 flex items-center gap-1 text-[10px] text-[var(--muted)] ${mine ? "justify-end" : ""}`}>{new Date(message.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}{mine && (message.readBy?.length ? <CheckCheck className="w-3 h-3 text-sky-400" aria-label="Seen" /> : message.id.startsWith("local-") ? <Check className="w-3 h-3" aria-label="Sending" /> : <CheckCheck className="w-3 h-3" aria-label="Delivered" />)}</p>
              </div>;
            })}
            <div ref={bottomRef} />
          </div>
          {error && <p role="alert" className="mx-4 mb-2 text-xs text-red-400">{error}</p>}
          <form onSubmit={send} className="p-3 sm:p-4 border-t border-[var(--line)] flex items-end gap-2">
            <label className="shrink-0 w-11 h-11 grid place-items-center rounded-2xl border border-[var(--line)] hover:bg-[var(--bg-hover)] cursor-pointer" title="Attach an image"><ImagePlus className="w-4 h-4" /><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 2_000_000) { setError("Chat images must be 2 MB or smaller."); return; } const reader = new FileReader(); reader.onload = () => setAttachment(String(reader.result)); reader.readAsDataURL(file); }} /></label>
            <textarea value={draft} onChange={(e) => { setDraft(e.target.value); updateTyping(Boolean(e.target.value.trim())); }} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(e as unknown as React.FormEvent); } }} placeholder="Write a message…" rows={1} maxLength={4000} aria-label="Write a message" className="flex-1 resize-none max-h-32 min-h-11 input-surface rounded-2xl px-4 py-3 text-sm" />
            <button type="submit" disabled={(!draft.trim() && !attachment) || sending} aria-label="Send message" className="accent-btn rounded-2xl w-11 h-11 grid place-items-center disabled:opacity-50"><Send className="w-4 h-4" /></button>
          </form>
          <p className="px-4 pb-2 text-[10px] text-[var(--muted)]">Enter to send · Shift + Enter for a new line</p>
        </> : <div className="flex-1 grid place-items-center p-8 text-center">
          <div><span className="mx-auto w-16 h-16 rounded-3xl bg-white/5 grid place-items-center"><MessageCircle className="w-7 h-7 text-[var(--accent)]" /></span><h2 className="display mt-4 text-2xl font-bold">{searchParams.get("share") ? "Choose a chat to share" : "A little less feed, a little more you"}</h2><p className="mt-2 max-w-sm text-sm text-[var(--muted)]">{searchParams.get("share") ? "Select a conversation on the left. The share link will be ready in the message box; press Send to share it." : "Pick a chat or find someone to start a private conversation. Groups are optional and invite-only."}</p></div>
        </div>}
      </section>

      {groupOpen && <div className="fixed inset-0 z-50 p-4 bg-black/65 grid place-items-center" onMouseDown={(e) => { if (e.target === e.currentTarget) setGroupOpen(false); }}>
        <form onSubmit={createGroup} role="dialog" aria-modal="true" aria-labelledby="new-group-title" className="card w-full max-w-lg p-5 sm:p-6 space-y-4">
          <header className="flex justify-between items-start gap-3"><div><h2 id="new-group-title" className="display text-xl font-bold">Create a group</h2><p className="text-xs text-[var(--muted)] mt-1">People must accept your invitation before joining.</p></div><button type="button" onClick={() => setGroupOpen(false)} aria-label="Close"><X className="w-4 h-4" /></button></header>
          <input value={groupTitle} onChange={(e) => setGroupTitle(e.target.value)} placeholder="Group name" maxLength={80} className="w-full input-surface rounded-xl px-3 py-2.5 text-sm" />
          <label className="relative block"><Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" /><input value={groupQuery} onChange={(e) => setGroupQuery(e.target.value)} placeholder="Search people to invite" className="w-full input-surface rounded-xl pl-9 pr-3 py-2.5 text-sm" /></label>
          {selectedPeople.length > 0 && <div className="flex flex-wrap gap-2">{selectedPeople.map((person) => <span key={person.id} className="rounded-full bg-[var(--bg-hover)] border border-[var(--line)] pl-3 pr-1 py-1.5 text-xs inline-flex items-center gap-1.5"><Link href={`/u/${person.username}`} className="hover:underline">@{person.username}</Link><button type="button" onClick={() => setSelectedPeople((prev) => prev.filter((item) => item.id !== person.id))} aria-label={`Remove @${person.username}`} className="p-1"><X className="w-3 h-3" /></button></span>)}</div>}
          {groupPeople.length > 0 && <div className="max-h-48 overflow-y-auto space-y-1">{groupPeople.map((person) => <div key={person.id} className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--bg-hover)]"><Link href={`/u/${person.username}`} aria-label={`Open @${person.username}'s profile`}><Avatar person={person} size="sm" /></Link><Link href={`/u/${person.username}`} className="min-w-0 flex-1"><strong className="block text-xs hover:underline">{personTitle(person)}</strong><span className="text-[11px] text-[var(--muted)]">@{person.username}</span></Link><button type="button" aria-label={`Invite @${person.username}`} onClick={() => { setSelectedPeople((prev) => [...prev, person]); setGroupQuery(""); }} className="rounded-lg p-2 hover:bg-[var(--bg-hover)]"><Plus className="w-4 h-4" /></button></div>)}</div>}
          {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          <footer className="flex justify-end gap-2"><button type="button" onClick={() => setGroupOpen(false)} className="rounded-xl border border-[var(--line)] px-4 py-2 text-sm">Cancel</button><button disabled={!selectedPeople.length || creatingGroup} className="accent-btn rounded-xl px-4 py-2 text-sm disabled:opacity-50">{creatingGroup ? "Sending invites…" : `Create & invite${selectedPeople.length ? ` (${selectedPeople.length})` : ""}`}</button></footer>
        </form>
      </div>}
    </div>
  );
}
