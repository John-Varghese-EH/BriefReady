"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Download,
  Edit2,
  FileCheck2,
  GitCompareArrows,
  Keyboard,
  Link2,
  ListChecks,
  MoreHorizontal,
  Plug,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Settings,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  acceptAiResult,
  createIdleAuditSnapshot,
  disableAiAudit,
  enableAiAuditFromCache,
  fallbackToDeterministic,
  getItemProvenance,
  startOptimisticAudit,
  type AuditLifecycle,
  type AuditSnapshot,
} from "@/domain/audit-lifecycle";
import { extractDesignTokens } from "@/domain/design-tokens";
import {
  type DraftSaveContext,
  type SavedDraft,
  captureDraftContext,
  clearDraftsCoordinated,
  createSavedDraftEntry,
  deleteDraftCoordinated,
  isDraftStorageKey,
  readDraftsSnapshot,
  saveDraftCoordinated,
} from "@/domain/draft-storage";
import { assessCommercialRisk } from "@/domain/estimator";
import {
  formatEmailQuestions,
  formatJiraTasks,
  formatLinearMarkdown,
  formatMarkdownBrief,
  formatNotionMarkdown,
  formatWhatsAppQuestions,
} from "@/domain/exporters";
import {
  maskPii,
  remapSpanToOriginal,
  unmaskText,
} from "@/domain/pii";
import {
  SHORT_PILLAR_LABELS,
  buildPlainEnglishBrief,
  formatPlainEnglishText,
} from "@/domain/plain-english";
import {
  type AppPreferences,
  type ByokMode,
  type ByokSettings,
  type DefaultExportFormat,
  DEFAULT_MODELS,
  DEFAULT_PREFERENCES,
  DEFAULT_THINKING_LEVEL,
  loadByokSelection,
  loadPreferences,
  saveByokSelection,
  savePreferences,
} from "@/domain/preferences";
import {
  INTEGRITY_MISMATCH_MESSAGE,
  buildClientReplyHash,
  buildShareHash,
  mergeClientRepliesIntoBrief,
  parseClientReplyHash,
  parseImportHash,
  parseShareHashWithIntegrity,
  stripImportHashFromHistory,
  verifyClientSignOff,
} from "@/domain/share-link";
import { SAMPLE_BRIEFS } from "@/domain/samples";
import { scanAmbiguities } from "@/domain/scanner";
import { PILLAR_META } from "@/domain/schemas";
import {
  CompiledBrief,
  type VerifiedBriefItem,
  addCustomChecklistItem,
  applyManualOverride,
  buildDeliverablesChecklist,
  buildOfflineDeterministicBrief,
  removeCustomChecklistItem,
  toggleChecklistItemDone,
  updateBriefMetadata,
  updateChecklistItemTitle,
  updateClientQuestion,
} from "@/domain/verifier";
import { BrandMark } from "./BrandMark";
import type { PaletteCommand } from "./CommandPalette";
import { CollapsibleSection } from "./CollapsibleSection";
import { EvidenceBadge } from "./EvidenceBadge";
import { PwaManager } from "./PwaManager";
import { AuditReceiptPopover } from "./AuditReceiptPopover";
import type { RerunOverride } from "./RerunAuditDialog";
import type { SettingsTab } from "./SettingsModal";
import { ThemeSwitcher } from "./ThemeSwitcher";
import { ToastBanner, type ToastMessage } from "./ToastBanner";

const ChatImportDialog = dynamic(
  () => import("./ChatImportDialog").then((m) => m.ChatImportDialog),
  { ssr: false }
);
const ClientSignOffDialog = dynamic(
  () => import("./ClientSignOffDialog").then((m) => m.ClientSignOffDialog),
  { ssr: false }
);
const CommandPalette = dynamic(
  () => import("./CommandPalette").then((m) => m.CommandPalette),
  { ssr: false }
);
const IntegrationsDialog = dynamic(
  () => import("./IntegrationsDialog").then((m) => m.IntegrationsDialog),
  { ssr: false }
);
const OnboardingTour = dynamic(
  () => import("./OnboardingTour").then((m) => m.OnboardingTour),
  { ssr: false }
);
const ScopeDriftDialog = dynamic(
  () => import("./ScopeDriftDialog").then((m) => m.ScopeDriftDialog),
  { ssr: false }
);
const RerunAuditDialog = dynamic(
  () => import("./RerunAuditDialog").then((m) => m.RerunAuditDialog),
  { ssr: false }
);
const SettingsModal = dynamic(
  () => import("./SettingsModal").then((m) => m.SettingsModal),
  { ssr: false }
);
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { GlassSegmented } from "./glass";
import { Switch } from "./switch";
import { XRaySourcePane } from "./XRaySourcePane";
import { WorkspaceLink } from "./WorkspaceTransition";

function getAuditCardReason(item: VerifiedBriefItem): string {
  if (item.status === "confirmed") {
    return item.verbatimQuote
      ? "Verified against the client quote."
      : "Confirmed in the compiled brief.";
  }
  if (item.status === "user_confirmed") {
    return "Confirmed by manual override.";
  }
  return item.riskNote ?? item.claim;
}

const STORAGE_BYOK_KEY = "briefready:byok:v1";

function deriveDefaultSelectedQuestionIds(brief: CompiledBrief): Set<string> {
  const resolvedPillars = new Set(
    brief.pillars
      .filter((p) => p.status === "confirmed" || p.status === "user_confirmed")
      .map((p) => p.pillar)
  );
  return new Set(
    brief.questions
      .filter(
        (q) =>
          q.id.startsWith("q-custom-") ||
          q.id.startsWith("q-contradiction-") ||
          !resolvedPillars.has(q.pillar)
      )
      .map((q) => q.id)
  );
}

const DEFAULT_BYOK: ByokSettings = {
  mode: "demo",
  apiKey: "",
  model: "gemini-4-hydrogen",
  thinkingLevel: DEFAULT_THINKING_LEVEL,
  persistInBrowser: false,
};

const AI_AUDIT_TIMEOUT_MS = 45_000;

function getAiModelDisplayLabel(byok: ByokSettings): string {
  if (byok.mode === "demo") return "Gemini 4 Hydrogen";
  if (byok.mode === "gemini" && byok.model === "gemini-4-hydrogen") {
    return "Gemini 4 Hydrogen";
  }
  const providerLabel =
    byok.mode === "gemini"
      ? "Gemini"
      : byok.mode === "adaption"
        ? "Adaption"
        : byok.mode === "groq"
          ? "Groq"
          : byok.mode === "openrouter"
            ? "OpenRouter"
            : byok.mode === "openai"
              ? "OpenAI"
              : byok.mode;
  return byok.mode === "adaption"
    ? `${providerLabel} (${byok.model})`
    : `${providerLabel} ${byok.model}`;
}

type CommercialRiskLevel = ReturnType<typeof assessCommercialRisk>["riskLevel"];

function getVerdictLabel(riskLevel: CommercialRiskLevel): string {
  if (riskLevel === "high") return "Do Not Quote";
  if (riskLevel === "moderate") return "Conditional";
  return "Safe to Quote";
}

function getVerdictTone(riskLevel: CommercialRiskLevel): string {
  if (riskLevel === "high") {
    return "border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] text-[var(--ev-missing-ink)]";
  }
  if (riskLevel === "moderate") {
    return "border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] text-[var(--ev-unclear-ink)]";
  }
  return "border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)]";
}


function restoreBriefFromPii(
  brief: CompiledBrief,
  submittedText: string,
  piiResult: ReturnType<typeof maskPii>,
  customRiskTerms: string[]
): CompiledBrief {
  const customMatches = scanAmbiguities(
    piiResult.maskedText,
    customRiskTerms
  ).filter((m) => m.category === "custom_risk");
  const mergedLexical = [
    ...brief.lexicalMatches,
    ...customMatches.filter(
      (cm) =>
        !brief.lexicalMatches.some(
          (sm) => cm.start < sm.end && cm.end > sm.start
        )
    ),
  ].sort((a, b) => a.start - b.start);

  const enrichedBrief: CompiledBrief = {
    ...brief,
    lexicalMatches: mergedLexical,
  };

  if (piiResult.replacements.length === 0) {
    return { ...enrichedBrief, sourceText: submittedText };
  }

  return {
    ...enrichedBrief,
    sourceText: submittedText,
    projectTitle: unmaskText(
      enrichedBrief.projectTitle,
      piiResult.replacements
    ),
    summary: unmaskText(enrichedBrief.summary, piiResult.replacements),
    questions: enrichedBrief.questions.map((q) => ({
      ...q,
      question: unmaskText(q.question, piiResult.replacements),
      rationale: unmaskText(q.rationale, piiResult.replacements),
    })),
    items: enrichedBrief.items.map((item) => ({
      ...item,
      claim: unmaskText(item.claim, piiResult.replacements),
      verbatimQuote: item.verbatimQuote
        ? unmaskText(item.verbatimQuote, piiResult.replacements)
        : null,
      quoteSpan: item.quoteSpan
        ? remapSpanToOriginal(
            item.quoteSpan.start,
            item.quoteSpan.end,
            piiResult.replacements
          )
        : null,
      riskNote: item.riskNote
        ? unmaskText(item.riskNote, piiResult.replacements)
        : null,
    })),
    checklist: (
      enrichedBrief.checklist ??
      buildDeliverablesChecklist(enrichedBrief.items)
    ).map((chk) => ({
      ...chk,
      title: unmaskText(chk.title, piiResult.replacements),
      blockerNote: chk.blockerNote
        ? unmaskText(chk.blockerNote, piiResult.replacements)
        : null,
    })),
    contradictions: enrichedBrief.contradictions.map((c) => {
      const remappedA = remapSpanToOriginal(
        c.spanA.start,
        c.spanA.end,
        piiResult.replacements
      );
      const remappedB = remapSpanToOriginal(
        c.spanB.start,
        c.spanB.end,
        piiResult.replacements
      );
      return {
        ...c,
        quoteA: unmaskText(c.quoteA, piiResult.replacements),
        quoteB: unmaskText(c.quoteB, piiResult.replacements),
        spanA: remappedA,
        spanB: remappedB,
      };
    }),
    lexicalMatches: enrichedBrief.lexicalMatches.map((lex) => {
      const remapped = remapSpanToOriginal(
        lex.start,
        lex.end,
        piiResult.replacements
      );
      return {
        ...lex,
        start: remapped.start,
        end: remapped.end,
        term: submittedText.slice(remapped.start, remapped.end),
      };
    }),
  };
}

function getExportOptions(
  brief: CompiledBrief,
  selectedIds: Set<string>,
  emailSignature: string
): Array<{
  id: DefaultExportFormat;
  label: string;
  shortLabel: string;
  copiedLabel: string;
  content: string;
}> {
  return [
    {
      id: "whatsapp",
      label: "Copy for WhatsApp",
      shortLabel: "Copy WA",
      copiedLabel: "Copied WhatsApp",
      content: formatWhatsAppQuestions(brief, selectedIds),
    },
    {
      id: "email",
      label: "Copy Email",
      shortLabel: "Copy Email",
      copiedLabel: "Copied Email",
      content: formatEmailQuestions(brief, selectedIds, emailSignature),
    },
    {
      id: "markdown",
      label: "Copy Markdown",
      shortLabel: "Copy MD",
      copiedLabel: "Copied Markdown",
      content: formatMarkdownBrief(brief),
    },
    {
      id: "jira",
      label: "Copy Jira Tasks",
      shortLabel: "Copy Jira",
      copiedLabel: "Copied Tasks",
      content: formatJiraTasks(brief),
    },
  ];
}

export function WorkspaceClient() {
  const [rawText, setRawText] = useState("");
  const [piiEnabled, setPiiEnabled] = useState(true);
  const [allowedPiiValues, setAllowedPiiValues] = useState<Set<string>>(
    () => new Set()
  );

  const toggleAllowPiiValue = (value: string) => {
    setAllowedPiiValues((prev) => {
      const next = new Set(prev);
      if (next.has(value)) {
        next.delete(value);
      } else {
        next.add(value);
      }
      return next;
    });
  };
  const [compiledBrief, setCompiledBrief] = useState<CompiledBrief | null>(
    null
  );
  const [isEditingRaw, setIsEditingRaw] = useState(true);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [auditLifecycle, setAuditLifecycle] =
    useState<AuditLifecycle>("idle");
  const [deterministicResult, setDeterministicResult] =
    useState<CompiledBrief | null>(null);
  const [aiResult, setAiResult] = useState<CompiledBrief | null>(null);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [aiFallbackReason, setAiFallbackReason] = useState<string | null>(null);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState("audit");
  const [auditFilter, setAuditFilter] = useState<
    "all" | "confirmed" | "unclear" | "missing"
  >("all");
  const [customQuestionText, setCustomQuestionText] = useState("");
  const [customQuestionPriority, setCustomQuestionPriority] = useState<
    "P0" | "P1"
  >("P0");
  const [mobilePane, setMobilePane] = useState<"source" | "audit">("source");
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(
    null
  );

  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editDraftValue, setEditDraftValue] = useState("");
  const [editingMeta, setEditingMeta] = useState(false);
  const [editTitleValue, setEditTitleValue] = useState("");
  const [editSummaryValue, setEditSummaryValue] = useState("");
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [editQuestionValue, setEditQuestionValue] = useState("");
  const [newChecklistText, setNewChecklistText] = useState("");
  const [editingChecklistId, setEditingChecklistId] = useState<string | null>(null);
  const [editChecklistValue, setEditChecklistValue] = useState("");

  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Set<string>>(
    new Set()
  );
  const [copiedState, setCopiedState] = useState<{
    target: string;
    seq: number;
  } | null>(null);
  const copiedTarget = copiedState?.target ?? null;

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("general");
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [draftsMenuOpen, setDraftsMenuOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [integrationsOpen, setIntegrationsOpen] = useState(false);
  const [scopeDriftOpen, setScopeDriftOpen] = useState(false);
  const [clientSignOffOpen, setClientSignOffOpen] = useState(false);
  const [isSharedProofLink, setIsSharedProofLink] = useState(false);
  const [clientReplyDrafts, setClientReplyDrafts] = useState<
    Record<string, string>
  >({});
  const [pendingClientReplies, setPendingClientReplies] = useState<Record<
    string,
    string
  > | null>(null);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [undoStack, setUndoStack] = useState<CompiledBrief[]>([]);
  const [rerunOpen, setRerunOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const showToast = useCallback(
    (
      text: string,
      opts?: { tone?: "success" | "info" | "error"; undoable?: boolean }
    ) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({
        id: Date.now(),
        text,
        tone: opts?.tone ?? "info",
        undoable: opts?.undoable,
      });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
        toastTimerRef.current = null;
      }, 4200);
    },
    []
  );

  const pushUndoSnapshot = useCallback((snapshot: CompiledBrief) => {
    setUndoStack((prev) => [...prev.slice(-14), snapshot]);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previousBrief = prev[prev.length - 1];
      setCompiledBrief(previousBrief);
      setDeterministicResult(previousBrief);
      showToast("Reverted last brief edit.", { tone: "info" });
      return prev.slice(0, -1);
    });
  }, [showToast]);

  const dismissOnboarding = useCallback(() => {
    setOnboardingOpen(false);
    try {
      window.localStorage.setItem("briefready:onboarding:v1", "seen");
    } catch {
      // Ignore storage errors
    }
  }, []);
  const [preferences, setPreferences] = useState<AppPreferences>(DEFAULT_PREFERENCES);
  const [byokSettings, setByokSettings] = useState<ByokSettings>(DEFAULT_BYOK);
  const [byokWarning, setByokWarning] = useState<string | null>(null);
  const [savedDrafts, setSavedDrafts] = useState<SavedDraft[]>([]);
  const draftsMenuRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const rightPaneScrollRef = useRef<HTMLDivElement>(null);
  const tabsSectionRef = useRef<HTMLDivElement>(null);
  const auditGenerationRef = useRef(0);
  const auditAbortRef = useRef<AbortController | null>(null);
  const draftClearDeleteGenRef = useRef(0);
  const rawTextRef = useRef(rawText);

  const applyAuditSnapshot = (snapshot: AuditSnapshot) => {
    setAuditLifecycle(snapshot.lifecycle);
    setDeterministicResult(snapshot.deterministicResult);
    setAiResult(snapshot.aiResult);
    setCompiledBrief(snapshot.activeResult);
    setAiNotice(snapshot.notice);
    setIsAnalyzing(snapshot.lifecycle === "ai_enhancing");
  };

  const handleTabChange = (nextTab: string) => {
    setActiveTab(nextTab);
  };

  const handleAuditFilterChange = (
    nextFilter: "all" | "confirmed" | "unclear" | "missing"
  ) => {
    setAuditFilter(nextFilter);
  };

  useEffect(() => {
    if (!copiedState) return;
    const timer = setTimeout(() => setCopiedState(null), 1800);
    return () => clearTimeout(timer);
  }, [copiedState]);

  useEffect(() => {
    return () => {
      auditAbortRef.current?.abort();
    };
  }, []);

  const updateRawText = (nextText: string) => {
    rawTextRef.current = nextText;
    // Invalidate & abort any in-flight audit so stale results can never overwrite edited source text
    if (auditAbortRef.current) {
      auditAbortRef.current.abort();
      auditAbortRef.current = null;
    }
    auditGenerationRef.current += 1;
    setAuditLifecycle((prev) =>
      prev === "ai_enhancing" ? "deterministic_ready" : prev
    );
    setAiNotice(null);
    setIsAnalyzing(false);
    setRawText(nextText);
  };

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const loadedPrefs = loadPreferences();
        setPreferences(loadedPrefs);
        setPiiEnabled(loadedPrefs.defaultPiiMasking);
        let savedByok: Partial<ByokSettings> | null = null;
        try {
          const rawByok = localStorage.getItem(STORAGE_BYOK_KEY);
          savedByok = rawByok ? (JSON.parse(rawByok) as Partial<ByokSettings>) : null;
        } catch {
          savedByok = null;
        }
        const selection = loadByokSelection();
        const restoredMode: ByokMode =
          selection?.mode ?? (savedByok?.persistInBrowser ? savedByok.mode ?? "demo" : "demo");
        const canRestoreKey = Boolean(
          savedByok?.persistInBrowser && savedByok.mode === restoredMode
        );
        const restoredModel =
          selection?.model === "gemini-helium" || selection?.model === "gemini-3.8-flash"
            ? "gemini-4-hydrogen"
            : selection?.model ??
              (restoredMode === "demo"
                ? "gemini-4-hydrogen"
                : DEFAULT_MODELS[restoredMode][0]);
        setByokSettings({
          mode: restoredMode,
          apiKey: canRestoreKey ? savedByok?.apiKey ?? "" : "",
          model: restoredModel,
          thinkingLevel: selection?.thinkingLevel ?? DEFAULT_THINKING_LEVEL,
          persistInBrowser: Boolean(savedByok?.persistInBrowser),
        });
        setSavedDrafts(readDraftsSnapshot());
        const hash = window.location.hash;
        const { brief: sharedBrief, integrityMismatch } =
          parseShareHashWithIntegrity(hash);
        if (hash.startsWith("#brief=") && (!sharedBrief || integrityMismatch)) {
          setAiNotice(INTEGRITY_MISMATCH_MESSAGE);
        }
        if (sharedBrief) {
          rawTextRef.current = sharedBrief.sourceText;
          setRawText(sharedBrief.sourceText);
          setCompiledBrief(sharedBrief);
          setDeterministicResult(sharedBrief);
          setAiResult(null);
          setAuditLifecycle("deterministic_ready");
          setAiNotice(integrityMismatch ? INTEGRITY_MISMATCH_MESSAGE : null);
          setIsAnalyzing(false);
          setIsSharedProofLink(true);
          setSelectedQuestionIds(deriveDefaultSelectedQuestionIds(sharedBrief));
          setIsEditingRaw(false);
          setMobilePane("audit");
        } else {
          const incomingReplies = parseClientReplyHash(hash);
          const importedText = parseImportHash(hash);
          if (incomingReplies) {
            setPendingClientReplies(incomingReplies);
            setAiNotice(
              `Client replied to ${Object.keys(incomingReplies).length} question(s). Click Merge Into Brief to update.`
            );
          }
          if (hash.startsWith("#import=")) {
            stripImportHashFromHistory(window.location, window.history);
          }
          if (importedText) {
            rawTextRef.current = importedText;
            setRawText(importedText);
            setIsEditingRaw(true);
            setMobilePane("source");
          } else {
            const params = new URLSearchParams(window.location.search);
            const tabParam = params.get("tab");
            if (
              tabParam === "audit" ||
              tabParam === "brief" ||
              tabParam === "questions"
            ) {
              setActiveTab(tabParam);
            }
            const sampleParam = params.get("sample");
            if (sampleParam) {
              const found = SAMPLE_BRIEFS.find((s) => s.id === sampleParam);
              if (found) {
                rawTextRef.current = found.text;
                setRawText(found.text);
              }
            }
          }
        }
      } catch {
        // Ignore storage read issues
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const shortcutActionsRef = useRef({
    runAudit: () => {},
    copyDefaultExport: () => {},
    copyProofLink: () => {},
    toggleEditRaw: () => {},
    togglePii: () => {},
    openScopeDrift: () => {},
    openImport: () => {},
    openSettings: () => {},
    toggleShortcuts: () => {},
    undoLastEdit: (): boolean => false,
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreMenuOpen(false);
        setDraftsMenuOpen(false);
        setShortcutsOpen(false);
        setCommandPaletteOpen(false);
        return;
      }

      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;

      const key = e.key.toLowerCase();

      if (key === "k" && !e.shiftKey) {
        e.preventDefault();
        setMoreMenuOpen(false);
        setDraftsMenuOpen(false);
        setCommandPaletteOpen((prev) => !prev);
        return;
      }

      if (key === "z" && !e.shiftKey) {
        const tag = (document.activeElement?.tagName ?? "").toLowerCase();
        const isEditable =
          tag === "input" ||
          tag === "textarea" ||
          (document.activeElement as HTMLElement | null)?.isContentEditable;
        if (!isEditable && shortcutActionsRef.current.undoLastEdit()) {
          e.preventDefault();
          return;
        }
      }

      if (e.key === "Enter") {
        e.preventDefault();
        shortcutActionsRef.current.runAudit();
        return;
      }

      if (e.key === "," && !e.shiftKey) {
        e.preventDefault();
        shortcutActionsRef.current.openSettings();
        return;
      }

      if ((e.key === "/" || e.key === "?") && !e.shiftKey) {
        e.preventDefault();
        shortcutActionsRef.current.toggleShortcuts();
        return;
      }

      if (key === "i" && !e.shiftKey) {
        e.preventDefault();
        shortcutActionsRef.current.openImport();
        return;
      }

      if (e.shiftKey && key === "e") {
        e.preventDefault();
        shortcutActionsRef.current.toggleEditRaw();
        return;
      }

      if (e.shiftKey && key === "m") {
        e.preventDefault();
        shortcutActionsRef.current.togglePii();
        return;
      }

      if (e.shiftKey && key === "c") {
        e.preventDefault();
        shortcutActionsRef.current.copyDefaultExport();
        return;
      }

      if (e.shiftKey && key === "l") {
        e.preventDefault();
        shortcutActionsRef.current.copyProofLink();
        return;
      }

      if (e.shiftKey && key === "d") {
        e.preventDefault();
        shortcutActionsRef.current.openScopeDrift();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (draftsMenuRef.current && !draftsMenuRef.current.contains(target)) {
        setDraftsMenuOpen(false);
      }
      if (moreMenuRef.current && !moreMenuRef.current.contains(target)) {
        setMoreMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    const onStorage = (e: StorageEvent) => {
      if (isDraftStorageKey(e.key)) {
        setSavedDrafts(readDraftsSnapshot());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const saveByokSettings = (next: ByokSettings) => {
    setByokSettings(next);
    setByokWarning(null);
    saveByokSelection({
      mode: next.mode,
      model: next.model,
      thinkingLevel: next.thinkingLevel,
    });
    try {
      if (next.persistInBrowser && next.mode !== "demo") {
        localStorage.setItem(STORAGE_BYOK_KEY, JSON.stringify(next));
      } else {
        localStorage.removeItem(STORAGE_BYOK_KEY);
      }
    } catch {
      // Ignore storage write issues
    }
  };

  const persistDraft = (
    text: string,
    brief: CompiledBrief,
    explicitSelectedIds?: Set<string>,
    contextOverride?: DraftSaveContext
  ) => {
    if (!preferences.autoSaveDrafts) return;
    const clearDeleteGen = draftClearDeleteGenRef.current;
    const entry = createSavedDraftEntry(
      text,
      brief,
      explicitSelectedIds ?? selectedQuestionIds,
      undefined,
      contextOverride
    );
    void saveDraftCoordinated(entry)
      .then(() => {
        // Refresh from storage whenever no local clear/delete happened while
        // this save was pending (so cross-tab storage events never drop it).
        if (clearDeleteGen === draftClearDeleteGenRef.current) {
          setSavedDrafts(readDraftsSnapshot());
        }
      })
      .catch(() => {
        if (clearDeleteGen === draftClearDeleteGenRef.current) {
          setSavedDrafts(readDraftsSnapshot());
        }
      });
  };

  const deleteSavedDraft = (draftId: string, draftRawText?: string) => {
    const clearDeleteGen = ++draftClearDeleteGenRef.current;
    void deleteDraftCoordinated(draftId, undefined, draftRawText)
      .then((next) => {
        if (clearDeleteGen === draftClearDeleteGenRef.current) {
          setSavedDrafts(next);
        }
      })
      .catch(() => {
        if (clearDeleteGen === draftClearDeleteGenRef.current) {
          setSavedDrafts(readDraftsSnapshot());
          setErrorMessage("Could not delete saved draft from browser storage.");
        }
      });
  };

  const detectedDesignTokens = useMemo(
    () =>
      compiledBrief ? extractDesignTokens(compiledBrief.sourceText) : null,
    [compiledBrief]
  );

  const briefRisk = useMemo(
    () => (compiledBrief ? assessCommercialRisk(compiledBrief) : null),
    [compiledBrief]
  );


  const openSavedDraft = (draft: SavedDraft, statusNotice?: string) => {
    updateRawText(draft.rawText);
    const nextSelected = draft.selectedQuestionIds
      ? new Set(draft.selectedQuestionIds)
      : deriveDefaultSelectedQuestionIds(draft.brief);
    const isAiVerified = draft.brief.mode === "ai_verified";
    const deterministicBaseline = isAiVerified
      ? {
          ...buildOfflineDeterministicBrief(
            draft.rawText,
            undefined,
            preferences.customRiskTerms
          ),
          providerLabel: "Instant Scan",
        }
      : draft.brief;
    setCompiledBrief(draft.brief);
    setDeterministicResult(deterministicBaseline);
    setAiResult(isAiVerified ? draft.brief : null);
    setAuditLifecycle(isAiVerified ? "ai_verified" : "deterministic_ready");
    setAiNotice(statusNotice ?? null);
    setAiEnabled(true);
    setAiFallbackReason(null);
    setIsAnalyzing(false);
    setSelectedQuestionIds(nextSelected);
    setIsEditingRaw(false);
    setAllowedPiiValues(new Set());
    setActiveTab("audit");
    setMobilePane("audit");
    rightPaneScrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
  };

  const runAudit = async (
    textOverride?: string,
    options?: {
      forceAi?: boolean;
      forceRerun?: boolean;
      byokOverride?: RerunOverride;
    }
  ) => {
    const submittedText = textOverride ?? rawText;
    if (!submittedText.trim()) return;

    auditAbortRef.current?.abort();
    auditAbortRef.current = null;
    const generation = ++auditGenerationRef.current;
    const auditDraftContext = captureDraftContext(submittedText);
    const shouldUseAi =
      options?.forceAi ?? (aiEnabled || aiFallbackReason !== null);

    // Reuse an already saved AI audit for identical source text so credits are never wasted.
    const existingAiDraft = shouldUseAi
      ? readDraftsSnapshot().find(
          (d) => d.rawText === submittedText && d.brief.mode === "ai_verified"
        )
      : undefined;
    if (existingAiDraft && !options?.forceRerun) {
      openSavedDraft(
        existingAiDraft,
        "Loaded saved AI audit (no credits used). Click the rerun icon to refresh."
      );
      return;
    }

    if (shouldUseAi) {
      setAiEnabled(true);
      setAiFallbackReason(null);
    }

    setErrorMessage(null);

    const piiResult = piiEnabled
      ? maskPii(submittedText, allowedPiiValues)
      : { maskedText: submittedText, replacements: [], maskedCount: 0 };

    const deterministicBase = buildOfflineDeterministicBrief(
      piiResult.maskedText,
      undefined,
      preferences.customRiskTerms
    );
    const deterministicBrief: CompiledBrief = {
      ...restoreBriefFromPii(
        deterministicBase,
        submittedText,
        piiResult,
        preferences.customRiskTerms
      ),
      providerLabel: "Instant Scan",
    };
    const optimisticSnapshot = startOptimisticAudit(
      deterministicBrief,
      shouldUseAi
    );
    const defaultSelected =
      deriveDefaultSelectedQuestionIds(deterministicBrief);

    applyAuditSnapshot(optimisticSnapshot);
    setSelectedQuestionIds(defaultSelected);
    setIsEditingRaw(false);
    setActiveTab("audit");
    setMobilePane("audit");
    rightPaneScrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
    // Never overwrite an existing saved AI audit with the optimistic Instant Scan.
    if (!existingAiDraft) {
      persistDraft(
        submittedText,
        deterministicBrief,
        defaultSelected,
        auditDraftContext
      );
    }

    if (!shouldUseAi) return;

    const controller = new AbortController();
    auditAbortRef.current = controller;
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      if (generation === auditGenerationRef.current) {
        timedOut = true;
        controller.abort();
      }
    }, AI_AUDIT_TIMEOUT_MS);

    const effectiveMode = options?.byokOverride?.mode ?? byokSettings.mode;
    const effectiveModel = options?.byokOverride?.model ?? byokSettings.model;
    const effectiveThinkingLevel =
      options?.byokOverride?.thinkingLevel ?? byokSettings.thinkingLevel;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (effectiveMode !== "demo") {
      headers["x-byok-provider"] = effectiveMode;
      headers["x-byok-model"] = effectiveModel;
      headers["x-byok-thinking-level"] = effectiveThinkingLevel;
      if (byokSettings.apiKey.trim()) {
        headers["x-byok-key"] = byokSettings.apiKey.trim();
      }
    }

    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers,
        signal: controller.signal,
        body: JSON.stringify({
          text: piiResult.maskedText,
          scopeProfile: preferences.scopeProfile,
          customRiskTerms: preferences.customRiskTerms,
        }),
      });

      if (
        generation !== auditGenerationRef.current ||
        rawTextRef.current !== submittedText
      ) {
        return;
      }

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {
          error?: string;
        };
        const fallbackNotice = errData.error
          ? `${errData.error} Showing the instant scan.`
          : res.status === 400
            ? "The AI request was rejected. Double-check your selected model and API key in Settings. Showing the instant scan."
            : res.status === 401 || res.status === 403
              ? "Your API key was rejected or lacks permission. Update it in Settings. Showing the instant scan."
              : res.status === 404
                ? "The selected AI model isn't available for your API key. Pick another model in Settings. Showing the instant scan."
                : res.status === 429
                  ? "The AI service hit its rate limit. Wait a minute or switch models in Settings. Showing the instant scan."
                  : res.status === 502 || res.status === 503 || res.status === 504
                    ? "The AI service is temporarily busy or unavailable. Try again shortly or switch to a faster model in Settings. Showing the instant scan."
                    : `The AI service couldn't complete the check (error ${res.status}). Showing the instant scan.`;
        setAiEnabled(false);
        setAiFallbackReason(fallbackNotice);
        applyAuditSnapshot(
          fallbackToDeterministic(optimisticSnapshot, fallbackNotice)
        );
        return;
      }

      const serverBrief = (await res.json()) as CompiledBrief;
      if (serverBrief.byokFallbackWarning) {
        setByokWarning(serverBrief.byokFallbackWarning);
      } else if (
        serverBrief.mode === "ai_verified" &&
        serverBrief.providerLabel.includes("(BYOK)")
      ) {
        setByokWarning(null);
      }

      if (
        generation !== auditGenerationRef.current ||
        rawTextRef.current !== submittedText
      ) {
        return;
      }

      if (serverBrief.mode === "offline_deterministic") {
        const fallbackNotice =
          serverBrief.fallbackReason ||
          serverBrief.byokFallbackWarning ||
          "Deep AI check fell back to the instant scan.";
        setAiEnabled(false);
        setAiFallbackReason(fallbackNotice);
        applyAuditSnapshot(
          fallbackToDeterministic(optimisticSnapshot, fallbackNotice)
        );
        return;
      }

      const restoredBrief = restoreBriefFromPii(
        serverBrief,
        submittedText,
        piiResult,
        preferences.customRiskTerms
      );
      const aiSelected = deriveDefaultSelectedQuestionIds(restoredBrief);
      applyAuditSnapshot(acceptAiResult(optimisticSnapshot, restoredBrief));
      setSelectedQuestionIds(aiSelected);
      if (serverBrief.fallbackReason) {
        setAiNotice(serverBrief.fallbackReason);
      } else {
        setAiNotice(null);
      }
      setIsEditingRaw(false);
      setActiveTab("audit");
      setMobilePane("audit");
      rightPaneScrollRef.current?.scrollTo({ top: 0, behavior: "auto" });
      persistDraft(submittedText, restoredBrief, aiSelected, auditDraftContext);
    } catch (fetchErr) {
      if (
        generation !== auditGenerationRef.current ||
        rawTextRef.current !== submittedText
      ) {
        return;
      }
      const notice = timedOut
        ? `The free trial AI service timed out after ${Math.round(
            AI_AUDIT_TIMEOUT_MS / 1000
          )} seconds due to high traffic or slow upstream response. Retry in a moment, or add your own free API key in Settings -> AI & Keys for faster, dedicated audits. Showing the instant scan.`
        : typeof navigator !== "undefined" && !navigator.onLine
          ? "You appear to be offline, so the AI check couldn't run. Showing the instant scan."
          : fetchErr instanceof TypeError
            ? "The connection dropped while contacting the AI service. Check your network and try again. Showing the instant scan."
            : "Something interrupted the AI check. Try again in a moment. Showing the instant scan.";
      setAiEnabled(false);
      setAiFallbackReason(notice);
      applyAuditSnapshot(fallbackToDeterministic(optimisticSnapshot, notice));
    } finally {
      clearTimeout(timeoutId);
      if (auditAbortRef.current === controller) {
        auditAbortRef.current = null;
      }
    }
  };

  const cancelAiAudit = () => {
    if (auditLifecycle !== "ai_enhancing") return;
    auditGenerationRef.current += 1;
    auditAbortRef.current?.abort();
    auditAbortRef.current = null;
    const currentSnapshot: AuditSnapshot = {
      lifecycle: auditLifecycle,
      deterministicResult,
      aiResult,
      activeResult: compiledBrief,
      notice: aiNotice,
    };
    setAiEnabled(false);
    applyAuditSnapshot(
      fallbackToDeterministic(
        currentSnapshot,
        "Deep AI check canceled. Showing the instant scan."
      )
    );
  };

  const handleToggleAi = (nextEnabled: boolean) => {
    setAiEnabled(nextEnabled);
    setAiFallbackReason(null);
    const currentSnapshot: AuditSnapshot = {
      lifecycle: auditLifecycle,
      deterministicResult,
      aiResult,
      activeResult: compiledBrief,
      notice: aiNotice,
    };

    if (!nextEnabled) {
      if (auditAbortRef.current) {
        auditGenerationRef.current += 1;
        auditAbortRef.current.abort();
        auditAbortRef.current = null;
      }
      const nextSnapshot = disableAiAudit(currentSnapshot);
      applyAuditSnapshot(nextSnapshot);
      if (nextSnapshot.activeResult) {
        setSelectedQuestionIds(
          deriveDefaultSelectedQuestionIds(nextSnapshot.activeResult)
        );
      }
      return;
    }

    if (aiResult && aiResult.sourceText === rawText) {
      const restoredSnapshot = enableAiAuditFromCache({
        ...currentSnapshot,
        aiResult,
      });
      applyAuditSnapshot(restoredSnapshot);
      if (restoredSnapshot.activeResult) {
        setSelectedQuestionIds(
          deriveDefaultSelectedQuestionIds(restoredSnapshot.activeResult)
        );
      }
      return;
    }

    if (deterministicResult && rawText.trim()) {
      void runAudit(undefined, { forceAi: true });
    }
  };

  const handleLoadSample = (sampleText: string) => {
    rawTextRef.current = sampleText;
    setRawText(sampleText);
    setAllowedPiiValues(new Set());
    setIsEditingRaw(true);
    void runAudit(sampleText);
  };

  const handleCopy = useCallback(async (label: string, content: string) => {
    const markCopied = () => {
      setCopiedState((prev) => ({ target: label, seq: (prev?.seq ?? 0) + 1 }));
    };
    try {
      await navigator.clipboard.writeText(content);
      markCopied();
    } catch {
      try {
        const helper = document.createElement("textarea");
        helper.value = content;
        helper.setAttribute("readonly", "");
        helper.style.position = "fixed";
        helper.style.opacity = "0";
        document.body.appendChild(helper);
        helper.select();
        const copied = document.execCommand("copy");
        document.body.removeChild(helper);
        if (!copied) {
          setErrorMessage("Could not copy automatically. Select and copy manually.");
          return;
        }
        markCopied();
      } catch {
        setErrorMessage("Could not copy automatically. Select and copy manually.");
      }
    }
  }, []);

  const plainEnglishSummary = useMemo(
    () => (compiledBrief ? buildPlainEnglishBrief(compiledBrief) : null),
    [compiledBrief]
  );

  const handleSaveOverride = (itemId: string, overrideValue = editDraftValue) => {
    if (!compiledBrief) return;
    pushUndoSnapshot(compiledBrief);
    const updated = applyManualOverride(compiledBrief, itemId, overrideValue);
    let nextSelected = selectedQuestionIds;

    const targetItem = updated.items.find((i) => i.id === itemId);
    if (targetItem) {
      const pillarFullyConfirmed = updated.items
        .filter((i) => i.pillar === targetItem.pillar)
        .every((i) => i.status === "confirmed" || i.status === "user_confirmed");
      if (pillarFullyConfirmed) {
        const copy = new Set(selectedQuestionIds);
        for (const q of updated.questions) {
          if (
            q.pillar === targetItem.pillar &&
            !q.id.startsWith("q-custom-") &&
            !q.id.startsWith("q-contradiction-")
          ) {
            copy.delete(q.id);
          }
        }
        nextSelected = copy;
        setSelectedQuestionIds(copy);
      }
    }

    setCompiledBrief(updated);
    persistDraft(rawText, updated, nextSelected);
    setEditingItemId(null);
    setEditDraftValue("");
    showToast("Saved manual override.", { tone: "success", undoable: true });
  };

  const handleSaveBriefMeta = () => {
    if (!compiledBrief) return;
    pushUndoSnapshot(compiledBrief);
    const updated = updateBriefMetadata(compiledBrief, {
      projectTitle: editTitleValue,
      summary: editSummaryValue,
    });
    setCompiledBrief(updated);
    persistDraft(rawText, updated);
    setEditingMeta(false);
    showToast("Updated brief metadata.", { tone: "success", undoable: true });
  };

  const handleSaveQuestionEdit = (questionId: string) => {
    if (!compiledBrief) return;
    pushUndoSnapshot(compiledBrief);
    const updated = updateClientQuestion(compiledBrief, questionId, {
      question: editQuestionValue,
    });
    setCompiledBrief(updated);
    persistDraft(rawText, updated);
    setEditingQuestionId(null);
    setEditQuestionValue("");
    showToast("Updated client question.", { tone: "success", undoable: true });
  };

  const handleToggleQuestionPriority = (
    questionId: string,
    currentPriority: "P0" | "P1"
  ) => {
    if (!compiledBrief) return;
    const updated = updateClientQuestion(compiledBrief, questionId, {
      priority: currentPriority === "P0" ? "P1" : "P0",
    });
    setCompiledBrief(updated);
    persistDraft(rawText, updated);
  };

  const jumpToQuote = (spanId: string) => {
    setIsEditingRaw(false);
    setMobilePane("source");
    setActiveHighlightId(null);
    requestAnimationFrame(() => {
      setActiveHighlightId(spanId);
    });
  };

  useEffect(() => {
    shortcutActionsRef.current = {
      runAudit: () => {
        if (!isAnalyzing && rawText.trim()) {
          void runAudit();
        }
      },
      copyDefaultExport: () => {
        if (!compiledBrief) return;
        const options = getExportOptions(
          compiledBrief,
          selectedQuestionIds,
          preferences.emailSignature
        );
        const primary =
          options.find((o) => o.id === preferences.defaultExportFormat) ??
          options[0];
        if (primary) {
          void handleCopy(primary.id, primary.content);
        }
      },
      copyProofLink: () => {
        if (!compiledBrief) return;
        const hash = buildShareHash(compiledBrief, {
          scrubPii: piiEnabled,
          allowlist: allowedPiiValues,
        });
        const url = `${window.location.origin}${window.location.pathname}${hash}`;
        void handleCopy("proof-link", url);
      },
      toggleEditRaw: () => {
        if (compiledBrief) {
          setIsEditingRaw((prev) => !prev);
        }
      },
      togglePii: () => {
        setPiiEnabled((prev) => !prev);
      },
      openScopeDrift: () => {
        if (compiledBrief) {
          setScopeDriftOpen(true);
        }
      },
      openImport: () => {
        setMoreMenuOpen(false);
        setImportOpen(true);
      },
      openSettings: () => {
        setMoreMenuOpen(false);
        setSettingsTab("general");
        setSettingsOpen(true);
      },
      toggleShortcuts: () => {
        setMoreMenuOpen(false);
        setShortcutsOpen((prev) => !prev);
      },
      undoLastEdit: () => {
        if (undoStack.length === 0) return false;
        handleUndo();
        return true;
      },
    };
  });

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const isAiEnhancing = auditLifecycle === "ai_enhancing";
  const aiModelLabel = getAiModelDisplayLabel(byokSettings);

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden overscroll-none bg-canvas text-ink">
      <div className="no-print workspace-enter-header z-30 mx-auto w-full max-w-[1440px] shrink-0 px-3 pt-3 sm:px-6 sm:pt-4">
        <div className="w-full rounded-2xl border border-hairline/90 bg-surface/85 shadow-[0_12px_36px_-10px_rgba(0,0,0,0.12)] [[data-theme=dark]_&]:shadow-[0_16px_40px_-10px_rgba(0,0,0,0.55)] backdrop-blur-md squircle-card">
          <header className="flex w-full items-center justify-between gap-2 p-2">
            <div className="flex min-w-0 shrink-0 items-center gap-2">
              <WorkspaceLink
                href="/"
                className="flex shrink-0 items-center gap-2 text-[15px] font-semibold tracking-tight text-ink focus-visible:ring-2 focus-visible:ring-accent"
              >
                <BrandMark size={28} />
                <span>BriefReady</span>
              </WorkspaceLink>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {savedDrafts.length > 0 && (
                <div ref={draftsMenuRef} className="relative hidden sm:block">
                  <button
                    type="button"
                    aria-label="Load saved draft"
                    aria-expanded={draftsMenuOpen}
                    onClick={() => {
                      setMoreMenuOpen(false);
                      setDraftsMenuOpen((v) => !v);
                    }}
                    className="tactile-btn inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface/90 px-3 text-xs font-medium text-ink hover:border-strong focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <span>Saved Drafts</span>
                    <span className="font-mono text-[11px] text-ink-secondary">
                      ({savedDrafts.length})
                    </span>
                    <ChevronDown
                      className="h-3.5 w-3.5 text-ink-secondary"
                      strokeWidth={1.5}
                    />
                  </button>
                  {draftsMenuOpen && (
                    <div className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-hairline bg-surface p-1.5 shadow-lg squircle-card">
                      {savedDrafts.map((d) => (
                        <div
                          key={d.id}
                          className="flex items-center gap-1 rounded-lg hover:bg-subtle"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setDraftsMenuOpen(false);
                              openSavedDraft(d);
                            }}
                            className="flex min-w-0 flex-1 items-center justify-between gap-2 px-3 py-2 text-left text-xs text-ink"
                          >
                            <span className="truncate font-medium">{d.title}</span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={`rounded border px-1 py-0.5 font-mono text-[9px] font-medium uppercase leading-none ${
                                  d.brief.mode === "ai_verified"
                                    ? "border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)]"
                                    : "border-hairline bg-subtle text-ink-muted"
                                }`}
                              >
                                {d.brief.mode === "ai_verified" ? "AI" : "Scan"}
                              </span>
                              <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                                {d.updatedAt}
                              </span>
                            </span>
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete draft ${d.title}`}
                            onClick={() => deleteSavedDraft(d.id, d.rawText)}
                            className="mr-1.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-surface hover:text-[var(--ev-missing-ink)]"
                          >
                            <X className="h-3 w-3" strokeWidth={1.5} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <PwaManager />

              <ThemeSwitcher />

              <button
                type="button"
                aria-label="Handoff and export"
                onClick={() => setIntegrationsOpen(true)}
                className="tactile-btn inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border border-hairline bg-surface/90 text-xs font-medium text-ink hover:border-strong sm:w-auto sm:px-3 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Share2
                  className="h-3.5 w-3.5 text-ink-secondary"
                  strokeWidth={1.5}
                />
                <span className="hidden sm:inline">Handoff</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSettingsTab("connectors");
                  setSettingsOpen(true);
                }}
                className="tactile-btn hidden h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface/90 px-3 text-xs font-medium text-ink hover:border-strong md:inline-flex focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Plug
                  className="h-3.5 w-3.5 text-ink-secondary"
                  strokeWidth={1.5}
                />
                <span>Connectors</span>
              </button>

              <button
                type="button"
                aria-label={byokWarning ? "Open settings (warning)" : "Open settings"}
                title={byokWarning ? "Settings (BYOK fallback warning)" : "Settings"}
                onClick={() => {
                  setSettingsTab(byokWarning ? "ai" : "general");
                  setSettingsOpen(true);
                }}
                className="tactile-btn relative inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-lg border border-hairline bg-surface/90 text-xs font-medium text-ink hover:border-strong sm:w-auto sm:px-3 focus-visible:ring-2 focus-visible:ring-accent"
              >
                <Settings
                  className="h-3.5 w-3.5 text-ink-secondary"
                  strokeWidth={1.5}
                />
                <span className="hidden sm:inline">Settings</span>
                <kbd className="hidden rounded bg-subtle px-1 py-0.5 font-mono text-[10px] text-ink-secondary lg:inline">
                  ⌘,
                </kbd>
                {byokWarning && (
                  <span
                    aria-hidden="true"
                    className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-surface"
                  />
                )}
              </button>

              <div ref={moreMenuRef} className="relative">
                <button
                  type="button"
                  aria-label="More options"
                  aria-expanded={moreMenuOpen}
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  className="tactile-btn inline-flex h-8 w-8 items-center justify-center rounded-lg border border-hairline bg-surface/90 text-ink hover:border-strong focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
                </button>
                {moreMenuOpen && (
                  <div className="absolute right-0 z-40 mt-2 w-56 rounded-xl border border-hairline bg-surface p-1.5 shadow-lg squircle-card">
                    {savedDrafts.length > 0 && (
                      <div className="mb-1 border-b border-hairline pb-1 sm:hidden">
                        <div className="px-3 py-1 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                          Saved Drafts ({savedDrafts.length})
                        </div>
                        {savedDrafts.map((d) => (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              setMoreMenuOpen(false);
                              openSavedDraft(d);
                            }}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-left text-xs text-ink hover:bg-subtle"
                          >
                            <span className="truncate font-medium">
                              {d.title}
                            </span>
                            <span className="flex shrink-0 items-center gap-1.5">
                              <span
                                className={`rounded border px-1 py-0.5 font-mono text-[9px] font-medium uppercase leading-none ${
                                  d.brief.mode === "ai_verified"
                                    ? "border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)]"
                                    : "border-hairline bg-subtle text-ink-muted"
                                }`}
                              >
                                {d.brief.mode === "ai_verified" ? "AI" : "Scan"}
                              </span>
                              <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                                {d.updatedAt}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setImportOpen(true);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs text-ink hover:bg-subtle"
                    >
                      <span>Import Chat (.zip / .txt)</span>
                      <kbd className="hidden rounded bg-subtle px-1 py-0.5 font-mono text-[10px] text-ink-muted lg:inline">
                        ⌘I
                      </kbd>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setCommandPaletteOpen(true);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs text-ink hover:bg-subtle"
                    >
                      <span>Command Palette</span>
                      <kbd className="rounded bg-subtle px-1 py-0.5 font-mono text-[10px] text-ink-muted">
                        ⌘K
                      </kbd>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setOnboardingOpen(true);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs text-ink hover:bg-subtle"
                    >
                      <span>Quick Guided Tour</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setShortcutsOpen(true);
                      }}
                      className="hidden w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs text-ink hover:bg-subtle lg:flex"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Keyboard className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.5} />
                        <span>Keyboard Shortcuts</span>
                      </span>
                      <kbd className="rounded bg-subtle px-1 py-0.5 font-mono text-[10px] text-ink-muted">
                        ⌘/
                      </kbd>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setSettingsTab("ai");
                        setSettingsOpen(true);
                      }}
                      className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs text-ink hover:bg-subtle"
                    >
                      AI &amp; BYOK Keys (
                      {byokSettings.mode === "demo"
                        ? "TRIAL"
                        : byokSettings.mode.toUpperCase()}
                      )
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setSettingsTab("connectors");
                        setSettingsOpen(true);
                      }}
                      className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs text-ink hover:bg-subtle"
                    >
                      Connectors &amp; Webhooks
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        window.print();
                      }}
                      className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs text-ink hover:bg-subtle"
                    >
                      Print / Save PDF
                    </button>
                    <div className="my-1 border-t border-hairline" />
                    <button
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        updateRawText("");
                        applyAuditSnapshot(createIdleAuditSnapshot());
                        setAllowedPiiValues(new Set());
                        setAiEnabled(true);
                        setAiFallbackReason(null);
                        setIsEditingRaw(true);
                      }}
                      className="flex w-full items-center rounded-lg px-3 py-2 text-left text-xs text-[var(--ev-missing-ink)] hover:bg-[var(--ev-missing-bg)]"
                    >
                      Reset Workspace
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>
        </div>
      </div>

      <main className="mx-auto flex w-full max-w-[1440px] flex-1 min-h-0 flex-col overflow-hidden px-3 pb-3 pt-3 sm:px-6 sm:pb-4 sm:pt-4">
        <div className="grid flex-1 min-h-0 grid-cols-1 gap-5 lg:grid-cols-12">
          <div
            className={`no-print workspace-enter-pane-left min-h-0 lg:col-span-5 lg:flex lg:flex-col ${
              mobilePane === "source" ? "flex flex-1 flex-col" : "hidden lg:flex"
            }`}
          >
            <XRaySourcePane
              rawText={rawText}
              onChangeText={(nextText) => {
                updateRawText(nextText);
                if (!nextText) {
                  applyAuditSnapshot(createIdleAuditSnapshot());
                  setErrorMessage(null);
                  setAllowedPiiValues(new Set());
                }
              }}
              piiEnabled={piiEnabled}
              onTogglePii={setPiiEnabled}
              aiEnabled={aiEnabled}
              onToggleAi={(next) => {
                if (!compiledBrief) {
                  setAiEnabled(next);
                  setAiFallbackReason(null);
                  return;
                }
                handleToggleAi(next);
              }}
              allowedPiiValues={allowedPiiValues}
              onToggleAllowPiiValue={toggleAllowPiiValue}
              compiledBrief={compiledBrief}
              isEditingRaw={isEditingRaw}
              onToggleEditRaw={setIsEditingRaw}
              activeHighlightId={activeHighlightId}
              onSelectSpan={(itemId, spanId) => {
                setActiveHighlightId(spanId);
                if (itemId) {
                  setActiveTab("audit");
                  setMobilePane("audit");
                }
              }}
              onAudit={() => void runAudit()}
              onOpenRerun={() => setRerunOpen(true)}
              onLoadSample={handleLoadSample}
              onOpenImport={() => setImportOpen(true)}
              byokSettings={byokSettings}
              isAnalyzing={isAnalyzing}
              aiFallbackReason={aiFallbackReason}
            />
          </div>

          <div
            className={`print-only-full workspace-enter-pane-right min-h-0 lg:col-span-7 lg:flex lg:flex-col ${
              mobilePane === "audit" ? "flex flex-1 flex-col" : "hidden lg:flex"
            }`}
          >
            <section
              aria-label="Audit and Compiled Brief"
              className="relative flex h-full min-h-0 flex-col overflow-clip rounded-[22px] border border-hairline bg-surface squircle-card shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] [[data-theme=dark]_&]:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.07)]"
            >

              {errorMessage && !compiledBrief ? (
                <div className="overflow-y-auto p-5 pb-28 sm:p-6 lg:pb-6">
                  <div className="flex items-start gap-3 rounded-xl border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] p-4 text-xs text-[var(--ev-missing-ink)]">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                    <div className="flex-1">
                      <p className="font-semibold">Audit could not complete</p>
                      <p className="mt-1">{errorMessage}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void runAudit()}
                          disabled={!rawText.trim()}
                          className="tactile-btn rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:opacity-90 disabled:opacity-45"
                        >
                          Retry Audit
                        </button>
                        <button
                          type="button"
                          onClick={() => setErrorMessage(null)}
                          className="tactile-btn rounded-lg border border-[var(--ev-missing-border)] bg-surface/80 px-3 py-1.5 text-xs font-medium text-[var(--ev-missing-ink)] hover:bg-surface"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : !compiledBrief ? (
                <div className="flex flex-1 min-h-0 flex-col items-center justify-center p-6 pb-28 text-center sm:p-8 lg:pb-8">
                  <BrandMark size={36} />
                  <h2 className="mt-4 text-base font-semibold text-ink">
                    Paste a client message to begin
                  </h2>
                  <p className="mt-1.5 max-w-md text-xs leading-relaxed text-ink-secondary">
                    Select a sample brief or paste any raw client message on the left, then click <strong>Audit Brief</strong> to inspect verified quotes, ambiguity risks, and locked <code className="font-mono">To be confirmed</code> fields.
                  </p>
                  <div className="no-print mt-5 inline-flex items-center gap-2 text-xs text-ink-secondary">
                    <span>AI Deep Audit</span>
                    <Switch
                      checked={aiEnabled}
                      onCheckedChange={(next) => {
                        setAiEnabled(next);
                        setAiFallbackReason(null);
                      }}
                      width={60}
                      height={24}
                      aria-label="Toggle AI Deep Audit"
                    />
                  </div>
                </div>
              ) : (
                <div className="relative flex min-h-0 flex-1 flex-col">
                <motion.div
                  ref={rightPaneScrollRef}
                  key={`${compiledBrief.projectTitle}-${compiledBrief.sourceText.length}-${auditLifecycle === "ai_verified" ? "ai" : "instant"}`}
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                  className="relative flex h-full min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain [overflow-anchor:none]"
                >
                  <div className="shrink-0 space-y-5 border-b border-hairline p-4 sm:p-6">
                    {compiledBrief.mode === "offline_deterministic" &&
                      compiledBrief.fallbackReason && (
                        <div className="no-print mb-4 flex items-start gap-2.5 rounded-lg border border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] px-3.5 py-2.5 text-xs text-[var(--ev-unclear-ink)]">
                          <AlertTriangle
                            className="mt-0.5 h-4 w-4 shrink-0"
                            strokeWidth={1.5}
                          />
                          <span>{compiledBrief.fallbackReason}</span>
                        </div>
                      )}

                    {aiNotice && (
                      <div
                        role="status"
                        className="no-print mb-4 flex items-start justify-between gap-3 rounded-lg border border-hairline bg-subtle/60 px-3.5 py-2.5 text-xs text-ink-secondary"
                      >
                        <span className="flex items-start gap-2">
                          <AlertCircle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            strokeWidth={1.5}
                          />
                          <span>{aiNotice}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setAiNotice(null)}
                          className="shrink-0 text-[11px] font-medium text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}

                    {errorMessage && (
                      <div
                        role="alert"
                        className="no-print mb-4 flex items-start justify-between gap-3 rounded-lg border border-hairline bg-subtle/60 px-3.5 py-2.5 text-xs text-ink-secondary"
                      >
                        <span className="flex items-start gap-2">
                          <AlertCircle
                            className="mt-0.5 h-3.5 w-3.5 shrink-0"
                            strokeWidth={1.5}
                          />
                          <span>{errorMessage}</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setErrorMessage(null)}
                          className="shrink-0 text-[11px] font-medium text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Dismiss
                        </button>
                      </div>
                    )}

                    {isAiEnhancing && (
                      <div
                        role="status"
                        className="no-print flex items-center gap-2 rounded-lg border border-hairline bg-canvas/70 px-3 py-2 text-[11px] text-ink-secondary"
                      >
                        <Sparkles
                          className="h-3.5 w-3.5 shrink-0 text-accent"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 truncate">
                          Verifying deeper scope with {aiModelLabel}...
                        </span>
                        <button
                          type="button"
                          onClick={cancelAiAudit}
                          className="ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-ink hover:bg-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h1 className="min-w-0 text-xl font-semibold tracking-tight text-ink">
                            {compiledBrief.projectTitle}
                          </h1>
                          {briefRisk && (
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getVerdictTone(briefRisk.riskLevel)}`}
                            >
                              {getVerdictLabel(briefRisk.riskLevel)}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="no-print flex w-full shrink-0 flex-wrap items-center gap-1.5 sm:w-auto sm:justify-end">
                        <div
                          className={`inline-flex items-center gap-2 text-xs text-ink-secondary ${
                            aiFallbackReason ? "opacity-60" : ""
                          }`}
                          title={
                            aiFallbackReason ??
                            "Run the deep AI audit when it is available."
                          }
                        >
                          <span id="ai-deep-audit-label">AI Deep Audit</span>
                          <Switch
                            checked={aiEnabled}
                            onCheckedChange={handleToggleAi}
                            width={60}
                            height={24}
                            aria-labelledby="ai-deep-audit-label"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => setScopeDriftOpen(true)}
                          className="tactile-btn inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium text-ink-secondary transition hover:bg-subtle/70 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <GitCompareArrows className="h-3.5 w-3.5" strokeWidth={1.6} />
                          <span>Compare Scope Drift</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const hash = buildShareHash(compiledBrief, {
                              scrubPii: piiEnabled,
                              allowlist: allowedPiiValues,
                            });
                            const url = `${window.location.origin}${window.location.pathname}${hash}`;
                            handleCopy("proof-link", url);
                          }}
                          className="tactile-btn inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium text-ink-secondary transition hover:bg-subtle/70 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          {copiedTarget === "proof-link" ? (
                            <Check className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={1.75} />
                          ) : (
                            <Link2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                          )}
                          <span>
                            {copiedTarget === "proof-link"
                              ? piiEnabled
                                ? "PII-Safe Link Copied"
                                : "Proof Link Copied"
                              : "Share Proof Link"}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setClientSignOffOpen(true)}
                          className="tactile-btn inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium text-ink-secondary transition hover:bg-subtle/70 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <FileCheck2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                          <span>Client Sign-Off</span>
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const signOffState = verifyClientSignOff(compiledBrief);
                      if (signOffState.signed && signOffState.valid && signOffState.record) {
                        return (
                          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] px-3.5 py-2.5 text-xs text-[var(--ev-confirmed-ink)]">
                            <div className="flex items-center gap-2">
                              <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                              <span>
                                <strong>Verified Client Sign-Off</strong> by{" "}
                                <strong>{signOffState.record.signerName}</strong> ({signOffState.record.resolvedCount}/
                                {signOffState.record.totalCount} items confirmed)
                              </span>
                            </div>
                            <span className="font-mono text-[10px] opacity-80">
                              SIG-{signOffState.record.digest.slice(0, 12)}
                            </span>
                          </div>
                        );
                      }
                      const openCount = compiledBrief.items.filter(
                        (i) => i.status === "missing" || i.status === "unclear"
                      ).length;
                      if (pendingClientReplies) {
                        const replyCount = Object.keys(pendingClientReplies).length;
                        return (
                          <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--ev-confirmed-border)] bg-[var(--ev-confirmed-bg)] px-3.5 py-2.5 text-xs text-[var(--ev-confirmed-ink)]">
                            <span>
                              Client reply received for <strong>{replyCount}</strong>{" "}
                              {replyCount === 1 ? "question" : "questions"}.
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  const merged = mergeClientRepliesIntoBrief(
                                    compiledBrief,
                                    pendingClientReplies
                                  );
                                  setCompiledBrief(merged.brief);
                                  persistDraft(rawText, merged.brief);
                                  setPendingClientReplies(null);
                                  showToast(
                                    `Merged ${merged.mergedCount} client answer(s) into brief.`,
                                    { tone: "success" }
                                  );
                                }}
                                className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1 text-[11px] font-medium text-accent-ink hover:opacity-90"
                              >
                                Merge Into Brief
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingClientReplies(null)}
                                className="rounded-lg border border-hairline px-2 py-1 text-[11px] font-medium text-ink-secondary hover:text-ink"
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        );
                      }
                      if (isSharedProofLink && openCount > 0) {
                        return (
                          <div className="no-print space-y-2.5 rounded-xl border border-hairline bg-subtle/75 px-3.5 py-2.5 text-xs text-ink">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>
                                Shared Proof Link: <strong>{openCount}</strong> open{" "}
                                {openCount === 1 ? "item needs" : "items need"} confirmation. No login required.
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const replyHash = buildClientReplyHash(clientReplyDrafts);
                                    const url = `${window.location.origin}/workspace${replyHash}`;
                                    void handleCopy("client-reply-link", url);
                                    showToast("Copied Client Reply Link.", { tone: "success" });
                                  }}
                                  disabled={
                                    !Object.values(clientReplyDrafts).some((v) => v.trim())
                                  }
                                  className="tactile-btn inline-flex items-center gap-1.5 rounded-lg border border-strong bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-ink-muted disabled:opacity-45"
                                >
                                  Copy Client Reply Link
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setClientSignOffOpen(true)}
                                  className="tactile-btn inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1 text-[11px] font-medium text-accent-ink hover:opacity-90"
                                >
                                  <FileCheck2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                                  Answer &amp; Sign Off
                                </button>
                              </div>
                            </div>
                            {compiledBrief.questions.length > 0 && (
                              <div className="space-y-1.5 border-t border-hairline pt-2">
                                {compiledBrief.questions.slice(0, 6).map((q) => (
                                  <div key={q.id} className="space-y-1">
                                    <label
                                      htmlFor={`reply-${q.id}`}
                                      className="block text-[11px] font-medium text-ink"
                                    >
                                      [{q.priority}] {q.question}
                                    </label>
                                    <input
                                      id={`reply-${q.id}`}
                                      type="text"
                                      value={clientReplyDrafts[q.id] ?? ""}
                                      onChange={(e) =>
                                        setClientReplyDrafts((prev) => ({
                                          ...prev,
                                          [q.id]: e.target.value,
                                        }))
                                      }
                                      placeholder="Type your answer..."
                                      className="w-full rounded-lg border border-hairline bg-canvas px-2.5 py-1.5 text-[11px] text-ink outline-none focus:border-accent"
                                    />
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      }
                      return null;
                    })()}

                    <Tooltip.Provider delayDuration={120}>
                      <div className="no-print relative overflow-hidden rounded-2xl border border-hairline bg-gradient-to-br from-subtle/80 via-surface to-surface px-4 py-3.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] [[data-theme=dark]_&]:border-white/10 [[data-theme=dark]_&]:from-white/[0.07] [[data-theme=dark]_&]:via-white/[0.03] [[data-theme=dark]_&]:to-transparent [[data-theme=dark]_&]:shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)] backdrop-blur-sm">
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 flex-1">
                            <span className="block font-mono text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                              6 Pillar Readiness
                            </span>
                            <div className="mt-1.5 flex flex-col gap-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="inline-flex w-fit items-center rounded-full border border-hairline bg-subtle px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                                  {compiledBrief.providerLabel !==
                                  "Instant Scan" ? (
                                    compiledBrief.providerLabel
                                  ) : (
                                    <>
                                      Instant Scan (Deterministic Engine)
                                      <span className="ml-1 text-[10px] font-normal text-ink-muted">
                                        (may not be accurate)
                                      </span>
                                    </>
                                  )}
                                </span>
                                {compiledBrief.mode === "ai_verified" && (
                                  <Tooltip.Root>
                                    <Tooltip.Trigger asChild>
                                      <button
                                        type="button"
                                        onClick={() => setRerunOpen(true)}
                                        disabled={isAnalyzing}
                                        aria-label="Rerun AI audit with model and thinking options"
                                        className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-hairline bg-subtle text-ink-secondary transition hover:border-strong hover:text-ink disabled:opacity-50"
                                      >
                                        <RotateCw
                                          className={`h-3 w-3 ${isAnalyzing ? "animate-spin" : ""}`}
                                          strokeWidth={1.5}
                                        />
                                      </button>
                                    </Tooltip.Trigger>
                                    <Tooltip.Portal>
                                      <Tooltip.Content
                                        sideOffset={6}
                                        className="z-50 rounded-md border border-hairline bg-surface px-2 py-1 text-[11px] font-medium text-ink shadow-md"
                                      >
                                        Rerun AI audit
                                      </Tooltip.Content>
                                    </Tooltip.Portal>
                                  </Tooltip.Root>
                                )}
                                {compiledBrief.downgradedHallucinations > 0 && (
                                  <span className="inline-flex w-fit items-center rounded-full border border-[var(--ev-unclear-border)] bg-[var(--ev-unclear-bg)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--ev-unclear-ink)]">
                                    {compiledBrief.downgradedHallucinations} blocked
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] leading-relaxed text-ink-secondary">
                                {compiledBrief.summary}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-col items-center gap-1">
                            <div className="relative h-12 w-12">
                              <svg
                                viewBox="0 0 36 36"
                                className="h-12 w-12 -rotate-90 drop-shadow-[0_0_6px_rgba(16,185,129,0.25)]"
                                role="img"
                                aria-label={`Readiness score ${compiledBrief.readinessScore} of 100`}
                              >
                                <circle
                                  cx="18"
                                  cy="18"
                                  r="14"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="3.2"
                                  className="text-hairline"
                                />
                                <circle
                                  cx="18"
                                  cy="18"
                                  r="14"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="3.2"
                                  strokeLinecap="round"
                                  strokeDasharray={87.96}
                                  strokeDashoffset={
                                    87.96 *
                                    (1 -
                                      Math.min(
                                        100,
                                        Math.max(0, compiledBrief.readinessScore)
                                      ) /
                                        100)
                                  }
                                  className={
                                    compiledBrief.readinessScore >= 75
                                      ? "text-emerald-500"
                                      : compiledBrief.readinessScore >= 45
                                        ? "text-amber-500"
                                        : "text-ink"
                                  }
                                />
                              </svg>
                              <span className="absolute inset-0 flex items-center justify-center font-mono text-[13px] font-semibold tabular-nums text-ink">
                                {compiledBrief.readinessScore}
                              </span>
                            </div>
                            <span className="text-[9px] font-medium uppercase leading-none tracking-wider text-ink-muted">
                              Readiness
                            </span>
                          </div>
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                          {compiledBrief.pillars.map((p) => {
                            const pct =
                              p.weight > 0
                                ? Math.min(
                                    100,
                                    Math.round((p.earned / p.weight) * 100)
                                  )
                                : 0;
                            const dotClass =
                              p.status === "confirmed" ||
                              p.status === "user_confirmed"
                                ? "bg-emerald-500"
                                : p.status === "unclear"
                                  ? "bg-amber-500"
                                  : "bg-rose-500/80";
                            const barClass =
                              p.status === "confirmed" ||
                              p.status === "user_confirmed"
                                ? "bg-emerald-500"
                                : p.status === "unclear"
                                  ? "bg-amber-500"
                                  : "bg-ink-muted/35";
                            const statusLabel =
                              p.status === "confirmed"
                                ? "Verified"
                                : p.status === "user_confirmed"
                                  ? "Edited"
                                  : p.status === "unclear"
                                    ? "Unclear"
                                    : "Missing";
                            return (
                              <Tooltip.Root key={p.pillar}>
                                <Tooltip.Trigger asChild>
                                  <div
                                    tabIndex={0}
                                    className="group flex cursor-default flex-col gap-1 rounded px-1 py-0.5 transition hover:bg-subtle/60 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                                  >
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        aria-hidden="true"
                                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`}
                                      />
                                      <span className="min-w-0 truncate font-mono text-[11px] font-medium text-ink-secondary group-hover:text-ink">
                                        {SHORT_PILLAR_LABELS[p.pillar]}
                                      </span>
                                      <span className="ml-auto font-mono text-[10px] tabular-nums text-ink-muted">
                                        {pct}%
                                      </span>
                                    </div>
                                    <div
                                      aria-hidden="true"
                                      className="h-1.5 w-full overflow-hidden rounded-full bg-hairline"
                                    >
                                      <div
                                        className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  </div>
                                </Tooltip.Trigger>
                                <Tooltip.Portal>
                                  <Tooltip.Content
                                    sideOffset={6}
                                    className="z-50 rounded-lg border border-hairline bg-ink px-2.5 py-1.5 text-xs text-accent-ink shadow-md"
                                  >
                                    <span className="font-semibold">{p.label}:</span>{" "}
                                    <span className="font-mono">
                                      {p.earned}/{p.weight}
                                    </span>{" "}
                                    · {statusLabel}
                                    <Tooltip.Arrow className="fill-ink" />
                                  </Tooltip.Content>
                                </Tooltip.Portal>
                              </Tooltip.Root>
                            );
                          })}
                        </div>
                      </div>
                    </Tooltip.Provider>

                    {(() => {
                      const risk = assessCommercialRisk(compiledBrief);
                      return (
                        <CollapsibleSection
                          title="Commercial Risk & Buffer Math"
                          defaultOpen
                          meta={
                            <span className="rounded-md border border-hairline px-2 py-0.5 font-mono text-[11px] font-semibold text-ink-secondary">
                              +{risk.recommendedBufferPct}% Buffer
                            </span>
                          }
                        >
                          <p className="text-xs leading-relaxed text-ink">
                            <span className="font-semibold">{risk.verdict}:</span>{" "}
                            {risk.summary}
                          </p>
                          <p className="mt-2 font-mono text-[11px] text-ink-muted">
                            Recommended buffer: +{risk.recommendedBufferPct}%
                          </p>
                        </CollapsibleSection>
                      );
                    })()}

                    {compiledBrief.contradictions.length > 0 && (
                      <CollapsibleSection
                        title={`Scope Contradictions (${compiledBrief.contradictions.length})`}
                        defaultOpen
                        meta={
                          <ShieldAlert
                            className="h-4 w-4 text-[var(--ev-missing-ink)]"
                            strokeWidth={1.5}
                            aria-hidden="true"
                          />
                        }
                      >
                        <div className="space-y-3">
                          {compiledBrief.contradictions.map((c) => (
                            <div
                              key={c.id}
                              className="rounded-lg border border-[var(--ev-missing-border)] bg-[var(--ev-missing-bg)] p-4 text-xs text-[var(--ev-missing-ink)]"
                            >
                              <div className="flex items-start gap-2.5">
                                <ShieldAlert
                                  className="mt-0.5 h-4 w-4 shrink-0"
                                  strokeWidth={1.5}
                                />
                                <div className="min-w-0">
                                  <span className="font-semibold">
                                    {c.title}:
                                  </span>{" "}
                                  {c.description}{" "}
                                  <span className="font-mono text-[11px]">
                                    (
                                    {c.spanA.end > c.spanA.start ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          jumpToQuote(`contra-${c.id}-a`)
                                        }
                                        className="underline decoration-dotted underline-offset-2 hover:opacity-80"
                                      >
                                        &ldquo;{c.quoteA}&rdquo;
                                      </button>
                                    ) : (
                                      <span>&ldquo;{c.quoteA}&rdquo;</span>
                                    )}{" "}
                                    vs{" "}
                                    {c.spanB.end > c.spanB.start ? (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          jumpToQuote(`contra-${c.id}-b`)
                                        }
                                        className="underline decoration-dotted underline-offset-2 hover:opacity-80"
                                      >
                                        &ldquo;{c.quoteB}&rdquo;
                                      </button>
                                    ) : (
                                      <span>&ldquo;{c.quoteB}&rdquo;</span>
                                    )}
                                    )
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </CollapsibleSection>
                    )}
                  </div>

                  <Tabs.Root
                    ref={tabsSectionRef}
                    value={activeTab}
                    onValueChange={handleTabChange}
                    className="flex min-h-full shrink-0 flex-col"
                  >
                    <div className="no-print sticky top-0 z-20 shrink-0 border-b border-hairline bg-surface/60 px-3.5 pt-2.5 pb-2.5 backdrop-blur-xl [[data-theme=dark]_&]:bg-transparent sm:px-5 sm:pb-2.5">
                      <div>
                        <GlassSegmented
                          aria-label="Brief workspace sections"
                          value={activeTab}
                          onValueChange={handleTabChange}
                          height={34}
                          options={[
                            { value: "audit", label: "Scope Audit" },
                            { value: "brief", label: "Editable Brief" },
                            {
                              value: "export",
                              label: `Questions (${compiledBrief.questions.length})`,
                            },
                          ]}
                        />
                      </div>

                      {activeTab === "audit" && (
                        <div className="mt-2.5">
                          <GlassSegmented
                            aria-label="Filter scope audit items"
                            value={auditFilter}
                            onValueChange={(v) =>
                              handleAuditFilterChange(
                                v as "all" | "confirmed" | "unclear" | "missing"
                              )
                            }
                            height={30}
                            options={[
                              { value: "all", label: "All" },
                              { value: "confirmed", label: "Confirmed" },
                              { value: "unclear", label: "Unclear" },
                              { value: "missing", label: "Missing" },
                            ]}
                          />
                        </div>
                      )}
                    </div>

                    <Tabs.Content
                      value="audit"
                      className="flex-1 space-y-5 p-4 pb-28 sm:p-6 lg:pb-6"
                    >
                      {plainEnglishSummary && auditFilter === "all" && (
                        <CollapsibleSection title="Plain-English Summary" defaultOpen>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="min-w-0 flex-1 text-xs font-medium text-ink">
                              {plainEnglishSummary.oneLiner}
                            </p>
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(
                                  "plain-english",
                                  formatPlainEnglishText(
                                    plainEnglishSummary,
                                    compiledBrief.projectTitle
                                  )
                                )
                              }
                              className="tactile-btn inline-flex shrink-0 items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1 text-[11px] font-medium text-ink hover:border-strong"
                            >
                              {copiedTarget === "plain-english" ? (
                                <>
                                  <Check className="h-3 w-3" strokeWidth={1.75} />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" strokeWidth={1.5} />
                                  <span>Copy Summary</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div className="mt-4 grid gap-4 border-t border-hairline pt-4 sm:grid-cols-2">
                            <div className="space-y-2">
                              <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                                Requirements (Point-Wise)
                              </div>
                              <ul className="space-y-2 text-xs leading-relaxed text-ink">
                                {plainEnglishSummary.requirements.map((req) => (
                                  <li
                                    key={req.pillar}
                                    className="flex items-start gap-2"
                                  >
                                    <span
                                      aria-hidden="true"
                                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                                        req.status === "confirmed"
                                          ? "bg-emerald-500"
                                          : req.status === "unclear"
                                            ? "bg-amber-500"
                                            : "bg-rose-500"
                                      }`}
                                    />
                                    <span className="min-w-0 break-words">
                                      <span className="font-semibold text-ink">
                                        {req.label}:
                                      </span>{" "}
                                      <span className="text-ink-secondary">
                                        {req.point}
                                      </span>
                                    </span>
                                  </li>
                                ))}
                              </ul>
                            </div>

                            <div className="space-y-2">
                              <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                                What the Client Actually Meant
                              </div>
                              <ul className="space-y-2 text-xs leading-relaxed text-ink">
                                {plainEnglishSummary.whatClientMeant.map(
                                  (item, idx) => (
                                    <li
                                      key={`${item.phrase}-${idx}`}
                                      className="rounded-lg border border-hairline bg-surface px-2.5 py-2 break-words"
                                    >
                                      <span className="font-mono text-[11px] font-medium text-ink">
                                        &ldquo;{item.phrase}&rdquo;
                                      </span>{" "}
                                      <span className="text-ink-secondary">
                                        {item.plainMeaning}
                                      </span>
                                    </li>
                                  )
                                )}
                              </ul>
                            </div>
                          </div>
                        </CollapsibleSection>
                      )}
                      {(() => {
                        const filteredAuditItems = compiledBrief.items.filter(
                          (item) => {
                            if (auditFilter === "all") return true;
                            if (auditFilter === "confirmed") {
                              return (
                                item.status === "confirmed" ||
                                item.status === "user_confirmed"
                              );
                            }
                            return item.status === auditFilter;
                          }
                        );
                        if (filteredAuditItems.length === 0) {
                          return (
                            <div className="rounded-xl border border-dashed border-hairline bg-subtle/40 p-6 text-center text-xs text-ink-secondary">
                              No{" "}
                              <span className="font-medium text-ink">
                                {auditFilter}
                              </span>{" "}
                              scope items in this brief.{" "}
                              <button
                                type="button"
                                onClick={() => handleAuditFilterChange("all")}
                                className="font-medium text-ink underline underline-offset-2 hover:opacity-80"
                              >
                                Show all items
                              </button>
                            </div>
                          );
                        }
                        return filteredAuditItems.map((item) => {
                          const provenance = getItemProvenance(
                            item,
                            deterministicResult,
                            auditLifecycle
                          );
                          const hasDesignTokens =
                            item.id === "det-design-specs" &&
                            detectedDesignTokens !== null &&
                            (detectedDesignTokens.uniqueColors.length > 0 ||
                              detectedDesignTokens.uniqueFonts.length > 0);
                          return (
                            <div
                              key={item.id}
                              className="rounded-xl border border-hairline bg-surface p-5 transition hover:border-strong"
                            >
                              <div className="flex items-start gap-3">
                                <EvidenceBadge status={item.status} iconOnly />
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="min-w-0 text-sm font-semibold leading-5 text-ink">
                                      {item.label}
                                    </h3>
                                    <span className="rounded-md border border-hairline px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                      {provenance}
                                    </span>
                                  </div>

                                  <p className="mt-1.5 text-xs text-ink-secondary">
                                    {getAuditCardReason(item)}
                                  </p>

                                  {item.verbatimQuote && item.quoteSpan && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        jumpToQuote(`item-${item.id}`)
                                      }
                                      title={`Receipt [${item.quoteSpan.start}:${item.quoteSpan.end}] ${item.verbatimQuote}`}
                                      className="no-print tactile-btn mt-3 inline-flex max-w-full items-center gap-1.5 rounded-md border border-hairline bg-subtle px-2.5 py-1.5 text-left font-mono text-[11px] tabular-nums text-ink-secondary hover:border-strong hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                                    >
                                      <span className="truncate">
                                        Receipt [{item.quoteSpan.start}:
                                        {item.quoteSpan.end}]: &ldquo;
                                        {item.verbatimQuote}&rdquo;
                                      </span>
                                    </button>
                                  )}

                                  <div className="mt-4 space-y-3 border-t border-hairline pt-4 text-xs text-ink-secondary">
                                      <div>
                                        <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                                          Full claim
                                        </div>
                                        <p className="mt-1 text-sm leading-relaxed text-ink">
                                          {item.claim}
                                        </p>
                                      </div>

                                      {item.riskNote &&
                                        item.status !== "confirmed" && (
                                          <div>
                                            <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                                              Risk note
                                            </div>
                                            <p className="mt-1 leading-relaxed">
                                              {item.riskNote}
                                            </p>
                                          </div>
                                        )}

                                      {item.verbatimQuote && (
                                        <div>
                                          <div className="font-mono text-[10px] font-medium uppercase tracking-wider text-ink-muted">
                                            Verbatim quote
                                          </div>
                                          <p className="mt-1 break-words font-mono text-[11px] leading-relaxed text-ink">
                                            &ldquo;{item.verbatimQuote}&rdquo;
                                          </p>
                                        </div>
                                      )}

                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="rounded-md bg-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                                        {PILLAR_META[item.pillar].label}
                                      </span>
                                        <span className="rounded-md border border-hairline px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                          {provenance}
                                        </span>
                                        {item.quoteSpan && (
                                          <span className="rounded-md border border-hairline px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                            Offsets [{item.quoteSpan.start}:
                                            {item.quoteSpan.end}]
                                          </span>
                                        )}
                                      </div>

                                      {hasDesignTokens &&
                                        detectedDesignTokens && (
                                          <div className="space-y-2 rounded-lg border border-hairline bg-subtle/40 p-3">
                                            {detectedDesignTokens.uniqueColors
                                              .length > 0 && (
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                {detectedDesignTokens.uniqueColors.map(
                                                  (hex) => (
                                                    <span
                                                      key={hex}
                                                      className="inline-flex items-center gap-1.5 rounded-md border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-ink"
                                                    >
                                                      <span
                                                        aria-hidden="true"
                                                        className="h-2.5 w-2.5 rounded-[3px] border border-black/15"
                                                        style={{
                                                          backgroundColor:
                                                            hex,
                                                        }}
                                                      />
                                                      {hex}
                                                    </span>
                                                  )
                                                )}
                                              </div>
                                            )}
                                            {detectedDesignTokens.uniqueFonts
                                              .length > 0 && (
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                {detectedDesignTokens.uniqueFonts.map(
                                                  (font) => (
                                                    <span
                                                      key={font}
                                                      className="inline-flex items-center gap-1 rounded-md border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-ink-secondary"
                                                    >
                                                      <span className="font-sans text-[10px] font-semibold text-ink">
                                                        Aa
                                                      </span>
                                                      {font}
                                                    </span>
                                                  )
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        )}
                                    </div>
                                  </div>
                                </div>
                              </div>
                          );
                        });
                      })()}
                    </Tabs.Content>

                    <Tabs.Content value="brief" className="flex-1 space-y-5 p-4 pb-28 sm:p-6 lg:pb-6">
                      {(() => {
                        const risk = assessCommercialRisk(compiledBrief);
                        const createdMonthYear = new Intl.DateTimeFormat("en-US", {
                          month: "long",
                          year: "numeric",
                        }).format(new Date());
                        const deadlineItem = compiledBrief.items.find(
                          (i) => i.pillar === "exact_deadline"
                        );
                        const targetLaunchLabel =
                          deadlineItem &&
                          deadlineItem.claim !== "To be confirmed" &&
                          deadlineItem.status !== "missing"
                            ? deadlineItem.verbatimQuote || deadlineItem.claim
                            : "TBD";

                        const deliverablesItems = compiledBrief.items.filter(
                          (i) => i.pillar === "deliverables"
                        );
                        const featureItems = compiledBrief.items.filter(
                          (i) => i.pillar === "features"
                        );
                        const assetItems = compiledBrief.items.filter(
                          (i) =>
                            i.pillar === "content_ownership" ||
                            i.pillar === "definition_of_done"
                        );
                        const timelineBudgetItems = compiledBrief.items.filter(
                          (i) =>
                            i.pillar === "exact_deadline" ||
                            i.pillar === "constraints"
                        );

                        const renderDocItem = (
                          item: (typeof compiledBrief.items)[number],
                          titlePrefix?: string
                        ) => {
                          const isEditing = editingItemId === item.id;
                          const isConfirmed =
                            item.status === "confirmed" ||
                            item.status === "user_confirmed";
                          return (
                            <div key={item.id} className="space-y-1">
                              <div className="flex flex-wrap items-baseline gap-2">
                                <span className="text-sm font-medium text-ink">
                                  {titlePrefix ? `${titlePrefix}: ` : ""}
                                  {item.label}
                                </span>
                                {isConfirmed ? (
                                  <span className="text-xs font-normal text-emerald-600 dark:text-emerald-400">
                                    [✓ Confirmed]
                                  </span>
                                ) : (
                                  <span className="text-xs font-normal text-ink-muted">
                                    [To be confirmed]
                                  </span>
                                )}
                              </div>

                              {isEditing ? (
                                <div className="no-print mt-1.5 flex flex-col gap-2 sm:flex-row">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editDraftValue}
                                    onChange={(e) =>
                                      setEditDraftValue(e.target.value)
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleSaveOverride(item.id);
                                      } else if (e.key === "Escape") {
                                        setEditingItemId(null);
                                      }
                                    }}
                                    placeholder="Enter confirmed specification (leave empty for To be confirmed)..."
                                    className="flex-1 rounded-lg border border-strong bg-subtle px-3 py-1.5 text-sm text-ink focus:bg-surface focus-visible:ring-2 focus-visible:ring-accent"
                                  />
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => handleSaveOverride(item.id)}
                                      className="tactile-btn rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:opacity-90"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingItemId(null)}
                                      className="tactile-btn rounded-lg border border-hairline px-3 py-1.5 text-xs text-ink-secondary hover:bg-subtle"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div
                                  onDoubleClick={() => {
                                    setEditingItemId(item.id);
                                    setEditDraftValue(
                                      item.claim === "To be confirmed"
                                        ? ""
                                        : item.claim
                                    );
                                  }}
                                  className="text-sm leading-relaxed text-ink-secondary"
                                >
                                  <span
                                    className={
                                      item.status === "missing"
                                        ? "font-mono text-xs text-ink-muted"
                                        : ""
                                    }
                                  >
                                    {item.claim}
                                  </span>
                                  {item.verbatimQuote && item.quoteSpan && (
                                    <button
                                      type="button"
                                      onClick={() => jumpToQuote(`item-${item.id}`)}
                                      title="Highlight verbatim quote in Client Message"
                                      className="no-print ml-2 inline-flex items-center rounded border border-hairline bg-subtle/80 px-2 py-0.5 font-mono text-[11px] text-ink transition hover:border-strong [[data-theme=dark]_&]:border-white/10 [[data-theme=dark]_&]:bg-white/[0.05] [[data-theme=dark]_&]:text-zinc-300"
                                    >
                                      Receipt: &ldquo;{item.verbatimQuote}&rdquo;
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    aria-label={`Edit ${item.label}`}
                                    title="Edit specification"
                                    onClick={() => {
                                      setEditingItemId(item.id);
                                      setEditDraftValue(
                                        item.claim === "To be confirmed"
                                          ? ""
                                          : item.claim
                                      );
                                    }}
                                    className="no-print ml-1.5 inline-flex cursor-pointer align-middle text-ink-muted transition hover:text-ink"
                                  >
                                    <Edit2 className="h-3 w-3" strokeWidth={1.6} />
                                  </button>
                                  {item.status === "user_confirmed" && (
                                    <button
                                      type="button"
                                      aria-label={`Reset ${item.label}`}
                                      title="Reset back to To be confirmed"
                                      onClick={() => handleSaveOverride(item.id, "")}
                                      className="no-print ml-1 inline-flex cursor-pointer align-middle text-ink-muted transition hover:text-ink"
                                    >
                                      <RotateCcw className="h-3 w-3" strokeWidth={1.6} />
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        };

                        return (
                          <>
                            {/* Slim Action Toolbar */}
                            <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
                              <div className="flex flex-wrap items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => window.print()}
                                  className="tactile-btn inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-ink-secondary transition hover:bg-subtle/70 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                                >
                                  <Printer className="h-3.5 w-3.5" strokeWidth={1.6} />
                                  <span>Download PDF</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const md = formatMarkdownBrief(compiledBrief);
                                    const slug =
                                      compiledBrief.projectTitle
                                        .toLowerCase()
                                        .replace(/[^a-z0-9]+/g, "-")
                                        .replace(/^-|-$/g, "") || "project";
                                    const blob = new Blob([md], {
                                      type: "text/markdown;charset=utf-8",
                                    });
                                    const url = URL.createObjectURL(blob);
                                    const a = document.createElement("a");
                                    a.href = url;
                                    a.download = `${slug}-brief.md`;
                                    document.body.appendChild(a);
                                    a.click();
                                    a.remove();
                                    URL.revokeObjectURL(url);
                                    handleCopy("brief-md", md);
                                  }}
                                  className="tactile-btn inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-ink-secondary transition hover:bg-subtle/70 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                                >
                                  {copiedTarget === "brief-md" ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={1.75} />
                                  ) : (
                                    <Download className="h-3.5 w-3.5" strokeWidth={1.6} />
                                  )}
                                  <span>
                                    {copiedTarget === "brief-md"
                                      ? "Exported Markdown"
                                      : "Export Markdown"}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const hash = buildShareHash(compiledBrief, {
                                      scrubPii: piiEnabled,
                                      allowlist: allowedPiiValues,
                                    });
                                    const url = `${window.location.origin}${window.location.pathname}${hash}`;
                                    handleCopy("signoff-link", url);
                                  }}
                                  className="tactile-btn inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium text-ink-secondary transition hover:bg-subtle/70 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                                >
                                  {copiedTarget === "signoff-link" ? (
                                    <Check className="h-3.5 w-3.5 text-emerald-500" strokeWidth={1.75} />
                                  ) : (
                                    <Link2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                                  )}
                                  <span>
                                    {copiedTarget === "signoff-link"
                                      ? "Sign-off Link Copied"
                                      : "Share Sign-off Link"}
                                  </span>
                                </button>
                              </div>

                              <span className="rounded-md border border-hairline bg-subtle/70 px-2.5 py-1 font-mono text-xs text-ink-secondary [[data-theme=dark]_&]:border-white/10 [[data-theme=dark]_&]:bg-white/[0.04]">
                                Draft v1 · {compiledBrief.readinessScore}% Scoped
                              </span>
                            </div>

                            {/* Clean Document Sheet Container */}
                            <article className="space-y-7 rounded-xl border border-hairline bg-surface p-5 sm:p-8 [[data-theme=dark]_&]:border-white/10 [[data-theme=dark]_&]:bg-[#0E0E11]">
                              <header className="border-b border-hairline pb-5">
                                {editingMeta ? (
                                  <div className="no-print space-y-2.5">
                                    <input
                                      type="text"
                                      autoFocus
                                      value={editTitleValue}
                                      onChange={(e) =>
                                        setEditTitleValue(e.target.value)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter") {
                                          e.preventDefault();
                                          handleSaveBriefMeta();
                                        } else if (e.key === "Escape") {
                                          setEditingMeta(false);
                                        }
                                      }}
                                      placeholder="Project brief title..."
                                      className="w-full rounded-lg border border-strong bg-subtle px-3 py-1.5 text-base font-semibold text-ink focus:bg-surface focus-visible:ring-2 focus-visible:ring-accent"
                                    />
                                    <textarea
                                      rows={2}
                                      value={editSummaryValue}
                                      onChange={(e) =>
                                        setEditSummaryValue(e.target.value)
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                          e.preventDefault();
                                          handleSaveBriefMeta();
                                        } else if (e.key === "Escape") {
                                          setEditingMeta(false);
                                        }
                                      }}
                                      placeholder="Executive overview..."
                                      className="w-full rounded-lg border border-strong bg-subtle px-3 py-1.5 text-sm text-ink focus:bg-surface focus-visible:ring-2 focus-visible:ring-accent"
                                    />
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={handleSaveBriefMeta}
                                        className="tactile-btn rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:opacity-90"
                                      >
                                        Save Header
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setEditingMeta(false)}
                                        className="tactile-btn rounded-lg border border-hairline px-3 py-1.5 text-xs text-ink-secondary hover:bg-subtle"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <>
                                    <div className="flex items-start justify-between gap-3">
                                      <h2
                                        onDoubleClick={() => {
                                          setEditingMeta(true);
                                          setEditTitleValue(compiledBrief.projectTitle);
                                          setEditSummaryValue(compiledBrief.summary);
                                        }}
                                        className="text-lg font-semibold tracking-tight text-ink"
                                      >
                                        {compiledBrief.projectTitle}: Project Brief
                                      </h2>
                                      <button
                                        type="button"
                                        aria-label="Edit project brief title"
                                        onClick={() => {
                                          setEditingMeta(true);
                                          setEditTitleValue(compiledBrief.projectTitle);
                                          setEditSummaryValue(compiledBrief.summary);
                                        }}
                                        className="no-print shrink-0 cursor-pointer rounded p-1 text-ink-muted transition hover:bg-subtle hover:text-ink"
                                      >
                                        <Edit2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                                      </button>
                                    </div>
                                    <p className="mt-1 text-xs text-ink-muted">
                                      Created: {createdMonthYear} · Target Launch:{" "}
                                      {targetLaunchLabel} · Budget Buffer: +
                                      {risk.recommendedBufferPct}% applied
                                    </p>
                                  </>
                                )}
                              </header>

                              {/* 1. Executive Overview */}
                              <section className="space-y-2.5">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                  1. Executive Overview
                                </h3>
                                <div
                                  onDoubleClick={() => {
                                    setEditingMeta(true);
                                    setEditTitleValue(compiledBrief.projectTitle);
                                    setEditSummaryValue(compiledBrief.summary);
                                  }}
                                  className="text-sm leading-relaxed text-ink-secondary"
                                >
                                  <span>{compiledBrief.summary}</span>
                                  <span className="ml-2 inline-flex items-center rounded border border-hairline bg-subtle/80 px-2 py-0.5 font-mono text-[11px] text-ink [[data-theme=dark]_&]:border-white/10 [[data-theme=dark]_&]:bg-white/[0.05] [[data-theme=dark]_&]:text-zinc-300">
                                    Engine: {compiledBrief.providerLabel}
                                  </span>
                                  <AuditReceiptPopover brief={compiledBrief} />
                                  <button
                                    type="button"
                                    aria-label="Edit executive overview"
                                    onClick={() => {
                                      setEditingMeta(true);
                                      setEditTitleValue(compiledBrief.projectTitle);
                                      setEditSummaryValue(compiledBrief.summary);
                                    }}
                                    className="no-print ml-1.5 inline-flex cursor-pointer align-middle text-ink-muted transition hover:text-ink"
                                  >
                                    <Edit2 className="h-3 w-3" strokeWidth={1.6} />
                                  </button>
                                </div>
                              </section>

                              {/* 2. Scope of Deliverables */}
                              <section className="space-y-2.5">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                  2. Scope of Deliverables
                                </h3>
                                <div className="space-y-3 pl-1">
                                  {deliverablesItems.length > 0 ? (
                                    deliverablesItems.map((item, idx) =>
                                      renderDocItem(item, `Deliverable 2.${idx + 1}`)
                                    )
                                  ) : (
                                    <p className="text-sm text-ink-muted">
                                      No deliverables specified yet [To be confirmed].
                                    </p>
                                  )}
                                </div>
                              </section>

                              {/* 3. Feature Specifications */}
                              <section className="space-y-2.5">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                  3. Feature Specifications
                                </h3>
                                <div className="space-y-3 pl-1">
                                  {featureItems.length > 0 ? (
                                    featureItems.map((item, idx) =>
                                      renderDocItem(item, `3.${idx + 1}`)
                                    )
                                  ) : (
                                    <p className="text-sm text-ink-muted">
                                      No feature specifications extracted yet [To be confirmed].
                                    </p>
                                  )}
                                </div>
                              </section>

                              {/* 4. Materials & Assets */}
                              <section className="space-y-2.5">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                  4. Materials &amp; Assets
                                </h3>
                                <div className="space-y-3 pl-1">
                                  {assetItems.length > 0 ? (
                                    assetItems.map((item) => renderDocItem(item))
                                  ) : (
                                    <p className="text-sm text-ink-muted">
                                      No asset ownership or handoff criteria stated [To be confirmed].
                                    </p>
                                  )}
                                </div>
                              </section>

                              {/* 5. Project Timeline & Budget */}
                              <section className="space-y-2.5">
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                                  5. Project Timeline &amp; Budget
                                </h3>
                                <div className="space-y-3 pl-1">
                                  {timelineBudgetItems.map((item) =>
                                    renderDocItem(item)
                                  )}
                                  <div className="text-xs text-ink-muted">
                                    Recommended commercial buffer:{" "}
                                    <span className="font-mono text-ink-secondary">
                                      +{risk.recommendedBufferPct}%
                                    </span>{" "}
                                    ({risk.verdict}).
                                  </div>
                                </div>
                              </section>
                            </article>
                          </>
                        );
                      })()}

                      {(() => {
                        const checklist =
                          compiledBrief.checklist ??
                          buildDeliverablesChecklist(compiledBrief.items);
                        const readyCount = checklist.filter(
                          (c) => c.status === "confirmed" || c.status === "done"
                        ).length;
                        const blockedCount = checklist.filter(
                          (c) => c.status === "blocked"
                        ).length;
                        return (
                          <div className="space-y-2.5 border-t border-hairline pt-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <ListChecks
                                  className="h-4 w-4 text-ink-secondary"
                                  strokeWidth={1.6}
                                />
                                <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                                  Editable Deliverables Checklist
                                </h3>
                              </div>
                              <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                                <span className="rounded bg-[var(--ev-confirmed-bg)] px-2 py-0.5 text-[var(--ev-confirmed-ink)]">
                                  {readyCount} Ready
                                </span>
                                <span className="rounded bg-[var(--ev-unclear-bg)] px-2 py-0.5 text-[var(--ev-unclear-ink)]">
                                  {blockedCount} Blocked
                                </span>
                              </div>
                            </div>

                            <div className="no-print flex items-center gap-2">
                              <input
                                type="text"
                                value={newChecklistText}
                                onChange={(e) => setNewChecklistText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && newChecklistText.trim()) {
                                    e.preventDefault();
                                    const updated = addCustomChecklistItem(
                                      compiledBrief,
                                      newChecklistText
                                    );
                                    setCompiledBrief(updated);
                                    persistDraft(rawText, updated);
                                    setNewChecklistText("");
                                  }
                                }}
                                placeholder="Add a confirmed deliverable or milestone item..."
                                className="flex-1 rounded-lg border border-strong bg-surface px-3 py-1.5 text-xs text-ink focus-visible:ring-2 focus-visible:ring-accent"
                              />
                              <button
                                type="button"
                                disabled={!newChecklistText.trim()}
                                onClick={() => {
                                  const updated = addCustomChecklistItem(
                                    compiledBrief,
                                    newChecklistText
                                  );
                                  setCompiledBrief(updated);
                                  persistDraft(rawText, updated);
                                  setNewChecklistText("");
                                }}
                                className="tactile-btn inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:border-strong disabled:opacity-45"
                              >
                                <Plus className="h-3.5 w-3.5" strokeWidth={1.6} />
                                Add
                              </button>
                            </div>

                            <div className="space-y-2">
                              {checklist.map((chk) => {
                                const isDone = chk.status === "done";
                                const isEditingChk = editingChecklistId === chk.id;
                                return (
                                  <div
                                    key={chk.id}
                                    className="flex items-start gap-3 rounded-xl border border-hairline bg-surface p-3 transition hover:border-strong"
                                  >
                                    <div
                                      className="pt-0.5"
                                      title={
                                        chk.status === "blocked"
                                          ? "Resolve this specification first before marking complete"
                                          : undefined
                                      }
                                    >
                                      <Checkbox
                                        aria-label={`Mark deliverable ${chk.title}`}
                                        checked={isDone}
                                        disabled={chk.status === "blocked"}
                                        onCheckedChange={() => {
                                          if (chk.status === "blocked") return;
                                          const updated = toggleChecklistItemDone(
                                            compiledBrief,
                                            chk.id
                                          );
                                          setCompiledBrief(updated);
                                          persistDraft(rawText, updated);
                                        }}
                                      />
                                    </div>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span
                                          className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-medium ${
                                            chk.status === "done"
                                              ? "bg-[var(--ev-confirmed-bg)] text-[var(--ev-confirmed-ink)]"
                                              : chk.status === "confirmed"
                                                ? "bg-subtle text-ink-secondary"
                                                : "bg-[var(--ev-missing-bg)] text-[var(--ev-missing-ink)]"
                                          }`}
                                        >
                                          {chk.status === "done"
                                            ? "Completed"
                                            : chk.status === "confirmed"
                                              ? "Confirmed Deliverable"
                                              : "Blocked · To be confirmed"}
                                        </span>
                                        <div className="no-print flex items-center gap-1">
                                          {!isEditingChk && (
                                            <button
                                              type="button"
                                              aria-label="Edit checklist item"
                                              onClick={() => {
                                                setEditingChecklistId(chk.id);
                                                setEditChecklistValue(chk.title);
                                              }}
                                              className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink"
                                            >
                                              <Edit2 className="h-3 w-3" strokeWidth={1.5} />
                                            </button>
                                          )}
                                          {chk.isCustom && (
                                            <button
                                              type="button"
                                              aria-label="Delete custom checklist item"
                                              onClick={() => {
                                                const updated = removeCustomChecklistItem(
                                                  compiledBrief,
                                                  chk.id
                                                );
                                                setCompiledBrief(updated);
                                                persistDraft(rawText, updated);
                                              }}
                                              className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-[var(--ev-missing-ink)]"
                                            >
                                              <Trash2 className="h-3 w-3" strokeWidth={1.5} />
                                            </button>
                                          )}
                                        </div>
                                      </div>

                                      {isEditingChk ? (
                                        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                                          <input
                                            type="text"
                                            value={editChecklistValue}
                                            onChange={(e) =>
                                              setEditChecklistValue(e.target.value)
                                            }
                                            onKeyDown={(e) => {
                                              if (e.key === "Enter") {
                                                e.preventDefault();
                                                const updated = updateChecklistItemTitle(
                                                  compiledBrief,
                                                  chk.id,
                                                  editChecklistValue
                                                );
                                                setCompiledBrief(updated);
                                                persistDraft(rawText, updated);
                                                setEditingChecklistId(null);
                                              } else if (e.key === "Escape") {
                                                setEditingChecklistId(null);
                                              }
                                            }}
                                            className="flex-1 rounded-lg border border-strong bg-subtle px-2.5 py-1 text-xs text-ink focus:bg-surface"
                                          />
                                          <div className="flex gap-1.5">
                                            <button
                                              type="button"
                                              onClick={() => {
                                                const updated = updateChecklistItemTitle(
                                                  compiledBrief,
                                                  chk.id,
                                                  editChecklistValue
                                                );
                                                setCompiledBrief(updated);
                                                persistDraft(rawText, updated);
                                                setEditingChecklistId(null);
                                              }}
                                              className="tactile-btn rounded-md bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-ink"
                                            >
                                              Save
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setEditingChecklistId(null)}
                                              className="tactile-btn rounded-md border border-hairline px-2 py-1 text-[11px] text-ink-secondary"
                                            >
                                              Cancel
                                            </button>
                                          </div>
                                        </div>
                                      ) : (
                                        <p
                                          className={`mt-1 text-xs leading-relaxed ${
                                            isDone
                                              ? "line-through text-ink-muted"
                                              : "text-ink"
                                          }`}
                                        >
                                          {chk.title}
                                        </p>
                                      )}
                                      {chk.blockerNote && chk.status === "blocked" && (
                                        <p className="mt-1 text-[11px] text-ink-secondary">
                                          {chk.blockerNote}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}
                    </Tabs.Content>

                    <Tabs.Content value="export" className="flex-1 space-y-5 p-4 pb-28 sm:p-6 lg:pb-6">
                      {(() => {
                        const exportOptions = getExportOptions(
                          compiledBrief,
                          selectedQuestionIds,
                          preferences.emailSignature
                        );
                        const primaryExport =
                          exportOptions.find(
                            (o) => o.id === preferences.defaultExportFormat
                          ) ?? exportOptions[0];
                        const secondaryExports = exportOptions.filter(
                          (o) => o.id !== primaryExport.id
                        );
                        const noQuestionsSelected =
                          compiledBrief.questions.length > 0 &&
                          selectedQuestionIds.size === 0;
                        const isQuestionOnlyExport = (id: string) =>
                          id === "whatsapp" || id === "email";
                        return (
                          <div className="no-print flex flex-wrap items-center gap-1.5 border-b border-hairline pb-4">
                            <Button
                              type="button"
                              variant="prominent"
                              size="small"
                              tint="var(--accent-primary)"
                              disabled={
                                noQuestionsSelected &&
                                isQuestionOnlyExport(primaryExport.id)
                              }
                              onClick={() =>
                                handleCopy(
                                  primaryExport.id,
                                  primaryExport.content
                                )
                              }
                            >
                              {copiedTarget === primaryExport.id ? (
                                <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                              ) : (
                                <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                              )}
                              <span>
                                {copiedTarget === primaryExport.id
                                  ? primaryExport.copiedLabel
                                  : primaryExport.label}
                              </span>
                            </Button>

                            {secondaryExports.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={
                                  noQuestionsSelected &&
                                  isQuestionOnlyExport(opt.id)
                                }
                                onClick={() => handleCopy(opt.id, opt.content)}
                                className="tactile-btn inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:border-strong focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                {copiedTarget === opt.id
                                  ? opt.copiedLabel
                                  : opt.label}
                              </button>
                            ))}

                            <button
                              type="button"
                              onClick={() => {
                                const md = formatMarkdownBrief(compiledBrief);
                                const blob = new Blob([md], {
                                  type: "text/markdown;charset=utf-8",
                                });
                                const url = URL.createObjectURL(blob);
                                const a = document.createElement("a");
                                a.href = url;
                                a.download = `${
                                  compiledBrief.projectTitle
                                    .toLowerCase()
                                    .replace(/[^a-z0-9]+/g, "-")
                                    .replace(/(^-|-$)/g, "") || "brief"
                                }.md`;
                                document.body.appendChild(a);
                                a.click();
                                document.body.removeChild(a);
                                setTimeout(() => URL.revokeObjectURL(url), 1000);
                              }}
                              className="tactile-btn inline-flex items-center gap-1 rounded-lg border border-hairline bg-surface px-2.5 py-1.5 text-xs font-medium text-ink hover:border-strong focus-visible:ring-2 focus-visible:ring-accent"
                            >
                              <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Download .md
                            </button>

                            <button
                              type="button"
                              onClick={() => window.print()}
                              className="tactile-btn ml-auto inline-flex items-center gap-1 rounded-lg border border-hairline bg-subtle px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink focus-visible:ring-2 focus-visible:ring-accent"
                            >
                              <Printer className="h-3.5 w-3.5" strokeWidth={1.5} />
                              Print / PDF
                            </button>
                          </div>
                        );
                      })()}

                      <div className="no-print flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                        <span>
                          {selectedQuestionIds.size} of{" "}
                          {compiledBrief.questions.length} questions selected for
                          client handoff
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const next = new Set(
                                compiledBrief.questions.map((q) => q.id)
                              );
                              setSelectedQuestionIds(next);
                              persistDraft(rawText, compiledBrief, next);
                            }}
                            className="font-medium text-ink hover:underline"
                          >
                            Select All
                          </button>
                          <span aria-hidden="true" className="text-ink-muted">
                            ·
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              const next = new Set<string>();
                              setSelectedQuestionIds(next);
                              persistDraft(rawText, compiledBrief, next);
                            }}
                            className="font-medium text-ink-muted hover:text-ink hover:underline"
                          >
                            Deselect All
                          </button>
                        </div>
                      </div>

                      <div className="no-print flex flex-wrap items-center gap-2 rounded-xl border border-hairline bg-subtle/40 p-3">
                        <select
                          aria-label="Custom question priority"
                          value={customQuestionPriority}
                          onChange={(e) =>
                            setCustomQuestionPriority(
                              e.target.value as "P0" | "P1"
                            )
                          }
                          className="rounded-lg border border-strong bg-surface px-2.5 py-1.5 font-mono text-xs text-ink"
                        >
                          <option value="P0">P0</option>
                          <option value="P1">P1</option>
                        </select>
                        <input
                          type="text"
                          value={customQuestionText}
                          onChange={(e) => setCustomQuestionText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && customQuestionText.trim()) {
                              e.preventDefault();
                              const newQId = `q-custom-${Date.now()}`;
                              const nextBrief: CompiledBrief = {
                                ...compiledBrief,
                                questions: [
                                  ...compiledBrief.questions,
                                  {
                                    id: newQId,
                                    priority: customQuestionPriority,
                                    pillar: "deliverables",
                                    question: customQuestionText.trim(),
                                    rationale: "Added manually by studio.",
                                  },
                                ],
                              };
                              const nextSelected = new Set(selectedQuestionIds);
                              nextSelected.add(newQId);
                              setCompiledBrief(nextBrief);
                              setSelectedQuestionIds(nextSelected);
                              persistDraft(rawText, nextBrief, nextSelected);
                              setCustomQuestionText("");
                            }
                          }}
                          placeholder="Add a custom question..."
                          className="min-w-0 flex-1 rounded-lg border border-strong bg-surface px-3 py-1.5 text-xs text-ink"
                        />
                        <button
                          type="button"
                          disabled={!customQuestionText.trim()}
                          onClick={() => {
                            const newQId = `q-custom-${Date.now()}`;
                            const nextBrief: CompiledBrief = {
                              ...compiledBrief,
                              questions: [
                                ...compiledBrief.questions,
                                {
                                  id: newQId,
                                  priority: customQuestionPriority,
                                  pillar: "deliverables",
                                  question: customQuestionText.trim(),
                                  rationale: "Added manually by studio.",
                                },
                              ],
                            };
                            const nextSelected = new Set(selectedQuestionIds);
                            nextSelected.add(newQId);
                            setCompiledBrief(nextBrief);
                            setSelectedQuestionIds(nextSelected);
                            persistDraft(rawText, nextBrief, nextSelected);
                            setCustomQuestionText("");
                          }}
                          className="tactile-btn rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:opacity-90 disabled:opacity-45"
                        >
                          Add Question
                        </button>
                      </div>

                      {(["P0", "P1"] as const).map((priority) => {
                        const group = compiledBrief.questions.filter(
                          (q) => q.priority === priority
                        );
                        if (group.length === 0) return null;

                        return (
                          <div key={priority} className="space-y-2.5">
                            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                              {priority === "P0"
                                ? "P0: Quote Blockers"
                                : "P1: Alignment Clarifications"}
                            </h3>

                            {group.map((q) => {
                              const checked = selectedQuestionIds.has(q.id);
                              const isCustom = q.id.startsWith("q-custom-");
                              return (
                                <div
                                  key={q.id}
                                  className="flex items-start gap-3 rounded-xl border border-hairline bg-surface p-3.5 transition hover:border-strong"
                                >
                                  <div className="pt-0.5">
                                    <Checkbox
                                      aria-label={`Select question ${q.priority}`}
                                      checked={checked}
                                      onCheckedChange={(nextChecked) => {
                                        const next = new Set(selectedQuestionIds);
                                        if (nextChecked) next.add(q.id);
                                        else next.delete(q.id);
                                        setSelectedQuestionIds(next);
                                        persistDraft(rawText, compiledBrief, next);
                                      }}
                                    />
                                  </div>
                                  <div className="flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          title="Click to toggle priority between P0 and P1"
                                          onClick={() =>
                                            handleToggleQuestionPriority(
                                              q.id,
                                              q.priority
                                            )
                                          }
                                          className="rounded border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink hover:border-strong"
                                        >
                                          {q.priority}
                                        </button>
                                        <span className="text-[11px] text-ink-muted">
                                          {PILLAR_META[q.pillar].label}
                                        </span>
                                      </div>
                                      <div className="no-print flex items-center gap-1">
                                        {editingQuestionId !== q.id && (
                                          <button
                                            type="button"
                                            aria-label="Edit question"
                                            onClick={() => {
                                              setEditingQuestionId(q.id);
                                              setEditQuestionValue(q.question);
                                            }}
                                            className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-ink"
                                          >
                                            <Edit2
                                              className="h-3.5 w-3.5"
                                              strokeWidth={1.5}
                                            />
                                          </button>
                                        )}
                                        {isCustom && (
                                          <button
                                            type="button"
                                            aria-label="Delete custom question"
                                            onClick={() => {
                                              const nextBrief: CompiledBrief = {
                                                ...compiledBrief,
                                                questions:
                                                  compiledBrief.questions.filter(
                                                    (item) => item.id !== q.id
                                                  ),
                                              };
                                              const nextSelected = new Set(selectedQuestionIds);
                                              nextSelected.delete(q.id);
                                              setCompiledBrief(nextBrief);
                                              setSelectedQuestionIds(nextSelected);
                                              persistDraft(rawText, nextBrief, nextSelected);
                                            }}
                                            className="rounded p-1 text-ink-muted hover:bg-subtle hover:text-[var(--ev-missing-ink)]"
                                          >
                                            <Trash2
                                              className="h-3.5 w-3.5"
                                              strokeWidth={1.5}
                                            />
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                    {editingQuestionId === q.id ? (
                                      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                                        <input
                                          type="text"
                                          value={editQuestionValue}
                                          onChange={(e) =>
                                            setEditQuestionValue(e.target.value)
                                          }
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                              e.preventDefault();
                                              handleSaveQuestionEdit(q.id);
                                            } else if (e.key === "Escape") {
                                              setEditingQuestionId(null);
                                            }
                                          }}
                                          className="flex-1 rounded-lg border border-strong bg-subtle px-2.5 py-1 text-xs text-ink focus:bg-surface"
                                        />
                                        <div className="flex gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleSaveQuestionEdit(q.id)
                                            }
                                            className="tactile-btn rounded-md bg-accent px-2.5 py-1 text-[11px] font-medium text-accent-ink"
                                          >
                                            Save
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setEditingQuestionId(null)
                                            }
                                            className="tactile-btn rounded-md border border-hairline px-2 py-1 text-[11px] text-ink-secondary"
                                          >
                                            Cancel
                                          </button>
                                        </div>
                                      </div>
                                    ) : (
                                      <p className="mt-1 text-sm text-ink">
                                        {q.question}
                                      </p>
                                    )}
                                    <p className="mt-1 text-xs text-ink-secondary">
                                      {q.rationale}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </Tabs.Content>
                  </Tabs.Root>
                  <div aria-hidden="true" className="h-24 shrink-0 lg:hidden" />
                </motion.div>
                {isAiEnhancing && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
                  >
                    <div className="ai-scope-overlay-wash absolute inset-0" />
                    <div className="ai-scope-sweep absolute inset-y-0 left-0 w-2/5" />
                  </div>
                )}
                </div>
              )}
            </section>
          </div>
        </div>
      </main>

      {rerunOpen && (
        <RerunAuditDialog
          open={rerunOpen}
          onOpenChange={setRerunOpen}
          byokSettings={byokSettings}
          currentProviderLabel={compiledBrief?.providerLabel ?? getAiModelDisplayLabel(byokSettings)}
          isAnalyzing={isAnalyzing}
          onConfirmRerun={(override, saveAsDefault) => {
            if (override && saveAsDefault) {
              saveByokSettings({
                ...byokSettings,
                mode: override.mode,
                model: override.model,
                thinkingLevel: override.thinkingLevel,
              });
            }
            void runAudit(rawText, {
              forceAi: true,
              forceRerun: true,
              byokOverride: override,
            });
          }}
          onOpenSettings={() => {
            setSettingsTab("ai");
            setSettingsOpen(true);
          }}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          key={`settings-${settingsTab}`}
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          initialTab={settingsTab}
          preferences={preferences}
          onSavePreferences={(next) => {
            setPreferences(next);
            savePreferences(next);
          }}
          byokSettings={byokSettings}
          onSaveByok={saveByokSettings}
          byokWarning={byokWarning}
          onDismissByokWarning={() => setByokWarning(null)}
          savedDraftsCount={savedDrafts.length}
          onClearDrafts={async () => {
            // Abort & invalidate any in-flight audit so it cannot save a draft after clear
            if (auditAbortRef.current) {
              auditAbortRef.current.abort();
              auditAbortRef.current = null;
            }
            auditGenerationRef.current += 1;
            setAuditLifecycle((prev) =>
              prev === "ai_enhancing" ? "deterministic_fallback" : prev
            );
            setIsAnalyzing(false);

            const clearDeleteGen = ++draftClearDeleteGenRef.current;
            try {
              await clearDraftsCoordinated();
              if (clearDeleteGen === draftClearDeleteGenRef.current) {
                setSavedDrafts([]);
              }
            } catch (err) {
              if (clearDeleteGen === draftClearDeleteGenRef.current) {
                setSavedDrafts(readDraftsSnapshot());
              }
              throw err;
            }
          }}
        />
      )}

      {importOpen && (
        <ChatImportDialog
          open={importOpen}
          onOpenChange={setImportOpen}
          onImportText={(imported) => {
            updateRawText(imported);
            applyAuditSnapshot(createIdleAuditSnapshot());
            setAllowedPiiValues(new Set());
            setIsEditingRaw(true);
          }}
        />
      )}

      {integrationsOpen && (
        <IntegrationsDialog
          open={integrationsOpen}
          onOpenChange={setIntegrationsOpen}
          brief={compiledBrief}
          selectedQuestionIds={selectedQuestionIds}
          preferences={preferences}
        />
      )}

      {scopeDriftOpen && (
        <ScopeDriftDialog
          open={scopeDriftOpen}
          onOpenChange={setScopeDriftOpen}
          baselineText={compiledBrief?.sourceText ?? rawText}
          projectTitle={compiledBrief?.projectTitle ?? "Client Brief"}
        />
      )}

      {clientSignOffOpen && (
        <ClientSignOffDialog
          open={clientSignOffOpen}
          onOpenChange={setClientSignOffOpen}
          brief={compiledBrief}
          scrubPii={piiEnabled}
          allowlist={Array.from(allowedPiiValues)}
          onSignedBrief={(signed) => {
            if (compiledBrief) pushUndoSnapshot(compiledBrief);
            setCompiledBrief(signed);
            setDeterministicResult(signed);
            if (aiResult) setAiResult(signed);
            setSelectedQuestionIds(deriveDefaultSelectedQuestionIds(signed));
            persistDraft(rawTextRef.current, signed);
            showToast("Verified Client Sign-Off link copied.", {
              tone: "success",
              undoable: true,
            });
          }}
        />
      )}

      {commandPaletteOpen && (
        <CommandPalette
          open={commandPaletteOpen}
          onOpenChange={setCommandPaletteOpen}
          commands={[
            {
              id: "cmd-audit",
              label: "Audit / Re-Audit Brief",
              section: "Audit & Editing",
              keywords: "scan run analyze check",
              shortcut: "⌘↵",
              disabled: isAnalyzing || !rawText.trim(),
              onSelect: () => void runAudit(),
            },
            {
              id: "cmd-undo",
              label: `Undo Last Edit (${undoStack.length} available)`,
              section: "Audit & Editing",
              keywords: "revert back undo",
              shortcut: "⌘Z",
              disabled: undoStack.length === 0,
              onSelect: handleUndo,
            },
            {
              id: "cmd-signoff",
              label: "Open Interactive Client Sign-Off",
              section: "Audit & Editing",
              keywords: "sign confirm link proof client",
              disabled: !compiledBrief,
              onSelect: () => setClientSignOffOpen(true),
            },
            {
              id: "cmd-drift",
              label: "Compare Scope Drift & Change Order",
              section: "Audit & Editing",
              keywords: "diff creep change order follow up",
              shortcut: "⌘⇧D",
              disabled: !compiledBrief,
              onSelect: () => setScopeDriftOpen(true),
            },
            {
              id: "cmd-pii",
              label: piiEnabled ? "Disable Local PII Masking" : "Enable Local PII Masking",
              section: "Audit & Editing",
              keywords: "privacy redact email phone mask",
              shortcut: "⌘⇧M",
              onSelect: () => {
                setPiiEnabled((prev) => !prev);
                showToast(
                  piiEnabled ? "Local PII masking paused." : "Local PII masking enabled.",
                  { tone: "info" }
                );
              },
            },
            {
              id: "cmd-tab-audit",
              label: "Switch to Scope Audit Tab",
              section: "Navigation",
              keywords: "pillars score requirements",
              disabled: !compiledBrief,
              onSelect: () => setActiveTab("audit"),
            },
            {
              id: "cmd-tab-brief",
              label: "Switch to Editable Brief & Checklist",
              section: "Navigation",
              keywords: "checklist deliverables edit",
              disabled: !compiledBrief,
              onSelect: () => setActiveTab("brief"),
            },
            {
              id: "cmd-tab-questions",
              label: "Switch to Client Questions Tab",
              section: "Navigation",
              keywords: "p0 p1 whatsapp email reply",
              disabled: !compiledBrief,
              onSelect: () => setActiveTab("questions"),
            },
            {
              id: "cmd-copy-wa",
              label: "Copy WhatsApp Clarification Reply",
              section: "Exports & PM Handoff",
              keywords: "whatsapp share send",
              disabled: !compiledBrief,
              onSelect: () => {
                if (!compiledBrief) return;
                void handleCopy(
                  "whatsapp",
                  formatWhatsAppQuestions(compiledBrief, selectedQuestionIds)
                );
                showToast("Copied WhatsApp reply.", { tone: "success" });
              },
            },
            {
              id: "cmd-copy-linear",
              label: "Copy Linear Issue Spec (Markdown)",
              section: "Exports & PM Handoff",
              keywords: "linear pm ticket issue",
              disabled: !compiledBrief,
              onSelect: () => {
                if (!compiledBrief) return;
                void handleCopy("linear", formatLinearMarkdown(compiledBrief));
                showToast("Copied Linear spec.", { tone: "success" });
              },
            },
            {
              id: "cmd-copy-notion",
              label: "Copy Notion Project Brief (Markdown)",
              section: "Exports & PM Handoff",
              keywords: "notion doc wiki pm",
              disabled: !compiledBrief,
              onSelect: () => {
                if (!compiledBrief) return;
                void handleCopy("notion", formatNotionMarkdown(compiledBrief));
                showToast("Copied Notion brief.", { tone: "success" });
              },
            },
            {
              id: "cmd-copy-jira",
              label: "Copy Jira Tasks Spec",
              section: "Exports & PM Handoff",
              keywords: "jira epic tasks pm",
              disabled: !compiledBrief,
              onSelect: () => {
                if (!compiledBrief) return;
                void handleCopy("jira", formatJiraTasks(compiledBrief));
                showToast("Copied Jira tasks.", { tone: "success" });
              },
            },
            {
              id: "cmd-integrations",
              label: "Open Integrations & Native PM Push",
              section: "Exports & PM Handoff",
              keywords: "slack discord webhook linear notion jira",
              onSelect: () => setIntegrationsOpen(true),
            },
            {
              id: "cmd-import",
              label: "Import RFP PDF or Chat Archive (.pdf / .zip / .txt)",
              section: "Workspace",
              keywords: "upload pdf whatsapp eml json",
              shortcut: "⌘I",
              onSelect: () => setImportOpen(true),
            },
            {
              id: "cmd-settings",
              label: "Open Settings & AI BYOK Keys",
              section: "Workspace",
              keywords: "gemini groq adaption openai preferences",
              shortcut: "⌘,",
              onSelect: () => {
                setSettingsTab("general");
                setSettingsOpen(true);
              },
            },
            {
              id: "cmd-tour",
              label: "Start 3-Step Guided Tour",
              section: "Workspace",
              keywords: "help onboarding guide walkthrough",
              onSelect: () => setOnboardingOpen(true),
            },
            ...SAMPLE_BRIEFS.map(
              (sample): PaletteCommand => ({
                id: `cmd-sample-${sample.id}`,
                label: `Load Sample: ${sample.label}`,
                section: "Sample Briefs",
                keywords: `demo example ${sample.label}`,
                onSelect: () => {
                  updateRawText(sample.text);
                  applyAuditSnapshot(createIdleAuditSnapshot());
                  setAllowedPiiValues(new Set());
                  setIsEditingRaw(true);
                  showToast(`Loaded sample "${sample.label}".`, { tone: "info" });
                },
              })
            ),
          ]}
        />
      )}

      <ToastBanner
        toast={toast}
        onUndo={undoStack.length > 0 ? handleUndo : undefined}
        onDismiss={() => setToast(null)}
      />

      {onboardingOpen && (
        <OnboardingTour open={onboardingOpen} onClose={dismissOnboarding} />
      )}

      <Dialog.Root open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-[min(92vw,440px)] -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-hairline bg-surface p-5 shadow-2xl squircle-card">
            <div className="flex items-center justify-between gap-3 border-b border-hairline pb-3">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-ink-secondary" strokeWidth={1.6} />
                <Dialog.Title className="text-sm font-semibold text-ink">
                  Keyboard Shortcuts
                </Dialog.Title>
              </div>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close keyboard shortcuts"
                  className="rounded-lg p-1 text-ink-muted transition hover:bg-subtle hover:text-ink"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </Dialog.Close>
            </div>
            <Dialog.Description className="mt-2.5 text-xs text-ink-secondary">
              Use <code className="font-mono text-ink">⌘</code> on macOS or{" "}
              <code className="font-mono text-ink">Ctrl</code> on Windows/Linux.
            </Dialog.Description>
            <div className="mt-3 divide-y divide-hairline/70 text-xs">
              {[
                { label: "Command Palette", keys: "⌘ / Ctrl + K" },
                { label: "Audit / Re-Audit Brief", keys: "⌘ / Ctrl + Enter" },
                { label: "Undo Last Brief Edit", keys: "⌘ / Ctrl + Z" },
                { label: "Toggle Edit / Highlights", keys: "⌘ / Ctrl + Shift + E" },
                { label: "Toggle PII Masking", keys: "⌘ / Ctrl + Shift + M" },
                { label: "Copy Default Export", keys: "⌘ / Ctrl + Shift + C" },
                { label: "Copy Share Proof Link", keys: "⌘ / Ctrl + Shift + L" },
                { label: "Compare Scope Drift", keys: "⌘ / Ctrl + Shift + D" },
                { label: "Import Chat (.zip / .txt)", keys: "⌘ / Ctrl + I" },
                { label: "Open Settings", keys: "⌘ / Ctrl + ," },
                { label: "Keyboard Shortcuts", keys: "⌘ / Ctrl + /" },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-3 py-2"
                >
                  <span className="text-ink">{item.label}</span>
                  <kbd className="shrink-0 rounded-md border border-hairline bg-subtle px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
                    {item.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {/* Mobile Transparent Floating Split-Pill Dock */}
      <div className="no-print pointer-events-none absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-[var(--bg-canvas)] via-[var(--bg-canvas)]/80 to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8 lg:hidden">
        <div className="mx-auto flex w-full max-w-md items-center justify-between gap-2">
          <div className="pointer-events-auto min-w-0 shrink">
          <GlassSegmented
            aria-label="Mobile workspace view"
            value={mobilePane}
            onValueChange={(v) => setMobilePane(v as "source" | "audit")}
            height={36}
            options={[
              { value: "source", label: "Source" },
              { value: "audit", label: "Audit" },
            ]}
          />
        </div>

        <div className="pointer-events-auto shrink-0">
          {mobilePane === "audit" && compiledBrief ? (
            (() => {
              const exportOptions = getExportOptions(
                compiledBrief,
                selectedQuestionIds,
                preferences.emailSignature
              );
              const primary =
                exportOptions.find(
                  (o) => o.id === preferences.defaultExportFormat
                ) ?? exportOptions[0];
              return (
                <Button
                  type="button"
                  variant="prominent"
                  size="small"
                  tint="var(--accent-primary)"
                  onClick={() => handleCopy(primary.id, primary.content)}
                >
                  {copiedTarget === primary.id ? (
                    <Check className="h-3.5 w-3.5" strokeWidth={1.5} />
                  ) : (
                    <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                  )}
                  <span>
                    {copiedTarget === primary.id ? "Copied" : primary.shortLabel}
                  </span>
                </Button>
              );
            })()
          ) : (
            <Button
              type="button"
              variant="prominent"
              size="small"
              tint="var(--accent-primary)"
              disabled={isAnalyzing || !rawText.trim()}
              onClick={() => void runAudit()}
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{isAnalyzing ? "Auditing" : "Audit"}</span>
            </Button>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}
