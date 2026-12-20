import { Suspense } from "react";
import { Composer } from "@/components/feed/Composer";

export default function ComposePage() {
  return (
    <Suspense fallback={<p className="text-sm text-[var(--muted)]">Loading composer...</p>}>
      <Composer />
    </Suspense>
  );
}
