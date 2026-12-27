"use client";

import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";

export default function WorkspaceError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas px-4 py-12 text-ink">
      <div className="w-full max-w-md rounded-2xl border border-hairline bg-surface p-6 text-center shadow-lg">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] text-[var(--ev-unclear-ink)]">
          <AlertTriangle className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <h1 className="mt-4 text-base font-semibold tracking-tight text-ink">
          Workspace recovered from an unexpected error
        </h1>
        <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
          Your saved drafts remain safely stored in this browser. Click below to restore the workspace without losing local data.
        </p>
        <div className="mt-5 flex items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={() => reset()}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-accent-ink hover:opacity-90"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            Restore Workspace
          </button>
          <Link
            href="/"
            className="tactile-btn inline-flex items-center rounded-lg border border-hairline bg-subtle px-4 py-2 text-xs font-medium text-ink hover:border-strong"
          >
            Exit to Home
          </Link>
        </div>
      </div>
    </main>
  );
}
