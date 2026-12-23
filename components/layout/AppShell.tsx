"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import {
  Bell,
  Bookmark,
  Compass,
  Home,
  LogOut,
  MessageCircle,
  PlusSquare,
  Search,
  Settings,
  Shield,
  Sparkles,
  UserRound,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";

const links = [
  { href: "/", label: "Home", icon: Home },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/search", label: "Search", icon: Search },
  { href: "/messages", label: "Messages", icon: MessageCircle },
  { href: "/notifications", label: "Alerts", icon: Bell },
  { href: "/saved", label: "Saved", icon: Bookmark },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { data } = useSession();
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const username = data?.user?.username;
  const role = data?.user?.role;
  const isHome = pathname === "/";
  const visibleUnreadAlerts = pathname === "/notifications" ? 0 : unreadAlerts;

  useEffect(() => {
    if (!username) return;
    const refresh = () => fetch("/api/notifications", { headers: { "x-silent": "1" } })
      .then((res) => res.ok ? res.json() : null)
      .then((payload) => { if (payload) setUnreadAlerts(payload.unread ?? 0); })
      .catch(() => {});
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 15000);
    return () => window.clearInterval(timer);
  }, [username, pathname]);

  return (
    <div className="min-h-screen">
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col border-r border-[var(--line)] bg-[var(--bg-raised)]/85 backdrop-blur-2xl p-5 z-40">
        <Link href="/" className="flex items-center gap-3 mb-7 group">
          <div className="relative">
            <Logo className="w-10 h-10 transition-transform group-hover:scale-105" />
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[var(--accent-2)] ring-2 ring-[var(--bg-raised)]" />
          </div>
          <div>
            <p className="display text-xl font-bold tracking-tight flex items-center gap-1">
              Postrr
              <Sparkles className="w-3.5 h-3.5 text-[var(--accent)]" />
            </p>
            <p className="text-[11px] text-[var(--muted)]">Stories · Reels · Jobs · Docs</p>
          </div>
        </Link>

        <nav className="space-y-1 flex-1 overflow-y-auto scrollbar-thin">
          {links.map((link) => {
            const Icon = link.icon;
            const active = pathname === link.href;
            const isAlerts = link.href === "/notifications";
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition ${
                  active
                    ? "pill-active shadow-sm"
                    : "text-[var(--muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink)] border border-transparent"
                }`}
              >
                <span className="relative"><Icon className={`w-5 h-5 ${active ? "text-[var(--accent)]" : ""}`} />{isAlerts && unreadAlerts > 0 && <span className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[9px] leading-4 text-center">{unreadAlerts > 99 ? "99+" : unreadAlerts}</span>}</span>
                {link.label}
              </Link>
            );
          })}
          {username && (
            <Link
              href={`/u/${username}`}
              className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition ${
                pathname.startsWith("/u/")
                  ? "pill-active shadow-sm"
                  : "text-[var(--muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink)] border border-transparent"
              }`}
            >
              <UserRound className={`w-5 h-5 ${pathname.startsWith("/u/") ? "text-[var(--accent)]" : ""}`} />
              Profile
            </Link>
          )}
          {(role === "ADMIN" || role === "MODERATOR") && (
            <Link
              href="/admin"
              className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-medium transition ${
                pathname.startsWith("/admin")
                  ? "pill-active"
                  : "text-[var(--accent-2)] hover:bg-[var(--bg-hover)] border border-transparent"
              }`}
            >
              <Shield className="w-5 h-5" />
              Moderation
            </Link>
          )}
        </nav>

        <Link
          href="/compose"
          className="accent-btn rounded-2xl py-3 text-center text-sm mb-3 flex items-center justify-center gap-2"
        >
          <PlusSquare className="w-4 h-4" />
          Create post
        </Link>

        {data?.user && (
          <div className="pt-3 border-t border-[var(--line)] flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                data.user.image ||
                `https://api.dicebear.com/9.x/initials/svg?seed=${username || "user"}`
              }
              alt=""
              className="w-9 h-9 rounded-full object-cover ring-1 ring-[var(--line)]"
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold truncate">{data.user.name}</p>
              <p className="text-[11px] text-[var(--muted)] truncate">
                @{username || "member"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => signOut({ callbackUrl: "/auth/logged-out" })}
              title="Sign out"
              className="p-2 rounded-xl text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--bg-hover)] transition"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </aside>

      <div className="lg:pl-64 pb-20 lg:pb-0">
        <header className="lg:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 border-b border-[var(--line)] bg-[var(--bg-raised)]/85 backdrop-blur-xl">
          <Link href="/" className="flex items-center gap-2">
            <Logo className="w-8 h-8" />
            <span className="display font-bold text-lg">Postrr</span>
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/notifications" aria-label={visibleUnreadAlerts > 0 ? `Notifications, ${visibleUnreadAlerts} unread` : "Notifications"} className="relative p-2 rounded-xl bg-[var(--bg-input)] border border-[var(--line)]">
              <Bell className="w-4 h-4" />
              {visibleUnreadAlerts > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[9px] leading-4 text-center">{visibleUnreadAlerts > 99 ? "99+" : visibleUnreadAlerts}</span>}
            </Link>
            <Link href="/settings" className="p-2 rounded-xl bg-[var(--bg-input)] border border-[var(--line)]">
              <Settings className="w-4 h-4" />
            </Link>
            <Link href="/compose" className="p-2 rounded-xl accent-btn">
              <PlusSquare className="w-4 h-4" />
            </Link>
          </div>
        </header>
        <main
          className={`mx-auto w-full px-3 sm:px-6 py-6 animate-fade-in ${
            isHome ? "max-w-6xl" : pathname === "/explore" ? "max-w-5xl" : "max-w-3xl"
          }`}
        >
          {children}
        </main>
      </div>

      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--line)] bg-[var(--bg-raised)]/95 backdrop-blur-xl">
        <div className="grid grid-cols-5">
          {[links[0], links[1], links[2], links[3], links[4]].map((link) => {
            const Icon = link.icon;
            const active = pathname === link.href;
            const isAlerts = link.href === "/notifications";
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex flex-col items-center py-2.5 text-[10px] font-medium transition ${
                  active ? "text-[var(--accent)]" : "text-[var(--muted)]"
                }`}
              >
                <span className="relative"><Icon className="w-5 h-5 mb-0.5" />{isAlerts && visibleUnreadAlerts > 0 && <span className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 rounded-full bg-red-500 text-white text-[9px] leading-4 text-center">{visibleUnreadAlerts > 99 ? "99+" : visibleUnreadAlerts}</span>}</span>
                {link.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
