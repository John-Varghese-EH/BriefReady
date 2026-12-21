"use client";

import type { ReactNode } from "react";
import { GlassThemeProvider } from "./liquikit/glass";
import { ThemeProvider, useTheme } from "./ThemeProvider";
import { WorkspaceTransitionProvider } from "./WorkspaceTransition";

function GlassInner({ children }: { children: ReactNode }) {
  const { resolvedTheme } = useTheme();
  return (
    <GlassThemeProvider theme={resolvedTheme}>
      <WorkspaceTransitionProvider>{children}</WorkspaceTransitionProvider>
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
