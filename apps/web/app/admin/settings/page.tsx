import type { Metadata } from "next";
import { PageHeader, Section } from "@/components/common/layout";
import { OfferExpiryForm, WeightsForm } from "@/components/features/admin/admin-forms";
import { requireAdmin } from "@/lib/auth/guards";
import { formatDateTime } from "@/lib/domain/time";
import { WEIGHT_KEYS, WEIGHT_LABELS } from "@/lib/domain/matching/weights";
import { integrationStatus } from "@/lib/env";
import { getPlatformSettings } from "@/services/admin";

export const metadata: Metadata = { title: "Platform settings · Admin" };

export default async function AdminSettingsPage() {
  const ctx = await requireAdmin();
  const s = await getPlatformSettings(ctx);
  const integrations = integrationStatus();
  return (
    <>
      <PageHeader title="Platform settings" description="Centrally maintained configuration. Changes are validated in the database and recorded in the audit log." />
      <div className="flex flex-col gap-6">
        <Section title="Match AI weights" description={`S = ${WEIGHT_KEYS.map((k) => `w${WEIGHT_LABELS[k].symbol}·${WEIGHT_LABELS[k].symbol}`).join(" + ")}. Hard eligibility rules always apply first. Last changed ${s.updatedAt ? formatDateTime(s.updatedAt) : "never"}.`}>
          <WeightsForm weights={s.weights} />
        </Section>
        <Section title="Offers"><OfferExpiryForm hours={s.offerExpiryHours} /></Section>
        <Section title="Integrations" description="Configured through server-side environment variables; secrets are never shown.">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-ink-muted">Authentication</dt><dd className="font-medium text-ink">{integrations.authProvider === "supabase" ? "Supabase Auth" : "Local development adapter"}</dd></div>
            <div><dt className="text-xs text-ink-muted">File storage</dt><dd className="font-medium text-ink">{integrations.storageProvider === "supabase" ? "Supabase Storage" : "Local disk (development)"}</dd></div>
            <div><dt className="text-xs text-ink-muted">Predict AI service</dt><dd className="font-medium text-ink">{integrations.mlService ? "Configured" : "Not configured — fallback baseline"}</dd></div>
            <div><dt className="text-xs text-ink-muted">Language model (AI Analyst, photo assistance)</dt><dd className="font-medium text-ink">{integrations.llm ? "Anthropic API configured" : "Not configured — deterministic mode"}</dd></div>
          </dl>
        </Section>
      </div>
    </>
  );
}
