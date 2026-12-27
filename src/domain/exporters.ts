import { ClientQuestion, PILLAR_META } from "./schemas";
import { buildDeliverablesChecklist, CompiledBrief } from "./verifier";

function statusTag(status: string): string {
  switch (status) {
    case "confirmed":
      return "Confirmed";
    case "user_confirmed":
      return "Manual Override";
    case "unclear":
      return "Unclear";
    default:
      return "To be confirmed";
  }
}

function singleLine(text: string): string {
  return text.replace(/[\r\n]+/g, " ").trim();
}

function escapeWhatsAppBold(text: string): string {
  return singleLine(text).replace(/\*/g, "");
}

function formatMarkdownInlineCode(text: string): string {
  const clean = singleLine(text);
  // Use an adaptive backtick fence longer than any consecutive backtick run in clean
  const runs = clean.match(/`+/g);
  const maxRun = runs ? Math.max(...runs.map((r) => r.length)) : 0;
  const fence = "`".repeat(maxRun + 1);
  const pad = clean.startsWith("`") || clean.endsWith("`") ? " " : "";
  return `${fence}${pad}"${clean}"${pad}${fence}`;
}

function safePillarLabel(pillar: string): string {
  const meta = (PILLAR_META as Record<string, { label: string } | undefined>)[
    pillar
  ];
  return meta?.label ?? pillar;
}

export function formatWhatsAppQuestions(
  brief: CompiledBrief,
  selectedIds?: Set<string>
): string {
  const chosen = selectedIds
    ? brief.questions.filter((q) => selectedIds.has(q.id))
    : brief.questions;

  const title = escapeWhatsAppBold(brief.projectTitle);

  if (chosen.length === 0) {
    return `Hi! Thanks for sharing the details for *${title}*. All primary requirements are confirmed with no open clarification questions right now. I will send over the milestone plan and estimate next.`;
  }

  const p0 = chosen.filter((q) => q.priority === "P0");
  const p1 = chosen.filter((q) => q.priority === "P1");

  const lines: string[] = [
    `Hi! Thanks for sharing the details for *${title}*.`,
    `To give you an accurate quote and timeline, could you confirm these quick points?`,
    "",
  ];

  if (p0.length > 0) {
    lines.push("*Quote Blockers (P0):*");
    p0.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${singleLine(q.question)}`);
    });
    lines.push("");
  }

  if (p1.length > 0) {
    lines.push("*Alignment Clarifications (P1):*");
    p1.forEach((q, idx) => {
      lines.push(`${idx + 1}. ${singleLine(q.question)}`);
    });
    lines.push("");
  }

  lines.push("Once confirmed, I will send over the milestone plan and estimate.");
  return lines.join("\n").trim();
}

export function formatEmailQuestions(
  brief: CompiledBrief,
  selectedIds?: Set<string>,
  emailSignature = "Best regards,"
): string {
  const chosen = selectedIds
    ? brief.questions.filter((q) => selectedIds.has(q.id))
    : brief.questions;

  const title = singleLine(brief.projectTitle);
  const sig =
    typeof emailSignature === "string" && emailSignature.trim()
      ? emailSignature.trim()
      : "Best regards,";

  if (chosen.length === 0) {
    return [
      `Subject: Confirmed scope summary: ${title}`,
      "",
      "Hi,",
      "",
      `Thank you for sending over your requirements for ${title}. All key scope pillars are confirmed with no open clarification questions at this stage. I will follow up shortly with the milestone plan and estimate.`,
      "",
      sig,
    ].join("\n");
  }

  const p0 = chosen.filter((q) => q.priority === "P0");
  const p1 = chosen.filter((q) => q.priority === "P1");

  const lines: string[] = [
    `Subject: Quick clarifications before quoting: ${title}`,
    "",
    "Hi,",
    "",
    `Thank you for sending over your requirements for ${title}. Before I finalize the estimate and delivery schedule, could you clarify the items below?`,
    "",
  ];

  if (p0.length > 0) {
    lines.push("Priority Clarifications (Required for Estimate):");
    p0.forEach((q, idx) => {
      lines.push(`  ${idx + 1}. ${singleLine(q.question)}`);
    });
    lines.push("");
  }

  if (p1.length > 0) {
    lines.push("Alignment Details:");
    p1.forEach((q, idx) => {
      lines.push(`  ${idx + 1}. ${singleLine(q.question)}`);
    });
    lines.push("");
  }

  lines.push(sig);
  return lines.join("\n");
}

export function formatMarkdownBrief(brief: CompiledBrief): string {
  const quotedSummary = brief.summary
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");

  const lines: string[] = [
    `# ${singleLine(brief.projectTitle)}`,
    "",
    `**Readiness Score:** ${brief.readinessScore}% | **Verification Mode:** ${singleLine(brief.providerLabel)}`,
    "",
    quotedSummary,
    "",
    "## Scope & Evidence Breakdown",
    "",
  ];

  for (const item of brief.items) {
    const pillarLabel = safePillarLabel(item.pillar);
    lines.push(
      `- **[${statusTag(item.status)}] ${pillarLabel} (${singleLine(item.label)}):** ${singleLine(item.claim)}`
    );
    if (item.verbatimQuote) {
      const quoteLabel =
        item.status === "user_confirmed"
          ? "Original source quote (before manual override)"
          : "Receipt";
      lines.push(`  - ${quoteLabel}: ${formatMarkdownInlineCode(item.verbatimQuote)}`);
    }
    if (item.riskNote && item.status !== "confirmed") {
      lines.push(`  - Note: ${singleLine(item.riskNote)}`);
    }
  }

  const checklist = brief.checklist ?? buildDeliverablesChecklist(brief.items);
  lines.push("", "## Deliverables Checklist", "");
  for (const chk of checklist) {
    const mark = chk.status === "done" ? "x" : " ";
    const suffix =
      chk.status === "done"
        ? " _(Completed)_"
        : chk.status === "confirmed"
          ? " _(Confirmed)_"
          : " _(Blocked - To be confirmed)_";
    lines.push(`- [${mark}] ${singleLine(chk.title)}${suffix}`);
  }

  if (brief.contradictions.length > 0) {
    lines.push("", "## Contradiction Alerts", "");
    for (const c of brief.contradictions) {
      lines.push(
        `- **${singleLine(c.title)}:** ${singleLine(c.description)} (${formatMarkdownInlineCode(c.quoteA)} vs ${formatMarkdownInlineCode(c.quoteB)})`
      );
    }
  }

  if (brief.questions.length > 0) {
    lines.push("", "## Open Client Questions", "");
    for (const q of brief.questions) {
      lines.push(`- [ ] **[${q.priority}]** ${singleLine(q.question)}`);
    }
  }

  return lines.join("\n");
}

export function formatEditableBriefAndChecklist(brief: CompiledBrief): string {
  const checklist = brief.checklist ?? buildDeliverablesChecklist(brief.items);
  const lines: string[] = [
    `PROJECT BRIEF: ${singleLine(brief.projectTitle)}`,
    `Readiness: ${brief.readinessScore}% (${singleLine(brief.providerLabel)})`,
    "",
    brief.summary,
    "",
    "CONFIRMED & OPEN SCOPE:",
  ];

  for (const item of brief.items) {
    const pillarLabel = safePillarLabel(item.pillar);
    lines.push(
      `- [${statusTag(item.status)}] ${pillarLabel} (${singleLine(item.label)}): ${singleLine(item.claim)}`
    );
    if (item.verbatimQuote) {
      const quoteLabel =
        item.status === "user_confirmed"
          ? "Original source quote (before manual override)"
          : "Client quote";
      lines.push(`  ${quoteLabel}: "${singleLine(item.verbatimQuote)}"`);
    }
  }

  lines.push("", "DELIVERABLES CHECKLIST:");
  for (const chk of checklist) {
    const box = chk.status === "done" ? "[x]" : "[ ]";
    const state =
      chk.status === "done"
        ? "Done"
        : chk.status === "confirmed"
          ? "Ready"
          : "Blocked: To be confirmed";
    lines.push(`${box} ${singleLine(chk.title)} (${state})`);
  }

  return lines.join("\n");
}

export function formatJiraTasks(brief: CompiledBrief): string {
  const checklist = brief.checklist ?? buildDeliverablesChecklist(brief.items);
  const lines: string[] = [
    `### Epic: ${singleLine(brief.projectTitle)} (Readiness: ${brief.readinessScore}%)`,
    "",
  ];

  checklist.forEach((chk, idx) => {
    const check = chk.status === "done" ? "x" : " ";
    const stateLabel =
      chk.status === "done"
        ? "Done"
        : chk.status === "confirmed"
          ? "Ready"
          : "Blocked - To be confirmed";
    lines.push(
      `- [${check}] **TASK-${idx + 1} [${safePillarLabel(chk.pillar)}]**: ${singleLine(chk.title)} _(${stateLabel})_`
    );
  });

  if (brief.questions.length > 0) {
    lines.push("", "### Discovery & Client Sign-Off Blockers");
    brief.questions.forEach((q: ClientQuestion, idx: number) => {
      lines.push(
        `- [ ] **DISC-${idx + 1} [${q.priority}]**: ${singleLine(q.question)}`
      );
    });
  }

  return lines.join("\n");
}

export function formatLinearMarkdown(brief: CompiledBrief): string {
  const checklist = brief.checklist ?? buildDeliverablesChecklist(brief.items);
  const lines: string[] = [
    `## Scope Spec: ${singleLine(brief.projectTitle)}`,
    "",
    `- **Readiness Score:** ${brief.readinessScore}%`,
    `- **Audit Engine:** ${singleLine(brief.providerLabel)}`,
  ];
  if (brief.clientSignOff) {
    lines.push(
      `- **Client Sign-Off:** Verified by ${singleLine(brief.clientSignOff.signerName)} (${brief.clientSignOff.digest.slice(0, 8)})`
    );
  }
  lines.push("", "### Acceptance Checklist", "");
  for (const chk of checklist) {
    const box = chk.status === "done" ? "x" : " ";
    const badge =
      chk.status === "blocked" ? " `[BLOCKED]`" : chk.status === "done" ? " `[DONE]`" : "";
    lines.push(`- [${box}] **[${safePillarLabel(chk.pillar)}]** ${singleLine(chk.title)}${badge}`);
  }
  if (brief.contradictions.length > 0) {
    lines.push("", "### Scope Traps & Contradictions", "");
    for (const c of brief.contradictions) {
      lines.push(`- **${singleLine(c.title)}**: ${singleLine(c.description)}`);
    }
  }
  if (brief.questions.length > 0) {
    lines.push("", "### Open Discovery Questions", "");
    for (const q of brief.questions) {
      lines.push(`- [ ] \`${q.priority}\` ${singleLine(q.question)}`);
    }
  }
  return lines.join("\n");
}

export function formatNotionMarkdown(brief: CompiledBrief): string {
  const checklist = brief.checklist ?? buildDeliverablesChecklist(brief.items);
  const lines: string[] = [
    `# ${singleLine(brief.projectTitle)}`,
    "",
    `| Field | Value |`,
    `| --- | --- |`,
    `| Readiness Score | ${brief.readinessScore}% |`,
    `| Engine | ${singleLine(brief.providerLabel)} |`,
    `| Open Questions | ${brief.questions.length} |`,
  ];
  if (brief.clientSignOff) {
    lines.push(
      `| Client Sign-Off | ${singleLine(brief.clientSignOff.signerName)} (Verified ${brief.clientSignOff.digest.slice(0, 8)}) |`
    );
  }
  lines.push("", "## Verified Scope Pillars", "");
  for (const item of brief.items) {
    lines.push(
      `- **${safePillarLabel(item.pillar)} (${statusTag(item.status)}):** ${singleLine(item.claim)}`
    );
    if (item.verbatimQuote) {
      lines.push(`  - Source receipt: ${formatMarkdownInlineCode(item.verbatimQuote)}`);
    }
  }
  lines.push("", "## Deliverables", "");
  for (const chk of checklist) {
    const box = chk.status === "done" ? "x" : " ";
    lines.push(`- [${box}] ${singleLine(chk.title)}`);
  }
  return lines.join("\n");
}
