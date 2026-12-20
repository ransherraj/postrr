"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/brand/Logo";

export default function OnboardingPage() {
  const router = useRouter();
  const [error, setError] = useState("");

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const res = await fetch("/api/me/onboarding", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: String(form.get("username")),
        name: String(form.get("name")),
        bio: String(form.get("bio")),
        role: "ADMIN",
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Could not finish onboarding");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <form onSubmit={onSubmit} className="card max-w-md w-full p-8 space-y-4">
        <Logo />
        <h1 className="display text-2xl font-bold">Choose your handle</h1>
        <p className="text-sm text-[var(--muted)]">
          Role fields sent from this form are ignored. Everyone starts as USER.
        </p>
        <input name="name" required placeholder="Display name" className="w-full bg-white/5 rounded-xl px-3 py-2" />
        <input name="username" required placeholder="username" className="w-full bg-white/5 rounded-xl px-3 py-2" />
        <textarea name="bio" placeholder="Short bio" className="w-full bg-white/5 rounded-xl px-3 py-2 min-h-24" />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button className="accent-btn w-full rounded-2xl py-3">Enter Postrr</button>
      </form>
    </div>
  );
}
