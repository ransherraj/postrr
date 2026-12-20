"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { Logo } from "@/components/brand/Logo";

export default function SignInPage() {
  const router = useRouter();
  const testLogin = process.env.NEXT_PUBLIC_AUTH_TEST_LOGIN === "true";
  const [error, setError] = useState("");

  return (
    <div className="min-h-screen flex items-center justify-center p-6">
      <div className="card w-full max-w-md p-8 space-y-6 text-center">
        <Logo className="w-14 h-14 mx-auto" />
        <div>
          <h1 className="display text-3xl font-bold">Postrr</h1>
          <p className="text-sm text-[var(--muted)] mt-2">
            Posts, people, and conversations — one Google account, one identity.
          </p>
        </div>
        <button
          type="button"
          onClick={() => signIn("google", { callbackUrl: "/" })}
          className="w-full rounded-2xl bg-white text-black font-semibold py-3 text-sm"
        >
          Continue with Google
        </button>
        {error && <p className="text-xs text-red-400">{error}</p>}
        {testLogin && (
          <form
            className="space-y-2 text-left"
            onSubmit={async (e) => {
              e.preventDefault();
              setError("");
              const form = new FormData(e.currentTarget);
              const res = await signIn("test", {
                email: String(form.get("email")),
                password: String(form.get("password")),
                redirect: false,
                callbackUrl: "/",
              });
              if (res?.error) {
                setError("Invalid test credentials.");
                return;
              }
              router.push(res?.url || "/");
              router.refresh();
            }}
          >
            <p className="text-xs text-[var(--muted)]">Test login (non-production)</p>
            <input name="email" type="email" required className="w-full bg-white/5 rounded-xl px-3 py-2 text-sm" placeholder="alice@postrr.dev" />
            <input name="password" type="password" required className="w-full bg-white/5 rounded-xl px-3 py-2 text-sm" />
            <button className="w-full rounded-xl bg-white/10 py-2 text-sm">Sign in with test user</button>
          </form>
        )}
      </div>
    </div>
  );
}
