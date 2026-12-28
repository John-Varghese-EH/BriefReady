"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12 text-ink">
      <div className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-6 text-center shadow-lg">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] text-[var(--ev-missing-ink)]">
          <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <h1 className="mt-4 text-base font-semibold tracking-tight text-ink">
          Something interrupted this view
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
          Your local browser drafts and PII privacy settings remain intact. Retry rendering this page or return to the home screen.
        </p>
        <div className="mt-5 flex items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-ink hover:opacity-90"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Try Again
          </button>
          <Link
            href="/"
            className="tactile-btn inline-flex items-center rounded-lg border border-hairline bg-subtle px-4 py-2 text-xs font-medium text-ink hover:border-strong"
          >
            Back Home
          </Link>
        </div>
      </div>
    </main>
  );
}
