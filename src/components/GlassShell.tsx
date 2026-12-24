"use client";

import type { ReactNode } from "react";
import { GlassScope, GlassThemeProvider } from "./glass";
import { ThemeProvider, useTheme } from "./ThemeProvider";
import { WorkspaceTransitionProvider } from "./WorkspaceTransition";

function GlassInner({ children }: { children: ReactNode }) {
  const { resolvedTheme } = useTheme();
  return (
    <GlassThemeProvider theme={resolvedTheme}>
      <WorkspaceTransitionProvider>
        <GlassScope>{children}</GlassScope>
      </WorkspaceTransitionProvider>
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
