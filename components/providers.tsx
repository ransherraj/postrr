"use client";

import { SessionProvider, useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Loader2 } from "lucide-react";
import { ensureChatKey } from "@/lib/chat-crypto";

type LoaderContextValue = {
  loading: boolean;
  start: () => void;
  stop: () => void;
  applyTheme: (theme: string) => void;
};

const LoaderContext = createContext<LoaderContextValue>({
  loading: false,
  start: () => {},
  stop: () => {},
  applyTheme: () => {},
});

export function useGlobalLoader() {
  return useContext(LoaderContext);
}

function GlobalRuntime({ children }: { children: React.ReactNode }) {
  const { status, data } = useSession();
  const pathname = usePathname();
  const [activeCount, setActiveCount] = useState(0);
  const [navLoading, setNavLoading] = useState(false);
  const mountedRef = useRef(true);

  const start = useCallback(() => {
    if (mountedRef.current) setActiveCount((c) => c + 1);
  }, []);

  const stop = useCallback(() => {
    if (mountedRef.current) setActiveCount((c) => Math.max(0, c - 1));
  }, []);

  const applyTheme = useCallback((theme: string) => {
    const valid = theme === "light" || theme === "midnight" ? theme : "dark";
    document.documentElement.dataset.theme = valid;
    try {
      localStorage.setItem("postrr-theme", valid);
    } catch {
      // ignore storage errors
    }
  }, []);

  // Apply stored theme immediately on mount
  useEffect(() => {
    mountedRef.current = true;
    try {
      const saved = localStorage.getItem("postrr-theme");
      if (saved) document.documentElement.dataset.theme = saved;
    } catch {
      // ignore
    }
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Sync user's DB theme preference once authenticated
  useEffect(() => {
    if (status !== "authenticated") return;
    // Prepare encrypted messaging while the user is anywhere in the app, so
    // recipients do not have to visit the Messages page before they can be messaged.
    if (data?.user?.id) void ensureChatKey(data.user.id).catch(() => {});
    const orig = window.fetch.bind(window);
    orig("/api/me", { headers: { "x-silent": "1" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.theme) applyTheme(data.theme);
      })
      .catch(() => {});
  }, [status, data?.user?.id, applyTheme]);

  // Brief route-transition indicator
  useEffect(() => {
    const t0 = setTimeout(() => setNavLoading(false), 180);
    return () => clearTimeout(t0);
  }, [pathname]);

  // Intercept /api/ fetches for global DB/API loading spinner (skips x-silent: 1)
  useEffect(() => {
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const urlStr =
        typeof input === "string"
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const headers = new Headers(
        init?.headers ?? (input instanceof Request ? input.headers : undefined),
      );
      const isApi =
        (urlStr.startsWith("/api/") || urlStr.includes(`${window.location.origin}/api/`)) &&
        !urlStr.includes("/api/auth/session") &&
        !urlStr.includes("/stream") &&
        headers.get("x-silent") !== "1";

      if (!isApi) return originalFetch(input, init);
      if (mountedRef.current) setActiveCount((c) => c + 1);
      try {
        return await originalFetch(input, init);
      } finally {
        if (mountedRef.current) setActiveCount((c) => Math.max(0, c - 1));
      }
    };
    return () => {
      window.fetch = originalFetch;
    };
  }, []);

  const loading = activeCount > 0 || navLoading;
  const value = useMemo(
    () => ({ loading, start, stop, applyTheme }),
    [loading, start, stop, applyTheme],
  );

  return (
    <LoaderContext.Provider value={value}>
      {loading && (
        <>
          <div className="fixed top-0 inset-x-0 z-[100] h-[3px] overflow-hidden bg-transparent pointer-events-none">
            <div className="h-full w-full global-progress-bar" />
          </div>
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-20 lg:bottom-5 right-5 z-[100] card px-3.5 py-2 flex items-center gap-2 text-xs font-medium pointer-events-none shadow-2xl"
          >
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
            <span>Syncing...</span>
          </div>
        </>
      )}
      {children}
    </LoaderContext.Provider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <GlobalRuntime>{children}</GlobalRuntime>
    </SessionProvider>
  );
}
