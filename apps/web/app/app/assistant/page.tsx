import type { Metadata } from "next";
import { Lock, Sparkles } from "lucide-react";
import { Notice, PageHeader } from "@/components/common/layout";
import { Pill } from "@/components/common/status";
import { AssistantChat } from "@/components/features/assistant/assistant-chat";
import { requireOrganization } from "@/lib/auth/guards";
import { assistantMode, SUGGESTED_QUESTIONS } from "@/services/assistant";

export const metadata: Metadata = { title: "AI Analyst" };

export default async function AssistantPage() {
  const ctx = await requireOrganization();
  const mode = assistantMode();
  return (
    <>
      <PageHeader
        title="AI Analyst"
        description="Ask questions about your organization's food, waste, forecasts and donations."
        eyebrow={<Pill tone={mode.mode === "llm" ? "success" : "neutral"}><Sparkles className="size-3" aria-hidden /> Mode: {mode.label}</Pill>}
      />
      <Notice tone="neutral" icon={Lock} className="mb-4" title="How answers are produced">
        {mode.description} The analyst can only call read-only, allow-listed queries scoped to {ctx.organization.name}; it cannot run arbitrary database queries or change anything.
      </Notice>
      <AssistantChat suggestions={SUGGESTED_QUESTIONS[ctx.organization.kind]} />
    </>
  );
}
