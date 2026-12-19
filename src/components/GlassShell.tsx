"use client";

import type { ReactNode } from "react";
import { GlassScope, GlassThemeProvider } from "./liquikit/glass";
import { ThemeProvider, useTheme } from "./ThemeProvider";

function GlassInner({ children }: { children: ReactNode }) {
  const { resolvedTheme } = useTheme();
  return (
    <GlassThemeProvider theme={resolvedTheme}>
      <GlassScope>{children}</GlassScope>
    </GlassThemeProvider>
  );
}

export function GlassShell({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider>
      <GlassInner>{children}</GlassInner>
    </ThemeProvider>
  );
}
