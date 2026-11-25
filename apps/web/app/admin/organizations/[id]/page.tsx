import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setOrganizationStatusAction } from "@/app/actions/admin";
import { ActionButton } from "@/components/common/action-button";
import { KeyValue, PageHeader, Section } from "@/components/common/layout";
import { OrgStatusBadge, Pill } from "@/components/common/status";
import { requireAdmin } from "@/lib/auth/guards";
import { labelFor } from "@/lib/domain/constants";
import { formatDateTime } from "@/lib/domain/time";
import { getOrganizationForAdmin } from "@/services/admin";

export const metadata: Metadata = { title: "Organization · Admin" };

type Org = {
  id: string; kind: string; name: string; orgType: string; description: string | null; contactName: string; contactEmail: string;
  contactPhone: string; addressLine: string; city: string; postalCode: string; latitude: number | null; longitude: number | null;
  timezone: string; status: string; statusReason: string | null; isDemo: boolean; createdAt: Date; verifiedAt: Date | null;
};

export default async function AdminOrganizationPage(props: PageProps<"/admin/organizations/[id]">) {
  const { id } = await props.params;
  const ctx = await requireAdmin();
  const data = /^[0-9a-f-]{36}$/i.test(id) ? await getOrganizationForAdmin(ctx, id) : null;
  if (!data) notFound();
  const o = data.org as unknown as Org;
  const caps = data.capabilities as Record<string, unknown> | null;
  const act = (status: string, label: string, opts: { destructive?: boolean; reasonRequired?: boolean; variant?: "default" | "outline" | "destructive" }) => (
    <ActionButton
      variant={opts.variant ?? "default"}
      className="h-9"
      action={setOrganizationStatusAction}
      payload={{ organizationId: o.id, status }}
      reasonKey="notes"
      confirm={{
        title: `${label}: ${o.name}?`,
        description: status === "suspended" ? "Pending offers involving this organization will be withdrawn and it will be unable to exchange food." : "The organization will be notified.",
        confirmLabel: label,
        destructive: opts.destructive,
        reason: { label: opts.reasonRequired ? "Reason (shared with the organization)" : "Note (optional)", required: opts.reasonRequired, minLength: opts.reasonRequired ? 5 : 0 },
      }}
    >
      {label}
    </ActionButton>
  );
  return (
    <>
      <PageHeader
        back={{ href: "/admin/organizations", label: "Organizations" }}
        eyebrow={<div className="flex gap-2"><OrgStatusBadge status={o.status} />{o.isDemo && <Pill tone="brand">Demo</Pill>}</div>}
        title={o.name}
        description={`${o.kind === "business" ? "Food business" : "Recipient organization"} · ${labelFor("orgType", o.orgType)} · ${o.city}`}
        actions={
          <>
            {o.status === "pending" && act("verified", "Verify", {})}
            {o.status === "pending" && act("rejected", "Reject", { destructive: true, reasonRequired: true, variant: "outline" })}
            {o.status === "rejected" && act("verified", "Verify", {})}
            {o.status === "rejected" && act("pending", "Return to review", { variant: "outline" })}
            {(o.status === "verified" || o.status === "pending") && act("suspended", "Suspend", { destructive: true, reasonRequired: true, variant: "destructive" })}
            {o.status === "suspended" && act("verified", "Reinstate", {})}
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="flex flex-col gap-6">
          <Section title="Organization details">
            <KeyValue items={[
              { label: "Contact", value: o.contactName },
              { label: "Email", value: o.contactEmail },
              { label: "Phone", value: o.contactPhone },
              { label: "Address", value: `${o.addressLine}, ${o.city} ${o.postalCode}` },
              { label: "Coordinates", value: o.latitude === null ? "Not provided" : `${o.latitude}, ${o.longitude}` },
              { label: "Time zone", value: o.timezone },
              { label: "Created", value: formatDateTime(o.createdAt) },
              { label: "Verified", value: o.verifiedAt ? formatDateTime(o.verifiedAt) : "—" },
            ]} />
            {o.description && <p className="mt-4 text-sm text-ink">{o.description}</p>}
            {o.statusReason && <p className="mt-3 text-sm text-ink-muted">Status note: {o.statusReason}</p>}
          </Section>
          {caps && (
            <Section title="Receiving capabilities">
              <KeyValue items={[
                { label: "Capacity", value: `${caps.capacityKgPerDay} kg/day · ${caps.capacityPortionsPerDay} portions/day` },
                { label: "Pickup radius", value: `${caps.maxPickupRadiusKm} km` },
                { label: "Accepted categories", value: (caps.acceptedCategories as string[]).map((c) => labelFor("category", c)).join(", ") },
                { label: "Excluded allergens", value: (caps.excludedAllergens as string[]).map((a) => labelFor("allergen", a)).join(", ") || "None" },
                { label: "Required dietary", value: (caps.requiredDietaryTags as string[]).map((t) => labelFor("dietary", t)).join(", ") || "None" },
                { label: "Handling", value: [caps.hasRefrigeration && "refrigeration", caps.hasFreezer && "freezer", caps.hasHotHolding && "hot holding", caps.hasRefrigeratedTransport && "refrigerated transport"].filter(Boolean).join(", ") || "None" },
              ]} />
            </Section>
          )}
        </div>
        <div className="flex flex-col gap-6">
          <Section title="Verification history">
            <ol className="flex flex-col gap-3 text-sm">
              {data.history.map((h, i) => (
                <li key={i}><p className="font-medium capitalize text-ink">{h.action.replace(/_/g, " ")}</p><p className="text-xs text-ink-muted">{formatDateTime(h.createdAt)}{h.actorName ? ` · ${h.actorName}` : ""}{h.notes ? ` · ${h.notes}` : ""}</p></li>
              ))}
            </ol>
          </Section>
          <Section title="Members">
            <ul className="flex flex-col gap-2 text-sm">{data.members.map((m) => <li key={m.email}><span className="font-medium text-ink">{m.fullName ?? m.email}</span> <span className="text-xs text-ink-muted">· {m.role} · {m.email}</span></li>)}</ul>
          </Section>
        </div>
      </div>
    </>
  );
}
