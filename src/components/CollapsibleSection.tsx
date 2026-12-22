"use client";

import * as Collapsible from "@radix-ui/react-collapsible";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

interface CollapsibleSectionProps {
  title: string;
  meta?: ReactNode;
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
}

export function CollapsibleSection({
  title,
  meta,
  defaultOpen = false,
  className = "",
  children,
}: CollapsibleSectionProps) {
  return (
    <Collapsible.Root
      defaultOpen={defaultOpen}
      className={`group rounded-xl border border-hairline bg-surface ${className}`}
    >
      <Collapsible.Trigger className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left text-xs font-semibold text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:px-5">
        <span>{title}</span>
        <span className="flex shrink-0 items-center gap-2 text-ink-muted">
          {meta}
          <ChevronDown
            className="h-3.5 w-3.5 transition-transform duration-200 group-data-[state=open]:rotate-180"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </span>
      </Collapsible.Trigger>
      <Collapsible.Content className="border-t border-hairline px-4 py-4 sm:px-5 sm:py-5">
        {children}
      </Collapsible.Content>
    </Collapsible.Root>
  );
}
