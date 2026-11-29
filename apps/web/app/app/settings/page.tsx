import type { Metadata } from "next";
import { KeyValue, Notice, PageHeader, Section } from "@/components/common/layout";
import { OrgStatusBadge, Pill } from "@/components/common/status";
import { ReportIssueDialog } from "@/components/features/donations/dialogs";
import { CapabilitiesForm, OrganizationProfileForm, PasswordForm, ProfileForm } from "@/components/features/organization/settings-forms";
import { requireOrganization } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { getEnv } from "@/lib/env";
import { formatDateTime } from "@/lib/domain/time";
import { getOrganizationSettings } from "@/services/organizations";

export const metadata: Metadata = { title: "Organization settings" };

export default async function SettingsPage() {
  const ctx = await requireOrganization();
  const s = await getOrganizationSettings(ctx);
  const tz = ctx.organization.timezone;
  const canEdit = ctx.memberRole === "owner" || ctx.memberRole === "manager";
  const o = s.org;
  return (
    <>
      <PageHeader title="Organization settings" description="Your organization's profile, receiving capabilities, members and account security." />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          <Section title="Organization profile" description={`${o.kind === "business" ? "Food business" : "Recipient organization"} · the role cannot be changed.`}>
            {!canEdit && <Notice tone="neutral" className="mb-4">Only owners and managers can edit organization details.</Notice>}
            <OrganizationProfileForm
              kind={o.kind as "business" | "recipient"}
              canEdit={canEdit}
              verified={o.status === "verified"}
              initial={{
                name: o.name, orgType: o.orgType, description: o.description ?? "", contactName: o.contactName, contactEmail: o.contactEmail,
                contactPhone: o.contactPhone, addressLine: o.addressLine, city: o.city, postalCode: o.postalCode,
                latitude: o.latitude === null ? "" : String(o.latitude), longitude: o.longitude === null ? "" : String(o.longitude), timezone: o.timezone,
              }}
            />
          </Section>
          {o.kind === "recipient" && s.capabilities && (
            <Section id="capabilities" title="Receiving capabilities" description="Match AI uses these as hard eligibility rules and ranking inputs.">
              <CapabilitiesForm
                canEdit={canEdit}
                initial={{
                  ...s.capabilities,
                  capacityKgPerDay: String(s.capabilities.capacityKgPerDay),
                  capacityPortionsPerDay: String(s.capabilities.capacityPortionsPerDay),
                  maxPickupRadiusKm: String(s.capabilities.maxPickupRadiusKm),
                  handlingNotes: s.capabilities.handlingNotes ?? "",
                }}
              />
            </Section>
          )}
          <Section title="Your account" description={ctx.profile.email}>
            <div className="flex flex-col gap-6">
              <ProfileForm fullName={ctx.profile.fullName ?? ""} />
              <div className="border-t border-line pt-5">
                <p className="mb-3 text-sm font-medium text-ink">Change password</p>
                <PasswordForm />
                {getEnv().authProvider === "local" && <p className="mt-2 text-xs text-ink-muted">Development authentication adapter in use.</p>}
              </div>
            </div>
          </Section>
        </div>
        <div className="flex flex-col gap-6">
          <Section title="Verification">
            <div className="flex items-center gap-2"><OrgStatusBadge status={o.status} />{o.isDemo && <Pill tone="brand" dot={false}>Demo organization</Pill>}</div>
            {o.statusReason && <p className="mt-2 text-sm text-ink-muted">Note: {o.statusReason}</p>}
            <ol className="mt-4 flex flex-col gap-2 text-xs text-ink-muted">
              {s.verification.map((v, i) => (
                <li key={i}><span className="font-medium capitalize text-ink">{v.action.replace(/_/g, " ")}</span> · {formatDateTime(v.createdAt, tz)}{v.notes ? ` · ${v.notes}` : ""}</li>
              ))}
            </ol>
          </Section>
          <Section title="Members">
            <ul className="flex flex-col gap-2">
              {s.members.map((m) => (
                <li key={m.email} className="flex items-center justify-between gap-2 text-sm">
                  <span className="min-w-0"><span className="block truncate font-medium text-ink">{m.fullName ?? m.email}</span><span className="block truncate text-xs text-ink-muted">{m.email}</span></span>
                  <Pill tone="neutral" dot={false} className="capitalize">{m.role}</Pill>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-ink-muted">Each account belongs to one organization.</p>
          </Section>
          <Section title="Reports you've filed" actions={<ReportIssueDialog subjectType="platform" label="Report" variant="outline" />}>
            {s.reports.length === 0 ? <p className="text-sm text-ink-muted">None.</p> : (
              <ul className="flex flex-col gap-2 text-sm">
                {s.reports.map((r) => (
                  <li key={r.id}>
                    <p className="font-medium text-ink">{labelFor("report", r.category)} · <span className="capitalize">{r.status}</span></p>
                    <p className="text-xs text-ink-muted">{formatDateTime(r.createdAt, tz)}{r.resolutionNote ? ` · ${r.resolutionNote}` : ""}</p>
                  </li>
                ))}
              </ul>
            )}
          </Section>
          <Section title="Details">
            <KeyValue className="sm:grid-cols-1" items={[{ label: "Created", value: formatDateTime(o.createdAt, tz) }, { label: "Verified", value: o.verifiedAt ? formatDateTime(o.verifiedAt, tz) : "Not yet" }]} />
          </Section>
        </div>
      </div>
    </>
  );
}
