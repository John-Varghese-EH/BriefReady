import { z } from "zod";

export const PILLAR_KEYS = [
  "deliverables",
  "features",
  "content_ownership",
  "exact_deadline",
  "constraints",
  "definition_of_done",
] as const;

export type PillarKey = (typeof PILLAR_KEYS)[number];

export const PILLAR_META: Record<
  PillarKey,
  { label: string; weight: number; description: string }
> = {
  deliverables: {
    label: "Deliverables",
    weight: 20,
    description: "Concrete artifacts, pages, or build targets to hand over.",
  },
  features: {
    label: "Features & Flows",
    weight: 20,
    description: "Specific functional capabilities, user flows, and integrations.",
  },
  content_ownership: {
    label: "Content & Assets",
    weight: 15,
    description: "Who supplies copy, branding, photography, and domain/hosting.",
  },
  exact_deadline: {
    label: "Exact Deadline",
    weight: 15,
    description: "Calendar date or milestone schedule rather than relative urgency.",
  },
  constraints: {
    label: "Budget & Constraints",
    weight: 15,
    description: "Budget ceiling, tech stack, compliance, or platform limits.",
  },
  definition_of_done: {
    label: "Definition of Done",
    weight: 15,
    description: "Acceptance criteria, revision limits, and sign-off conditions.",
  },
};

export type EvidenceStatus =
  | "confirmed"
  | "unclear"
  | "missing"
  | "user_confirmed";

export const BriefItemSchema = z.object({
  id: z.string(),
  pillar: z.enum(PILLAR_KEYS),
  label: z.string(),
  claim: z.string(),
  status: z.enum(["confirmed", "unclear", "missing"]),
  verbatimQuote: z.string().nullable(),
  riskNote: z.string().nullable(),
});

export const ClientQuestionSchema = z.object({
  id: z.string(),
  priority: z.enum(["P0", "P1"]),
  pillar: z.enum(PILLAR_KEYS),
  question: z.string(),
  rationale: z.string(),
});

export const BriefExtractionSchema = z.object({
  projectTitle: z.string(),
  summary: z.string(),
  items: z.array(BriefItemSchema),
  questions: z.array(ClientQuestionSchema),
});

export type BriefExtraction = z.infer<typeof BriefExtractionSchema>;
export type ExtractedItem = z.infer<typeof BriefItemSchema>;
export type ClientQuestion = z.infer<typeof ClientQuestionSchema>;

function enforceStrictJsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) {
    return node.map(enforceStrictJsonSchema);
  }
  if (node && typeof node === "object") {
    const record = node as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record)) {
      if (key === "$schema") continue;
      next[key] = enforceStrictJsonSchema(value);
    }
    if (next.type === "object" && next.properties && typeof next.properties === "object") {
      next.additionalProperties = false;
      next.required = Object.keys(next.properties as Record<string, unknown>);
    }
    return next;
  }
  return node;
}

export function getBriefExtractionJsonSchema(
  provider?: string
): Record<string, unknown> {
  const raw = z.toJSONSchema(BriefExtractionSchema);
  const normalized = enforceStrictJsonSchema(raw) as Record<string, unknown>;
  const providerKey = (provider ?? "").trim().toLowerCase();
  if (providerKey === "groq" || providerKey === "openai") {
    // OpenAI/Groq strict mode requires every property in `required`
    // and additionalProperties:false (already enforced above).
    return normalized;
  }
  if (providerKey === "openrouter") {
    return normalized;
  }
  if (providerKey === "gemini") {
    return normalized;
  }
  return normalized;
}

export function getStrictBriefJsonSchema(): Record<string, unknown> {
  return getBriefExtractionJsonSchema("openai");
}
