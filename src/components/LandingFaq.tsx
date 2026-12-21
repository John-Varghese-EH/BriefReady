"use client";

import { Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

const FAQ_ITEMS = [
  {
    id: "hallucinations",
    question: "How are AI hallucinations prevented?",
    answer:
      "Every extracted specification is checked verbatim against the raw client message. Any claim without an exact substring match is automatically downgraded to To be confirmed.",
  },
  {
    id: "privacy",
    question: "Is client data or my API key ever saved?",
    answer:
      "No. Emails, phone numbers, URLs, and labeled addresses are masked locally in your browser before analysis, and optional BYOK keys are sent only per HTTPS request with zero server-side logging or retention.",
  },
  {
    id: "whatsapp",
    question: "Can I import exported WhatsApp chats?",
    answer:
      "Yes. Exported .zip, .txt, .md, .eml, and .json threads unpack locally in your browser with sender filtering so you can compile multi-message client threads in seconds.",
  },
  {
    id: "offline",
    question: "What happens if the free-tier API hits a rate limit?",
    answer:
      "BriefReady automatically degrades to its deterministic Stage 1 scanner, scored budget detector, and structural design-token extractor so your workspace never stalls.",
  },
  {
    id: "drift",
    question: "How does Scope Drift & Change Order Mode work?",
    answer:
      "Open Compare Scope Drift on any compiled brief and paste a follow-up client message. BriefReady highlights new capabilities, third-party integrations, deadline shifts, budget changes, and design tokens outside your baseline and generates a copy-ready Change Order reply.",
  },
  {
    id: "share",
    question: "Can I share a compiled brief without creating an account?",
    answer:
      "Yes. Click Share Proof Link to encode a compact snapshot directly inside the URL fragment (#brief=...). Nothing is uploaded to a database.",
  },
] as const;

export function LandingFaq() {
  const [openId, setOpenId] = useState<string>("hallucinations");

  return (
    <section
      aria-label="Frequently Asked Questions"
      className="mt-12 sm:mt-16 rounded-[26px] border border-hairline/90 bg-surface/92 p-5 squircle-card shadow-[inset_0_1px_0_rgba(255,255,255,0.65),0_20px_60px_-16px_rgba(0,0,0,0.08)] [[data-theme=dark]_&]:bg-surface/90 [[data-theme=dark]_&]:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_24px_70px_-16px_rgba(0,0,0,0.6)] sm:p-8"
    >
      <div className="grid grid-cols-1 gap-6 md:grid-cols-12 md:gap-10">
        <div className="md:col-span-4">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
            Architecture &amp; Trust
          </p>
          <h2 className="mt-1.5 font-display text-2xl tracking-tight text-ink sm:text-[1.75rem]">
            Questions, answered plainly
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
            Built for zero-login speed on mobile and desktop without compromising client confidentiality.
          </p>
        </div>

        <div className="divide-y divide-hairline/80 md:col-span-8">
          {FAQ_ITEMS.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id} className="py-1 first:pt-0 last:pb-0">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? "" : item.id)}
                  className="flex min-h-[48px] w-full items-center justify-between gap-4 py-2.5 text-left transition hover:opacity-80 focus-visible:ring-2 focus-visible:ring-accent rounded-lg"
                >
                  <span className="text-[13px] font-medium text-ink sm:text-sm">
                    {item.question}
                  </span>
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-hairline bg-subtle/70 text-ink-secondary transition-transform duration-200 ${
                      isOpen ? "rotate-45 text-ink" : ""
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </span>
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="pb-3.5 pr-8 text-xs leading-relaxed text-ink-secondary sm:text-[13px]">
                        {item.answer}
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
