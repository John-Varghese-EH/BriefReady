"use client";

import { Monitor, Moon, Sun } from "lucide-react";
import { type ThemePreference, useTheme } from "./ThemeProvider";

const OPTIONS: Array<{
  id: ThemePreference;
  label: string;
  Icon: typeof Monitor;
}> = [
  { id: "system", label: "System", Icon: Monitor },
  { id: "light", label: "Light", Icon: Sun },
  { id: "dark", label: "Dark", Icon: Moon },
];

export function ThemeSwitcher() {
  const { preference, setPreference } = useTheme();

  return (
    <div
      role="radiogroup"
      aria-label="Theme preference"
      className="inline-flex h-8 items-center rounded-lg border border-hairline bg-subtle p-0.5"
    >
      {OPTIONS.map(({ id, label, Icon }) => {
        const active = preference === id;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            aria-label={`${label} theme`}
            title={`${label} theme`}
            onClick={() => setPreference(id)}
            className={`tactile-btn inline-flex h-full items-center gap-1 rounded-md px-2 text-[11px] font-medium focus-visible:ring-2 focus-visible:ring-accent ${
              active
                ? "bg-surface text-ink shadow-xs"
                : "text-ink-muted hover:text-ink"
            }`}
          >
            <Icon className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
